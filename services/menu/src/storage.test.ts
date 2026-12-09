import { describe, expect, it, vi } from "vitest";
import { S3ServiceException, type S3Client } from "@aws-sdk/client-s3";
import { S3MenuStorage } from "./storage";

describe("S3MenuStorage", () => {
  it("writes objects and keeps image URLs on the application route", async () => {
    const send = vi.fn().mockResolvedValue({});
    const storage = new S3MenuStorage("private-menu-bucket", "us-east-1", "/uploads", { send } as unknown as S3Client);
    const bytes = Buffer.from("menu");

    await expect(storage.put("restaurants/r/menu.png", bytes)).resolves.toEqual({
      key: "restaurants/r/menu.png",
      sizeBytes: bytes.length,
      publicUrl: "/uploads/restaurants/r/menu.png",
    });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: "private-menu-bucket",
      Key: "restaurants/r/menu.png",
      Body: bytes,
    });
  });

  it("copies, reads and deletes objects", async () => {
    const body = Buffer.from("copied menu");
    const send = vi.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ ContentLength: body.length })
      .mockResolvedValueOnce({ Body: { transformToByteArray: async () => body } })
      .mockResolvedValueOnce({});
    const storage = new S3MenuStorage("private-menu-bucket", "us-east-1", "/uploads", { send } as unknown as S3Client);

    await expect(storage.copy("restaurants/r/source file.png", "restaurants/r/destination.png")).resolves.toMatchObject({
      key: "restaurants/r/destination.png",
      sizeBytes: body.length,
    });
    await expect(storage.read("restaurants/r/destination.png")).resolves.toEqual(body);
    await expect(storage.delete("restaurants/r/destination.png")).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls[0][0].input.CopySource).toBe("private-menu-bucket/restaurants/r/source%20file.png");
  });

  it("maps missing S3 reads to the existing ENOENT contract", async () => {
    const send = vi.fn().mockRejectedValue(new S3ServiceException({ name: "NoSuchKey", $fault: "client", $metadata: { httpStatusCode: 404 } }));
    const storage = new S3MenuStorage("private-menu-bucket", "us-east-1", "/uploads", { send } as unknown as S3Client);

    await expect(storage.read("restaurants/r/missing.png")).rejects.toMatchObject({ code: "ENOENT" });
  });
});
