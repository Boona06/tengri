"use client";
import { useEffect, useState } from "react";

const LABELS: Array<[number, string]> = [
  [0, "Огт таараагүй"],
  [25, "Бага зэрэг"],
  [50, "Хагас таарсан"],
  [75, "Ихэнх нь таарсан"],
  [100, "Яг таарсан"],
];
function label(score: number) {
  return LABELS.reduce((best, [v, t]) =>
    Math.abs(v - score) < Math.abs(best[0] - score) ? [v, t] : best,
  )[1];
}

/** "How well did the reading match?" 0–100 % slider, saved per visitor and card. */
export default function MatchRating({
  apiUrl,
  contentId,
}: {
  apiUrl: string;
  contentId: string;
}) {
  const [score, setScore] = useState(50);
  const [saved, setSaved] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl + "/api/journey/voice/ratings", {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d) => {
        const mine = d?.data?.find(
          (x: { contentId: string; score: number }) => x.contentId === contentId,
        );
        if (mine) {
          setScore(mine.score);
          setSaved(mine.score);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [apiUrl, contentId]);

  async function send() {
    setState("busy");
    try {
      const r = await fetch(apiUrl + "/api/journey/voice/rating", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentId, score }),
      });
      if (!r.ok) throw new Error();
      setSaved(score);
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <section className="match-rating" aria-label="Хариулт хэр таарсан бэ?">
      <h3>Хариулт хэр таарсан бэ?</h3>
      <div className="match-value">
        <strong>{score}%</strong>
        <span>{label(score)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={score}
        aria-label="Таарсан хувь"
        aria-valuetext={score + "% — " + label(score)}
        onChange={(e) => setScore(Number(e.target.value))}
        style={{ ["--fill" as string]: score + "%" }}
      />
      <div className="match-scale" aria-hidden="true">
        <span>Таараагүй</span>
        <span>Яг таарсан</span>
      </div>
      {saved === score ? (
        <p className="match-done">Баярлалаа! Таны үнэлгээ хадгалагдлаа.</p>
      ) : (
        <button
          type="button"
          className="match-send"
          disabled={state === "busy"}
          onClick={() => void send()}
        >
          {state === "busy" ? "Илгээж байна…" : saved === null ? "Үнэлгээ илгээх" : "Шинэчлэх"}
        </button>
      )}
      {state === "error" && (
        <p role="alert" className="match-error">
          Илгээж чадсангүй. Дахин оролдоно уу.
        </p>
      )}
    </section>
  );
}
