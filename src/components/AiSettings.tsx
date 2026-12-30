"use client";
import { useEffect, useState } from "react";
import { MODEL_CHOICES } from "@/lib/ai-models";
import type { Locale } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";

interface View { mode: string; model: string; limitUsd: number | null; keyLast4: string | null; hasToken: boolean; spent: number; token?: string; error?: string }

export default function AiSettings({ locale }: { locale: Locale }) {
  const [view, setView] = useState<View | null>(null);
  const [key, setKey] = useState("");
  const [limit, setLimit] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/ai").then((r) => (r.ok ? r.json() : null)).then((d: View | null) => {
      setView(d); setLimit(d?.limitUsd == null ? "" : String(d.limitUsd));
    }).catch(() => {});
  }, []);

  const send = async (body: Record<string, unknown>) => {
    setNote(null);
    const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({ error: "failed" }))) as View;
    if (data.error) { setNote(t(locale, data.error === "bad_key" ? "ai.badKey" : data.error === "bad_limit" ? "ai.badLimit" : "ai.failed")); return null; }
    setView(data);
    return data;
  };

  if (!view) return null;
  return (
    <div className="mt-6">
      <h2 className="label">{t(locale, "ai.title")}</h2>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={t(locale, "ai.title")}>
        {(["included", "own", "claude"] as const).map((m) => (
          <button key={m} role="radio" aria-checked={view.mode === m} onClick={() => send({ action: "mode", mode: m })}
            className={`rounded-2xl px-4 py-3 text-left ring-1 ${view.mode === m ? "bg-olive/15 ring-olive" : "bg-parchment/50 ring-sand"}`}>
            <span className="block font-bold text-deepgreen">{view.mode === m ? "● " : "○ "}{t(locale, `ai.${m}` as DictKey)}</span>
            <span className="block text-sm text-ink/65">{t(locale, `ai.${m}Hint` as DictKey)}</span>
          </button>
        ))}
      </div>

      {view.mode === "own" && (
        <div className="mt-3">
          {view.keyLast4 ? (
            <p className="text-sm">{t(locale, "ai.keySaved", { last: view.keyLast4 })}{" "}
              <button className="font-semibold underline" onClick={() => send({ action: "removeKey" })}>{t(locale, "ai.keyRemove")}</button></p>
          ) : (
            <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send({ action: "key", key })) setKey(""); }}>
              <input type="password" autoComplete="off" className="input" placeholder="sk-ant-…" aria-label={t(locale, "ai.key")} value={key} onChange={(e) => setKey(e.target.value)} />
              <button className="btn-primary !px-5 !py-2" type="submit">{t(locale, "home.save")}</button>
            </form>
          )}
        </div>
      )}

      {view.mode !== "claude" ? (
        <form className="mt-3 flex flex-col gap-2" onSubmit={async (e) => {
          e.preventDefault();
          if (await send({ action: "model", model: view.model, limitUsd: limit })) setNote(t(locale, "ai.saved"));
        }}>
          <label className="text-sm font-semibold">{t(locale, "ai.model")}
            <select className="input mt-1" value={view.model} onChange={(e) => setView({ ...view, model: e.target.value })}>
              {MODEL_CHOICES.map((m) => <option key={m.id} value={m.id}>{m.label} · {t(locale, m.note)}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">{t(locale, "ai.limit")}
            <input inputMode="decimal" className="input mt-1" placeholder={t(locale, "ai.noLimit")} value={limit} onChange={(e) => setLimit(e.target.value)} />
          </label>
          <p className="text-sm text-ink/65">{t(locale, "ai.spent", { usd: view.spent.toFixed(2) })}</p>
          <button className="chip min-h-11 self-start !px-5 font-bold" type="submit">{t(locale, "home.save")}</button>
        </form>
      ) : (
        <div className="mt-3 text-sm">
          <p className="text-ink/70">{t(locale, "ai.howTo")}</p>
          {address ? (
            <>
              <input readOnly className="input mt-2 text-xs" value={address} aria-label={t(locale, "ai.address")} onFocus={(e) => e.target.select()} />
              <button className="chip mt-2 min-h-11 !px-4" onClick={() => navigator.clipboard.writeText(address).then(() => setNote(t(locale, "ai.copied")))}>{t(locale, "ai.copy")}</button>
              <p className="mt-2 font-semibold text-clay">{t(locale, "ai.addressOnce")}</p>
            </>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn-primary !px-5 !py-2" onClick={async () => {
                const d = await send({ action: "token" });
                if (d?.token) setAddress(`${location.origin}/api/mcp?token=${d.token}`);
              }}>{t(locale, view.hasToken ? "ai.newAddress" : "ai.makeAddress")}</button>
              {view.hasToken && <button className="chip min-h-11 !px-4" onClick={() => send({ action: "revokeToken" })}>{t(locale, "ai.revoke")}</button>}
            </div>
          )}
        </div>
      )}
      {note && <p role="status" className="mt-2 text-sm font-semibold">{note}</p>}
    </div>
  );
}
