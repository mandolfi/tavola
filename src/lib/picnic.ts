import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Picnic integration (CR20-21) via the unofficial `picnic-api` library
 * (MRVDH, MIT, v5.11.1 verified 2026-12-27: countryCode DE,
 * auth.login(email,password) -> authKey + optional SMS 2FA,
 * catalog.getSearchResults(query), cart.addProductToCart(id,count),
 * errors carry `blocked` when Picnic rate-limits the client).
 *
 * Rules: the password is used once for login and never stored or logged;
 * only the auth token is kept, AES-256-GCM encrypted with a server env
 * key. Without that key the feature is disabled — no insecure fallback.
 * Tavola fills the cart; it never places an order.
 */

export interface PicnicProductCandidate {
  id: string;
  name: string;
  brand: string | null;
  unitQuantity: string;
  displayPriceCents: number;
  unitPrice: string | null;
  boughtBefore: boolean;
  score: number;
}

export interface PicnicCartItemInput {
  key: string; // ingredientId or custom id
  searchTermDe: string;
  label: string;
  packs: number;
}

export interface PicnicPreviewLine {
  key: string;
  label: string;
  packs: number;
  candidates: PicnicProductCandidate[];
  selectedProductId: string | null;
  needsChoice: boolean;
  notFound: boolean;
}

export interface PicnicClientLike {
  auth: {
    login(username: string, password: string): Promise<{
      authKey: string;
      secondFactorAuthenticationRequired: boolean;
    }>;
    generate2FACode(channel: string): Promise<unknown>;
    verify2FACode(code: string): Promise<{ authKey: string }>;
    logout(): Promise<unknown>;
  };
  catalog: {
    getSearchResults(query: string): Promise<{
      products: {
        sections: {
          id: string;
          type: string;
          title: string | null;
          products: {
            id: string;
            name: string;
            brand: string | null;
            unitQuantity: string;
            displayPrice: number;
            unitPrice: string | null;
            isUnavailable: boolean;
          }[];
        }[];
      } | null;
    }>;
  };
  cart: {
    addProductToCart(productId: string, count?: number): Promise<{
      totalPrice: number;
      totalCount?: number;
      items?: unknown[];
    }>;
    getCart(): Promise<{ totalPrice: number; totalCount?: number; items?: unknown[] }>;
  };
}

export function picnicEncryptionConfigured(): boolean {
  return Boolean(parseEncryptionKey(process.env.TAVOLA_TOKEN_ENCRYPTION_KEY));
}

function parseEncryptionKey(raw: string | undefined): Buffer | null {
  if (!raw?.trim()) return null;
  const value = raw.trim();
  const candidates = [
    () => Buffer.from(value, "base64"),
    () => Buffer.from(value, "hex"),
  ];
  for (const make of candidates) {
    try {
      const key = make();
      if (key.length === 32) return key;
    } catch { /* try next */ }
  }
  return null;
}

export function encryptToken(token: string, rawKey = process.env.TAVOLA_TOKEN_ENCRYPTION_KEY): string {
  const key = parseEncryptionKey(rawKey);
  if (!key) throw new Error("picnic_encryption_not_configured");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptToken(payload: string, rawKey = process.env.TAVOLA_TOKEN_ENCRYPTION_KEY): string {
  const key = parseEncryptionKey(rawKey);
  if (!key) throw new Error("picnic_encryption_not_configured");
  const [version, iv, tag, encrypted] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !encrypted) throw new Error("picnic_token_invalid");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export async function createPicnicClient(authKey?: string): Promise<PicnicClientLike> {
  const mod = await import("picnic-api");
  const PicnicClient = (mod as { default?: unknown }).default ?? mod;
  const Ctor = PicnicClient as new (options: Record<string, unknown>) => PicnicClientLike;
  return new Ctor({ countryCode: "DE", authKey, timeout: 20000 });
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();

export function scoreCandidate(query: string, name: string, brand: string | null, boughtBefore: boolean): number {
  const q = norm(query);
  const hay = norm(`${brand ?? ""} ${name}`);
  if (!q || !hay) return 0;
  let score = 0;
  if (hay === q) score += 100;
  else if (hay.includes(q)) score += 70;
  const qTokens = q.split(" ").filter((t) => t.length > 2);
  const hayTokens = new Set(hay.split(" "));
  for (const token of qTokens) if (hayTokens.has(token)) score += 18;
  if (qTokens.length && qTokens.every((t) => hayTokens.has(t))) score += 25;
  if (boughtBefore) score += 22; // RFY section: bought before, shown in UI
  return score;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isBlockedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { blocked?: unknown; status?: unknown; message?: unknown };
  return e.blocked === true || e.status === 429
    || /blocked|too many requests|rate.?limit/i.test(String(e.message ?? ""));
}

/** Serial, spaced searches (Picnic blocks bursty clients). */
export async function previewPicnicCart(
  client: PicnicClientLike,
  items: PicnicCartItemInput[],
  delayMs = 400,
): Promise<PicnicPreviewLine[]> {
  const lines: PicnicPreviewLine[] = [];
  for (const [index, item] of items.entries()) {
    if (index > 0 && delayMs > 0) await sleep(delayMs);
    const result = await client.catalog.getSearchResults(item.searchTermDe);
    const byId = new Map<string, PicnicProductCandidate>();
    for (const section of result.products?.sections ?? []) {
      const boughtBefore = section.type === "RFY" || /opnieuw|erneut|wieder/i.test(section.title ?? section.id);
      for (const product of section.products) {
        if (product.isUnavailable) continue;
        const candidate: PicnicProductCandidate = {
          id: product.id,
          name: product.name,
          brand: product.brand,
          unitQuantity: product.unitQuantity,
          displayPriceCents: product.displayPrice,
          unitPrice: product.unitPrice,
          boughtBefore,
          score: scoreCandidate(item.searchTermDe, product.name, product.brand, boughtBefore),
        };
        const existing = byId.get(product.id);
        if (!existing || candidate.score > existing.score) byId.set(product.id, candidate);
      }
    }
    const candidates = [...byId.values()]
      .filter((c) => c.score > 0)
      // A product bought before wins over a generic exact-name match,
      // as long as it matches reasonably (score >= 55).
      .sort((a, b) => {
        const aPref = a.boughtBefore && a.score >= 55 ? 1 : 0;
        const bPref = b.boughtBefore && b.score >= 55 ? 1 : 0;
        return bPref - aPref || b.score - a.score
          || a.displayPriceCents - b.displayPriceCents;
      })
      .slice(0, 4);
    const best = candidates[0];
    const second = candidates[1];
    const needsChoice = Boolean(best && (
      best.score < 55 || (second && second.score >= best.score * 0.82 && !best.boughtBefore)
    ));
    lines.push({
      key: item.key,
      label: item.label,
      packs: item.packs,
      candidates,
      selectedProductId: best?.id ?? null,
      needsChoice,
      notFound: !best,
    });
  }
  return lines;
}

export interface PicnicAddResult {
  added: { key: string; productId: string; packs: number }[];
  failed: { key: string; reason: string }[];
  blocked: boolean;
  cartTotalCents: number | null;
  cartCount: number | null;
}

/** Add selected products serially; stop immediately when Picnic blocks. */
export async function addPicnicCart(
  client: PicnicClientLike,
  selections: { key: string; productId: string; packs: number }[],
  delayMs = 400,
): Promise<PicnicAddResult> {
  const added: PicnicAddResult["added"] = [];
  const failed: PicnicAddResult["failed"] = [];
  let cart: { totalPrice: number; totalCount?: number; items?: unknown[] } | null = null;
  for (const [index, selection] of selections.entries()) {
    if (index > 0 && delayMs > 0) await sleep(delayMs);
    try {
      cart = await client.cart.addProductToCart(selection.productId, selection.packs);
      added.push(selection);
    } catch (error) {
      if (isBlockedError(error)) {
        return {
          added,
          failed: [...failed, { key: selection.key, reason: "blocked" }],
          blocked: true,
          cartTotalCents: cart?.totalPrice ?? null,
          cartCount: cart?.totalCount ?? cart?.items?.length ?? null,
        };
      }
      failed.push({ key: selection.key, reason: "add_failed" });
    }
  }
  if (!cart) {
    try { cart = await client.cart.getCart(); } catch { cart = null; }
  }
  return {
    added,
    failed,
    blocked: false,
    cartTotalCents: cart?.totalPrice ?? null,
    cartCount: cart?.totalCount ?? cart?.items?.length ?? null,
  };
}
