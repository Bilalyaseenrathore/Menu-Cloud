import { copyFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";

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
