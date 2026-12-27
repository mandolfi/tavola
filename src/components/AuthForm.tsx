"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Locale } from "@/lib/core";
import { t } from "@/lib/i18n";
import { authClient } from "@/lib/auth/client";
import { rememberLocale } from "./LanguageSwitcher";

export default function AuthForm({
  locale, mode, authConfigured, sessionExpired = false,
}: { locale: Locale; mode: "login" | "signup"; authConfigured: boolean; sessionExpired?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(sessionExpired ? t(locale, "auth.sessionExpired") : "");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    rememberLocale(locale);
    if (!authConfigured) {
      localStorage.setItem("tavola-demo-user", email || "demo@tavola.local");
      router.push(`/${locale}/app`);
      return;
    }
    setBusy(true); setError("");
    try {
      const result = mode === "signup"
        ? await authClient.signUp.email({ email, password, name: name || email.split("@")[0] })
        : await authClient.signIn.email({ email, password });
      if ((result as { error?: unknown })?.error) throw new Error("auth");
      router.push(`/${locale}/app`);
      router.refresh();
    } catch {
      setError(t(locale, "auth.error"));
    } finally { setBusy(false); }
  }

  async function google() {
    rememberLocale(locale);
    if (!authConfigured) {
      localStorage.setItem("tavola-demo-user", "demo@tavola.local");
      router.push(`/${locale}/app`);
      return;
    }
    // Absolute callback on the current origin (trusted domain) and a
    // clean error landing page: a failed/expired verification must
    // return to login with a message, never raw JSON (CR35).
    const origin = window.location.origin;
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: `${origin}/${locale}/app`,
        errorCallbackURL: `${origin}/${locale}/login?auth_error=session_expired`,
      } as Parameters<typeof authClient.signIn.social>[0]);
      if ((result as { error?: unknown })?.error) throw new Error("auth");
    } catch {
      setError(t(locale, "auth.error"));
    }
  }

  return (
    <div className="card mx-auto w-full max-w-md p-6 sm:p-8">
      <h1 className="font-display text-3xl text-deepgreen">
        {t(locale, mode === "login" ? "auth.loginTitle" : "auth.signupTitle")}
      </h1>
      {!authConfigured && (
        <p className="mt-3 rounded-2xl bg-parchment p-3 text-sm text-ink/75">{t(locale, "auth.demoMode")}</p>
      )}
      <button onClick={google} className="btn-ghost mt-6 w-full" type="button">
        <span aria-hidden className="mr-2 font-display font-bold text-terracotta">G</span>
        {t(locale, "auth.google")}
      </button>
      <div className="my-4 flex items-center gap-3 text-sm text-ink/50">
        <span className="h-px flex-1 bg-sand" />{t(locale, "auth.or")}<span className="h-px flex-1 bg-sand" />
      </div>
      <form onSubmit={submit} className="space-y-4">
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="name">{t(locale, "auth.name")}</label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">{t(locale, "auth.email")}</label>
          <input id="email" type="email" required className="input" value={email}
            onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">{t(locale, "auth.password")}</label>
          <input id="password" type="password" required minLength={8} className="input" value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"} />
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button className="btn-primary w-full" disabled={busy} type="submit">
          {authConfigured ? t(locale, mode === "login" ? "auth.login" : "auth.signup") : t(locale, "auth.demoEnter")}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-ink/65">
        {mode === "login" ? t(locale, "auth.noAccount") : t(locale, "auth.haveAccount")}{" "}
        <Link className="font-semibold text-terracotta" href={`/${locale}/${mode === "login" ? "signup" : "login"}`}>
          {t(locale, mode === "login" ? "auth.signup" : "auth.login")}
        </Link>
      </p>
    </div>
  );
}
