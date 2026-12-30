"use client";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";
import { applySeen, mergeSeen, notSeen, type ExpiryChoice, type Seen } from "@/lib/photo-inventory";
import { estimateExpiry, isRough } from "@/lib/shelf";
import type { HouseholdState } from "@/lib/state";

const MAX_PHOTOS = 24;
const PER_CALL = 6;

/** Phone photos are several MB: shrink them before they leave the phone. */
async function shrink(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1568 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  let quality = 0.8, url = canvas.toDataURL("image/jpeg", quality);
  while (url.length > 600_000 && quality > 0.4) url = canvas.toDataURL("image/jpeg", quality -= 0.1);
  return { media: "image/jpeg" as const, data: url.slice(url.indexOf(",") + 1) };
}

const EXPIRIES: ExpiryChoice[] = ["now", "thisWeek", "nextWeek", "afterNextWeek", "longLife"];
const ERRORS = ["limit_own", "limit_included", "key_refused", "gateway_off", "no_key", "unreadable"];

type Row = Seen & { keep: boolean };

export default function PhotoInventory({ locale, state, update, onSettings }: {
  locale: Locale; state: HouseholdState;
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  onSettings: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [remove, setRemove] = useState<Set<string>>(new Set());
  const [usd, setUsd] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/ai").then((r) => (r.ok ? r.json() : { mode: "demo" })).then((d) => setMode(d.mode)).catch(() => setMode("demo"));
  }, []);

  const read = async (files: File[]) => {
    if (!files.length) return;
    setMessage(null); setRows(null);
    const chosen = files.slice(0, MAX_PHOTOS);
    const total = Math.ceil(chosen.length / PER_CALL);
    const found: Seen[] = [];
    let cost = 0, failed: string | null = null;
    for (let i = 0; i < total && !failed; i++) {
      setProgress({ done: i, total });
      try {
        const photos = await Promise.all(chosen.slice(i * PER_CALL, (i + 1) * PER_CALL).map(shrink));
        const res = await fetch("/api/ai/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photos, locale }) });
        const data = (await res.json()) as { items?: Seen[]; usd?: number; error?: string };
        if (!data.items) failed = data.error ?? "failed";
        else { found.push(...data.items); cost += data.usd ?? 0; }
      } catch { failed = "failed"; }
    }
    setProgress(null);
    if (failed) setMessage(t(locale, `photo.err.${ERRORS.includes(failed) ? failed : "failed"}` as DictKey));
    else if (!found.length) setMessage(t(locale, "photo.nothing"));
    if (found.length) {
      setRows(mergeSeen(found).map((s) => ({
        ...s, keep: true, expiry: s.expiry ?? estimateExpiry(s.ingredientId, s.location).expiryBucket,
      })));
      setRemove(new Set());
      setUsd(cost);
    }
  };

  const patch = (i: number, p: Partial<Row>) => setRows((r) => r && r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const kept = rows?.filter((r) => r.keep) ?? [];
  // left-out rows were seen too: they must not show up as missing
  const unseen = rows ? notSeen(state.inventory, rows) : [];

  const confirm = () => {
    update((s) => ({ ...s, inventory: applySeen(s.inventory, kept, [...remove]).inventory }));
    setRows(null);
    setMessage(t(locale, "photo.saved", { n: kept.length }));
  };

  if (mode === null) return null;
  return (
    <div className="card mb-3 p-5">
      {mode === "claude" || mode === "demo" ? (
        <p className="text-sm text-ink/70">
          📷 {t(locale, mode === "claude" ? "photo.useClaude" : "photo.needLogin")}{" "}
          {mode === "claude" && <button className="font-semibold underline" onClick={onSettings}>{t(locale, "photo.settings")}</button>}
        </p>
      ) : (
        <>
          <input ref={input} type="file" accept="image/*" multiple className="hidden" aria-label={t(locale, "photo.take")}
            onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void read(files); }} />
          <button className="btn-primary w-full !py-3" disabled={progress !== null} onClick={() => input.current?.click()}>
            📷 {progress ? t(locale, "photo.reading", { n: progress.done + 1, total: progress.total }) : t(locale, "photo.take")}
          </button>
          <p className="mt-2 text-sm text-ink/60">{t(locale, "photo.hint")}</p>
        </>
      )}
      {message && <p role="status" className="mt-3 rounded-2xl bg-parchment px-4 py-3 text-sm font-semibold">{message}</p>}

      {rows && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center" role="dialog" aria-modal="true" aria-label={t(locale, "photo.review")}>
          <div className="pop-in flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-3xl bg-cream shadow-warm sm:rounded-3xl">
            <div className="p-5 pb-2">
              <h2 className="font-display text-2xl text-deepgreen">{t(locale, "photo.review")}</h2>
              <p className="text-sm text-ink/60">{t(locale, "photo.reviewHint")} {t(locale, "photo.cost", { usd: usd.toFixed(usd < 0.01 ? 4 : 2) })}</p>
            </div>
            <div className="overflow-y-auto px-5">
              {(["fridge", "freezer", "pantry"] as const).map((loc) => rows.some((r) => r.location === loc) && (
                <div key={loc}>
                  <h3 className="mt-3 font-display text-lg text-deepgreen">{t(locale, `home.${loc}` as DictKey)}</h3>
                  <ul className="divide-y divide-sand/70">
                    {rows.map((r, i) => r.location !== loc ? null : (
                      <li key={i} className={`py-2 ${r.keep ? "" : "opacity-45"}`}>
                        <label className="flex min-h-9 items-center gap-3 font-semibold">
                          <input type="checkbox" className="h-5 w-5" checked={r.keep} onChange={(e) => patch(i, { keep: e.target.checked })} />
                          {r.name}
                        </label>
                        <div className="mt-1 flex items-center gap-2 pl-8 text-sm">
                          {isRough({ ingredientId: r.ingredientId, location: r.location }) ? (
                            <select className="input !w-28 !px-2 !py-1.5 !text-sm" aria-label={r.name} value={r.low ? "low" : "have"} onChange={(e) => patch(i, { low: e.target.value === "low" })}>
                              <option value="have">{t(locale, "home.have")}</option>
                              <option value="low">{t(locale, "home.low")}</option>
                            </select>
                          ) : (
                            <>
                              <input type="number" min={0} step="any" className="input !w-16 !px-2 !py-1.5 !text-sm" aria-label={`${t(locale, "home.qty")} ${r.name}`}
                                value={r.qty} onChange={(e) => patch(i, { qty: Number(e.target.value) })} />
                              <span>{r.unit === "pack" ? t(locale, "home.packsUnit") : r.unit}</span>
                            </>
                          )}
                          <select className="input min-w-0 flex-1 !px-2 !py-1.5 !text-sm" aria-label={t(locale, "home.whenExpires")} value={r.expiry ?? "thisWeek"}
                            onChange={(e) => patch(i, { expiry: e.target.value as ExpiryChoice })}>
                            {EXPIRIES.map((x) => <option key={x} value={x}>{t(locale, (x === "now" ? "home.useNow" : `home.exp.${x}`) as DictKey)}</option>)}
                          </select>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {unseen.length > 0 && (
                <details className="mt-4 rounded-2xl bg-parchment/80 p-3">
                  <summary className="cursor-pointer font-bold text-deepgreen">{t(locale, "photo.unseen", { n: unseen.length })}</summary>
                  <p className="mt-1 text-sm text-ink/60">{t(locale, "photo.unseenHint")}</p>
                  {unseen.map((i) => (
                    <label key={i.id} className="flex min-h-10 items-center gap-3">
                      <input type="checkbox" className="h-5 w-5" checked={remove.has(i.id)}
                        onChange={() => setRemove((old) => { const n = new Set(old); if (!n.delete(i.id)) n.add(i.id); return n; })} />
                      <span className={remove.has(i.id) ? "line-through" : ""}>{i.name}</span>
                    </label>
                  ))}
                </details>
              )}
            </div>
            <div className="flex justify-end gap-2 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <button className="chip min-h-11 !px-4" onClick={() => setRows(null)}>{t(locale, "home.cancel")}</button>
              <button className="btn-primary !px-6 !py-2.5" onClick={confirm}>{t(locale, "photo.confirm", { n: kept.length })}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
