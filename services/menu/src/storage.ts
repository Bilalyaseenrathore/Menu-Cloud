import { copyFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";

export interface StoredObject {
  key: string;
  sizeBytes: number;
  publicUrl: string;
}

export interface MenuStorage {
  put(key: string, bytes: Buffer): Promise<StoredObject>;
  copy(sourceKey: string, destinationKey: string): Promise<StoredObject>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

function isMissingS3Object(error: unknown): boolean {
  return error instanceof S3ServiceException &&
    (error.name === "NoSuchKey" || error.name === "NotFound" || error.$metadata.httpStatusCode === 404);
}

function missingObjectError(key: string): NodeJS.ErrnoException {
  const error = new Error(`Stored menu object was not found: ${key}`) as NodeJS.ErrnoException;
  error.code = "ENOENT";
  return error;
}

export class LocalMenuStorage implements MenuStorage {
  constructor(private directory: string, private publicBaseUrl = "/uploads") {}

  async put(key: string, bytes: Buffer): Promise<StoredObject> {
    const target = this.resolveKey(key);
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await writeFile(temporary, bytes, { flag: "wx" });
      await rename(temporary, target);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    return { key, sizeBytes: bytes.length, publicUrl: this.publicUrl(key) };
  }

  async copy(sourceKey: string, destinationKey: string): Promise<StoredObject> {
    const source = this.resolveKey(sourceKey);
    const destination = this.resolveKey(destinationKey);
    await mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.${crypto.randomUUID()}.tmp`;
    try {
      await copyFile(source, temporary);
      await rename(temporary, destination);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    const metadata = await stat(destination);
    return { key: destinationKey, sizeBytes: metadata.size, publicUrl: this.publicUrl(destinationKey) };
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolveKey(key));
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolveKey(key));
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
  }

  publicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }

  private resolveKey(key: string): string {
    const root = path.resolve(this.directory);
    const target = path.resolve(root, key);
    if (!target.startsWith(`${root}${path.sep}`)) throw new Error("Invalid storage key");
    return target;
  }
}

export class S3MenuStorage implements MenuStorage {
  private readonly publicBaseUrl: string;

  constructor(
    private readonly bucket: string,
    region: string,
    publicBaseUrl = "/uploads",
    private readonly client = new S3Client({ region }),
  ) {
    this.publicBaseUrl = publicBaseUrl.replace(/\/$/, "");
  }

  async put(key: string, bytes: Buffer): Promise<StoredObject> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes }));
    return { key, sizeBytes: bytes.length, publicUrl: this.publicUrl(key) };
  }

  async copy(sourceKey: string, destinationKey: string): Promise<StoredObject> {
    try {
      await this.client.send(new CopyObjectCommand({
        Bucket: this.bucket,
        Key: destinationKey,
        CopySource: `${this.bucket}/${sourceKey.split("/").map(encodeURIComponent).join("/")}`,
      }));
      const metadata = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: destinationKey }));
      const sizeBytes = Number(metadata.ContentLength ?? 0);
      return { key: destinationKey, sizeBytes, publicUrl: this.publicUrl(destinationKey) };
    } catch (error) {
      if (isMissingS3Object(error)) throw missingObjectError(sourceKey);
      throw error;
    }
  }

  async read(key: string): Promise<Buffer> {
    try {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!response.Body) throw new Error(`S3 returned an empty body for menu object: ${key}`);
      return Buffer.from(await response.Body.transformToByteArray());
    } catch (error) {
      if (isMissingS3Object(error)) throw missingObjectError(key);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      if (isMissingS3Object(error)) return;
      throw error;
    }
  }

  publicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }
}
