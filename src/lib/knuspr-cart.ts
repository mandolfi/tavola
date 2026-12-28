// The customer's own Knuspr cart, through Knuspr's MCP server
// (https://mcp.knuspr.de/mcp) with OAuth 2.1 + PKCE.
//
// Knuspr only registers redirect addresses on the customer's own computer, so
// after the login the browser lands on a local page that does not load and the
// person pastes that address back into Tavola.
import { createHash, randomBytes } from "node:crypto";

export const KNUSPR_REDIRECT = "http://localhost:8765/callback";
const ISSUER = "https://identity.knuspr.de";
const MCP_URL = "https://mcp.knuspr.de/mcp";
const SCOPE = "openid email roles";

export interface KnusprClient { clientId: string; clientSecret?: string }
export interface KnusprTokens extends KnusprClient {
  accessToken: string; refreshToken?: string; expiresAt: number;
}

const b64url = (b: Buffer) => b.toString("base64url");

export async function startLogin(fetcher: typeof fetch = fetch) {
  const res = await fetcher(`${ISSUER}/connect/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Tavola", redirect_uris: [KNUSPR_REDIRECT],
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
      token_endpoint_auth_method: "client_secret_post", scope: SCOPE,
    }),
  });
  if (!res.ok) throw new Error(`knuspr_register_${res.status}`);
  const reg = await res.json() as { client_id: string; client_secret?: string };
  const verifier = b64url(randomBytes(48));
  const state = b64url(randomBytes(16));
  const url = `${ISSUER}/oauth2/authorize?${new URLSearchParams({
    response_type: "code", client_id: reg.client_id, redirect_uri: KNUSPR_REDIRECT, scope: SCOPE, state,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256",
    resource: MCP_URL,
  })}`;
  return { url, pending: { clientId: reg.client_id, clientSecret: reg.client_secret, verifier, state } };
}

/** The pasted address must be ours: right state, with a code. */
export function codeFromAddress(address: string, state: string): string | null {
  try {
    const url = new URL(address.trim());
    return url.searchParams.get("state") === state ? url.searchParams.get("code") : null;
  } catch { return null; }
}

async function token(client: KnusprClient, params: Record<string, string>, fetcher: typeof fetch): Promise<KnusprTokens> {
  const res = await fetcher(`${ISSUER}/oauth2/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      ...params, client_id: client.clientId, resource: MCP_URL,
      ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
    }),
  });
  if (!res.ok) throw new Error(`knuspr_token_${res.status}`);
  const data = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number };
  return {
    ...client, accessToken: data.access_token, refreshToken: data.refresh_token ?? params.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 300) * 1000,
  };
}

export const finishLogin = (
  pending: KnusprClient & { verifier: string }, code: string, fetcher: typeof fetch = fetch,
) => token({ clientId: pending.clientId, clientSecret: pending.clientSecret },
  { grant_type: "authorization_code", code, redirect_uri: KNUSPR_REDIRECT, code_verifier: pending.verifier }, fetcher);

export async function freshTokens(tokens: KnusprTokens, fetcher: typeof fetch = fetch): Promise<KnusprTokens> {
  if (tokens.expiresAt > Date.now() + 30_000) return tokens;
  if (!tokens.refreshToken) throw new Error("knuspr_login_expired");
  return token(tokens, { grant_type: "refresh_token", refresh_token: tokens.refreshToken }, fetcher);
}

/* ---------------- MCP ---------------- */

interface Rpc { result?: unknown; error?: { message?: string } }

function session(accessToken: string, fetcher: typeof fetch) {
  let id = 0;
  let sessionId: string | null = null;
  return async function call(method: string, params?: object, notify = false): Promise<unknown> {
    const res = await fetcher(MCP_URL, {
      method: "POST", signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...(notify ? {} : { id: ++id }), method, params }),
    });
    sessionId = res.headers.get("mcp-session-id") ?? sessionId;
    if (!res.ok) throw new Error(`knuspr_mcp_${res.status}`);
    if (notify) return null;
    const text = await res.text();
    const messages = (res.headers.get("content-type")?.includes("event-stream")
      ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5))
      : [text]).map((x) => JSON.parse(x) as Rpc & { id?: number });
    const reply = messages.find((m) => m.id === id) ?? messages[messages.length - 1];
    if (reply?.error) throw new Error(`knuspr_mcp: ${reply.error.message}`);
    return reply?.result;
  };
}

interface Schema {
  type?: string | string[]; properties?: Record<string, Schema>; items?: Schema; required?: string[];
}
export interface McpTool { name: string; description?: string; inputSchema?: Schema }
export interface CartLine { key: string; productId: string; packs: number }

export function findCartTool(tools: McpTool[]): McpTool | null {
  return tools.find((t) => /add.*(cart|basket)|(cart|basket).*add/i.test(t.name))
    ?? tools.find((t) => /(cart|basket)/i.test(t.name) && /\badd/i.test(t.description ?? "")) ?? null;
}

const isProductId = (k: string) => /^(product_?id|id|sku)$/i.test(k);
const isQuantity = (k: string) => /^(quantity|amount|count|qty|pieces)$/i.test(k);

/** Fill one object of the tool's schema for one product; null if it cannot. */
function fill(schema: Schema, line: CartLine): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  let hasId = false;
  for (const [key, prop] of Object.entries(schema.properties ?? {})) {
    const numeric = [prop.type].flat().some((x) => x === "integer" || x === "number");
    if (isProductId(key)) { out[key] = numeric ? Number(line.productId) : line.productId; hasId = true; }
    else if (isQuantity(key)) out[key] = line.packs;
    else if (schema.required?.includes(key)) return null;
  }
  return hasId ? out : null;
}

/** The calls needed to add all lines, read from the tool's own schema. */
export function cartCalls(tool: McpTool, lines: CartLine[]): { args: object; lines: CartLine[] }[] | null {
  const schema = tool.inputSchema;
  if (!schema?.properties) return null;
  for (const [key, prop] of Object.entries(schema.properties)) {
    if (prop.items?.properties) {
      const items = lines.map((l) => fill(prop.items!, l));
      return items.every(Boolean) ? [{ args: { [key]: items }, lines }] : null;
    }
  }
  const nested = Object.entries(schema.properties).find(([, p]) => p.properties);
  const calls = lines.map((line) => {
    const flat = fill(nested ? nested[1] : schema, line);
    return flat && { args: nested ? { [nested[0]]: flat } : flat, lines: [line] };
  });
  return calls.every(Boolean) ? calls as { args: object; lines: CartLine[] }[] : null;
}

export async function addToKnusprCart(accessToken: string, lines: CartLine[], fetcher: typeof fetch = fetch) {
  const call = session(accessToken, fetcher);
  await call("initialize", {
    protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "Tavola", version: "1.0" },
  });
  await call("notifications/initialized", undefined, true);
  const { tools = [] } = await call("tools/list", {}) as { tools?: McpTool[] };
  const tool = findCartTool(tools);
  const calls = tool && cartCalls(tool, lines);
  if (!tool || !calls) {
    // names and schemas only, to adapt the mapping: no customer data here
    console.warn("knuspr cart tool not understood", JSON.stringify(tools.map((t) => [t.name, t.inputSchema])).slice(0, 4000));
    throw new Error("knuspr_tool_unknown");
  }
  const added: CartLine[] = [];
  for (const { args, lines: part } of calls) {
    const result = await call("tools/call", { name: tool.name, arguments: args }) as { isError?: boolean; content?: unknown };
    if (result?.isError) console.warn("knuspr cart refused", tool.name, JSON.stringify(result.content).slice(0, 500));
    else added.push(...part);
  }
  return added;
}
