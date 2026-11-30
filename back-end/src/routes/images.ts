import express from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.ts";

// Images live in Postgres so uploads work on serverless hosting without a
// separate storage account. The admin UI downsizes them before upload.
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const SIGNATURES: Array<[string, (b: Buffer) => boolean]> = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP"],
  ["image/gif", (b) => b.toString("ascii", 0, 4) === "GIF8"],
];

/** Returns the real image type from the file's bytes, or null. */
export function sniffImage(bytes: Buffer): string | null {
  return SIGNATURES.find(([, test]) => test(bytes))?.[0] ?? null;
}

type Db = Pick<PrismaClient, "image">;

export function createImageUploadRouter(db: Db, requireAdmin: RequestHandler) {
  const router = express.Router();
  router.post(
    "/",
    requireAdmin,
    express.json({ limit: "4.5mb" }),
    async (req, res) => {
      const parsed = z
        .object({ dataUrl: z.string().regex(/^data:image\/[a-z+]+;base64,/) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, message: "Зургийн файл буруу байна." });
        return;
      }
      const bytes = Buffer.from(parsed.data.dataUrl.split(",", 2)[1], "base64");
      const mime = sniffImage(bytes);
      if (!mime) {
        res.status(400).json({ success: false, message: "Зөвхөн JPG, PNG, WEBP, GIF зураг оруулна." });
        return;
      }
      if (bytes.length > MAX_IMAGE_BYTES) {
        res.status(413).json({ success: false, message: "Зураг 3MB-аас бага байх ёстой." });
        return;
      }
      try {
        const image = await db.image.create({
          data: { mime, size: bytes.length, data: new Uint8Array(bytes) },
          select: { id: true },
        });
        res.status(201).json({ success: true, data: { url: "/api/images/" + image.id } });
      } catch {
        res.status(500).json({ success: false, message: "Зураг хадгалахад алдаа гарлаа." });
      }
    },
  );
  return router;
}

export function createImageServeRouter(db: Db) {
  const router = express.Router();
  router.get("/:id", async (req, res) => {
    try {
      const image = await db.image.findUnique({
        where: { id: String(req.params.id) },
        select: { mime: true, data: true },
      });
      if (!image) {
        res.status(404).end();
        return;
      }
      // Uploaded images are never edited in place (a new upload gets a new id).
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("Content-Type", image.mime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(Buffer.from(image.data));
    } catch {
      res.status(500).end();
    }
  });
  return router;
}
