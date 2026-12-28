"use client";
// Online shopping: search every open line at Picnic and Knuspr, compare the
// real prices for the quantity needed, fill the Picnic cart and list what to
// put in the Knuspr basket (Knuspr gives web apps no cart access).
import { useState } from "react";
import type { Locale } from "@/lib/core";
import { t } from "@/lib/i18n";
import { bestOption, priceFor, type Need, type ShopCandidate } from "@/lib/shops";

export interface OnlineLine extends Need {
  key: string; label: string; searchTermDe: string; department: string;
  /** already ordered online for this line */
  onlineQty: number;
}
export interface OnlineOrder {
  key: string; shop: "picnic" | "knuspr"; productId: string; productName: string;
  packs: number; priceCents: number; covered: number; cartTotalCents?: number | null;
}

type Shop = "picnic" | "knuspr";
type Found = Record<string, ShopCandidate[]>;
const SHOPS: Shop[] = ["picnic", "knuspr"];
const NAME: Record<Shop, string> = { picnic: "Picnic", knuspr: "Knuspr" };
const eur = (cents: number) => `€${(cents / 100).toFixed(2)}`;

async function search(url: string, body: object) {
  try {
    const res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({})) as {
      lines?: { key: string; candidates: ShopCandidate[] }[]; blocked?: boolean; error?: string;
    };
    if (!res.ok || !data.lines) return { error: data.blocked ? "blocked" : "failed", found: {} as Found };
    return { error: null, found: Object.fromEntries(data.lines.map((l) => [l.key, l.candidates])) as Found };
  } catch { return { error: "failed", found: {} as Found }; }
}

export default function OnlineShop({ locale, lines, picnicConnected, onOrdered }: {
  locale: Locale; lines: OnlineLine[]; picnicConnected: boolean;
  onOrdered: (orders: OnlineOrder[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Record<Shop, Found> | null>(null);
  const [prefer, setPrefer] = useState<"cheapest" | Shop>("cheapest");
  const [products, setProducts] = useState<Record<string, string>>({}); // `${shop}:${key}` -> id, "" = skip
  const [shopOf, setShopOf] = useState<Record<string, Shop>>({});
  const [messages, setMessages] = useState<string[]>([]);

  const option = (shop: Shop, line: OnlineLine) => {
    const candidates = found?.[shop][line.key] ?? [];
    const chosen = products[`${shop}:${line.key}`];
    if (chosen === undefined) return bestOption(candidates, line);
    const candidate = candidates.find((c) => c.id === chosen);
    return candidate ? { candidate, ...priceFor(candidate, line) } : null;
  };
  const rows = lines.map((line) => {
    const opts = { picnic: option("picnic", line), knuspr: option("knuspr", line) };
    const cheapest = SHOPS.filter((s) => opts[s]).sort((a, b) => opts[a]!.cents - opts[b]!.cents)[0];
    const wanted = shopOf[line.key] ?? (prefer === "cheapest" ? cheapest : prefer);
    const shop: Shop | undefined = opts[wanted as Shop] ? wanted as Shop : cheapest;
    return { line, opts, cheapest, shop, pick: shop ? opts[shop] : null };
  });
  const shops = picnicConnected ? SHOPS : (["knuspr"] as const);
  const both = rows.filter((r) => r.opts.picnic && r.opts.knuspr);
  const total = (list: typeof rows, shop: Shop) => list.reduce((a, r) => a + r.opts[shop]!.cents, 0);
  const basket = (shop: Shop) => rows.filter((r) => r.shop === shop);
  const sum = (shop: Shop) => basket(shop).reduce((a, r) => a + r.pick!.cents, 0);
  const order = (row: (typeof rows)[number], cartTotalCents?: number | null): OnlineOrder => ({
    key: row.line.key, shop: row.shop!, productId: row.pick!.candidate.id,
    productName: row.pick!.candidate.name, packs: row.pick!.packs,
    priceCents: row.pick!.candidate.displayPriceCents,
    covered: row.line.onlineQty + (row.pick!.covered ?? row.line.toBuy), cartTotalCents,
  });

  async function compare() {
    setBusy(true); setMessages([]); setProducts({}); setShopOf({});
    const items = lines.map((l) => ({
      key: l.key, searchTermDe: l.searchTermDe, label: l.label, packs: l.packs, department: l.department,
    }));
    const [knuspr, picnic] = await Promise.all([
      search("/api/knuspr", { items }),
      picnicConnected ? search("/api/picnic", { action: "preview", items }) : null,
    ]);
    setFound({ knuspr: knuspr.found, picnic: picnic?.found ?? {} });
    setMessages([
      ...(knuspr.error ? [t(locale, "online.knusprFailed")] : []),
      ...(picnic?.error ? [t(locale, picnic.error === "blocked" ? "shop.picnicBlocked" : "shop.picnicFailed")] : []),
      ...(!picnicConnected ? [t(locale, "shop.picnicConnectFirst")] : []),
    ]);
    setBusy(false);
  }

  async function fillPicnic() {
    setBusy(true); setMessages([]);
    const chosen = basket("picnic");
    try {
      const res = await fetch("/api/picnic", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", selections: chosen.map((r) => ({
          key: r.line.key, productId: r.pick!.candidate.id, packs: r.pick!.packs,
        })) }),
      });
      const data = await res.json().catch(() => ({})) as {
        added?: { key: string }[]; blocked?: boolean; cartTotalCents?: number | null;
      };
      const added = new Set((data.added ?? []).map((a) => a.key));
      onOrdered(chosen.filter((r) => added.has(r.line.key)).map((r) => order(r, data.cartTotalCents)));
      setMessages([data.blocked ? t(locale, "shop.picnicBlocked")
        : res.ok ? t(locale, "shop.picnicDone", {
          n: added.size, total: data.cartTotalCents != null ? eur(data.cartTotalCents) : "—",
        }) : t(locale, "shop.picnicFailed")]);
    } catch { setMessages([t(locale, "shop.picnicFailed")]); }
    setBusy(false);
  }

  return (
    <div className="card mt-4 p-5">
      <h2 className="font-display text-2xl text-deepgreen">{t(locale, "online.title")}</h2>
      <p className="mt-1 text-sm text-ink/75">{t(locale, "online.intro")}</p>
      <button className="btn-primary mt-4" disabled={busy || !lines.length} onClick={compare}>
        {busy && !found ? t(locale, "shop.picnicSearching") : t(locale, "online.compare", { n: lines.length })}
      </button>
      {messages.map((m) => (
        <p key={m} role="status" className="mt-3 rounded-2xl bg-parchment p-3 text-sm font-semibold text-deepgreen">{m}</p>
      ))}
      {found && lines.length > 0 && (
        <>
          {both.length > 0 && (
            <p className="mt-4 rounded-2xl bg-olive/15 px-4 py-3 font-bold text-deepgreen ring-1 ring-olive">
              {t(locale, "online.sameItems", {
                n: both.length, picnic: eur(total(both, "picnic")), knuspr: eur(total(both, "knuspr")),
              })}
            </p>
          )}
          {picnicConnected && <div className="mt-3 flex flex-wrap gap-2" role="group">
            {(["cheapest", ...SHOPS] as const).map((p) => (
              <button key={p} aria-pressed={prefer === p} className={`chip ${prefer === p ? "chip-on" : ""}`}
                onClick={() => { setPrefer(p); setShopOf({}); }}>
                {p === "cheapest" ? t(locale, "online.cheapest") : t(locale, "online.allAt", { shop: NAME[p] })}
              </button>
            ))}
          </div>}
          <ul className="mt-3 divide-y divide-sand/70">
            {rows.map(({ line, opts, cheapest, shop }) => (
              <li key={line.key} className={`grid gap-2 py-3 lg:items-start ${picnicConnected ? "lg:grid-cols-[14rem_1fr_1fr]" : "lg:grid-cols-[14rem_1fr]"}`}>
                <span className="font-semibold">{line.label}</span>
                {shops.map((s) => {
                  const list = found[s][line.key] ?? [];
                  const opt = opts[s];
                  if (!list.length) {
                    return <span key={s} className="text-sm text-ink/55">{NAME[s]}: {t(locale, "online.notFound")}</span>;
                  }
                  return (
                    <div key={s} className={`rounded-2xl p-2 ring-1 ${shop === s ? "bg-olive/10 ring-olive" : "ring-sand"}`}>
                      <label className="flex items-center gap-2 text-sm font-bold text-deepgreen">
                        <input type="radio" name={`shop-${line.key}`} className="accent-[#C0562F]"
                          disabled={!opt} checked={shop === s}
                          onChange={() => setShopOf((prev) => ({ ...prev, [line.key]: s }))} />
                        {NAME[s]}
                        {opt && <span>{opt.packs} × {eur(opt.candidate.displayPriceCents)} = {eur(opt.cents)}</span>}
                        {cheapest === s && opts.picnic && opts.knuspr && <span aria-label={t(locale, "online.cheapest")}>★</span>}
                      </label>
                      <select className="input mt-1 !py-1 text-sm" aria-label={`${NAME[s]} ${line.label}`}
                        value={opt?.candidate.id ?? ""}
                        onChange={(e) => setProducts((prev) => ({ ...prev, [`${s}:${line.key}`]: e.target.value }))}>
                        {list.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · {c.unitQuantity} · {eur(c.displayPriceCents)}
                          </option>
                        ))}
                        <option value="">{t(locale, "shop.picnicSkip")}</option>
                      </select>
                      {opt && opt.covered == null && line.unit && (
                        <span className="text-xs font-semibold text-clay">{t(locale, "online.checkQty")}</span>
                      )}
                    </div>
                  );
                })}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink/55">{t(locale, "online.noFees")}</p>
          {basket("picnic").length > 0 && (
            <button className="btn-primary mt-4" disabled={busy} onClick={fillPicnic}>
              {busy ? t(locale, "shop.picnicAdding")
                : t(locale, "online.fillPicnic", { n: basket("picnic").length, total: eur(sum("picnic")) })}
            </button>
          )}
          {basket("knuspr").length > 0 && (
            <div className="mt-5 rounded-2xl bg-parchment/70 p-4">
              <h3 className="font-display text-xl text-deepgreen">
                {t(locale, "online.knusprList", { n: basket("knuspr").length, total: eur(sum("knuspr")) })}
              </h3>
              <p className="text-sm text-ink/75">{t(locale, "online.knusprHow")}</p>
              <ul className="mt-2 space-y-1">
                {basket("knuspr").map((r) => (
                  <li key={r.line.key}>
                    <a className="block min-h-11 py-2 font-semibold text-deepgreen underline"
                      href={r.pick!.candidate.url} target="_blank" rel="noreferrer">
                      {r.pick!.packs} × {r.pick!.candidate.name} · {r.pick!.candidate.unitQuantity}
                    </a>
                  </li>
                ))}
              </ul>
              <button className="btn-ghost mt-3" disabled={busy}
                onClick={() => onOrdered(basket("knuspr").map((r) => order(r)))}>
                {t(locale, "online.knusprDone")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
