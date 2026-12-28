"use client";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/core";
import { t } from "@/lib/i18n";

export function useKnusprStatus() {
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/knuspr/account")
      .then((r) => r.json())
      .then((data) => { if (!cancelled) setStatus(data); })
      .catch(() => { if (!cancelled) setStatus({ configured: false, connected: false }); });
    return () => { cancelled = true; };
  }, [tick]);
  return { status, refresh: () => setTick((x) => x + 1) };
}

export default function KnusprConnect({ locale }: { locale: Locale }) {
  const { status, refresh } = useKnusprStatus();
  const [url, setUrl] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!status) return null;
  const post = async (body: object) => {
    setBusy(true); setMessage("");
    const res = await fetch("/api/knuspr/account", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({})) as { url?: string; connected?: boolean; error?: string };
    setBusy(false);
    if (!res?.ok) setMessage(t(locale, data?.error === "wrong_address" ? "knuspr.wrongAddress" : "knuspr.error"));
    return res?.ok ? data : null;
  };
  return (
    <div className="mt-6 rounded-3xl bg-parchment/70 p-5">
      <h2 className="font-display text-xl text-deepgreen">{t(locale, "knuspr.title")}</h2>
      {!status.configured ? (
        <p className="mt-2 text-sm font-semibold text-clay">{t(locale, "picnic.disabled")}</p>
      ) : status.connected ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="font-semibold text-olive">{t(locale, "knuspr.connected")}</span>
          <button className="btn-ghost" disabled={busy} onClick={async () => {
            await fetch("/api/knuspr/account", { method: "DELETE" }).catch(() => null);
            refresh();
          }}>{t(locale, "picnic.disconnect")}</button>
        </div>
      ) : (
        <ol className="mt-2 list-decimal space-y-3 pl-5 text-sm text-ink/80">
          <li>
            {t(locale, "knuspr.step1")}
            <button className="btn-primary mt-2 block" disabled={busy} onClick={async () => {
              const data = await post({ action: "start" });
              if (data?.url) setUrl(data.url);
            }}>{t(locale, "knuspr.connect")}</button>
            {url && <a className="mt-2 block font-bold text-deepgreen underline" href={url} target="_blank" rel="noreferrer">{t(locale, "knuspr.openLogin")}</a>}
          </li>
          <li>{t(locale, "knuspr.step2")}</li>
          <li>
            {t(locale, "knuspr.step3")}
            <input className="input mt-2" aria-label={t(locale, "knuspr.step3")} value={address}
              placeholder="http://localhost:8765/callback?code=…" onChange={(e) => setAddress(e.target.value)} />
            <button className="btn-primary mt-2" disabled={busy || !address} onClick={async () => {
              if (await post({ action: "finish", address })) { setAddress(""); setUrl(""); refresh(); }
            }}>{t(locale, "knuspr.finish")}</button>
          </li>
        </ol>
      )}
      {message && <p role="alert" className="mt-2 text-sm font-semibold text-clay">{message}</p>}
    </div>
  );
}
