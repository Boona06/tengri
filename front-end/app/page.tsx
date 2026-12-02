"use client";
/* eslint-disable @next/next/no-img-element -- Admin images are lazy-loaded external assets. */

import { useEffect, useRef, useState } from "react";
import InvoicePanel from "../components/InvoicePanel";
import Modal from "../components/Modal";
import TengerMark from "../components/TengerMark";
import TarotFace from "../components/TarotFace";
import ReadableText from "../components/ReadableText";
import MatchRating from "../components/MatchRating";
import AskBox from "../components/AskBox";
import {
  FLIP_DURATION_MS,
  parseAnswer,
  parseCards,
  shuffle,
  type Answer,
  type Card,
} from "../lib/cards";
import { useReducedMotion } from "../lib/use-reduced-motion";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/** Cards can have 2–6 answers: up to 4 sit in one row, 5–6 wrap into rows of 3. */
function drawGrid(count: number, cardWidth: number) {
  const cols = count <= 4 ? Math.max(count, 1) : 3;
  return {
    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
    maxWidth: cols * cardWidth + "px",
  };
}
type RevealedCard = { card: Card; answer: Answer; selectionId?: string };
function readableError(error: unknown, fallback: string) {
  if (error instanceof Error && error.name === "TimeoutError")
    return "Сервер удаан хариулж байна. Дахин оролдоно уу.";
  return error instanceof Error && /[А-Яа-яӨөҮү]/.test(error.message)
    ? error.message
    : fallback;
}

const CATALOGUE_KEY = "tenger-catalogue-v1";
function readCachedCatalogue(): Card[] {
  try {
    const raw = localStorage.getItem(CATALOGUE_KEY);
    return raw ? parseCards(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}
function writeCachedCatalogue(data: unknown) {
  try {
    localStorage.setItem(CATALOGUE_KEY, JSON.stringify(data));
  } catch {
    /* Private mode / quota: caching is only a speed-up. */
  }
}
/** Keep the shuffled order the visitor already sees; shuffle only new cards. */
function keepOrder(current: Card[], fresh: Card[]): Card[] {
  const byId = new Map(fresh.map((card) => [card.id, card]));
  const kept = current.flatMap((card) => byId.get(card.id) ?? []);
  const keptIds = new Set(kept.map((card) => card.id));
  return [...kept, ...shuffle(fresh.filter((card) => !keptIds.has(card.id)))];
}

export default function Home() {
  const [settings, setSettings] = useState({
    cardPriceMnt: 3000,
    firstCardFree: true,
    siteName: "TENGER ATLS",
  });
  const [visible, setVisible] = useState(12);
  const [view, setView] = useState("all");
  const [cards, setCards] = useState<Card[]>([]);
  const [openedAnswers, setOpenedAnswers] = useState<Record<string, Answer>>(
    {},
  );
  const [pickerCard, setPickerCard] = useState<Card | null>(null);
  const [drawOptions, setDrawOptions] = useState<Answer[]>([]);
  const [revealingIndex, setRevealingIndex] = useState<number | null>(null);
  const [selectedCard, setSelectedCard] = useState<RevealedCard | null>(null);
  const [paymentCard, setPaymentCard] = useState<RevealedCard | null>(null);
  const [flippingId, setFlippingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const selecting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealRequest = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const trigger = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const [step, setStep] = useState(1);
  // Face-down cards of the linked next question, shown inside the answer.
  const [nextOptions, setNextOptions] = useState<Answer[]>([]);
  const openedCount = Object.keys(openedAnswers).length;
  const modalOpen = !!(pickerCard || selectedCard || paymentCard);
  // Topics are the entry points shown on the home page; questions are reached
  // only by continuing from an answer that links to them.
  const entryCards = cards.filter((c) => c.type === "TOPIC");
  const listed =
    view === "mine" ? cards.filter((c) => openedAnswers[c.id]) : entryCards;
  function priceLabel(card: Card) {
    if (openedAnswers[card.id]) return "Дахин унших";
    if (openedCount === 0 && settings.firstCardFree) return "Үнэгүй эхлэх";
    return settings.cardPriceMnt.toLocaleString("en-US") + "₮";
  }

  useEffect(() => {
    const controller = new AbortController();
    const cached = readCachedCatalogue();
    function showCached() {
      if (cached.length) {
        setCards((current) => keepOrder(current, cached));
        setLoading(false);
      } else setLoading(true);
      setError("");
    }
    showCached();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    // Session and catalogue are independent: fetch them in parallel so the
    // cards never wait on the visitor/session round trip.
    const sessionTask = fetch(API_URL + "/api/journey/session", {
      credentials: "include",
      cache: "no-store",
      signal,
    })
      .then(async (response) => {
        const session = await response.json();
        if (!response.ok) throw new Error(session.message);
        if (controller.signal.aborted) return;
        setSettings(session.data.settings);
        setOpenedAnswers(
          Object.fromEntries(
            session.data.selections.map(
              (v: { contentId: string; answer: unknown }) => [
                v.contentId,
                parseAnswer(v.answer, true),
              ],
            ),
          ),
        );
      })
      .catch(() => {
        /* Catalogue still renders; prices fall back to defaults. */
      });
    const catalogueTask = fetch(API_URL + "/api/contents", {
      cache: "no-store",
      signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success)
          throw new Error(result.message || "Контент уншиж чадсангүй.");
        const fresh = parseCards(result.data);
        writeCachedCatalogue(result.data);
        if (!controller.signal.aborted)
          setCards((current) => keepOrder(current, fresh));
      })
      .catch((err) => {
        if (!controller.signal.aborted && !cached.length)
          setError(
            readableError(
              err,
              "Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.",
            ),
          );
      });
    void catalogueTask.finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    void sessionTask;
    return () => {
      controller.abort();
      revealRequest.current?.abort();
      // This is a request generation counter, not a DOM ref. Invalidate outstanding work.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      sequence.current++;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [reload]);

  function showAnswer(card: Card, answer: Answer) {
    const nextId =
      card.answers.find((a) => a.id === answer.id)?.nextContentId ||
      answer.nextContentId;
    const next = cards.find((c) => c.id === nextId && c.id !== card.id);
    setNextOptions(next ? shuffle(next.answers) : []);
    setSelectedCard({ card, answer });
  }

  function chooseTopic(card: Card, continuing = false) {
    if (selecting.current || (modalOpen && !continuing)) return;
    if (!continuing) trigger.current = document.activeElement as HTMLElement;
    setStep((current) => (continuing ? current + 1 : 1));
    setError("");
    if (openedAnswers[card.id]) {
      showAnswer(card, openedAnswers[card.id]);
      return;
    }
    selecting.current = true;
    setFlippingId(card.id);
    setDrawOptions(shuffle(card.answers));
    timer.current = setTimeout(
      () => {
        setFlippingId(null);
        setPickerCard(card);
        selecting.current = false;
      },
      reduced ? 0 : FLIP_DURATION_MS,
    );
  }

  function chooseHiddenCard(index: number) {
    if (pickerCard) reveal(pickerCard, drawOptions[index], index, false);
  }

  /** Flip one face-down card; `advance` = picked from the answer's "next" row. */
  function reveal(card: Card, answer: Answer | undefined, index: number, advance: boolean) {
    if (!answer || revealingIndex !== null || selecting.current) return;
    selecting.current = true;
    setRevealingIndex(index);
    setError("");
    const requestId = ++sequence.current;
    timer.current = setTimeout(
      async () => {
        if (requestId !== sequence.current) return;
        const controller = new AbortController();
        revealRequest.current = controller;
        try {
          const response = await fetch(API_URL + "/api/journey/select", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contentId: card.id, answerId: answer.id }),
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          });
          const result = await response.json();
          if (controller.signal.aborted || requestId !== sequence.current)
            return;
          if (advance) setStep((v) => v + 1);
          if (response.status === 402) {
            setPickerCard(null);
            setSelectedCard(null);
            setPaymentCard({
              card,
              answer,
              selectionId: result.data.selectionId,
            });
            return;
          }
          if (!response.ok || !result.success)
            throw new Error(result.message || "Хариулт уншиж чадсангүй.");
          const revealed = parseAnswer(result.data, true);

          setOpenedAnswers((current) => ({ ...current, [card.id]: revealed }));
          setPickerCard(null);
          showAnswer(card, revealed);
        } catch (err) {
          if (!controller.signal.aborted && requestId === sequence.current)
            setError(
              readableError(err, "Хариулт уншиж чадсангүй. Дахин сонгоно уу."),
            );
        } finally {
          if (!controller.signal.aborted && requestId === sequence.current) {
            setRevealingIndex(null);
            selecting.current = false;
          }
        }
      },
      reduced ? 0 : FLIP_DURATION_MS,
    );
  }

  function closeModal() {
    ++sequence.current;
    revealRequest.current?.abort();
    if (timer.current) clearTimeout(timer.current);
    selecting.current = false;
    setError("");
    setPickerCard(null);
    setRevealingIndex(null);
    setSelectedCard(null);
    setPaymentCard(null);
    setFlippingId(null);
    const previous = trigger.current;
    requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
  }

  return (
    <main
      id="home"
      data-theme="atlas"
      className="min-h-screen overflow-x-clip bg-[#0a0812] text-[#f4ead8]"
    >
      <header className="atlas-header">
        <a href="#home" className="atlas-logo">
          <span aria-hidden="true"><TengerMark /></span>
          {settings.siteName}
          <small>ЧИНИЙ АСУУЛТ. ЧИНИЙ СОНГОЛТ.</small>
        </a>
        <nav aria-label="Үндсэн цэс">
          <button
            className={view === "all" ? "active" : ""}
            onClick={() => setView("all")}
          >
            Бүх асуулт
          </button>
          <button
            className={view === "mine" ? "active" : ""}
            onClick={() => setView("mine")}
          >
            Миний картууд <span>{openedCount}</span>
          </button>
        </nav>
      </header>
      <section className="atlas-intro">
        <div>
          <h1>
            Тэнгэр танд
            <br />
            <em>юу шивнэж байна?</em>
          </h1>
          <p>
            Санаа зовоосон асуултынхаа цаад учрыг мэдмээр байна уу? Сэдвээ
            сонгоод нууц картаас нэгийг эргүүл — хариулт тань аль хэдийн хүлээж байна.
          </p>
        </div>
          <div className="atlas-hero-art">
            <img src="/spirit-cover-v1.webp" width={1672} height={941} fetchPriority="high" alt="Завилж суусан хүний хажууд духандаа нүдтэй гэрэлт сүнс гурван картаас нэгийг зааж сонгож байна." />
          </div>
      </section>
      <section id="cards" className="atlas-catalogue" aria-label="Карт сонгох">
        <div className="atlas-section-title">
          <h2>
            {view === "mine" ? "Чиний нээсэн картууд" : "Юу сонирхож байна?"}
          </h2>
          <span>{listed.length} сонголт</span>
        </div>
        {loading && cards.length === 0 && (
          <div className="atlas-grid" role="status" aria-label="Картуудыг бэлтгэж байна…">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="atlas-card atlas-skeleton" aria-hidden="true" />
            ))}
          </div>
        )}
        {!modalOpen && error && (
          <div role="alert">
            <p>{error}</p>
            <button
              className="oracle-button"
              onClick={() => setReload((v) => v + 1)}
            >
              Дахин ачаалах
            </button>
          </div>
        )}
        {!loading && !error && view === "all" && entryCards.length === 0 && (
          <p role="status">
            Одоогоор нийтэлсэн карт алга байна. Удахгүй дахин зочлоорой.
          </p>
        )}
        {!loading && view === "mine" && openedCount === 0 && (
          <p className="atlas-empty">
            Одоогоор карт нээгээгүй байна. Сонирхсон асуултаасаа эхлээрэй.
          </p>
        )}
        <div className="atlas-grid" role="group" aria-label="Зөгнөлт картууд">
          {listed
            .slice(0, visible)
            .map((card, index) => (
              <button
                type="button"
                key={card.id}
                aria-label={card.title + " — карт сонгох"}
                disabled={!!flippingId || modalOpen}
                onClick={() => chooseTopic(card)}
                className={
                  "atlas-card tone-" +
                  (index % 6) +
                  (flippingId === card.id ? " choosing" : "")
                }
              >
                <div className="atlas-card-top">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <span className="atlas-symbol" aria-hidden="true">
                    {card.symbol || "✳"}
                  </span>
                </div>
                {card.cover && (
                  <img
                    src={card.cover}
                    alt=""
                    loading="lazy"
                    className="atlas-cover"
                  />
                )}
                <h3>{card.title}</h3>
                {card.question && card.question !== card.title && (
                  <p>{card.question}</p>
                )}
                <div className="atlas-card-bottom">
                  <span>
                    {priceLabel(card)}
                    <small>
                      {openedAnswers[card.id]
                        ? "Нээгдсэн карт"
                        : "3 картаас нэгийг сонгоно"}
                    </small>
                  </span>
                  <span className="atlas-arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
              </button>
            ))}
        </div>
        {listed.length > visible && (
          <button
            className="atlas-more"
            onClick={() => setVisible((v) => v + 12)}
          >
            Илүү олон асуулт үзэх ↓
          </button>
        )}
      </section>
      <AskBox apiUrl={API_URL} />
      <footer className="atlas-footer">
        <strong>{settings.siteName}</strong>
        <p>
          Хариулт бүрийг зүгээр л нэг шинэ өнцөг гэж хүлээж аваарай.
          <br />
          18+ · Зугаа, өөрийгөө эргэцүүлэх зориулалттай. Бодит үйл явдлын
          баталгаа биш.
        </p>
      </footer>
      {pickerCard && (
        <Modal
          key="picker"
          title="Нууц картаас сонгох"
          onClose={closeModal}
        >
          <p className="eyebrow">
            {pickerCard.type === "TOPIC" ? "СЭДЭВ" : "АСУУЛТ"}
            {step > 1 && " · АЛХАМ " + step}
          </p>
          <h2 className="mt-3 text-xl text-[#211d19]">{pickerCard.title}</h2>
          {pickerCard.question && (
            <ReadableText key={pickerCard.id} text={pickerCard.question} className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#786b59]" />
          )}
          <h3 className="mt-5 text-xl text-[#211d19]">
            Нууц картаас нэгийг сонго
          </h3>
          <p className="mt-3 text-xs leading-6 text-[#786b59]">
            Карт бүр өөрийн хариулттай. Зөн совингоо дагаарай.
          </p>
          <div className="mx-auto mt-8 grid gap-3 sm:gap-5" style={drawGrid(drawOptions.length, 158)}>
            {drawOptions.map((answer, index) => (
              <button
                key={answer.id}
                type="button"
                aria-label={"Нууц карт " + (index + 1) + " сонгох"}
                aria-busy={revealingIndex === index}
                disabled={revealingIndex !== null}
                onClick={() => chooseHiddenCard(index)}
                className={
                  "answer-choice " +
                  (revealingIndex === index ? "is-flipping" : "")
                }
              >
                <span className="flat-flip">
                  <span className="flat-front">
                    <TarotFace
                      image={answer.imageUrl}
                      symbol={answer.iconName}
                      title={"Сонголт " + (index + 1)}
                    />
                  </span>
                  <span className="flat-back">
                    <TarotFace
                      image={answer.backImageUrl}
                      symbol={answer.iconName}
                      title={"Сонголт " + (index + 1)}
                      back
                    />
                  </span>
                </span>
              </button>
            ))}
          </div>
          {revealingIndex !== null && (
            <p role="status" className="mt-5 text-sm text-[#211d19]">
              Хариултыг нээж байна…
            </p>
          )}
          {error && (
            <p role="alert" className="mt-5 text-sm text-red-700">
              {error}
            </p>
          )}
        </Modal>
      )}
      {selectedCard && (
        <Modal key="answer" title="Таны хариулт" onClose={closeModal}>
          <div className="mx-auto mb-6 aspect-[2/3] w-28 sm:w-32">
            <TarotFace
              image={selectedCard.answer.imageUrl}
              symbol={selectedCard.answer.iconName}
              title={selectedCard.card.title}
            />
          </div>
          <p className="eyebrow">ТАНЫ ХАРИУЛТ</p>
          <h2 className="mt-4 text-2xl text-[#211d19]">
            {selectedCard.card.title}
          </h2>
          {selectedCard.card.question && (
            <h3 className="mt-6 whitespace-pre-wrap text-base leading-8 text-[#211d19]">
              {selectedCard.card.question}
            </h3>
          )}
          <ReadableText key={selectedCard.answer.id} text={selectedCard.answer.text ?? ""} className="mt-6 whitespace-pre-wrap text-left text-base leading-8 text-[#786b59]" />
          <MatchRating
            key={"rate-" + selectedCard.card.id}
            apiUrl={API_URL}
            contentId={selectedCard.card.id}
          />
          {(() => {
            const current = selectedCard.card;
            const nextId =
              current.answers.find((a) => a.id === selectedCard.answer.id)
                ?.nextContentId || selectedCard.answer.nextContentId;
            const next = cards.find((c) => c.id === nextId && c.id !== current.id);
            // No linked follow-up: offer a few fresh topics so the journey never dead-ends.
            const others = entryCards
              .filter((c) => c.id !== current.id && c.id !== next?.id && !openedAnswers[c.id])
              .slice(0, next ? 2 : 3);
            if (!next && others.length === 0)
              return (
                <p className="mt-6 text-sm">
                  Энэ урсгалын төгсгөл. Шинэ асуулт нэмэгдэхээр эндээс үргэлжлүүлээрэй.
                </p>
              );
            const go = (target: Card) => {
              setSelectedCard(null);
              chooseTopic(target, true);
            };
            return (
              <section className="atlas-continuation" aria-label="Үргэлжлүүлэх асуултууд">
                {next && (
                  <div className="atlas-next-draw">
                    <p className="eyebrow">ДАРААГИЙН АСУУЛТ · АЛХАМ {step + 1}</p>
                    <h3 className="mt-3 text-xl text-[#211d19]">{next.title}</h3>
                    {next.question && next.question !== next.title && (
                      <p className="mt-2 text-sm leading-7 text-[#786b59]">{next.question}</p>
                    )}
                    {openedAnswers[next.id] ? (
                      <button className="oracle-button mt-5" onClick={() => go(next)}>
                        Нээсэн хариултаа унших
                      </button>
                    ) : (
                      <>
                        <p className="mt-3 text-xs text-[#786b59]">
                          Нэг картаа эргүүл · {priceLabel(next)}
                        </p>
                        <div className="mx-auto mt-5 grid gap-3 sm:gap-4" style={drawGrid(nextOptions.length, 133)} role="group" aria-label="Дараагийн асуултын нууц картууд">
                          {nextOptions.map((answer, index) => (
                            <button
                              key={answer.id}
                              type="button"
                              aria-label={"Дараагийн нууц карт " + (index + 1) + " сонгох"}
                              aria-busy={revealingIndex === index}
                              disabled={revealingIndex !== null}
                              onClick={() => reveal(next, answer, index, true)}
                              className={"answer-choice " + (revealingIndex === index ? "is-flipping" : "")}
                            >
                              <span className="flat-flip">
                                <span className="flat-front">
                                  <TarotFace image={answer.imageUrl} symbol={answer.iconName} title={"Сонголт " + (index + 1)} />
                                </span>
                                <span className="flat-back">
                                  <TarotFace image={answer.backImageUrl} symbol={answer.iconName} title={"Сонголт " + (index + 1)} back />
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                        {revealingIndex !== null && (
                          <p role="status" className="mt-4 text-sm text-[#211d19]">Хариултыг нээж байна…</p>
                        )}
                        {error && (
                          <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
                        )}
                      </>
                    )}
                  </div>
                )}
                {others.length > 0 && (
                  <>
                    <h3 className="mt-8 text-base font-semibold">
                      {next ? "Эсвэл өөр сэдэв" : "Өөр сэдэв сонирхох уу?"}
                    </h3>
                    <div className="atlas-suggestions">
                      {others.map((other) => (
                        <button key={other.id} className="atlas-next" onClick={() => go(other)}>
                          <small>ШИНЭ СЭДЭВ</small>
                          <strong>{other.title}</strong>
                          <span>{priceLabel(other)} ↗</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            );
          })()}
          <button
            type="button"
            onClick={closeModal}
            className="mt-8 text-sm underline underline-offset-4 text-[#786b59]"
          >
            Түр завсарлах
          </button>
        </Modal>
      )}
      {paymentCard && (
        <Modal key="payment" title="Картын төлбөр" onClose={closeModal}>
          <p className="eyebrow">НУУЦЫГ ТАЙЛАХ</p>
          <h2 className="mt-4 text-xl text-[#211d19]">
            {paymentCard.card.title}
          </h2>
          <p className="mt-4 text-sm leading-7 text-[#786b59]">
            Төлөөд хариултаа шууд аваарай.
          </p>
          {paymentCard.selectionId && (
            <InvoicePanel
              selectionId={paymentCard.selectionId}
              price={settings.cardPriceMnt}
              autoStart
              onPaid={(answer) => {
                setOpenedAnswers((current) => ({
                  ...current,
                  [paymentCard.card.id]: answer,
                }));
                showAnswer(paymentCard.card, answer);
                setPaymentCard(null);
              }}
            />
          )}
          <button
            type="button"
            onClick={closeModal}
            className="oracle-button mt-5"
          >
            Буцах
          </button>
        </Modal>
      )}
    </main>
  );
}
