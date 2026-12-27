# Tavola

Weekly family meal planning with optimized grocery carts.
EN (default) / IT / DE. Next.js App Router + TypeScript + Tailwind,
Neon Postgres + Neon Auth (email/password and Google SSO).

Tavola plans every meal around the household — who eats at home when,
combinable diets, likes/dislikes, allergies, and what is already in the
fridge/freezer/pantry with expiry dates — optimizes for a goal
(throw nothing away / balanced; spend-less, fewer-calories and fast are
disabled until sourced price/kcal/time data exists — no invented
estimates, CR24) — then builds the shopping list and, with the user's
own connected Picnic account, fills the real Picnic cart. The user
always confirms the order in the shop app; Tavola never stores
supermarket passwords and never places orders.

## Run locally (demo mode, no accounts needed)

```bash
npm install
npm run dev        # http://localhost:3000 -> /en
```

Without env vars the app runs in a clearly labelled **demo mode**:
a generic demo household, data in localStorage, full flow usable
(landing demo → login → week → swap/lock → accept → shopping list →
in-person list).

```bash
npm test           # vitest: optimizer, shopping, retailers, i18n parity
npm run typecheck
npm run lint
npm run build
node scripts/screenshots.mjs   # needs a server on :3100 + playwright chromium
```

## Tomorrow morning checklist (GitHub + Vercel + Neon, in order)

The owner's manual steps are grouped; everything else can be done with the
connected GitHub/Vercel access once these exist.

1. **GitHub**: create repo `mandolfi/tavola` (public is fine — code is
   sanitized, no personal data, no secrets; only `.env.example`).
   Then: `git remote add origin … && git push -u origin main`
   (local repo already has a clean initial commit).
2. **Neon**: create project `tavola` (EU/Frankfurt). In the SQL editor run
   `db/schema.sql` once (idempotent). Copy the connection string.
3. **Neon Auth**: enable Auth on the project; email/password on; add
   Google provider with the owner's own Google OAuth credentials
   (authorized redirect = the Neon Auth callback shown in the console).
   Add trusted domains: the Vercel production URL (and preview URL).
   Copy `NEON_AUTH_BASE_URL`; generate `NEON_AUTH_COOKIE_SECRET`
   (random, ≥ 32 chars).
4. **Vercel**: create project `tavola` in team **PropTech**, import the
   GitHub repo, framework Next.js (defaults fine).
5. **Env vars in Vercel** (Production + Preview), names from `.env.example`:
   `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`,
   `NEXT_PUBLIC_SITE_URL` (= production URL),
   `TAVOLA_TOKEN_ENCRYPTION_KEY` (32 random bytes, base64; encrypts the
   Picnic auth token at rest — without it Picnic stays disabled).
6. **One deploy**, then verify: landing EN/IT/DE, sign up with email,
   sign in with Google, create household, invite code, second account
   (partner) joins with the code and sees the same family/plan/list,
   export JSON, delete account.
7. **Retailers (verified 2026-12-27)**: Picnic cart is real via the
   unofficial `picnic-api` library (MIT) with the user's own account —
   password used once, only the encrypted auth token stored, order
   confirmed in the Picnic app. Knuspr's official MCP requires OAuth
   (unauthenticated initialize = 401), so no Knuspr prices until an
   OAuth connection is built. REWE's public search returns no prices
   without market/session, so REWE is list + handoff only. No estimated
   prices anywhere.

## Structure

- `src/lib/core.ts` — optimizer, shopping list, real-quote comparison (pure, tested)
- `src/lib/recipes.ts` — 55 recipes, 96 ingredients, names/steps EN/IT/DE
- `src/lib/i18n.ts` — UI dictionaries (parity-tested) + legal texts
- `src/lib/retailers.ts` + `src/lib/picnic.ts` — retailer reality + Picnic cart
- `src/components/TavolaApp.tsx` — app: week / at home / family / shopping / account
- `src/app/[locale]/` — landing, login, signup, privacy, terms, app
- `db/schema.sql` — idempotent schema (households, members, invites,
  profiles, inventory, plans, lists, comparisons, state sync)
- `docs/PRD.md` — implemented spec and known limits

Photos: Unsplash (free licence), served from the Unsplash CDN, source slugs
in `src/lib/images.ts`.


## TheMealDB recipes

Real recipes come from [TheMealDB](https://www.themealdb.com) via
`/api/recipes/themealdb` (12h server cache, timeout, local-catalogue
fallback). `THEMEALDB_API_KEY` defaults to the public test key `1`
(development/education); **a public release needs a supporter key**.
External recipes are never marked kid-friendly, names/instructions stay
in the original language, no minutes/kcal are shown (TheMealDB has none), and every
recipe links back to its source.
