"use client";
// Shopping in two lists. 1: decide where each thing is bought and order online.
// 2: the checklist to use in the supermarket.
import { useState } from "react";
import { recipeById, stapleNeeds, type InventoryItem, type Locale, type PlanSlot } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";
import { DEPARTMENTS, type PurchaseRecord } from "@/lib/grocery";
import { bestOption, priceFor, type ShopCandidate } from "@/lib/shops";
import { isChecked, isSupermarketRow, rowStatus, shopRows, type Choice, type ShopRow } from "@/lib/shopping";
import { eur, fmtQty, uid } from "@/lib/format";
import { ingredientById } from "@/lib/recipes";
import type { HouseholdState } from "@/lib/state";
import PutAway, { pendingRows } from "./PutAway";
import { rowName } from "./rowName";

type Shop = "picnic" | "knuspr";
type Found = Record<Shop, Record<string, ShopCandidate[]>>;
const SHOPS: Shop[] = ["picnic", "knuspr"];
const NAME: Record<Shop, string> = { picnic: "Picnic", knuspr: "Knuspr" };

// search results survive switching tabs; prices are fetched again after a reload
let cache: { found: Found | null; proposal: Record<Shop, number> | null } = { found: null, proposal: null };
const keep = (found: Found, proposal: Record<Shop, number> | null) => { cache = { found, proposal }; };

async function search(shop: Shop, items: object[]) {
  try {
    const res = await fetch(`/api/${shop}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(shop === "picnic" ? { action: "preview", items } : { items }),
    });
    const data = await res.json().catch(() => ({})) as {
      lines?: { key: string; candidates: ShopCandidate[] }[]; blocked?: boolean;
    };
    if (!res.ok || !data.lines) return { error: data.blocked ? "blocked" : "failed", found: {} };
    return { error: null, found: Object.fromEntries(data.lines.map((l) => [l.key, l.candidates])) };
  } catch { return { error: "failed", found: {} }; }
}

const need = (row: ShopRow) =>
  ({ key: row.key, toBuy: row.toBuy, unit: row.unit, packs: row.packs });
const itemFor = (row: ShopRow, term = row.searchTermDe) =>
  ({ key: row.key, searchTermDe: term, label: term, packs: row.packs, department: term === row.searchTermDe ? row.department : "" });

export default function Shopping({ locale, state, slots, stock, update, picnicConnected, knusprConnected, goWeek }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  /** what will be at home for this week's cooking */
  stock: InventoryItem[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  picnicConnected: boolean; knusprConnected: boolean; goWeek: () => void;
}) {
  const [list, setList] = useState<"order" | "check">("order");
  const [found, setFound] = useState(cache.found);
  const [proposal, setProposal] = useState(cache.proposal);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [filter, setFilter] = useState<"all" | "super" | "open">("all");
  const [customName, setCustomName] = useState("");
  const [copied, setCopied] = useState(false);

  if (!state.accepted) {
    return (
      <section className="card mt-5 p-8 text-center">
        <h1 className="font-display text-2xl text-deepgreen">{t(locale, "shop.title")}</h1>
        <p className="mt-2 text-ink/70">{t(locale, "shop.needFirst")}</p>
        <button className="btn-primary mt-5" onClick={goWeek}>{t(locale, "app.week")}</button>
      </section>
    );
  }

  const rows = shopRows({ ...state, inventory: stock }, slots);
  const shops: Shop[] = picnicConnected ? SHOPS : ["knuspr"];
  const remember = (next: Found, nextProposal = proposal) => {
    keep(next, nextProposal);
    setFound(next); setProposal(nextProposal);
  };

  const pickIn = (source: Found | null, shop: Shop, row: ShopRow) => {
    const candidates = source?.[shop][row.key] ?? [];
    const saved = state.productMemory[row.key]?.[shop];
    const chosen = saved ? candidates.find((c) => c.id === saved) : null;
    if (chosen) return { candidate: chosen, ...priceFor(chosen, need(row)) };
    return saved === "" ? null : bestOption(candidates, need(row), row.searchTermDe);
  };
  const pick = (shop: Shop, row: ShopRow) => pickIn(found, shop, row);
  const cheapestIn = (source: Found | null, row: ShopRow): Shop | null =>
    shops.filter((s) => pickIn(source, s, row))
      .sort((a, b) => pickIn(source, a, row)!.cents - pickIn(source, b, row)!.cents)[0] ?? null;
  const open = (row: ShopRow) => !row.purchase && row.toBuy > 0;

  const choose = (choices: Record<string, Choice>) =>
    update((s) => ({ ...s, shopChoice: { ...s.shopChoice, ...choices } }));
  const preferShop = (prefer: "cheapest" | Shop) => choose(Object.fromEntries(rows
    .filter((r) => open(r) && r.choice !== "skip" && r.choice !== "super")
    .flatMap((r) => {
      const shop = prefer !== "cheapest" && pick(prefer, r) ? prefer : cheapestIn(found, r);
      return shop ? [[r.key, shop]] : [];
    })));

  async function compare() {
    setBusy(true); setMessages([]);
    const items = rows.filter((r) => r.unit !== null || r.label).filter(open).map((r) => itemFor(r));
    const results = await Promise.all(shops.map((s) => search(s, items)));
    const next: Found = { picnic: {}, knuspr: {} };
    const errors: string[] = [];
    shops.forEach((s, i) => {
      next[s] = results[i].found;
      if (results[i].error) errors.push(t(locale, s === "knuspr" ? "online.knusprFailed"
        : results[i].error === "blocked" ? "shop.picnicBlocked" : "shop.picnicFailed"));
    });
    if (!picnicConnected) errors.push(t(locale, "shop.picnicConnectFirst"));
    const totals: Record<Shop, number> = { picnic: 0, knuspr: 0 };
    const choices: Record<string, Choice> = {};
    for (const row of rows.filter(open)) {
      const shop = cheapestIn(next, row);
      if (!shop) continue;
      totals[shop] += pickIn(next, shop, row)!.cents;
      if (!row.choice) choices[row.key] = shop;
    }
    choose(choices);
    remember(next, totals);
    setMessages(errors);
    setBusy(false);
  }

  const saveProduct = (shop: Shop, row: ShopRow, id: string) => update((s) => ({
    ...s,
    productMemory: { ...s.productMemory, [row.key]: { ...s.productMemory[row.key], [shop]: id } },
    shopChoice: id ? { ...s.shopChoice, [row.key]: shop } : s.shopChoice,
  }));
  async function searchAgain(shop: Shop, row: ShopRow) {
    const term = window.prompt(t(locale, "online.searchPrompt", { shop: NAME[shop] }), row.searchTermDe)?.trim();
    if (!term || !found) return;
    setBusy(true);
    const result = await search(shop, [itemFor(row, term)]);
    const list = (result.found as Record<string, ShopCandidate[]>)[row.key] ?? [];
    if (list.length) {
      const known = found[shop][row.key] ?? [];
      remember({ ...found, [shop]: { ...found[shop], [row.key]: [...list, ...known.filter((c) => !list.some((x) => x.id === c.id))] } });
    } else setMessages([t(locale, "online.notFound")]);
    setBusy(false);
  }

  const basket = (shop: Shop) => rows.filter((r) => open(r) && r.choice === shop && pick(shop, r));
  const ordered = (shop: Shop) => rows.filter((r) => rowStatus(r) === shop)
    .reduce((a, r) => a + (r.purchase!.picnic?.priceCents ?? 0) * (r.purchase!.picnic?.packs ?? 1), 0);
  const now = (shop: Shop) => ordered(shop) + basket(shop).reduce((a, r) => a + pick(shop, r)!.cents, 0);

  const record = (shop: Shop, row: ShopRow): PurchaseRecord => {
    const p = pick(shop, row)!;
    return {
      status: "picnic", updatedAt: new Date().toISOString(),
      picnic: {
        shop, productId: p.candidate.id, productName: p.candidate.name, packs: p.packs,
        priceCents: p.candidate.displayPriceCents, covered: p.covered ?? row.toBuy,
      },
    };
  };
  const markOrdered = (shop: Shop, ordered: ShopRow[]) => update((s) => ({
    ...s, purchases: { ...s.purchases, ...Object.fromEntries(ordered.map((r) => [r.key, record(shop, r)])) },
  }));

  async function fillCart(shop: Shop) {
    setBusy(true); setMessages([]);
    const chosen = basket(shop);
    const selections = chosen.map((r) => ({ key: r.key, productId: pick(shop, r)!.candidate.id, packs: pick(shop, r)!.packs }));
    try {
      const res = await fetch(shop === "picnic" ? "/api/picnic" : "/api/knuspr/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", selections }),
      });
      const data = await res.json().catch(() => ({})) as { added?: { key: string }[]; blocked?: boolean };
      const added = new Set((data.added ?? []).map((a) => a.key));
      markOrdered(shop, chosen.filter((r) => added.has(r.key)));
      setMessages([data.blocked ? t(locale, "shop.picnicBlocked")
        : added.size ? t(locale, "online.cartDone", { n: added.size, total: chosen.length, shop: NAME[shop] })
        : t(locale, "online.cartFailed", { shop: NAME[shop] })]);
    } catch { setMessages([t(locale, "online.cartFailed", { shop: NAME[shop] })]); }
    setBusy(false);
  }

  // nobody buys 3.3 apples
  const qty = (row: ShopRow, value: number) =>
    fmtQty((row.unit ?? "pc") === "pc" ? Math.ceil(value - 0.05) : value, row.unit ?? "pc");
  const staples = stapleNeeds(slots, state.persons, state.fixedMeals)
    .map((x) => `${ingredientById.get(x.ingredientId)?.names[locale]} ${fmtQty(x.needed, x.unit)}`);
  const dishes = (row: ShopRow) => [...new Set(row.dishes.map((d) => {
    const id = d.dish.startsWith("fixed:") || d.dish.startsWith("breakfast:") ? null : d.dish;
    return id ? recipeName(locale, id) : null;
  }).filter(Boolean))].join(", ");

  const setBought = (row: ShopRow, bought: boolean) => update((s) => {
    const purchases = { ...s.purchases };
    if (bought) purchases[row.key] = { status: "bought", updatedAt: new Date().toISOString() };
    else delete purchases[row.key];
    return { ...s, purchases };
  });
  const listRows = rows.filter((r) => filter === "super" ? isSupermarketRow(r)
    : filter === "open" ? !isChecked(rowStatus(r)) : true);
  const listText = () => DEPARTMENTS.flatMap((d) => {
    const items = rows.filter((r) => r.department === d.id && !isChecked(rowStatus(r)));
    return items.length ? [d.names[locale], ...items.map((r) => `- ${rowName(locale, r)}${r.unit ? ` ${qty(r, r.toBuy)}` : ""}`)] : [];
  }).join("\n");

  const cell = (label: string) => <span className="text-xs font-bold uppercase text-ink/45 lg:hidden">{label}</span>;
  const columns = picnicConnected
    ? "lg:grid-cols-[minmax(11rem,1.3fr)_5rem_7rem_minmax(0,2fr)_minmax(0,2fr)_6rem_6rem]"
    : "lg:grid-cols-[minmax(11rem,1.3fr)_5rem_7rem_minmax(0,3fr)_6rem_6rem]";
  const radio = (row: ShopRow, choice: Choice, label: string) => (
    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
      <input type="radio" name={`buy-${row.key}`} className="h-5 w-5 accent-[#C0562F]"
        disabled={Boolean(row.purchase) || (choice !== "skip" && row.toBuy <= 0)}
        checked={row.choice === choice && (choice === "skip" || row.toBuy > 0)}
        onChange={() => choose({ [row.key]: choice })} />
      <span className="lg:sr-only">{label}</span>
    </label>
  );

  return (
    <section className="mt-3">
      <div className="flex gap-1.5" role="group" aria-label={t(locale, "shop.title")}>
        {(["order", "check"] as const).map((v) => (
          <button key={v} aria-pressed={list === v} onClick={() => { setList(v); window.scrollTo(0, 0); }}
            className={`min-h-12 flex-1 rounded-2xl px-4 font-display text-lg ring-1 sm:flex-none ${
              list === v ? "bg-deepgreen text-cream ring-deepgreen" : "bg-white/70 text-deepgreen ring-sand"}`}>
            {t(locale, v === "order" ? "list.order" : "list.check")}
          </button>
        ))}
      </div>
      {list === "order" && messages.map((m) => (
        <p key={m} role="status" className="mt-3 rounded-2xl bg-parchment p-3 text-sm font-semibold text-deepgreen">{m}</p>
      ))}

      {list === "order" && (
        <div className="card mt-3 p-4">
          <button className="btn-primary" disabled={busy || !rows.some(open)} onClick={compare}>
            {busy && !found ? t(locale, "shop.picnicSearching") : t(locale, "online.compare", { n: rows.filter(open).length })}
          </button>
          {found && (
            <>
              <div className="mt-3 flex flex-wrap gap-2" role="group">
                {(["cheapest", ...(picnicConnected ? SHOPS : [])] as const).map((p) => (
                  <button key={p} className="chip min-h-11" onClick={() => preferShop(p)}>
                    {p === "cheapest" ? t(locale, "online.cheapest") : t(locale, "online.allAt", { shop: NAME[p] })}
                  </button>
                ))}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table data-testid="totals" className="min-w-[20rem] rounded-2xl bg-olive/10 text-right text-deepgreen ring-1 ring-olive">
                  <thead>
                    <tr>
                      <th className="p-2" />
                      {shops.map((s) => <th key={s} className="p-2">{NAME[s]}</th>)}
                      <th className="p-2">{t(locale, "online.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposal && (
                      <tr>
                        <th className="p-2 text-left font-semibold">{t(locale, "online.proposal")}</th>
                        {shops.map((s) => <td key={s} className="p-2">{eur(proposal[s])}</td>)}
                        <td className="p-2">{eur(shops.reduce((a, s) => a + proposal[s], 0))}</td>
                      </tr>
                    )}
                    <tr className="font-bold">
                      <th className="p-2 text-left">{t(locale, "online.now")}</th>
                      {shops.map((s) => <td key={s} className="p-2">{eur(now(s))}</td>)}
                      <td className="p-2">{eur(shops.reduce((a, s) => a + now(s), 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-xs text-ink/55">{t(locale, "online.noFees")}</p>
            </>
          )}

          <div className={`mt-4 hidden gap-2 border-b border-sand pb-1 text-xs font-bold uppercase text-olive lg:grid ${columns}`}>
            <span>{t(locale, "col.item")}</span><span>{t(locale, "col.need")}</span><span>{t(locale, "col.home")}</span>
            {shops.map((s) => <span key={s}>{NAME[s]}</span>)}
            <span>{t(locale, "col.super")}</span><span>{t(locale, "col.skip")}</span>
          </div>
          <ul className="divide-y divide-sand/70">
            {rows.map((row) => {
              const status = rowStatus(row);
              const unsure = found && open(row) && !row.choice;
              return (
                <li key={row.key} data-testid={`row-${row.key}`} className={`grid grid-cols-2 gap-2 py-3 lg:items-center ${columns}`}>
                  <span className="col-span-2 lg:col-span-1">
                    <span className="font-semibold">{rowName(locale, row)}</span>
                    {unsure && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">{t(locale, "online.toChoose")}</span>}
                    {(status === "picnic" || status === "knuspr" || status === "bought") && (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-900">
                        {t(locale, `status.${status}` as DictKey)}
                        <button className="ml-1 underline" onClick={() => setBought(row, false)}>{t(locale, "week.undo")}</button>
                      </span>
                    )}
                    <span className="block text-xs text-ink/55">{dishes(row)}</span>
                  </span>
                  <span className="text-sm">{cell(t(locale, "col.need"))} {row.needed != null && row.unit ? qty(row, row.needed) : "—"}</span>
                  <span className="text-sm">
                    {cell(t(locale, "col.home"))}
                    {row.stock > 0 ? (
                      <label className="flex min-h-11 items-center gap-2 font-semibold">
                        <input type="checkbox" className="h-5 w-5 accent-[#C0562F]" checked={row.useHome}
                          onChange={(e) => update((s) => {
                            const noHome = { ...s.noHome };
                            if (e.target.checked) delete noHome[row.key]; else noHome[row.key] = true;
                            return { ...s, noHome };
                          })} />
                        {qty(row, row.stock)}
                      </label>
                    ) : <span className="text-ink/40"> —</span>}
                  </span>
                  {shops.map((s) => {
                    const candidates = found?.[s][row.key] ?? [];
                    const p = pick(s, row);
                    const busyRow = !open(row);
                    return (
                      <span key={s} className={`col-span-2 min-w-0 rounded-2xl p-2 ring-1 lg:col-span-1 ${
                        row.choice === s && !busyRow ? "bg-olive/10 ring-olive" : "ring-sand"}`}>
                        <label className="flex items-center gap-2 text-sm font-bold text-deepgreen">
                          <input type="radio" name={`buy-${row.key}`} className="h-5 w-5 accent-[#C0562F]"
                            disabled={busyRow || !p} checked={row.choice === s && !busyRow}
                            onChange={() => choose({ [row.key]: s })} />
                          {NAME[s]}
                          {p && !busyRow && <span>{p.packs} × {eur(p.candidate.displayPriceCents)} = {eur(p.cents)}</span>}
                        </label>
                        {found && !busyRow && (
                          <span className="mt-1 flex gap-1">
                            <select className="input min-w-0 !py-1 text-sm" aria-label={`${NAME[s]} ${rowName(locale, row)}`}
                              value={p?.candidate.id ?? ""} onChange={(e) => saveProduct(s, row, e.target.value)}>
                              <option value="">{t(locale, candidates.length ? "online.toChoose" : "online.notFound")}</option>
                              {candidates.map((c) => (
                                <option key={c.id} value={c.id}>{c.name} · {c.unitQuantity} · {eur(c.displayPriceCents)}</option>
                              ))}
                            </select>
                            <button type="button" className="chip shrink-0 !px-3" aria-label={t(locale, "online.searchOther")}
                              title={t(locale, "online.searchOther")} disabled={busy} onClick={() => searchAgain(s, row)}>🔍</button>
                          </span>
                        )}
                      </span>
                    );
                  })}
                  {radio(row, "super", t(locale, "col.super"))}
                  {radio(row, "skip", t(locale, "col.skip"))}
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex gap-2">
            <input className="input" placeholder={t(locale, "shop.addCustom")} aria-label={t(locale, "shop.addCustom")}
              value={customName} onChange={(e) => setCustomName(e.target.value)} />
            <button className="btn-ghost shrink-0" onClick={() => {
              if (!customName.trim()) return;
              update((s) => ({ ...s, customItems: [...s.customItems, { id: uid(), name: customName.trim(), qty: 1 }] }));
              setCustomName("");
            }}>{t(locale, "common.add")}</button>
          </div>
          {staples.length > 0 && (
            <p className="mt-3 text-sm text-ink/70"><strong>{t(locale, "online.checkHome")}:</strong> {staples.join(", ")}</p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {picnicConnected && (
              <button className="btn-primary" disabled={busy || !basket("picnic").length} onClick={() => fillCart("picnic")}>
                {t(locale, "online.addPicnic", { n: basket("picnic").length })}
              </button>
            )}
            <button className="btn-primary" disabled={busy || !basket("knuspr").length || !knusprConnected} onClick={() => fillCart("knuspr")}>
              {t(locale, "online.addKnuspr", { n: basket("knuspr").length })}
            </button>
            <button className="btn-ghost" onClick={() => { setList("check"); window.scrollTo(0, 0); }}>
              {t(locale, "list.review")}
            </button>
          </div>
          {basket("knuspr").length > 0 && (
            <details className="mt-3 rounded-2xl bg-parchment/70 p-4" open={!knusprConnected}>
              <summary className="cursor-pointer font-semibold text-deepgreen">
                {t(locale, "online.knusprList", { n: basket("knuspr").length, total: eur(basket("knuspr").reduce((a, r) => a + pick("knuspr", r)!.cents, 0)) })}
              </summary>
              <p className="mt-1 text-sm text-ink/75">{t(locale, "online.knusprHow")}</p>
              <ul className="mt-2">
                {basket("knuspr").map((r) => (
                  <li key={r.key}>
                    <a className="block min-h-11 py-2 font-semibold text-deepgreen underline" target="_blank" rel="noreferrer"
                      href={pick("knuspr", r)!.candidate.url}>
                      {pick("knuspr", r)!.packs} × {pick("knuspr", r)!.candidate.name}
                    </a>
                  </li>
                ))}
              </ul>
              <button className="btn-ghost mt-2" onClick={() => markOrdered("knuspr", basket("knuspr"))}>
                {t(locale, "online.knusprDone")}
              </button>
            </details>
          )}
        </div>
      )}

      {list === "check" && (
        <div className="card mt-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "super", "open"] as const).map((f) => (
              <button key={f} aria-pressed={filter === f} className={`chip min-h-11 ${filter === f ? "chip-on" : ""}`}
                onClick={() => setFilter(f)}>
                {t(locale, `filter.${f}` as DictKey)}
              </button>
            ))}
            <button className="chip min-h-11" onClick={async () => {
              if (navigator.share) await navigator.share({ title: "Tavola", text: listText() }).catch(() => {});
              else { await navigator.clipboard?.writeText(listText()); setCopied(true); }
            }}>{copied ? t(locale, "shop.copied") : t(locale, "shop.share")}</button>
          </div>
          {DEPARTMENTS.map((d) => {
            const items = listRows.filter((r) => r.department === d.id);
            if (!items.length) return null;
            return (
              <div key={d.id} className="mt-4">
                <h3 className="text-sm font-bold uppercase tracking-wide text-olive">{d.names[locale]}</h3>
                <ul className="divide-y divide-sand/70">
                  {items.map((row) => {
                    const status = rowStatus(row);
                    const checked = isChecked(status);
                    return (
                      <li key={row.key}>
                        <label className="flex min-h-[52px] items-center gap-3 py-2">
                          <input type="checkbox" className="h-7 w-7 shrink-0 accent-[#C0562F]" checked={checked}
                            disabled={checked && status !== "bought"}
                            onChange={(e) => setBought(row, e.target.checked)} />
                          <span className={checked ? "opacity-55" : ""}>
                            <span className={`font-semibold ${status === "bought" ? "line-through" : ""}`}>{rowName(locale, row)}</span>
                            {row.unit && <span className="ml-2 text-sm">{qty(row, row.toBuy > 0 ? row.toBuy : row.needed ?? 0)}</span>}
                            <span className="block text-xs text-ink/60">
                              {status === "toOrder"
                                ? t(locale, "status.toOrder", { shop: NAME[row.choice as Shop] })
                                : t(locale, `status.${status}` as DictKey)}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          <PutAway locale={locale} rows={pendingRows(rows, "super")} title={t(locale, "pantry.fromShop")} update={update} />
          {staples.length > 0 && (
            <p className="mt-3 text-sm text-ink/70"><strong>{t(locale, "online.checkHome")}:</strong> {staples.join(", ")}</p>
          )}
        </div>
      )}
    </section>
  );
}

function recipeName(locale: Locale, id: string) {
  return recipeById(id)?.names[locale] ?? null;
}
