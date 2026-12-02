import express from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../lib/prisma.ts";
import { visitor } from "./journey.ts";

/** Visitor-facing: send a question, rate how well a revealed answer matched. */
export function createVoiceRouter() {
  const r = express.Router();
  r.use((_q, s, n) => {
    s.setHeader("Cache-Control", "no-store");
    n();
  });
  // Free-text submissions: keep spam low without accounts.
  const questionLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Түр хүлээгээд дахин илгээнэ үү." },
  });
  r.post("/questions", questionLimit, async (q, s) => {
    const d = z
      .object({ text: z.string().trim().min(5).max(500) })
      .safeParse(q.body);
    if (!d.success) {
      s.status(400).json({
        success: false,
        message: "Асуултаа 5–500 тэмдэгтээр бичнэ үү.",
      });
      return;
    }
    const visitorId = await visitor(q, s);
    await prisma.visitorQuestion.create({
      data: { visitorId, text: d.data.text },
    });
    s.status(201).json({ success: true });
  });

  r.post("/rating", async (q, s) => {
    const d = z
      .object({
        contentId: z.string().min(1),
        score: z.number().int().min(0).max(100),
      })
      .safeParse(q.body);
    if (!d.success) {
      s.status(400).json({ success: false, message: "Үнэлгээ буруу байна." });
      return;
    }
    const visitorId = await visitor(q, s);
    // Only answers the visitor has actually revealed can be rated.
    const selection = await prisma.selection.findUnique({
      where: {
        visitorId_contentId: { visitorId, contentId: d.data.contentId },
      },
    });
    if (!selection?.unlocked) {
      s.status(404).json({ success: false, message: "Хариулт олдсонгүй." });
      return;
    }
    await prisma.matchRating.upsert({
      where: {
        visitorId_contentId: { visitorId, contentId: d.data.contentId },
      },
      create: {
        visitorId,
        contentId: d.data.contentId,
        answerId: selection.answerId,
        title: selection.title,
        score: d.data.score,
      },
      update: { score: d.data.score, answerId: selection.answerId },
    });
    s.json({ success: true });
  });

  r.get("/ratings", async (q, s) => {
    const visitorId = await visitor(q, s);
    const rows = await prisma.matchRating.findMany({
      where: { visitorId },
      select: { contentId: true, score: true },
    });
    s.json({ success: true, data: rows });
  });
  return r;
}

/** Admin: read visitor questions and match ratings. */
export function createAdminVoiceRouter(auth: RequestHandler) {
  const r = express.Router();
  r.use(auth);
  r.use((_q, s, n) => {
    s.setHeader("Cache-Control", "no-store");
    n();
  });
  r.get("/", async (_q, s) => {
    const [questions, recent, perCard, overall] = await Promise.all([
      prisma.visitorQuestion.findMany({
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.matchRating.findMany({
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: { id: true, title: true, score: true, updatedAt: true },
      }),
      prisma.matchRating.groupBy({
        by: ["contentId", "title"],
        _avg: { score: true },
        _count: true,
      }),
      prisma.matchRating.aggregate({ _avg: { score: true }, _count: true }),
    ]);
    s.json({
      success: true,
      data: {
        questions,
        ratings: {
          average: Math.round(overall._avg.score ?? 0),
          count: overall._count,
          recent,
          perCard: perCard
            .map((c) => ({
              contentId: c.contentId,
              title: c.title,
              average: Math.round(c._avg.score ?? 0),
              count: c._count,
            }))
            .sort((a, b) => b.count - a.count),
        },
      },
    });
  });
  r.patch("/questions/:id", async (q, s) => {
    const d = z
      .object({ status: z.enum(["NEW", "READ", "DONE"]) })
      .parse(q.body);
    await prisma.visitorQuestion.update({
      where: { id: String(q.params.id) },
      data: { status: d.status },
    });
    s.json({ success: true });
  });
  r.delete("/questions/:id", async (q, s) => {
    await prisma.visitorQuestion.deleteMany({
      where: { id: String(q.params.id) },
    });
    s.json({ success: true });
  });
  return r;
}
