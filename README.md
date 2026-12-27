# Tavola

Weekly family meal planning with optimized grocery carts.
EN (default) / IT / DE. Next.js App Router + TypeScript + Tailwind,
Neon Postgres + Neon Auth (email/password and Google SSO).

Tavola plans every meal around the household — who eats at home when,
combinable diets, likes/dislikes, allergies, and what is already in the
fridge/freezer/pantry with expiry dates — optimizes for a goal
(throw nothing away / spend less / fewer calories / balanced / fast),
then compares the same basket at Picnic, Knuspr and REWE and prepares
the chosen cart. The user always logs in at the shop and buys themselves;
Tavola never stores supermarket passwords and never places orders.

## Run locally (demo mode, no accounts needed)

```bash
npm install
npm run dev        # http://localhost:3000 -> /en
```

Without env vars the app runs in a clearly labelled **demo mode**:
a generic demo household, data in localStorage, full flow usable
(landing demo → login → week → swap/lock → accept → cart comparison →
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
   optional `KNUSPR_MCP_URL=https://mcp.knuspr.de/mcp`.
6. **One deploy**, then verify: landing EN/IT/DE, sign up with email,
   sign in with Google, create household, invite code, second account
   (partner) joins with the code and sees the same family/plan/list,
   export JSON, delete account.
7. **Knuspr live cart (phase 2)**: verify the official MCP auth flow
   (https://www.knuspr.de/mcp-docs) with the owner's Knuspr account, then
   implement `knusprAdapter.prepareCart` in `src/lib/retailers.ts`.
   Picnic/REWE have no official APIs: they stay estimated + handoff
   unless a legitimate integration appears. Never store shop passwords.

## Structure

- `src/lib/core.ts` — optimizer, shopping list, retailer comparison (pure, tested)
- `src/lib/recipes.ts` — 55 recipes, 96 ingredients, names/steps EN/IT/DE
- `src/lib/i18n.ts` — UI dictionaries (parity-tested) + legal texts
- `src/lib/retailers.ts` — retailer adapters (Knuspr MCP point, estimated fallback)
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
in the original language, minutes/kcal are declared estimates, and every
recipe links back to its source.
