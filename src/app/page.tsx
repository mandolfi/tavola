import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOCALE_COOKIE, resolveLocale } from "@/lib/locale";

/** Root goes to the saved language; English only if never chosen.
 *  (The proxy normally redirects first; this is the safety net.) */
export default async function Home() {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  redirect(`/${resolveLocale(saved)}`);
}
