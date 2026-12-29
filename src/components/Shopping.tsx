"use client";
// Shopping: the app orders what it is sure of, the rest is one list.
import { useEffect, useRef, useState } from "react";
import { recipeById, stapleNeeds, type InventoryItem, type Locale, type PlanSlot } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";
import { DEPARTMENTS } from "@/lib/grocery";
import { placeOrder, type Shop } from "@/lib/order";
import { isChecked, isSupermarketRow, rowColumns, rowStatus, shopRows, type ShopRow } from "@/lib/shopping";
import { eur, fmtQty, uid } from "@/lib/format";
import { ingredientById } from "@/lib/recipes";
import type { HouseholdState } from "@/lib/state";
import { addToCart, orderable, pickFor, record, search, type Found } from "./runOrder";
import PutAway, { pendingRows } from "./PutAway";
import Arrival from "./Arrival";
import { rowName } from "./rowName";

const NAME: Record<Shop, string> = { picnic: "Picnic", knuspr: "Knuspr" };
const COLS = "grid grid-cols-[1.5rem_minmax(0,1fr)_repeat(4,3.25rem)] items-center gap-x-1.5 sm:grid-cols-[1.75rem_minmax(0,1fr)_repeat(4,6rem)] sm:gap-x-3";
// search results survive switching tabs
const cache: Partial<Record<Shop, Found>> = {};
const keep = (shop: Shop, found: Found) => { cache[shop] = found; };

export default function Shopping({ locale, state, slots, stock, update, connected, autoRun, onAutoRun, goWeek }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  /** what will be at home for this week's cooking */
  stock: InventoryItem[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  /** null while still checking */
  connected: Record<Shop, boolean | null>;
  autoRun: boolean; onAutoRun: () => void; goWeek: () => void;
}) {
  const shop: Shop = state.settings.shop ?? "picnic";
  const other: Shop = shop === "picnic" ? "knuspr" : "picnic";
  const [found, setFound] = useState<Found>(cache[shop] ?? {});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [compared, setCompared] = useState("");
  const [links, setLinks] = useState<{ name: string; url: string; packs: number }[]>([]);
  const [all, setAll] = useState(true);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  const rows = shopRows({ ...state, inventory: stock }, slots);
  const toOrder = rows.filter(orderable);

  async function run() {
    setBusy(true); setMessage(""); setLinks([]);
    if (shop === "picnic" && !connected.picnic) {
      setMessage(t(locale, "order.connect", { shop: NAME[shop] })); setBusy(false); return;
    }
    const result = await search(shop, toOrder);
    if (result.error) {
      setMessage(t(locale, shop === "knuspr" ? "online.knusprFailed" : result.error === "blocked" ? "shop.picnicBlocked" : "shop.picnicFailed"));
      setBusy(false); return;
    }
    keep(shop, result.found); setFound(result.found);
    const lines = toOrder.flatMap((row) => {
      const pick = pickFor(state, shop, row, result.found);
      return pick ? [{ row, pick }] : [];
    });
    let taken = lines;
    if (connected[shop]) {
      const { added, blocked } = await addToCart(shop, lines);
      taken = lines.filter((l) => added.has(l.row.key));
      setMessage(blocked ? t(locale, "shop.picnicBlocked")
        : taken.length ? t(locale, "order.done", { n: taken.length, shop: NAME[shop] })
        : t(locale, "online.cartFailed", { shop: NAME[shop] }));
    } else {
      setLinks(lines.map((l) => ({ name: l.pick.candidate.name, url: l.pick.candidate.url ?? "", packs: l.pick.packs })));
      setMessage(t(locale, "order.links"));
    }
    if (taken.length) update((s) => placeOrder(s, shop, Object.fromEntries(taken.map((l) => [l.row.key, record(shop, l.row, l.pick)]))));
    setBusy(false);
  }

  // approving the menu fills the cart, once
  useEffect(() => {
    if (!autoRun || started.current || connected[shop] === null) return;
    started.current = true;
    onAutoRun();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (toOrder.length) void run();
  });

  async function compare() {
    setBusy(true); setCompared("");
    const usable = rows.filter((r) => r.toBuy > 0 && r.choice !== "skip");
    const [a, b] = await Promise.all([search(shop, usable), search(other, usable)]);
    const both = usable.flatMap((row) => {
      const x = pickFor(state, shop, row, a.found), y = pickFor(state, other, row, b.found);
      return x && y ? [[x.cents, y.cents]] : [];
    });
    setCompared(a.error || b.error ? t(locale, "shop.picnicFailed") : t(locale, "order.compared", {
      n: both.length, a: NAME[shop], x: eur(both.reduce((s, p) => s + p[0], 0)), b: NAME[other], y: eur(both.reduce((s, p) => s + p[1], 0)),
    }));
    setBusy(false);
  }

  if (!state.accepted) {
    return (
      <section className="card mt-5 p-8 text-center">
        <h1 className="font-display text-2xl text-deepgreen">{t(locale, "shop.title")}</h1>
        <p className="mt-2 text-ink/70">{t(locale, "shop.needFirst")}</p>
        <button className="btn-primary mt-5" onClick={goWeek}>{t(locale, "app.week")}</button>
      </section>
    );
  }

  const qty = (row: ShopRow, value: number) =>
    fmtQty((row.unit ?? "pc") === "pc" ? Math.ceil(value - 0.05) : value, row.unit ?? "pc");
  const setBought = (row: ShopRow, bought: boolean) => update((s) => {
    const purchases = { ...s.purchases };
    if (bought) purchases[row.key] = { status: "bought", updatedAt: new Date().toISOString() };
    else delete purchases[row.key];
    return { ...s, purchases };
  });
  const chooseProduct = async (row: ShopRow, id: string) => {
    update((s) => ({ ...s, productMemory: { ...s.productMemory, [row.key]: { ...s.productMemory[row.key], [shop]: id } } }));
    const candidate = (found[row.key] ?? []).find((c) => c.id === id);
    if (!candidate) return;
    // picking it means: put it in the cart
    setBusy(true);
    const pick = pickFor({ ...state, productMemory: { ...state.productMemory, [row.key]: { [shop]: id } } }, shop, row, found)!;
    const accepted = connected[shop] ? (await addToCart(shop, [{ row, pick }])).added.has(row.key) : true;
    if (accepted) update((s) => placeOrder(s, shop, { [row.key]: record(shop, row, pick) }));
    else setMessage(t(locale, "online.cartFailed", { shop: NAME[shop] }));
    setBusy(false);
  };

  const visible = rows.filter((r) => all || isSupermarketRow(r));
  const inList = rows.filter((r) => rowStatus(r) === "toBuy" || rowStatus(r) === "toOrder").length;
  const staples = stapleNeeds(slots, state.persons, state.fixedMeals)
    .map((x) => `${ingredientById.get(x.ingredientId)?.names[locale]} ${fmtQty(x.needed, x.unit)}`);
  const dishes = (row: ShopRow) => [...new Set(row.dishes.map((d) => recipeById(d.dish)?.names[locale]).filter(Boolean))].join(", ");
  const listText = () => DEPARTMENTS.flatMap((d) => {
    const items = rows.filter((r) => r.department === d.id && !isChecked(rowStatus(r)));
    return items.length ? [d.names[locale], ...items.map((r) => `- ${rowName(locale, r)}${r.unit ? ` ${qty(r, r.toBuy)}` : ""}`)] : [];
  }).join("\n");

  return (
    <section className="mt-3">
      {state.order && <Arrival locale={locale} state={state} slots={slots} update={update} />}
      {(!state.order || toOrder.length > 0) && (
        <div className="card p-5">
          <h2 className="font-display text-xl text-deepgreen">{t(locale, "order.title")}</h2>
          <p className="mt-1 text-sm text-ink/70">{t(locale, "order.sure")}</p>
          <button className="btn-primary mt-3" disabled={busy || !toOrder.length} onClick={run}>
            {busy ? t(locale, "order.running") : t(locale, "order.run", { shop: NAME[shop] })}
          </button>
        </div>
      )}
      {message && <p role="status" className="mt-3 rounded-2xl bg-parchment p-3 text-sm font-semibold text-deepgreen">{message}</p>}
      {links.length > 0 && (
        <details className="card mt-3 p-4">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-deepgreen">Knuspr · {links.length}</summary>
        <ul>
          {links.map((l) => (
            <li key={l.url}><a className="block min-h-11 py-2 font-semibold text-deepgreen underline" href={l.url} target="_blank" rel="noreferrer">{l.packs} × {l.name}</a></li>
          ))}
        </ul>
        </details>
      )}

      <div className="card mt-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-display text-xl text-deepgreen">{t(locale, "order.rest", { n: inList })}</h2>
          {([true, false] as const).map((v) => (
            <button key={String(v)} aria-pressed={all === v} className={`chip min-h-11 ${all === v ? "chip-on" : ""}`} onClick={() => setAll(v)}>
              {t(locale, v ? "filter.all" : "filter.super")}
            </button>
          ))}
        </div>
        <div className={`${COLS} mt-3 border-b border-sand pb-1 text-[10px] font-bold uppercase leading-tight text-ink/55 sm:text-xs`}>
          <span /><span />
          {(["col.need", "col.home", "col.online", "col.buy"] as const).map((k) => <span key={k} className="text-right">{t(locale, k)}</span>)}
        </div>
        {DEPARTMENTS.map((d) => {
          const items = visible.filter((r) => r.department === d.id);
          if (!items.length) return null;
          return (
            <div key={d.id} className="mt-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-olive">{d.names[locale]}</h3>
              <ul className="divide-y divide-sand/70">
                {items.map((row) => {
                  const status = rowStatus(row);
                  const checked = isChecked(status);
                  const arriving = (status === "picnic" || status === "knuspr") && !row.purchase?.stocked;
                  const candidates = found[row.key] ?? [];
                  const columns = rowColumns(row);
                  const amount = (v: number) => (!row.unit ? (v ? "✓" : "–") : v > 0 ? qty(row, v) : "–");
                  const searched = found[row.key];
                  return (
                    <li key={row.key} data-testid={`row-${row.key}`}>
                      <div className={`${COLS} min-h-[52px]`}>
                        <input type="checkbox" className="h-6 w-6 accent-[#C0562F]" aria-label={rowName(locale, row)}
                          checked={checked} disabled={checked && status !== "bought"}
                          onChange={(e) => setBought(row, e.target.checked)} />
                        <button type="button" className={`min-w-0 py-2 text-left ${checked ? "opacity-55" : ""}`}
                          aria-expanded={openRow === row.key} onClick={() => setOpenRow(openRow === row.key ? null : row.key)}>
                          <span className={`break-words text-sm font-semibold sm:text-base ${status === "bought" ? "line-through" : ""}`}>{rowName(locale, row)}</span>
                          {(status === "skip" || arriving) && (
                            <span className="block text-xs text-ink/60">
                              {arriving ? t(locale, "status.arriving", { shop: NAME[status as Shop] }) : t(locale, "status.skip")}
                            </span>
                          )}
                          {!row.purchase && row.toBuy > 0 && searched && (
                            <span className="block text-xs font-bold text-terracotta">
                              {t(locale, searched.length ? "row.choose" : "row.notFound")}
                            </span>
                          )}
                        </button>
                        {[columns.needed, columns.home, columns.online, columns.buy].map((v, i) => (
                          <span key={i} data-col={i} className={`text-right text-xs tabular-nums sm:text-sm ${i === 3 && v > 0 ? "font-bold text-deepgreen" : "text-ink/70"}`}>
                            {amount(v)}
                          </span>
                        ))}
                      </div>
                      {openRow === row.key && (
                        <div className="mb-2 ml-10 space-y-2 rounded-2xl bg-parchment/70 p-3">
                          <p className="text-xs text-ink/60">{dishes(row)}</p>
                          <div className="flex flex-wrap gap-2">
                            <button className="chip min-h-11" onClick={() => update((s) => {
                              const shopChoice = { ...s.shopChoice };
                              if (row.choice === "skip") delete shopChoice[row.key]; else shopChoice[row.key] = "skip";
                              return { ...s, shopChoice };
                            })}>{t(locale, row.choice === "skip" ? "row.unskip" : "row.skip")}</button>
                            {row.stock > 0 && (
                              <button className="chip min-h-11" onClick={() => update((s) => {
                                const noHome = { ...s.noHome };
                                if (row.useHome) noHome[row.key] = true; else delete noHome[row.key];
                                return { ...s, noHome };
                              })}>{t(locale, row.useHome ? "row.buyAll" : "row.useHome")}</button>
                            )}
                          </div>
                          {!row.purchase && candidates.length > 0 && (
                            <select className="input !py-1 text-sm" aria-label={t(locale, "row.product")} disabled={busy}
                              value="" onChange={(e) => chooseProduct(row, e.target.value)}>
                              <option value="">{t(locale, "row.product")}</option>
                              {candidates.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.unitQuantity} · {eur(c.displayPriceCents)}</option>)}
                            </select>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        <PutAway locale={locale} rows={pendingRows(rows, "super")} title={t(locale, "pantry.fromShop")} update={update} />
        {staples.length > 0 && <p className="mt-3 text-sm text-ink/70"><strong>{t(locale, "online.checkHome")}:</strong> {staples.join(", ")}</p>}
        <div className="mt-4 flex gap-2">
          <input className="input" placeholder={t(locale, "shop.addCustom")} aria-label={t(locale, "shop.addCustom")}
            value={customName} onChange={(e) => setCustomName(e.target.value)} />
          <button className="btn-ghost shrink-0" onClick={() => {
            if (!customName.trim()) return;
            update((s) => ({ ...s, customItems: [...s.customItems, { id: uid(), name: customName.trim(), qty: 1 }] }));
            setCustomName("");
          }}>{t(locale, "common.add")}</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="chip min-h-11" onClick={async () => {
            if (navigator.share) await navigator.share({ title: "Tavola", text: listText() }).catch(() => {});
            else { await navigator.clipboard?.writeText(listText()); setCopied(true); }
          }}>{copied ? t(locale, "shop.copied") : t(locale, "shop.share")}</button>
          {connected.picnic && (
            <button className="chip min-h-11" disabled={busy} onClick={compare}>{t(locale, "order.compare", { shop: NAME[other] })}</button>
          )}
        </div>
        {compared && <p role="status" className="mt-2 text-sm font-semibold text-deepgreen">{compared}</p>}
      </div>
    </section>
  );
}
