import ReadableText from "./ReadableText";

/**
 * The revealed answer, framed so it reads as the main message: the first short
 * line (or first sentence) is the bold key message, the rest is the explanation.
 */
export default function AnswerBox({ text }: { text: string }) {
  const clean = text.trim();
  let key = "";
  let rest = clean;
  const nl = clean.search(/\n/);
  if (nl > 0 && nl <= 120) {
    key = clean.slice(0, nl).trim();
    rest = clean.slice(nl).trim();
  } else {
    const first = Array.from(
      new Intl.Segmenter("mn", { granularity: "sentence" }).segment(clean),
    )[0]?.segment.trim();
    if (first && first.length <= 160 && first.length < clean.length) {
      key = first;
      rest = clean.slice(clean.indexOf(first) + first.length).trim();
    }
  }
  return (
    <section className="answer-box" aria-label="Таны хариулт">
      <span className="answer-box-mark" aria-hidden="true">✦</span>
      {key ? (
        <>
          <p className="answer-box-key">{key}</p>
          {rest && (
            <ReadableText
              text={rest}
              className="answer-box-body whitespace-pre-wrap text-left"
            />
          )}
        </>
      ) : (
        <p className="answer-box-key">{clean}</p>
      )}
    </section>
  );
}
