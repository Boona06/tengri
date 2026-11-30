import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import express from "express";
import {
  createImageServeRouter,
  createImageUploadRouter,
  sniffImage,
} from "../src/routes/images.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("sniffImage trusts bytes, not the declared type", () => {
  assert.equal(sniffImage(PNG), "image/png");
  assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniffImage(Buffer.from("<svg onload=alert(1)>")), null);
});

test("admins upload an image and anyone can read it back with long caching", async (t) => {
  const store = new Map<string, { mime: string; data: Uint8Array }>();
  let admin = true;
  const db = {
    image: {
      async create({ data }: { data: { mime: string; data: Uint8Array } }) {
        const id = "img" + store.size;
        store.set(id, data);
        return { id };
      },
      async findUnique({ where }: { where: { id: string } }) {
        return store.get(where.id) ?? null;
      },
    },
  } as never;
  const app = express();
  app.use(
    "/api/admin/uploads",
    createImageUploadRouter(db, (_q, s, n) =>
      admin ? n() : void s.status(401).json({ success: false }),
    ),
  );
  app.use("/api/images", createImageServeRouter(db));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  const upload = (dataUrl: string) =>
    fetch(base + "/api/admin/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl }),
    });

  const ok = await upload("data:image/png;base64," + PNG.toString("base64"));
  assert.equal(ok.status, 201);
  const { data } = await ok.json();
  assert.match(data.url, /^\/api\/images\/img0$/);

  const read = await fetch(base + data.url);
  assert.equal(read.headers.get("content-type"), "image/png");
  assert.match(read.headers.get("cache-control") ?? "", /immutable/);
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), PNG);

  const fake = await upload(
    "data:image/png;base64," + Buffer.from("<svg/>").toString("base64"),
  );
  assert.equal(fake.status, 400);

  assert.equal((await fetch(base + "/api/images/missing")).status, 404);

  admin = false;
  assert.equal(
    (await upload("data:image/png;base64," + PNG.toString("base64"))).status,
    401,
  );
});
