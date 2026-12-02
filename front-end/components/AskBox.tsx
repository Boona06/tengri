"use client";
import { useState, type FormEvent } from "react";

/** Visitors ask what they want answered; admins see it under "Хэрэглэгчийн дуу хоолой". */
export default function AskBox({ apiUrl }: { apiUrl: string }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state === "busy") return;
    setState("busy");
    setError("");
    try {
      const r = await fetch(apiUrl + "/api/journey/voice/questions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Илгээж чадсангүй.");
      setText("");
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Илгээж чадсангүй.");
      setState("idle");
    }
  }

  return (
    <section className="atlas-ask" aria-labelledby="ask-title">
      <div>
        <span className="atlas-ask-kicker">ТАНЫ АСУУЛТ</span>
        <h2 id="ask-title">Сонирхож буй зүйлээ асуумаар байна уу?</h2>
        <p>
          Энд байхгүй асуулт байвал бидэнд бичээрэй. Хамгийн их асуусан
          сэдвүүдээр шинэ карт гаргана.
        </p>
      </div>
      {state === "sent" ? (
        <div className="atlas-ask-done" role="status">
          <strong>Асуулт тань ирлээ ✦</strong>
          <p>Удахгүй шинэ карт болж нэмэгдэж магадгүй.</p>
          <button type="button" onClick={() => setState("idle")}>
            Өөр асуулт бичих
          </button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label htmlFor="ask-text" className="sr-only">
            Таны асуулт
          </label>
          <textarea
            id="ask-text"
            required
            minLength={5}
            maxLength={500}
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Жишээ: Энэ жил гадаадад сурах боломж бий юу?"
          />
          <div className="atlas-ask-row">
            <small>{text.length}/500 · Нэр, утас шаардахгүй</small>
            <button type="submit" disabled={state === "busy" || text.trim().length < 5}>
              {state === "busy" ? "Илгээж байна…" : "Асуултаа илгээх"}
            </button>
          </div>
          {error && (
            <p role="alert" className="atlas-ask-error">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
