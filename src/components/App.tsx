"use client";
import { useEffect, useState } from "react";
import { todayIso } from "@/lib/dates";
import { LOCALES, translate, type Key } from "@/lib/i18n";
import { newMenu } from "@/lib/state";
import { useStore } from "@/lib/store";
import type { Locale } from "@/lib/types";
import Login from "./Login";
import Menu from "./Menu";
import More, { Family, Sharing } from "./More";
import Pantry from "./Pantry";
import Shopping from "./Shopping";
import { LocaleContext, Toggle } from "./ui";

const TABS = ["home", "menu", "shop", "more"] as const;
export type Tab = (typeof TABS)[number];

export default function App() {
  const { state, status, sync, local, inviteCode, update, reload } = useStore();
  const [tab, setTab] = useState<Tab>("home");
  const [locale, setLocale] = useState<Locale>("it");
  // first run: stays open while people are being added, until "done"
  const [setup, setSetup] = useState(false);
  const empty = state?.people.length === 0;
  useEffect(() => { if (empty) setSetup(true); }, [empty]);
  useEffect(() => {
    const saved = localStorage.getItem("tavola-lang") as Locale | null;
    if (saved && LOCALES.includes(saved)) setLocale(saved);
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const t = (key: Key) => translate(locale, key);
  const chooseLocale = (l: Locale) => { setLocale(l); localStorage.setItem("tavola-lang", l); };

  if (status !== "ready" || !state) {
    return (
      <main className="mx-auto max-w-sm space-y-4 p-6 pt-20">
        <h1 className="font-display text-4xl text-deepgreen">Tavola</h1>
        {status === "login" && <Login locale={locale} reload={reload} />}
        {status === "error" && <><p role="alert">{t("loadError")}</p><button className="btn" onClick={reload}>{t("retry")}</button></>}
      </main>
    );
  }

  const makeMenu = () => { update((s) => newMenu(s, todayIso(), Date.now() % 100000)); setTab("menu"); };
  const props = { state, update };

  if (setup || empty) {
    return (
      <LocaleContext.Provider value={locale}>
        <main className="mx-auto max-w-md space-y-3 px-4 py-8">
          <div className="flex gap-2">{LOCALES.map((l) => <Toggle key={l} on={locale === l} onClick={() => chooseLocale(l)}>{l.toUpperCase()}</Toggle>)}</div>
          <h2>{t("welcome")}</h2>
          <p className="text-ink/70">{t("welcomeHint")}</p>
          <Family {...props} />
          <button className="btn" disabled={!state.people.some((p) => p.name.trim())} onClick={() => setSetup(false)}>{t("done")}</button>
          {/* a second account joins the existing family instead of creating one */}
          {!local && <Sharing inviteCode={inviteCode} reload={reload} />}
        </main>
      </LocaleContext.Provider>
    );
  }

  return (
    <LocaleContext.Provider value={locale}>
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <header className="sticky top-0 z-10 -mx-4 bg-cream px-4 pb-2 pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-2xl font-bold text-deepgreen">Tavola</span>
            <span role="status" className={`text-xs ${sync === "failed" || sync === "conflict" ? "font-bold text-clay" : "text-ink/50"}`}>
              {t(sync === "failed" ? "saveError" : sync === "conflict" ? "conflict" : sync === "saving" ? "saving" : "saved")}
            </span>
          </div>
          <nav className="mt-2 grid grid-cols-4 gap-1">
            {TABS.map((id) => (
              <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}
                className={`min-h-12 rounded-full text-sm font-bold ring-1 ${tab === id ? "bg-deepgreen text-cream ring-deepgreen" : "bg-white text-deepgreen ring-sand"}`}>
                {t(id)}
              </button>
            ))}
          </nav>
        </header>
        {local && <p className="mt-2 rounded-xl bg-parchment px-3 py-1.5 text-xs font-semibold text-clay">{t("localMode")}</p>}
        <main className="mt-4">
          {tab === "home" && <Pantry {...props} makeMenu={makeMenu} />}
          {tab === "menu" && <Menu {...props} makeMenu={makeMenu} goShop={() => setTab("shop")} />}
          {tab === "shop" && <Shopping {...props} local={local} />}
          {tab === "more" && <More {...props} locale={locale} setLocale={chooseLocale} account={local ? null : { inviteCode, reload }} />}
        </main>
      </div>
    </LocaleContext.Provider>
  );
}
