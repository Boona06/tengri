"use client";

export type FlowContent = {
  id: string;
  type: "TOPIC" | "QUESTION";
  title: string;
  question: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  answers: Array<{
    id: string;
    text: string;
    position: number;
    nextContentId: string | null;
  }>;
};

const STATUS_LABEL: Record<FlowContent["status"], string> = {
  PUBLISHED: "Нийтэлсэн",
  DRAFT: "Ноорог",
  ARCHIVED: "Архив",
};

function snippet(text: string, length = 90) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? flat.slice(0, length) + "…" : flat;
}

type Props<T extends FlowContent> = {
  contents: T[];
  busy: boolean;
  onEdit: (content: T) => void;
  onLink: (answerId: string, nextContentId: string | null) => void;
  onCreateNext: (answerId: string, label: string) => void;
};

/**
 * ManyChat-style flow: every topic is a start node, each of its three answers
 * branches to the next question, and so on with no depth limit. Loops are
 * allowed and drawn as a jump back instead of recursing forever.
 */
export default function FlowBoard<T extends FlowContent>({
  contents,
  busy,
  onEdit,
  onLink,
  onCreateNext,
}: Props<T>) {
  const byId = new Map(contents.map((c) => [c.id, c]));
  const topics = contents.filter((c) => c.type === "TOPIC");
  const linked = new Set(
    contents.flatMap((c) => c.answers.map((a) => a.nextContentId)),
  );
  const orphans = contents.filter(
    (c) => c.type === "QUESTION" && !linked.has(c.id),
  );

  function renderNode(content: T, step: number, path: string[], seen: Set<string>) {
    seen.add(content.id);
    const trail = [...path, content.id];
    return (
      <div className="rounded-xl border border-[#b99a65]/30 bg-[#0d0b13] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#c5a46e]/15 px-3 py-1 text-[10px] text-[#e1c58e]">
            АЛХАМ {step}
          </span>
          <span className="rounded-full border border-[#9d825a]/35 px-3 py-1 text-[10px] text-[#c7a978]">
            {content.type === "TOPIC" ? "СЭДЭВ" : "АСУУЛТ"}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-[10px] ${
              content.status === "PUBLISHED"
                ? "bg-[#426c4b]/25 text-[#a6d1a6]"
                : "bg-[#806a3b]/25 text-[#d5b77c]"
            }`}
          >
            {STATUS_LABEL[content.status]}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(content)}
            className="ml-auto rounded-lg border border-[#b99a65]/45 px-3 py-1.5 text-xs text-[#dfc48e] hover:bg-[#b99a65]/10 disabled:opacity-50"
          >
            Засах
          </button>
        </div>
        <h4 className="mt-3 text-base text-[#ead8b6]">{content.title}</h4>
        {content.question && content.question !== content.title && (
          <p className="mt-1 text-xs leading-5 text-[#a99dad]">
            {snippet(content.question, 140)}
          </p>
        )}

        <ol className="mt-4 space-y-3 border-l border-dashed border-[#b99a65]/35 pl-4">
          {content.answers.map((answer) => {
            const next = answer.nextContentId
              ? byId.get(answer.nextContentId)
              : undefined;
            const label = `${content.title} → Хариулт ${answer.position}`;
            return (
              <li key={answer.id} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full bg-[#c5a46e]"
                />
                <div className="rounded-lg bg-[#15101b] p-3">
                  <p className="text-xs text-[#e0bf89]">
                    Хариулт {answer.position}
                    <span className="ml-2 text-[#a99dad]">
                      {snippet(answer.text)}
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {next ? (
                      <>
                        <span className="text-xs text-[#a6d1a6]">
                          ↓ {next.title}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onLink(answer.id, null)}
                          className="rounded-md border border-[#b99a65]/30 px-2 py-1 text-[11px] text-[#bca582] hover:bg-white/5 disabled:opacity-50"
                        >
                          Салгах
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCreateNext(answer.id, label)}
                          className="rounded-md bg-[#c5a46e] px-3 py-1.5 text-[11px] font-medium text-[#100c12] hover:bg-[#dfbc83] disabled:opacity-50"
                        >
                          + Дараагийн асуулт
                        </button>
                        <select
                          aria-label={label + " — байгаа асуулттай холбох"}
                          disabled={busy}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) onLink(answer.id, e.target.value);
                          }}
                          className="rounded-md border border-[#957c55]/40 bg-[#0d0a12] px-2 py-1.5 text-[11px] text-[#f4ead8]"
                        >
                          <option value="">Байгаа асуулттай холбох…</option>
                          {contents
                            .filter((c) => c.id !== content.id)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.title}
                              </option>
                            ))}
                        </select>
                        <span className="text-[11px] text-[#8f809a]">
                          Төгсгөл
                        </span>
                      </>
                    )}
                  </div>
                  {next && next.status !== "PUBLISHED" && (
                    <p className="mt-2 text-[11px] text-[#d5b77c]">
                      Дараагийн асуулт нийтлэгдээгүй тул хэрэглэгчид энд
                      зогсоно.
                    </p>
                  )}
                </div>
                {next &&
                  (trail.includes(next.id) ? (
                    <p className="mt-2 text-[11px] text-[#bca582]">
                      ↺ «{next.title}» руу буцаж давтагдана
                    </p>
                  ) : seen.has(next.id) ? (
                    <p className="mt-2 text-[11px] text-[#bca582]">
                      → «{next.title}» (урсгалд дээр харуулсан)
                    </p>
                  ) : (
                    <div className="mt-3">
                      {renderNode(next, step + 1, trail, seen)}
                    </div>
                  ))}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (contents.length === 0)
    return (
      <section className="rounded-2xl border border-[#b99a65]/20 bg-[#15101b] px-5 py-16 text-center text-sm text-[#c9b8d0]">
        Одоогоор контент алга. «+ Шинэ эхлэх сэдэв»-ээр урсгалаа эхлүүлээрэй.
      </section>
    );

  return (
    <section className="space-y-6" aria-label="Асуултын урсгал">
      {topics.length === 0 && (
        <p className="rounded-lg border border-[#806a3b]/40 p-4 text-sm text-[#d5b77c]">
          Эхлэх сэдэв алга. Хэрэглэгчид нүүр хуудсанд юу ч харахгүй.
        </p>
      )}
      {topics.map((topic) => (
        <div key={topic.id}>{renderNode(topic, 1, [], new Set())}</div>
      ))}
      {orphans.length > 0 && (
        <div className="rounded-xl border border-[#806a3b]/40 p-4">
          <h4 className="text-sm text-[#d5b77c]">
            Холбогдоогүй асуулт ({orphans.length})
          </h4>
          <p className="mt-1 text-xs text-[#a99dad]">
            Аль ч хариулттай холбогдоогүй тул хэрэглэгчид харагдахгүй.
          </p>
          <ul className="mt-3 space-y-2">
            {orphans.map((o) => (
              <li key={o.id} className="flex items-center gap-3 text-sm">
                <span className="flex-1 text-[#ead8b6]">{o.title}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onEdit(o)}
                  className="rounded-md border border-[#b99a65]/45 px-3 py-1 text-xs text-[#dfc48e]"
                >
                  Засах
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
