# Tavola — PRD (implemented spec, v0.1 local build)

> **Superseded in part by CR18–24 (2026-12-27, docs/feedback-2026-12-27.md):**
> no invented estimates anywhere. Estimated pack prices, retailer factors,
> delivery fees, minimum orders, kcal/protein/minutes and estimated cart
> totals described below were removed. Prices/totals come only from a real
> connected shop (Picnic account via the unofficial `picnic-api` library;
> Knuspr MCP needs OAuth, verified 401 without it; REWE public endpoints
> return no prices). Low-cost/low-calorie/quick objectives are disabled
> until sourced data exists. Quantities are declared planning assumptions.


Date: 2026-12-27. Status: complete local build, not yet deployed.
Stack: Next.js App Router + TypeScript + Tailwind; Neon Postgres +
Neon Auth ready via env; demo mode when auth env is absent.

## Product

For families (potentially many users): plan the whole week of meals,
optimize the grocery shopping, prepare the cart. Warm Mediterranean
design (terracotta/olive/cream/deep green), many kitchen photos,
mobile-first with bottom tab bar, overview before detail.

## Implemented

1. **Languages** EN default, IT, DE: landing, auth, app, privacy/terms,
   recipe names/steps, ingredient names. Key parity enforced by test.
   SEO metadata + hreflang alternates, sitemap, robots, manifest.
2. **Landing pre-login**: hero, interactive demo (goal switch regenerates
   a sample week with estimated total/kcal/leftovers — verified changing),
   how-it-works 4 steps, family/pantry/cart sections, photo gallery,
   FAQ, CTA. No fake testimonials, no invented pricing.
3. **Accounts & shared household**: Neon Auth email/password + Google
   (client + `/api/auth` proxy + route protection when configured),
   onboarding (create household / join by invite code), roles owner/member,
   state sync API with membership checks so two parents share the same
   family, inventory, plan and list. Export JSON, delete account data.
   Demo mode clearly labelled when env is missing.
4. **Family settings**: per person name, exact age stepper, likes/dislikes
   (chips + free text + suggestions), combinable diets (vegan, vegetarian,
   little meat, no gluten, fewer calories, high protein, no lactose,
   halal, kosher), allergies, presence per meal × weekday/weekend
   (e.g. kids at school for lunch). Portions scale by age.
5. **At home**: fridge/freezer/pantry, quick-add chips, search, exact
   quantity steppers, location, expiry quick buttons (today/+2d/+1w/+1m)
   + date picker, sorted by expiry, "use first"/expired badges,
   edit/remove. Inventory is subtracted from shopping and prioritized
   by the planner when expiring.
6. **Recipes & optimizer**: 55 recipes (13 breakfast, 20 lunch, 23 dinner,
   6 snack-capable), 96 ingredients with pack sizes and estimated DE pack
   prices, kcal/protein, allergens/diet tags. All meals of the week
   (breakfast/lunch/dinner, optional snack) respecting presence, combined
   diets, allergies, dislikes, inventory/expiry. Goals: throw nothing
   away, spend less, fewer calories, balanced, fast — tested to produce
   visibly different plans. Budget, max weekday minutes, vegetarian days.
   "Why this plan" explanations from real plan data; totals for cost,
   kcal/person/day, cooking time.
7. **Plan review**: week overview, meal detail (scaled ingredients, steps),
   swap with cost/kcal impact, lock, skip/eating out, servings override,
   regenerate unlocked only, totals recalculate immediately.
   "Accept plan" freezes and generates shopping.
8. **Shopping & carts**: aggregated list minus inventory, needed vs packs,
   grouped by department, tick-off, pack quantity edit, custom items,
   copy/share text. In-person mode in store-route order. Same basket
   compared at Picnic/Knuspr/REWE: products + delivery + minimum order +
   estimated final total, cheapest highlighted, split-cart only when it
   saves after double delivery. Cart preparation: substitution preference,
   delivery/pickup, slot, honest handoff ("log in yourself and buy").
   Retailer adapter architecture in `src/lib/retailers.ts`.

## Honest limits

- **Prices are estimated**, labelled as such everywhere. Retailer factors,
  delivery fees and minimums in `core.ts` are assumptions for comparison,
  not live data.
- **Knuspr** has an official MCP server (public search; cart needs the
  user's account). Adapter point prepared; auth flow NOT yet verified
  with a real account — phase 2 after deploy.
- **Picnic/REWE** publish no official APIs. No scraping/unofficial
  endpoints used. Their carts are estimated + handoff (open shop, copy
  list) until a legitimate integration exists.
- **No order is ever placed or simulated as placed.** Supermarket
  passwords are never stored.
- **Auth/DB not yet exercised against real Neon** (no external writes
  during the local build). Code follows the proven AI Teacher pattern;
  first real test is the morning checklist in README.
- Household sync v1 stores one JSONB state document per household
  (membership-checked); normalized tables exist in schema for reporting
  and future integrations. Concurrent edits are last-write-wins.
- Recipe nutrition/prices are plausible estimates, not lab/shop data.
  Allergen handling is best-effort; users must check labels (stated in
  Terms).
- No payments/pricing model yet; no email sending (invite is code-based);
  no push notifications for expiry (badges in-app only).

## Decisions taken without asking (defaults)

- Working name **Tavola**; repo suggestion `mandolfi/tavola`.
- Demo household is generic (Anna/Ben/Mia/Leo, labelled demo).
- Photos downloaded locally from Unsplash (free licence) so landing
  works offline; image optimizer disabled.
- Objectives kept: zero waste / low cost / low cal + balanced + quick.
- Invite = shareable code (no email infrastructure needed for v1).
