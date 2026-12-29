import { describe, expect, it } from "vitest";
import { bestOption, parseSize, priceFor } from "../src/lib/shops";
import { parseKnusprProducts } from "../src/lib/knuspr";

const cand = (id: string, unitQuantity: string, cents: number, score = 100) =>
  ({ id, name: id, brand: null, unitQuantity, displayPriceCents: cents, unitPrice: null, boughtBefore: false, score });

describe("parseSize", () => {
  it("reads shop size texts", () => {
    expect(parseSize("350 g")).toEqual({ qty: 350, unit: "g" });
    expect(parseSize("1,5 l")).toEqual({ qty: 1500, unit: "ml" });
    expect(parseSize("ca. 1 kg")).toEqual({ qty: 1000, unit: "g" });
    expect(parseSize("10 Stk")).toEqual({ qty: 10, unit: "pc" });
    expect(parseSize("4 x 125 g")).toEqual({ qty: 500, unit: "g" });
    expect(parseSize("6 Stück")).toEqual({ qty: 6, unit: "pc" });
    expect(parseSize("1 Bund")).toBeNull();
  });
});

describe("priceFor", () => {
  it("buys enough packs of that product to cover the need", () => {
    expect(priceFor(cand("a", "250 g", 200), { toBuy: 600, unit: "g", packs: 1 }))
      .toEqual({ packs: 3, cents: 600, covered: 750 });
  });
  it("falls back to the planned packs when the size cannot be compared", () => {
    expect(priceFor(cand("a", "1 Bund", 100), { toBuy: 600, unit: "g", packs: 2 }))
      .toEqual({ packs: 2, cents: 200, covered: null });
  });
});

describe("bestOption", () => {
  it("never orders a spread for an avocado, but any plain yoghurt is yoghurt", () => {
    expect(bestOption([cand("Tartex Avocado Abendbrotaufstrich", "140 g", 199)], { toBuy: 2, unit: "pc", packs: 2, key: "avocado" }, "Avocado")).toBeNull();
    expect(bestOption([cand("Bio Naturjoghurt", "500 g", 99)], { toBuy: 500, unit: "g", packs: 1 }, "Joghurt")).not.toBeNull();
  });
  it("skips seasoning mixes, flavoured yoghurt and ready meals", () => {
    const pick = (name: string, term: string) => bestOption([cand(name, "500 g", 99)], { toBuy: 300, unit: "g", packs: 1 }, term);
    expect(pick("Ostmann Let's Do Avocado", "Avocado")).toBeNull();
    expect(pick("BIO Griechischer Joghurt Vanille", "Griechischer Joghurt")).toBeNull();
    expect(pick("iglo Veggie Love Kürbis Quinoa", "Quinoa")).toBeNull();
    expect(pick("Alnavit BIO Chia-Quinoa Brötchen", "Quinoa")).toBeNull();
    expect(pick("Tortellini Ricotta Spinat", "Ricotta")).toBeNull();
    expect(pick("Weizenbrötchen 4 Stück", "Brötchen")).not.toBeNull();
  });
  it("never orders soap for an avocado", () => {
    expect(bestOption([cand("CD milde Seife Avocado", "125 g", 79)], { toBuy: 2, unit: "pc", packs: 2, key: "avocado" }, "Avocado")).toBeNull();
  });

  it("takes the cheaper total for the needed quantity among matching names", () => {
    const need = { toBuy: 1000, unit: "g" as const, packs: 2 };
    const best = bestOption([cand("Milch klein", "250 g", 150), cand("Milch groß", "1 kg", 450), cand("Banane", "1 kg", 50)], need, "Milch");
    expect(best?.candidate.id).toBe("Milch groß");
  });
});

describe("parseKnusprProducts", () => {
  const product = (id: number, name: string, extra = {}) => ({
    productId: id, productName: name, textualAmount: "1 l", brand: "B", inStock: true,
    link: `?productPopup=${id}-x`, price: { full: 1.49 }, pricePerUnit: { full: 1.49 }, ...extra,
  });
  it("maps price in cents and product link, drops sold out and unrelated products", () => {
    const out = parseKnusprProducts({ data: { productList: [
      product(1, "Frische Milch"), product(2, "Milch", { inStock: false }), product(3, "Bananen", { brand: "X" }),
    ] } }, "Milch");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "1", displayPriceCents: 149, unitQuantity: "1 l", url: "https://www.knuspr.de/?productPopup=1-x" });
  });
  it("drops sponsored products and stays in the right aisle", () => {
    const aisle = (name: string) => ({ categories: [{ level: 0, name }] });
    const out = parseKnusprProducts({ data: { productList: [
      product(1, "Paprika Chips", aisle("Snacks")),
      product(2, "Paprika Ad", { ...aisle("Obst & Gemüse"), badge: [{ slug: "promoted" }] }),
      product(3, "Spitzpaprika", aisle("Obst & Gemüse")),
    ] } }, "Paprika", "vegetables");
    expect(out.map((c) => c.id)).toEqual(["3"]);
  });
  it("returns nothing for an unexpected answer", () => {
    expect(parseKnusprProducts({ status: 500 }, "Milch")).toEqual([]);
  });
});
