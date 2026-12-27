"use client";
import { useEffect, useState } from "react";
import { ingredientById } from "@/lib/ingredients";
import { shoppingList } from "@/lib/shopping";
import type { Channel } from "@/lib/types";
import { amount, uid, useT, type Props } from "./ui";

interface Row { key: string; label: string; detail: string; packs: number; term: string }

export default function Shopping({ state, update, local }: Props & { local: boolean }) {
  const { t, food } = useT();
  const [extra, setExtra] = useState("");
  const [copied, setCopied] = useState(false);
  const plan = state.plan;
  if (!plan?.approved) return <p className="card">{t("needApproval")}</p>;
  const { lines, staples } = shoppingList(state, plan);
  const rows = (channel: Channel): Row[] => [
    ...lines.filter((l) => l.channel === channel).map((l) => ({
      key: l.id, label: food(l.id), term: l.ingredient.names.de, packs: l.packs,
      detail: `${amount(l.buy, l.ingredient.unit)}${l.fromHome ? ` · ${amount(l.fromHome, l.ingredient.unit)} ${t("atHome")}` : ""}`,
    })),
    ...state.extras.filter((e) => e.channel === channel).map((e) => ({ key: e.id, label: e.name, term: e.name, packs: 1, detail: "" })),
  ];
  const move = (key: string, to: Channel) => update((s) => ingredientById.has(key)
    ? { ...s, channel: { ...s.channel, [key]: to } }
    : { ...s, extras: s.extras.map((e) => e.id === key ? { ...e, channel: to } : e) });
  const tick = (keys: string[], value: boolean) =>
    update((s) => ({ ...s, done: { ...s.done, ...Object.fromEntries(keys.map((k) => [k, value])) } }));

  const list = (channel: Channel) => (
    <ul className="divide-y divide-sand">
      {rows(channel).map((r) => (
        <li key={r.key} className="flex items-center gap-2">
          <label className="flex min-h-14 flex-1 items-center gap-3">
            <input type="checkbox" className="h-6 w-6 accent-[#C0562F]" checked={Boolean(state.done[r.key])} onChange={(e) => tick([r.key], e.target.checked)} />
            <span className={state.done[r.key] ? "line-through opacity-50" : ""}>
              <span className="block font-semibold">{r.label}{r.packs > 1 ? ` × ${r.packs}` : ""}</span>
              <span className="text-xs text-ink/60">{r.detail}</span>
            </span>
          </label>
          <button className="chip !text-xs" onClick={() => move(r.key, channel === "picnic" ? "shop" : "picnic")}>{t(channel === "picnic" ? "toMarket" : "toPicnic")}</button>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="space-y-4">
      {staples.length > 0 && (
        <details className="card !p-3"><summary className="min-h-8 font-semibold text-deepgreen">{t("staples")} ({staples.length})</summary>
          <p className="mt-2 text-sm">{staples.map((l) => `${food(l.id)} ${amount(l.need, l.ingredient.unit)}`).join(" · ")}</p>
        </details>
      )}
      <div className="card">
        <h2>1 · {t("picnic")}</h2>
        <Cart local={local} rows={rows("picnic").filter((r) => !state.done[r.key])} onAdded={(keys) => tick(keys, true)} />
        {rows("picnic").length ? list("picnic") : <p className="text-ink/60">{t("nothingToBuy")}</p>}
      </div>
      <div className="card">
        <div className="flex items-center justify-between gap-2">
          <h2>2 · {t("market")}</h2>
          <button className="chip" onClick={async () => {
            await navigator.clipboard.writeText(rows("shop").filter((r) => !state.done[r.key]).map((r) => `- ${r.label}${r.packs > 1 ? ` × ${r.packs}` : ""}`).join("\n"));
            setCopied(true);
          }}>{t(copied ? "copied" : "copy")}</button>
        </div>
        {rows("shop").length ? list("shop") : <p className="text-ink/60">{t("nothingToBuy")}</p>}
        <form className="mt-3 flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (!extra.trim()) return;
          update((s) => ({ ...s, extras: [...s.extras, { id: `x-${uid()}`, name: extra.trim(), channel: "shop" }] }));
          setExtra("");
        }}>
          <input className="input" aria-label={t("addExtra")} placeholder={t("addExtra")} value={extra} onChange={(e) => setExtra(e.target.value)} />
          <button className="chip">+</button>
        </form>
      </div>
    </section>
  );
}

interface Found {
  key: string; label: string; packs: number; selectedProductId: string | null;
  candidates: { id: string; name: string; unitQuantity: string; displayPriceCents: number }[];
}

/** Fills the real Picnic cart; ordering stays in the Picnic app. */
function Cart({ rows, local, onAdded }: { rows: Row[]; local: boolean; onAdded: (keys: string[]) => void }) {
  const { t } = useT();
  const [status, setStatus] = useState<"off" | "out" | "in" | null>(null);
  const [form, setForm] = useState({ email: "", password: "", code: "" });
  const [needsCode, setNeedsCode] = useState(false);
  const [found, setFound] = useState<Found[] | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const call = async (body: object) => {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/picnic", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(String(res.status));
      return await res.json();
    } catch {
      setMessage(t("picnicError"));
      return null;
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (local) return setStatus("off");
    fetch("/api/picnic", { method: "POST", body: JSON.stringify({ action: "status" }) })
      .then(async (r) => setStatus(!r.ok ? "off" : (await r.json()).connected ? "in" : "out"))
      .catch(() => setStatus("off"));
  }, [local]);

  if (!status) return null;
  if (status === "off") return <p className="my-2 text-sm text-clay">{t("picnicOff")}</p>;

  return (
    <div className="my-3 space-y-2">
      {status === "out" && (
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          const data = await call({ action: "connect", ...form });
          if (data?.needsCode) setNeedsCode(true);
          if (data?.connected) { setForm({ email: "", password: "", code: "" }); setStatus("in"); }
        }}>
          {(["email", "password", ...(needsCode ? ["code"] : [])] as const).map((f) => {
            const k = f as keyof typeof form;
            const label = t(k === "email" ? "email" : k === "password" ? "picnicPassword" : "smsCode");
            return <input key={k} className="input" type={k === "password" ? "password" : "text"} autoComplete={k === "password" ? "current-password" : "on"} aria-label={label} placeholder={label} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />;
          })}
          <button className="btn" disabled={busy}>{t("connectPicnic")}</button>
        </form>
      )}
      {status === "in" && !found && (
        <>
          <button className="btn" disabled={busy || !rows.length} onClick={async () => {
            const data = await call({ action: "preview", items: rows.map((r) => ({ key: r.key, term: r.term, label: r.label, packs: r.packs })) });
            if (!data) return;
            setFound(data.lines);
            setPicked(Object.fromEntries((data.lines as Found[]).filter((l) => l.selectedProductId).map((l) => [l.key, l.selectedProductId!])));
          }}>{busy ? "…" : t("fillCart")}</button>
          <button className="text-xs text-ink/50 underline" onClick={async () => { if (await call({ action: "disconnect" })) setStatus("out"); }}>{t("disconnect")}</button>
        </>
      )}
      {found && (
        <div className="space-y-2">
          {found.map((l) => (
            <label key={l.key} className="block text-sm font-semibold">{l.label} × {l.packs}
              {l.candidates.length ? (
                <select className="input mt-1 font-normal" value={picked[l.key] ?? ""} onChange={(e) => setPicked({ ...picked, [l.key]: e.target.value })}>
                  {l.candidates.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.unitQuantity} · €{(c.displayPriceCents / 100).toFixed(2)}</option>)}
                  <option value="">{t("skip")}</option>
                </select>
              ) : <span className="block font-normal text-clay">{t("notFound")}</span>}
            </label>
          ))}
          <button className="btn" disabled={busy} onClick={async () => {
            const data = await call({ action: "add", items: found.filter((l) => picked[l.key]).map((l) => ({ key: l.key, productId: picked[l.key], packs: l.packs })) });
            if (!data) return;
            onAdded((data.added as { key: string }[]).map((a) => a.key));
            setFound(null);
            setMessage(t("cartDone", { n: data.added.length }));
          }}>{busy ? "…" : t("addToCart")}</button>
        </div>
      )}
      {message && <p role="status" className="rounded-xl bg-parchment p-3 text-sm font-semibold">{message}</p>}
    </div>
  );
}
