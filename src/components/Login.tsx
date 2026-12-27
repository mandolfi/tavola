"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { translate, type Key } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

/** Same accounts as before: email and password, or Google. */
export default function Login({ locale, reload }: { locale: Locale; reload: () => Promise<void> }) {
  const t = (key: Key) => translate(locale, key);
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const attempt = async (run: () => Promise<unknown>) => {
    setBusy(true); setFailed(false);
    try {
      const result = (await run()) as { error?: unknown } | undefined;
      if (result?.error) throw new Error("auth");
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => attempt(() => authClient.signIn.social({
        provider: "google", callbackURL: `${window.location.origin}/app`, errorCallbackURL: `${window.location.origin}/`,
      }))}>{t("google")}</button>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const ok = await attempt(() => signup
          ? authClient.signUp.email({ email, password, name: email.split("@")[0] })
          : authClient.signIn.email({ email, password }));
        if (ok) await reload();
      }}>
        <input className="input" type="email" required autoComplete="email" aria-label={t("email")} placeholder={t("email")} value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" required minLength={8} autoComplete={signup ? "new-password" : "current-password"} aria-label={t("password")} placeholder={t("password")} value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn" disabled={busy}>{t(signup ? "signUp" : "enter")}</button>
      </form>
      {failed && <p role="alert" className="text-clay">{t("wrongPassword")}</p>}
      <button type="button" className="min-h-11 w-full text-sm underline" onClick={() => setSignup(!signup)}>{t(signup ? "haveAccount" : "signUp")}</button>
    </div>
  );
}
