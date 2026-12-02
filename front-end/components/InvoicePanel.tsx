"use client";
/* eslint-disable @next/next/no-img-element -- QPay returns a base64 QR image and remote bank logos. */
import { useEffect, useRef, useState } from "react";
import type { Answer } from "../lib/cards";
import { parseAnswer } from "../lib/cards";
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
type BankLink = { name: string; link: string; description?: string; logo?: string };
type Invoice = {
  id: string;
  amount: number;
  status: string;
  mode: string;
  expiresAt: string;
  providerData: { qr_image?: string; urls?: BankLink[] } | null;
};
const safeLink = (u: BankLink) => !/^(javascript|data|vbscript):/i.test(u.link);
// QPay sometimes sends http:// logo links; upgrade them so the page stays https-only.
const safeLogo = (src?: string) =>
  src && /^https?:\/\//i.test(src) ? src.replace(/^http:/i, "https:") : null;

export default function InvoicePanel({
  selectionId,
  price,
  onPaid,
  autoStart = false,
}: {
  selectionId: string;
  price: number;
  onPaid: (a: Answer) => void;
  /** Create the invoice as soon as the panel opens (straight to the QR). */
  autoStart?: boolean;
}) {
  const [coupon, setCoupon] = useState("");
  const [couponOpen, setCouponOpen] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function run(checkId?: string, force = false) {
    if (busy && !force) return;
    const check = !!checkId;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        API +
          "/api/journey/" +
          (check ? "payment/" + checkId + "/check" : "invoice"),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            check ? {} : { selectionId, coupon: coupon.trim() || undefined },
          ),
        },
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.message || "Төлбөр шалгаж чадсангүй.");
      if (check) {
        if (d.data.unlocked) {
          onPaid(parseAnswer(d.data.answer, true));
          return;
        }
        setStatus(
          d.data.status === "EXPIRED"
            ? "Хугацаа дууссан. Цонхоо хаагаад дахин сонгоно уу."
            : "Төлбөр хараахан ирээгүй байна. Төлсний дараа дахин шалгана уу.",
        );
      } else {
        // A 100% coupon unlocks right away — no invoice to show.
        if (d.data.status === "PAID") {
          setInvoice(d.data);
          return void (await run(d.data.id, true));
        }
        setInvoice(d.data);
        setStatus(
          d.data.mode === "mock"
            ? "Тестийн горим — бодит мөнгө авахгүй."
            : "",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }
  const started = useRef(false);
  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    void Promise.resolve().then(() => run());
    // Runs once on open; `run` reads the latest state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);
  const banks = invoice?.providerData?.urls?.filter(safeLink) ?? [];
  return (
    <div className="mt-6">
      <p className="mb-5 text-3xl text-[#211d19]">
        {(invoice?.amount ?? price).toLocaleString("en-US")}₮
      </p>
      {!invoice &&
        (busy ? (
          <p role="status" className="pay-hint">QR бэлтгэж байна…</p>
        ) : (
          <button
            className="oracle-button w-full"
            onClick={() => void run()}
          >
            {autoStart && error ? "Дахин оролдох" : "Төлөөд хариултаа харах"}
          </button>
        ))}
      {invoice && (
        <>
          {invoice.providerData?.qr_image && (
            <img
              alt="QPay төлбөрийн QR"
              className="mx-auto my-4 w-52 rounded-xl bg-white p-3"
              src={"data:image/png;base64," + invoice.providerData.qr_image}
            />
          )}
          {banks.length > 0 && (
            <>
              <p className="pay-hint">QR уншуулах эсвэл банкаа сонго</p>
              <div className="pay-banks">
                {banks.map((u) => {
                  const logo = safeLogo(u.logo);
                  const label = u.description || u.name;
                  return (
                    <a key={u.name} href={u.link} className="pay-bank" title={label}>
                      {logo && (
                        <img
                          src={logo}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            // Broken logo: fall back to the letter tile beside it.
                            e.currentTarget.hidden = true;
                            (e.currentTarget.nextElementSibling as HTMLElement | null)?.removeAttribute("hidden");
                          }}
                        />
                      )}
                      <span aria-hidden="true" hidden={!!logo}>
                        {label.slice(0, 1)}
                      </span>
                      <small>{label}</small>
                    </a>
                  );
                })}
              </div>
            </>
          )}
          <button
            disabled={busy}
            className="oracle-button mt-5 w-full"
            onClick={() => void run(invoice.id)}
          >
            {busy ? "Шалгаж байна…" : "Төлсөн, хариултаа харах"}
          </button>
          <p className="mt-3 text-xs text-[#786b59]">
            {new Date(invoice.expiresAt).toLocaleTimeString("mn-MN", {
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            хүртэл хүчинтэй
          </p>
        </>
      )}
      {couponOpen ? (
        <div className="pay-coupon-row">
          <input
            className="pay-coupon"
            aria-label="Купоны код"
            placeholder="Купоны код"
            autoFocus
            value={coupon}
            onChange={(e) => setCoupon(e.target.value.toUpperCase())}
            maxLength={30}
          />
          <button
            type="button"
            className="pay-coupon-apply"
            disabled={busy || !coupon.trim()}
            onClick={() => void run()}
          >
            Хэрэглэх
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="pay-coupon-toggle"
          onClick={() => setCouponOpen(true)}
        >
          Купон код байгаа юу?
        </button>
      )}
      {status && (
        <p role="status" className="mt-4 text-sm leading-7 text-[#786b59]">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
