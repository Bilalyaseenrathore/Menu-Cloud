import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { deflateRawSync, deflateSync } from "node:zlib";
import { app, detectImage, detectMenuFile, isConfiguredSecret } from "./server";

function validPng() {
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    let crc = value;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc >>> 0;
  });
  const chunk = (type: string, data: Buffer) => {
    const name = Buffer.from(type);
    const contents = Buffer.concat([name, data]);
    let crc = 0xffffffff;
    for (const byte of contents) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
    const header = Buffer.alloc(4);
    header.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([header, contents, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function validWebp(includeImage = true) {
  const chunk = (type: string, data: Buffer) => {
    const header = Buffer.alloc(8);
    header.write(type, 0, "ascii");
    header.writeUInt32LE(data.length, 4);
    return Buffer.concat([header, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  };
  const extendedHeader = Buffer.from([0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const profile = Buffer.from([0]);
  const image = Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0]);
  const chunks = [
    chunk("VP8X", extendedHeader),
    chunk("ICCP", profile),
    ...(includeImage ? [chunk("VP8 ", image)] : []),
  ];
  const webp = Buffer.concat([Buffer.from("WEBP"), ...chunks]);
  const riffHeader = Buffer.alloc(8);
  riffHeader.write("RIFF", 0, "ascii");
  riffHeader.writeUInt32LE(webp.length, 4);
  return Buffer.concat([riffHeader, webp]);
}

function validDocx() {
  const entries = [
    ["[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Menu sample</w:t></w:r></w:p></w:body></w:document>'],
  ] as const;
  const crc32 = (buffer: Buffer) => {
    let crc = 0xffffffff;
    for (const byte of buffer) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const localRecords: Buffer[] = [];
  const centralRecords: Buffer[] = [];
  let localOffset = 0;
  for (const [filename, value] of entries) {
    const name = Buffer.from(filename);
    const contents = Buffer.from(value);
    const compressed = deflateRawSync(contents);
    const checksum = crc32(contents);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(contents.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localRecords.push(localHeader, name, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(contents.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(localOffset, 42);
    centralRecords.push(centralHeader, name);
    localOffset += localHeader.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralRecords);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, endRecord]);
}

function validPdf() {
  const header = Buffer.from("%PDF-1.7\n");
  const object = Buffer.from("1 0 obj\n<< /Type /Catalog >>\nendobj\n");
  const xrefOffset = header.length + object.length;
  const xref = Buffer.from(
    `xref\n0 2\n0000000000 65535 f \n${String(header.length).padStart(10, "0")} 00000 n \n` +
    `trailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  return Buffer.concat([header, object, xref]);
}

describe("menu service", () => {
  it("rejects placeholder service secrets", () => {
    expect(isConfiguredSecret("REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS")).toBe(false);
    expect(isConfiguredSecret("x".repeat(32))).toBe(true);
  });

  it("returns JSON for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects unauthenticated upload", async () => {
    const response = await request(app)
      .post("/api/restaurants/00000000-0000-4000-8000-000000000000/menu/versions")
      .attach("menu", Buffer.from("fake"), { filename: "menu.png", contentType: "image/png" });
    expect(response.status).toBe(401);
  });

  it("rejects unknown public slug input", async () => {
    const response = await request(app).get("/api/public/menus/this-slug-does-not-exist");
    expect(response.status).toBe(404);
  });

  it("rejects unauthenticated menu history", async () => {
    const response = await request(app).get("/api/restaurants/00000000-0000-4000-8000-000000000000/menu/versions");
    expect(response.status).toBe(401);
  });

  it("limits menu summaries and activity to the caller's restaurant memberships", async () => {
    const userId = randomUUID();
    const token = jwt.sign({ type: "admin", email: "owner@menucloud.local", role: "OWNER" }, process.env.JWT_SECRET!, {
      subject: userId,
      expiresIn: "1m",
    });
    const fetchMock = vi.fn()
      .mockImplementation(async () => new Response(JSON.stringify({ restaurantIds: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const summary = await request(app).get("/api/menus/summary").set("Authorization", `Bearer ${token}`);
      expect(summary.status).toBe(200);
      expect(summary.body).toEqual({ totalMenus: 0, totalVersions: 0, restaurantsWithMenus: 0 });

      const activity = await request(app).get("/api/menus/activity").set("Authorization", `Bearer ${token}`);
      expect(activity.status).toBe(200);
      expect(activity.body).toEqual({ items: [] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
        "x-user-id": userId,
        "x-user-role": "OWNER",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects unauthenticated internal menu cleanup", async () => {
    const response = await request(app).delete("/internal/restaurants/00000000-0000-4000-8000-000000000000/menu");
    expect(response.status).toBe(403);
  });

  it("accepts a structurally valid PNG and rejects a forged signature", () => {
    expect(detectImage(validPng())).toEqual({ mime: "image/png", extension: "png" });
    const forged = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(40)]);
    expect(detectImage(forged)).toBeNull();
  });

  it("accepts valid extended WebP files with metadata and rejects incomplete or malformed files", () => {
    expect(detectImage(validWebp())).toEqual({ mime: "image/webp", extension: "webp" });

    const invalidFlags = validWebp();
    invalidFlags[20] |= 0x01;
    expect(detectImage(invalidFlags)).toBeNull();
    expect(detectImage(validWebp(false))).toBeNull();
  });

  it("accepts valid PDF and DOCX documents and rejects malformed files", () => {
    const pdf = validPdf();
    const docx = validDocx();
    expect(detectMenuFile(pdf)).toEqual({ mime: "application/pdf", extension: "pdf", kind: "pdf" });
    expect(detectMenuFile(docx)).toEqual({
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
      kind: "docx",
    });
    expect(detectMenuFile(Buffer.from("%PDF-1.7 not actually a PDF\n%%EOF\n"))).toBeNull();
    expect(detectMenuFile(Buffer.from("not a document"))).toBeNull();
  });
});
