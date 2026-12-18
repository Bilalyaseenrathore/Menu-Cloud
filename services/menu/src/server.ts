import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import jwt, { type JwtPayload } from "jsonwebtoken";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import { inflateRawSync, inflateSync } from "node:zlib";
import { z } from "zod";
import { PrismaClient } from "../generated/client";
import { errorHandler, HttpError } from "./error";
import { LocalMenuStorage, S3MenuStorage, type MenuStorage } from "./storage";
import { createUploadAdmission } from "./uploadConcurrency";

export const app = express();
const prisma = new PrismaClient();
const jwtSecret = process.env.JWT_SECRET;
const restaurantServiceUrl = process.env.RESTAURANT_SERVICE_URL;
const internalToken = process.env.INTERNAL_SERVICE_TOKEN;
const placeholderSecretPattern = /(?:replace[-_ ]?with|change[-_ ]?me|set[-_ ]?me|placeholder)/i;
export function isConfiguredSecret(value: string | undefined): value is string {
  return Boolean(value && value.length >= 32 && !placeholderSecretPattern.test(value));
}
if (!isConfiguredSecret(jwtSecret) || !restaurantServiceUrl || !isConfiguredSecret(internalToken)) {
  throw new Error("JWT_SECRET and INTERNAL_SERVICE_TOKEN must be non-placeholder values of at least 32 characters; RESTAURANT_SERVICE_URL is required");
}
const jwtSecretValue = jwtSecret;
const internalTokenValue = internalToken;
const restaurantServiceUrlValue = restaurantServiceUrl;

const uploadDirectory = path.resolve(process.env.MENU_UPLOAD_DIR ?? "./uploads");
const storageDriver = (process.env.STORAGE_DRIVER ?? "local").toLowerCase();
const publicBaseUrl = process.env.MENU_PUBLIC_BASE_URL ?? "/uploads";
let storage: MenuStorage;
if (storageDriver === "local") {
  storage = new LocalMenuStorage(uploadDirectory, publicBaseUrl);
} else if (storageDriver === "s3") {
  const bucket = process.env.S3_BUCKET;
  const region = process.env.AWS_REGION;
  if (!bucket || !region) throw new Error("S3_BUCKET and AWS_REGION are required when STORAGE_DRIVER=s3");
  storage = new S3MenuStorage(bucket, region, publicBaseUrl);
} else {
  throw new Error("STORAGE_DRIVER must be either local or s3");
}
const maxBytes = Number(process.env.MAX_MENU_UPLOAD_BYTES ?? 10 * 1024 * 1024);
if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("MAX_MENU_UPLOAD_BYTES must be a positive safe integer");
const maxConcurrentUploads = Number(process.env.MAX_CONCURRENT_MENU_UPLOADS ?? 5);
if (!Number.isSafeInteger(maxConcurrentUploads) || maxConcurrentUploads < 1) {
  throw new Error("MAX_CONCURRENT_MENU_UPLOADS must be a positive safe integer");
}
const uploadAdmission = createUploadAdmission(maxConcurrentUploads);

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",").map((s) => s.trim()) ?? "http://localhost:5173" }));
app.use(helmet());
app.use((_req, res, next) => {
  const requestId = crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
});
app.use(express.json({ limit: "32kb" }));

interface AuthRequest extends Request {
  admin?: { id: string; email: string; role: "SUPER_ADMIN" | "OWNER" | "TEAM_MEMBER" };
}

interface MenuEligibility {
  eligible: boolean;
  reason: string | null;
  restaurantId?: string;
  slug?: string;
  name?: string;
  tenantAccountId?: string | null;
  plan?: {
    code: string;
    maxRestaurants: number | null;
    maxMenusPerRestaurant: number | null;
    maxMenuItemsPerRestaurant: number | null;
    maxHistoryVersions: number | null;
    features: unknown;
  } | null;
}

function authenticate(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
  if (!token) return next(new HttpError(401, "UNAUTHENTICATED", "A bearer token is required"));
  try {
    const payload = jwt.verify(token, jwtSecretValue, { algorithms: ["HS256"] }) as JwtPayload;
    if (payload.type !== "admin" || typeof payload.sub !== "string") throw new Error();
    if (payload.role !== "SUPER_ADMIN" && payload.role !== "OWNER" && payload.role !== "TEAM_MEMBER") throw new Error();
    req.admin = {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      role: payload.role,
    };
    next();
  } catch {
    next(new HttpError(401, "INVALID_TOKEN", "The access token is invalid or expired"));
  }
}

function requireInternal(req: Request, _res: Response, next: NextFunction) {
  if (!internalTokenValue || req.headers["x-internal-token"] !== internalTokenValue) {
    return next(new HttpError(403, "FORBIDDEN", "Internal service authentication failed"));
  }
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1 },
});

function limitConcurrentUploads(_req: Request, res: Response, next: NextFunction) {
  const release = uploadAdmission.tryAcquire();
  if (!release) {
    res.setHeader("Retry-After", "1");
    return next(new HttpError(503, "UPLOAD_CAPACITY_EXCEEDED", "Menu upload capacity is temporarily full. Retry shortly."));
  }
  res.once("finish", release);
  res.once("close", release);
  next();
}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function validPng(buffer: Buffer) {
  if (buffer.length < 45 || !buffer.subarray(0, 8).equals(pngSignature)) return false;
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  let bitDepth = 0;
  let interlace = -1;
  let sawHeader = false;
  let sawImageData = false;
  let sawEnd = false;
  const imageData: Buffer[] = [];

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    if (length > buffer.length - offset - 12) return false;
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    let crc = 0xffffffff;
    for (let index = offset + 4; index < dataEnd; index++) crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[index]) & 0xff];
    if (((crc ^ 0xffffffff) >>> 0) !== buffer.readUInt32BE(dataEnd)) return false;

    if (!sawHeader) {
      if (type !== "IHDR" || length !== 13) return false;
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
      interlace = buffer[dataStart + 12];
      const validDepths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!width || !height || width * height > 12_000_000 || !validDepths[colorType]?.includes(bitDepth) || interlace > 1) return false;
      sawHeader = true;
    } else if (type === "IDAT") {
      sawImageData = true;
      imageData.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      if (length !== 0 || !sawImageData) return false;
      sawEnd = true;
      offset = dataEnd + 4;
      break;
    }
    offset = dataEnd + 4;
  }
  if (!sawEnd || offset !== buffer.length) return false;
  try {
    const inflated = inflateSync(Buffer.concat(imageData), { maxOutputLength: 100 * 1024 * 1024 });
    const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
    const expected = (Math.ceil(width * channels * bitDepth / 8) + 1) * height;
    return interlace === 1 ? inflated.length > 0 : inflated.length === expected;
  } catch {
    return false;
  }
}

function validJpeg(buffer: Buffer) {
  if (buffer.length < 20 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer.at(-2) !== 0xff || buffer.at(-1) !== 0xd9) return false;
  let offset = 2;
  let dimensionsFound = false;
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset + 4 < buffer.length) {
    if (buffer[offset++] !== 0xff) return false;
    while (buffer[offset] === 0xff) offset++;
    const marker = buffer[offset++];
    if (marker === 0xd9) break;
    if (marker === 0xda) return dimensionsFound;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) return false;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return false;
    if (startOfFrame.has(marker)) {
      if (segmentLength < 8) return false;
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (!width || !height || width * height > 12_000_000) return false;
      dimensionsFound = true;
    }
    offset += segmentLength;
  }
  return dimensionsFound;
}

export function detectImage(buffer: Buffer): { mime: string; extension: string } | null {
  if (validPng(buffer)) return { mime: "image/png", extension: "png" };
  if (validJpeg(buffer)) return { mime: "image/jpeg", extension: "jpg" };
  if (validWebp(buffer)) return { mime: "image/webp", extension: "webp" };
  return null;
}

function validWebp(buffer: Buffer) {
  if (buffer.length < 30 || buffer.toString("ascii", 0, 4) !== "RIFF" ||
      buffer.readUInt32LE(4) !== buffer.length - 8 || buffer.toString("ascii", 8, 12) !== "WEBP") return false;

  let offset = 12;
  let sawExtendedHeader = false;
  let sawImageData = false;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) return false;
    const type = buffer.toString("ascii", offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkLength;
    const paddedEnd = payloadEnd + (chunkLength % 2);
    if (payloadEnd > buffer.length || paddedEnd > buffer.length) return false;

    if (type === "VP8X") {
      if (offset !== 12 || sawExtendedHeader || chunkLength !== 10 || (buffer[payloadStart] & 0xc1) !== 0) return false;
      const width = 1 + buffer[payloadStart + 4] + (buffer[payloadStart + 5] << 8) + (buffer[payloadStart + 6] << 16);
      const height = 1 + buffer[payloadStart + 7] + (buffer[payloadStart + 8] << 8) + (buffer[payloadStart + 9] << 16);
      if (width * height > 12_000_000) return false;
      sawExtendedHeader = true;
    } else if (type === "VP8 ") {
      if (chunkLength < 10 || buffer[payloadStart + 3] !== 0x9d ||
          buffer[payloadStart + 4] !== 0x01 || buffer[payloadStart + 5] !== 0x2a) return false;
      const width = buffer.readUInt16LE(payloadStart + 6) & 0x3fff;
      const height = buffer.readUInt16LE(payloadStart + 8) & 0x3fff;
      if (!width || !height || width * height > 12_000_000) return false;
      sawImageData = true;
    } else if (type === "VP8L") {
      if (chunkLength < 5 || buffer[payloadStart] !== 0x2f) return false;
      const width = 1 + buffer[payloadStart + 1] + ((buffer[payloadStart + 2] & 0x3f) << 8);
      const height = 1 + (buffer[payloadStart + 2] >> 6) + (buffer[payloadStart + 3] << 2) +
        ((buffer[payloadStart + 4] & 0x0f) << 10);
      if ((buffer[payloadStart + 4] >> 4) !== 0 || width * height > 12_000_000) return false;
      sawImageData = true;
    }

    offset = paddedEnd;
  }
  return offset === buffer.length && sawImageData;
}

function validPdf(buffer: Buffer) {
  if (buffer.length < 32 || !/^%PDF-(?:1\.[0-7]|2\.0)/.test(buffer.toString("ascii", 0, 8))) return false;
  const text = buffer.toString("latin1");
  const tail = text.slice(-2048);
  const startXref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
  if (!startXref || !/\b\d+\s+\d+\s+obj\b/.test(text) || !/\bendobj\b/.test(text)) return false;
  const offset = Number(startXref[1]);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= buffer.length) return false;
  const xref = text.slice(offset, offset + 2048);
  const classicXref = /^xref(?:\r?\n)/.test(xref);
  const xrefStream = /^\d+\s+\d+\s+obj\b[\s\S]*?\/Type\s*\/XRef\b/.test(xref);
  return (classicXref || xrefStream) && /\/Root\s+\d+\s+\d+\s+R\b/.test(text);
}

function readDocxEntry(buffer: Buffer, name: string, compressedSize: number, uncompressedSize: number, method: number, dataOffset: number) {
  if (uncompressedSize > 10 * 1024 * 1024 || dataOffset + compressedSize > buffer.length) return null;
  const compressed = buffer.subarray(dataOffset, dataOffset + compressedSize);
  if (method === 0) return compressed.length === uncompressedSize ? compressed : null;
  if (method !== 8) return null;
  try {
    const contents = inflateRawSync(compressed, { maxOutputLength: 10 * 1024 * 1024 });
    return contents.length === uncompressedSize ? contents : null;
  } catch {
    return null;
  }
}

function validDocx(buffer: Buffer) {
  if (buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) return false;
  const minOffset = Math.max(0, buffer.length - 65557);
  let endOffset = -1;
  for (let offset = buffer.length - 22; offset >= minOffset; offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0 || endOffset + 22 + buffer.readUInt16LE(endOffset + 20) !== buffer.length) return false;
  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const centralDisk = buffer.readUInt16LE(endOffset + 6);
  const entries = buffer.readUInt16LE(endOffset + 10);
  const centralSize = buffer.readUInt32LE(endOffset + 12);
  const centralOffset = buffer.readUInt32LE(endOffset + 16);
  if (diskNumber || centralDisk || entries < 2 || entries > 4096 || centralOffset + centralSize > endOffset) return false;

  const files = new Map<string, Buffer>();
  let offset = centralOffset;
  let totalUncompressed = 0;
  for (let entry = 0; entry < entries; entry++) {
    if (offset + 46 > endOffset || buffer.readUInt32LE(offset) !== 0x02014b50) return false;
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const filenameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const recordEnd = offset + 46 + filenameLength + extraLength + commentLength;
    if (recordEnd > endOffset || flags & 1 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) return false;
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > 30 * 1024 * 1024) return false;
    const name = buffer.toString("utf8", offset + 46, offset + 46 + filenameLength);
    if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) return false;

    if (name === "[Content_Types].xml" || name === "_rels/.rels" || name === "word/document.xml") {
      if (files.has(name) || localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) return false;
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      const localName = buffer.toString("utf8", localOffset + 30, localOffset + 30 + localNameLength);
      if (localName !== name) return false;
      const contents = readDocxEntry(buffer, name, compressedSize, uncompressedSize, method, dataOffset);
      if (!contents) return false;
      files.set(name, contents);
    }
    offset = recordEnd;
  }
  const contentTypes = files.get("[Content_Types].xml")?.toString("utf8");
  const relationships = files.get("_rels/.rels")?.toString("utf8");
  const document = files.get("word/document.xml")?.toString("utf8");
  return Boolean(contentTypes?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml") &&
    relationships?.includes("http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument") &&
    /Target=["']word\/document\.xml["']/.test(relationships) &&
    document && /<(?:[A-Za-z0-9_]+:)?document\b/.test(document));
}

export function detectMenuFile(buffer: Buffer): { mime: string; extension: string; kind: "image" | "pdf" | "docx" } | null {
  const image = detectImage(buffer);
  if (image) return { ...image, kind: "image" };
  if (validPdf(buffer)) return { mime: "application/pdf", extension: "pdf", kind: "pdf" };
  if (validDocx(buffer)) {
    return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx", kind: "docx" };
  }
  return null;
}

async function eligibilityByRestaurant(
  restaurantId: string,
  actor?: AuthRequest["admin"],
  allowedRoles: Array<"OWNER" | "MANAGER" | "EDITOR"> = ["OWNER", "MANAGER", "EDITOR"],
) {
  try {
    const headers: Record<string, string> = { "x-internal-token": internalTokenValue };
    if (actor) {
      headers["x-user-id"] = actor.id;
      headers["x-user-role"] = actor.role;
      headers["x-allowed-roles"] = allowedRoles.join(",");
    }
    const response = await fetch(`${restaurantServiceUrlValue}/internal/restaurants/${encodeURIComponent(restaurantId)}/menu-eligibility`, {
      headers, signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      if (response.status === 403) throw new HttpError(403, "FORBIDDEN", "You do not have permission to access this restaurant");
      if (response.status === 404) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
      throw new HttpError(503, "ELIGIBILITY_UNAVAILABLE", "Restaurant eligibility could not be verified");
    }
    return await response.json() as MenuEligibility;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "ELIGIBILITY_UNAVAILABLE", "Restaurant eligibility could not be verified");
  }
}

async function eligibilityBySlug(slug: string) {
  try {
    const response = await fetch(`${restaurantServiceUrlValue}/internal/restaurants/by-slug/${encodeURIComponent(slug)}/menu-eligibility`, {
      headers: { "x-internal-token": internalTokenValue }, signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new HttpError(503, "ELIGIBILITY_UNAVAILABLE", "Restaurant eligibility could not be verified");
    return await response.json() as MenuEligibility;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "ELIGIBILITY_UNAVAILABLE", "Restaurant eligibility could not be verified");
  }
}

async function restaurantIdsForActor(actor: AuthRequest["admin"]) {
  if (!actor) throw new HttpError(401, "UNAUTHENTICATED", "A bearer token is required");
  if (actor.role === "SUPER_ADMIN") return null;

  try {
    const response = await fetch(`${restaurantServiceUrlValue}/internal/users/${encodeURIComponent(actor.id)}/restaurants`, {
      headers: {
        "x-internal-token": internalTokenValue,
        "x-user-id": actor.id,
        "x-user-role": actor.role,
      },
      signal: AbortSignal.timeout(3000),
    });
    if (response.status === 403) throw new HttpError(403, "FORBIDDEN", "Restaurant workspace membership is required");
    if (!response.ok) throw new HttpError(503, "RESTAURANT_SERVICE_UNAVAILABLE", "Restaurant access could not be verified");
    const scope = z.object({ restaurantIds: z.array(z.string().uuid()) }).safeParse(await response.json());
    if (!scope.success) throw new HttpError(503, "RESTAURANT_SERVICE_UNAVAILABLE", "Restaurant access could not be verified");
    return scope.data.restaurantIds;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "RESTAURANT_SERVICE_UNAVAILABLE", "Restaurant access could not be verified");
  }
}

function enforceEligible(eligibility: MenuEligibility) {
  if (eligibility.reason === "RESTAURANT_NOT_FOUND") throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
  if (!eligibility.eligible) throw new HttpError(403, "SUBSCRIPTION_INACTIVE", "The restaurant is not eligible for menu access");
}

async function assertRestaurantAccess(req: AuthRequest, restaurantId: string, roles: Array<"OWNER" | "MANAGER" | "EDITOR"> = ["OWNER", "MANAGER", "EDITOR"]) {
  const eligibility = await eligibilityByRestaurant(restaurantId, req.admin, roles);
  enforceEligible(eligibility);
  return eligibility;
}

async function deleteRestaurantMenu(
  restaurantId: string,
  actor: AuthRequest["admin"],
  roles: Array<"OWNER" | "MANAGER" | "EDITOR"> = ["OWNER", "MANAGER"],
  missingIsNoop = false,
) {
  const eligibility = await eligibilityByRestaurant(restaurantId, actor, roles);
  if (eligibility.reason === "RESTAURANT_NOT_FOUND") throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");

  const files: Array<{ key: string; bytes: Buffer }> = [];
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${restaurantId}, 0))::text AS lock_acquired`;
      const menu = await tx.menu.findUnique({ where: { restaurantId }, include: { versions: true } });
      if (!menu) {
        if (missingIsNoop) return { deleted: false, versionsDeleted: 0, filesDeleted: 0 };
        throw new HttpError(404, "MENU_NOT_FOUND", "No menu is stored for this restaurant");
      }

      for (const version of menu.versions) {
        try {
          files.push({ key: version.objectKey, bytes: await storage.read(version.objectKey) });
        } catch (error) {
          if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
        }
      }
      await Promise.all(files.map(({ key }) => storage.delete(key)));
      await tx.menu.delete({ where: { id: menu.id } });
      await tx.menuActivityLog.create({
        data: { actorAdminId: actor!.id, restaurantId, action: "menu.deleted" },
      });
      return { deleted: true, versionsDeleted: menu.versions.length, filesDeleted: files.length };
    });
  } catch (error) {
    const restoreErrors: unknown[] = [];
    for (const file of files) {
      try {
        await storage.put(file.key, file.bytes);
      } catch (restoreError) {
        restoreErrors.push(restoreError);
      }
    }
    if (restoreErrors.length) {
      console.error(JSON.stringify({
        level: "error",
        service: "menu",
        message: "Failed to restore menu files after a failed deletion",
        files: files.map(({ key }) => key),
        errors: restoreErrors.map((restoreError) => restoreError instanceof Error ? restoreError.message : String(restoreError)),
      }));
      throw new HttpError(500, "MENU_DELETE_RECOVERY_FAILED", "Menu deletion failed and file recovery needs attention");
    }
    throw error;
  }
}

function serializeVersion(version: { id: string; versionNumber: number; objectKey: string; originalFilename: string; contentType: string; sizeBytes: bigint; checksum: string | null; createdAt: Date }) {
  return { id: version.id, versionNumber: version.versionNumber, objectKey: version.objectKey, originalFilename: version.originalFilename, contentType: version.contentType, sizeBytes: Number(version.sizeBytes), checksum: version.checksum, createdAt: version.createdAt, imageUrl: storage.publicUrl(version.objectKey) };
}

app.get("/health", (_req, res) => res.json({ status: "ok", service: "menu" }));

app.get("/api/menus/summary", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const restaurantIds = await restaurantIdsForActor(req.admin);
    const menuWhere = restaurantIds === null ? {} : { restaurantId: { in: restaurantIds } };
    const versionWhere = restaurantIds === null ? {} : { menu: { is: { restaurantId: { in: restaurantIds } } } };
    const [totalMenus, totalVersions] = await Promise.all([
      prisma.menu.count({ where: menuWhere }),
      prisma.menuVersion.count({ where: versionWhere }),
    ]);
    res.json({ totalMenus, totalVersions, restaurantsWithMenus: totalMenus });
  } catch (error) { next(error); }
});

app.get("/api/menus/activity", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const restaurantIds = await restaurantIdsForActor(req.admin);
    const items = await prisma.menuActivityLog.findMany({
      where: restaurantIds === null ? {} : { restaurantId: { in: restaurantIds } },
      take: 20,
      orderBy: { createdAt: "desc" },
    });
    res.json({ items });
  } catch (error) { next(error); }
});

app.get("/uploads/restaurants/:restaurantId/:filename", async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const filename = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg|webp|pdf|docx)$/i).parse(req.params.filename);
    const eligibility = await assertRestaurantAccess(req, restaurantId);
    enforceEligible(eligibility);
    const objectKey = `restaurants/${restaurantId}/${filename}`;
    const version = await prisma.menuVersion.findFirst({
      where: { objectKey, menu: { is: { restaurantId } } },
      select: { contentType: true, originalFilename: true },
    });
    if (!version) throw new HttpError(404, "MENU_IMAGE_NOT_FOUND", "Menu image was not found");
    const bytes = await storage.read(objectKey).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        throw new HttpError(404, "MENU_IMAGE_NOT_FOUND", "Menu image was not found");
      }
      throw error;
    });
    const encodedFilename = encodeURIComponent(version.originalFilename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    res.set({
      "Content-Type": version.contentType,
      "Content-Disposition": `${req.query.download === "true" ? "attachment" : "inline"}; filename*=UTF-8''${encodedFilename}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.send(bytes);
  } catch (error) { next(error); }
});

app.post("/api/restaurants/:restaurantId/menu/versions", authenticate, limitConcurrentUploads, upload.single("menu"), async (req: AuthRequest, res, next) => {
  let storedKey: string | null = null;
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const eligibility = await assertRestaurantAccess(req, restaurantId);
    enforceEligible(eligibility);
    if (!req.file) throw new HttpError(400, "MENU_FILE_REQUIRED", "A menu file is required");
    const menuFile = detectMenuFile(req.file.buffer);
    if (!menuFile) throw new HttpError(415, "UNSUPPORTED_MENU_FILE", "Only valid JPEG, PNG, WebP, PDF, and DOCX files are allowed");
    const key = `restaurants/${restaurantId}/${crypto.randomUUID()}.${menuFile.extension}`;
    const stored = await storage.put(key, req.file.buffer);
    storedKey = stored.key;
    const checksum = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

    const version = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${restaurantId}, 0))::text AS lock_acquired`;
      const menu = await tx.menu.upsert({
        where: { restaurantId },
        update: { updatedAt: new Date() },
        create: { restaurantId },
      });
      const latest = await tx.menuVersion.aggregate({ where: { menuId: menu.id }, _max: { versionNumber: true } });
      const created = await tx.menuVersion.create({
        data: {
          menuId: menu.id,
          versionNumber: (latest._max.versionNumber ?? 0) + 1,
          objectKey: stored.key,
          originalFilename: req.file!.originalname.slice(0, 255),
          contentType: menuFile.mime,
          sizeBytes: BigInt(stored.sizeBytes),
          checksum,
          uploadedByAdminId: req.admin!.id,
        },
      });
      await tx.menuActivityLog.create({
        data: { actorAdminId: req.admin!.id, restaurantId, action: "menu.version.uploaded", versionNumber: created.versionNumber },
      });
      return created;
    });
    res.status(201).json(serializeVersion(version));
  } catch (error) {
    if (storedKey) {
      await storage.delete(storedKey).catch((cleanupError: unknown) => {
        console.error(JSON.stringify({ level: "error", service: "menu", requestId: res.locals.requestId, message: "Failed to clean up an uncommitted menu object", objectKey: storedKey, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) }));
      });
    }
    next(error);
  }
});

app.post("/api/restaurants/:restaurantId/menu/versions/:versionId/restore", authenticate, async (req: AuthRequest, res, next) => {
  let destinationKey: string | null = null;
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const versionId = z.string().uuid().parse(req.params.versionId);
    enforceEligible(await assertRestaurantAccess(req as AuthRequest, restaurantId));
    const menu = await prisma.menu.findUnique({ where: { restaurantId } });
    const source = menu ? await prisma.menuVersion.findFirst({ where: { id: versionId, menuId: menu.id } }) : null;
    if (!source) throw new HttpError(404, "MENU_VERSION_NOT_FOUND", "Menu version was not found");
    const extension = source.objectKey.split(".").pop();
    if (!extension || !["png", "jpg", "webp", "pdf", "docx"].includes(extension)) throw new HttpError(415, "UNSUPPORTED_MENU_FILE", "This menu version cannot be restored");
    destinationKey = `restaurants/${restaurantId}/${crypto.randomUUID()}.${extension}`;
    const copied = await storage.copy(source.objectKey, destinationKey);
    const restored = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${restaurantId}, 0))::text AS lock_acquired`;
      const latest = await tx.menuVersion.aggregate({ where: { menuId: menu!.id }, _max: { versionNumber: true } });
      const created = await tx.menuVersion.create({
        data: {
          menuId: menu!.id,
          versionNumber: (latest._max.versionNumber ?? 0) + 1,
          objectKey: copied.key,
          originalFilename: source.originalFilename,
          contentType: source.contentType,
          sizeBytes: BigInt(copied.sizeBytes),
          checksum: source.checksum,
          uploadedByAdminId: req.admin!.id,
        },
      });
      await tx.menuActivityLog.create({
        data: { actorAdminId: req.admin!.id, restaurantId, action: "menu.version.restored", versionNumber: created.versionNumber },
      });
      return created;
    });
    res.status(201).json(serializeVersion(restored));
  } catch (error) {
    if (destinationKey) {
      await storage.delete(destinationKey).catch((cleanupError: unknown) => {
        console.error(JSON.stringify({ level: "error", service: "menu", requestId: res.locals.requestId, message: "Failed to clean up a restored menu object", objectKey: destinationKey, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) }));
      });
    }
    next(error);
  }
});

app.delete("/api/restaurants/:restaurantId/menu", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    res.json(await deleteRestaurantMenu(restaurantId, req.admin));
  } catch (error) { next(error); }
});

app.delete("/internal/restaurants/:restaurantId/menu", requireInternal, async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const userId = z.string().uuid().parse(req.header("x-user-id"));
    const role = z.enum(["SUPER_ADMIN", "OWNER", "TEAM_MEMBER"]).parse(req.header("x-user-role"));
    res.json(await deleteRestaurantMenu(restaurantId, { id: userId, email: "", role }, ["OWNER", "MANAGER"], true));
  } catch (error) { next(error); }
});

app.get("/api/restaurants/:restaurantId/menu", authenticate, async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    enforceEligible(await assertRestaurantAccess(req as AuthRequest, restaurantId));
    const menu = await prisma.menu.findUnique({ where: { restaurantId } });
    if (!menu) throw new HttpError(404, "MENU_NOT_FOUND", "No menu has been uploaded");
    const version = await prisma.menuVersion.findFirst({ where: { menuId: menu.id }, orderBy: { versionNumber: "desc" } });
    if (!version) throw new HttpError(404, "MENU_NOT_FOUND", "No menu has been uploaded");
    res.json(serializeVersion(version));
  } catch (error) { next(error); }
});

app.get("/api/restaurants/:restaurantId/menu/versions", authenticate, async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    enforceEligible(await assertRestaurantAccess(req as AuthRequest, restaurantId));
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).parse(req.query);
    const menu = await prisma.menu.findUnique({ where: { restaurantId } });
    if (!menu) return res.json({ items: [], page: query.page, limit: query.limit, total: 0 });
    const [items, total] = await Promise.all([
      prisma.menuVersion.findMany({ where: { menuId: menu.id }, skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { versionNumber: "desc" } }),
      prisma.menuVersion.count({ where: { menuId: menu.id } }),
    ]);
    res.json({ items: items.map(serializeVersion), page: query.page, limit: query.limit, total });
  } catch (error) { next(error); }
});

app.get("/api/restaurants/:restaurantId/menu/versions/:versionId", authenticate, async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const versionId = z.string().uuid().parse(req.params.versionId);
    enforceEligible(await assertRestaurantAccess(req as AuthRequest, restaurantId));
    const menu = await prisma.menu.findUnique({ where: { restaurantId } });
    const version = menu ? await prisma.menuVersion.findFirst({ where: { id: versionId, menuId: menu.id } }) : null;
    if (!version) throw new HttpError(404, "MENU_VERSION_NOT_FOUND", "Menu version was not found");
    res.json(serializeVersion(version));
  } catch (error) { next(error); }
});

app.get("/api/public/menus/:slug", async (req, res, next) => {
  try {
    const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(req.params.slug);
    const eligibility = await eligibilityBySlug(slug);
    if (eligibility.reason === "RESTAURANT_NOT_FOUND") throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
    if (!eligibility.eligible) throw new HttpError(403, "DISPLAY_UNAVAILABLE", "This menu display is unavailable");
    if (!eligibility.restaurantId) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
    const menu = await prisma.menu.findUnique({ where: { restaurantId: eligibility.restaurantId } });
    const version = menu ? await prisma.menuVersion.findFirst({ where: { menuId: menu.id }, orderBy: { versionNumber: "desc" } }) : null;
    if (!version) throw new HttpError(404, "MENU_NOT_FOUND", "No menu is currently published");
    res.set("Cache-Control", "no-store");
    res.json({
      restaurant: { id: eligibility.restaurantId, name: eligibility.name, slug: eligibility.slug },
      currentVersion: serializeVersion(version),
      pollingIntervalMs: 5000,
    });
  } catch (error) { next(error); }
});

app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "Route was not found")));
app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: { code: "UPLOAD_TOO_LARGE", message: `Menu file exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MiB upload limit`, requestId: res.locals.requestId } });
    if (error.code === "LIMIT_UNEXPECTED_FILE") return res.status(400).json({ error: { code: "INVALID_UPLOAD", message: "Upload one file using the menu field", requestId: res.locals.requestId } });
    return res.status(400).json({ error: { code: "INVALID_UPLOAD", message: "The menu upload request is invalid", requestId: res.locals.requestId } });
  }
  errorHandler(error, req, res, next);
});

const port = Number(process.env.MENU_PORT ?? 3003);
export const server = process.env.NODE_ENV === "test" ? null : app.listen(port, () => console.log(`Menu service listening on ${port}`));
