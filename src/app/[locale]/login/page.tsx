import Header from "@/components/Header";
import AuthForm from "@/components/AuthForm";
import { authConfigured } from "@/lib/auth/server";
import type { Locale } from "@/lib/core";
import { LOCALES } from "@/lib/i18n";
import { notFound } from "next/navigation";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const { locale: raw } = await params;
  const { auth_error } = await searchParams;
  if (!LOCALES.includes(raw as Locale)) notFound();
  const locale = raw as Locale;
  return (
    <>
      <Header locale={locale} path="/login" />
      <main className="mx-auto flex max-w-6xl justify-center px-4 py-14">
        <AuthForm locale={locale} mode="login" authConfigured={authConfigured}
          sessionExpired={auth_error === "session_expired"} />
      </main>
    </>
  );
}
