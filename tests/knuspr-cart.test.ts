import { describe, expect, it } from "vitest";
import { addToKnusprCart, cartCalls, codeFromAddress, findCartTool } from "../src/lib/knuspr-cart";

const lines = [{ key: "milk", productId: "11", packs: 2 }, { key: "egg", productId: "12", packs: 1 }];

describe("Knuspr cart", () => {
  it("accepts only the pasted address of this login", () => {
    expect(codeFromAddress("http://localhost:8765/callback?code=abc&state=s1", "s1")).toBe("abc");
    expect(codeFromAddress("http://localhost:8765/callback?code=abc&state=other", "s1")).toBeNull();
    expect(codeFromAddress("hello", "s1")).toBeNull();
  });
  it("fills a list-shaped or a one-product tool from its schema", () => {
    const batch = { name: "add_to_cart", inputSchema: { properties: { products: { items: { properties: { product_id: { type: "integer" }, quantity: { type: "integer" } } } } } } };
    expect(cartCalls(batch, lines)).toEqual([{ args: { products: [{ product_id: 11, quantity: 2 }, { product_id: 12, quantity: 1 }] }, lines }]);
    const single = { name: "cart_add_item", inputSchema: { properties: { productId: { type: "string" }, amount: { type: "number" } } } };
    expect(cartCalls(single, lines)?.map((c) => c.args)).toEqual([{ productId: "11", amount: 2 }, { productId: "12", amount: 1 }]);
    expect(findCartTool([{ name: "search_products" }, single])).toBe(single);
    expect(cartCalls({ name: "add_to_cart", inputSchema: { properties: { list: { type: "string" } }, required: ["list"] } }, lines)).toBeNull();
  });
  it("talks MCP: initialize, list, call", async () => {
    const seen: string[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      seen.push(body.method);
      const result = body.method === "tools/list"
        ? { tools: [{ name: "add_to_cart", inputSchema: { properties: { productId: { type: "integer" }, quantity: { type: "integer" } } } }] }
        : {};
      return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result })}\n`,
        { headers: { "content-type": "text/event-stream", "mcp-session-id": "x" } });
    }) as unknown as typeof fetch;
    expect(await addToKnusprCart("token", lines, fake)).toEqual(lines);
    expect(seen).toEqual(["initialize", "notifications/initialized", "tools/list", "tools/call", "tools/call"]);
  });
});
