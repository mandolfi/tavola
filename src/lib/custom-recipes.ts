// CR26 — the household's own recipe book ("Le tue ricette").
//
// Import format = the family's FamilyMealPlanner Excel (sheet "Meals").
// Parser choice: a small purpose-built XLSX reader (zip + sheet XML)
// instead of SheetJS — no extra bundle weight, no dependency with a
// history of CVEs to audit, and the format we must read is one flat
// table. CSV with the same headers works too. Everything stays inside
// the household state; nothing here is ever committed with real data.
//
// CR24 honesty: dishes without ingredients stay plannable but generate
// no shopping list and say so; ingredient quantities are only used when
// the source declares them (servings divisor declared, never invented).

import { INGREDIENTS, ingredientById, type Recipe } from "./recipes";

export type FrequencyUnit = "w" | "m" | "y";
export type RecipeTemperature = "WARM" | "COLD" | "BOTH" | "";

export interface CustomRecipe {
  id: string;
  source: "import" | "manual";
  name: string;
  meat: boolean;
  carbs: boolean;
  fish: boolean;
  vegetable: boolean;
  legume: boolean;
  dairy: boolean;
  other: boolean;
  temperature: RecipeTemperature;
  /** "Both", a member name, or "" — as in the Excel. */
  kids: string;
  frequencyNum: number;
  frequencyTime: FrequencyUnit;
  url: string;
  /** Raw ingredient text (comma list from Excel, or one per line). */
  ingredientsText: string;
  servings: number | null;
  quick: boolean;
  onePot: boolean;
  comfortFood: boolean;
  healthy: boolean;
  mealPrep: boolean;
  glutenFree: boolean;
  lactoseFree: boolean;
  vegetarian: boolean;
  vegan: boolean;
  mediterranean: boolean;
  prepTime: number | null;
  calories: number | null;
  notes: string;
  /** Member names this dish is NOT for (hard constraint). */
  incompatibleMembers: string[];
}

export const CUSTOM_RECIPE_HEADERS = [
  "name", "meat", "carbs", "fish", "vegetable", "legume", "dairy", "other",
  "temperature", "kids", "frequency num", "frequency time", "url",
  "ingredients_list", "servings", "quick", "one_pot", "comfort_food",
  "healthy", "meal_prep", "gluten_free", "lactose_free", "vegetarian",
  "vegan", "mediterranean", "prep_time", "calories", "notes",
  "incompatible_members",
] as const;

export function emptyCustomRecipe(id: string): CustomRecipe {
  return {
    id, source: "manual", name: "",
    meat: false, carbs: false, fish: false, vegetable: false,
    legume: false, dairy: false, other: false,
    temperature: "", kids: "", frequencyNum: 1, frequencyTime: "w",
    url: "", ingredientsText: "", servings: null,
    quick: false, onePot: false, comfortFood: false, healthy: false,
    mealPrep: false, glutenFree: false, lactoseFree: false,
    vegetarian: false, vegan: false, mediterranean: false,
    prepTime: null, calories: null, notes: "", incompatibleMembers: [],
  };
}

const norm = (s: unknown) =>
  String(s ?? "").toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "").trim();

export function normalizeCustomRecipe(raw: unknown, fallbackId: string): CustomRecipe | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CustomRecipe>;
  const base = emptyCustomRecipe(typeof r.id === "string" && r.id ? r.id : fallbackId);
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const out: CustomRecipe = {
    ...base,
    source: r.source === "import" ? "import" : "manual",
    name: String(r.name ?? "").trim(),
    temperature: (["WARM", "COLD", "BOTH"] as const).includes(r.temperature as never)
      ? (r.temperature as RecipeTemperature) : "",
    kids: String(r.kids ?? "").trim(),
    frequencyNum: num(r.frequencyNum) ?? 1,
    frequencyTime: (["w", "m", "y"] as const).includes(r.frequencyTime as never)
      ? (r.frequencyTime as FrequencyUnit) : "w",
    url: String(r.url ?? "").trim(),
    ingredientsText: String(r.ingredientsText ?? ""),
    servings: num(r.servings),
    prepTime: num(r.prepTime),
    calories: num(r.calories),
    notes: String(r.notes ?? ""),
    incompatibleMembers: Array.isArray(r.incompatibleMembers)
      ? r.incompatibleMembers.map((x) => String(x).trim()).filter(Boolean)
      : String(r.incompatibleMembers ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean),
  };
  for (const k of [
    "meat", "carbs", "fish", "vegetable", "legume", "dairy", "other",
    "quick", "onePot", "comfortFood", "healthy", "mealPrep", "glutenFree",
    "lactoseFree", "vegetarian", "vegan", "mediterranean",
  ] as const) out[k] = Boolean(r[k]);
  return out.name ? out : null;
}

export function normalizeCustomRecipes(raw: unknown): CustomRecipe[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomRecipe[] = [];
  raw.forEach((r, i) => {
    const recipe = normalizeCustomRecipe(r, `custom-${i + 1}`);
    if (!recipe || seen.has(recipe.id)) return;
    seen.add(recipe.id);
    out.push(recipe);
  });
  return out;
}

/* ---------------- table parsing (CSV + XLSX) ---------------- */

export interface ImportRowError { row: number; code: "missingName" | "duplicateInFile" | "badFrequency" }
export interface ImportPreview {
  recipes: CustomRecipe[];
  errors: ImportRowError[];
  withIngredients: number;
  withoutIngredients: number;
}

/** Split CSV text (comma or semicolon, quoted cells supported). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const xmlUnescape = (s: string) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Minimal XLSX reader: zip central directory + shared strings + sheet
 *  XML. Returns the "Meals" sheet when present, else the first sheet
 *  whose header row contains a name column, else the first sheet. */
export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // End of central directory record (scan from the end).
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not-xlsx");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map<string, { method: number; size: number; local: number }>();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    entries.set(name, { method, size, local });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  const readEntry = async (name: string): Promise<string | null> => {
    const entry = entries.get(name);
    if (!entry) return null;
    const nameLen = view.getUint16(entry.local + 26, true);
    const extraLen = view.getUint16(entry.local + 28, true);
    const start = entry.local + 30 + nameLen + extraLen;
    const data = bytes.subarray(start, start + entry.size);
    if (entry.method === 0) return decoder.decode(data);
    if (entry.method === 8) return decoder.decode(await inflateRaw(data));
    throw new Error("xlsx-compression");
  };

  const shared: string[] = [];
  const sharedXml = await readEntry("xl/sharedStrings.xml");
  if (sharedXml) {
    for (const si of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
        .map((m) => xmlUnescape(m[1])).join(""));
    }
  }

  // Sheet name -> target path via workbook + rels.
  const workbook = await readEntry("xl/workbook.xml") ?? "";
  const rels = await readEntry("xl/_rels/workbook.xml.rels") ?? "";
  const relTarget = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relTarget.set(m[1], m[2].replace(/^\//, "").replace(/^xl\//, ""));
  }
  const sheets: { name: string; path: string }[] = [];
  for (const m of workbook.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const target = relTarget.get(m[2]);
    if (target) sheets.push({ name: xmlUnescape(m[1]), path: `xl/${target}` });
  }
  if (!sheets.length) {
    for (const name of entries.keys()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) sheets.push({ name, path: name });
    }
  }
  if (!sheets.length) throw new Error("xlsx-no-sheet");

  const parseSheet = (xml: string): string[][] => {
    const rows: string[][] = [];
    for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const cellMatch of rowMatch[1].matchAll(/<c\s+([^>]*?)\/>|<c\s+([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = cellMatch[1] ?? cellMatch[2] ?? "";
        const inner = cellMatch[3] ?? "";
        const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "";
        let col = 0;
        for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
        col -= 1;
        const type = /t="([^"]+)"/.exec(attrs)?.[1];
        let value = "";
        if (type === "inlineStr") {
          value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
            .map((m) => xmlUnescape(m[1])).join("");
        } else {
          const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
          value = type === "s" ? (shared[Number(v)] ?? "")
            : type === "b" ? (v === "1" ? "TRUE" : "FALSE")
            : xmlUnescape(v);
        }
        while (cells.length < col) cells.push("");
        cells[col] = value;
      }
      if (cells.some((c) => c.trim())) rows.push(cells);
    }
    return rows;
  };

  const parsed: { name: string; rows: string[][] }[] = [];
  for (const sheet of sheets) {
    const xml = await readEntry(sheet.path);
    if (xml) parsed.push({ name: sheet.name, rows: parseSheet(xml) });
  }
  const meals = parsed.find((s) => norm(s.name) === "meals");
  if (meals) return meals.rows;
  const withName = parsed.find((s) =>
    s.rows[0]?.some((h) => norm(h) === "name"));
  return (withName ?? parsed[0]).rows;
}

const parseBool = (v: string) =>
  ["true", "1", "yes", "si", "sì", "ja", "x"].includes(norm(v));
const parseNum = (v: string) => {
  const n = Number(String(v).replace(",", ".").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Table rows (header first) -> custom recipes + per-row errors. */
export function rowsToCustomRecipes(rows: string[][], idPrefix = "custom"): ImportPreview {
  const errors: ImportRowError[] = [];
  const recipes: CustomRecipe[] = [];
  if (!rows.length) return { recipes, errors, withIngredients: 0, withoutIngredients: 0 };
  const header = rows[0].map((h) => norm(h));
  const col = (name: string) => header.indexOf(norm(name));
  const idx = {
    name: col("name"), meat: col("meat"), carbs: col("carbs"), fish: col("fish"),
    vegetable: col("vegetable"), legume: col("legume"), dairy: col("dairy"),
    other: col("other"), temperature: col("temperature"), kids: col("kids"),
    freqNum: col("frequency num"), freqTime: col("frequency time"),
    url: col("url"), ingredients: col("ingredients_list"),
    servings: col("servings"), quick: col("quick"), onePot: col("one_pot"),
    comfortFood: col("comfort_food"), healthy: col("healthy"),
    mealPrep: col("meal_prep"), glutenFree: col("gluten_free"),
    lactoseFree: col("lactose_free"), vegetarian: col("vegetarian"),
    vegan: col("vegan"), mediterranean: col("mediterranean"),
    prepTime: col("prep_time"), calories: col("calories"),
    notes: col("notes"), incompatible: col("incompatible_members"),
  };
  if (idx.name < 0) throw new Error("missing-name-column");
  const seenNames = new Set<string>();
  rows.slice(1).forEach((row, i) => {
    const rowNo = i + 2;
    const get = (j: number) => (j >= 0 ? String(row[j] ?? "").trim() : "");
    const name = get(idx.name);
    if (!name) {
      if (row.some((c) => String(c).trim())) errors.push({ row: rowNo, code: "missingName" });
      return;
    }
    if (seenNames.has(norm(name))) {
      errors.push({ row: rowNo, code: "duplicateInFile" });
      return;
    }
    seenNames.add(norm(name));
    const freqNum = parseNum(get(idx.freqNum));
    const freqTimeRaw = norm(get(idx.freqTime));
    if ((get(idx.freqNum) && !freqNum)
      || (freqTimeRaw && !["w", "m", "y"].includes(freqTimeRaw))) {
      errors.push({ row: rowNo, code: "badFrequency" });
    }
    const tempRaw = get(idx.temperature).toUpperCase();
    recipes.push({
      ...emptyCustomRecipe(`${idPrefix}-${recipes.length + 1}-${norm(name).replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`),
      source: "import",
      name,
      meat: parseBool(get(idx.meat)), carbs: parseBool(get(idx.carbs)),
      fish: parseBool(get(idx.fish)), vegetable: parseBool(get(idx.vegetable)),
      legume: parseBool(get(idx.legume)), dairy: parseBool(get(idx.dairy)),
      other: parseBool(get(idx.other)),
      temperature: (["WARM", "COLD", "BOTH"].includes(tempRaw)
        ? tempRaw : "") as RecipeTemperature,
      kids: get(idx.kids),
      frequencyNum: freqNum ?? 1,
      frequencyTime: (["w", "m", "y"].includes(freqTimeRaw)
        ? freqTimeRaw : "w") as FrequencyUnit,
      url: get(idx.url),
      ingredientsText: get(idx.ingredients),
      servings: parseNum(get(idx.servings)),
      quick: parseBool(get(idx.quick)), onePot: parseBool(get(idx.onePot)),
      comfortFood: parseBool(get(idx.comfortFood)),
      healthy: parseBool(get(idx.healthy)),
      mealPrep: parseBool(get(idx.mealPrep)),
      glutenFree: parseBool(get(idx.glutenFree)),
      lactoseFree: parseBool(get(idx.lactoseFree)),
      vegetarian: parseBool(get(idx.vegetarian)),
      vegan: parseBool(get(idx.vegan)),
      mediterranean: parseBool(get(idx.mediterranean)),
      prepTime: parseNum(get(idx.prepTime)),
      calories: parseNum(get(idx.calories)),
      notes: get(idx.notes),
      incompatibleMembers: get(idx.incompatible)
        .split(/[,;]/).map((x) => x.trim()).filter(Boolean),
    });
  });
  return {
    recipes, errors,
    withIngredients: recipes.filter((r) => r.ingredientsText.trim()).length,
    withoutIngredients: recipes.filter((r) => !r.ingredientsText.trim()).length,
  };
}

/** Merge imported recipes into the book: skip or replace same-name. */
export function mergeImport(
  existing: CustomRecipe[], incoming: CustomRecipe[], mode: "skip" | "replace",
): { recipes: CustomRecipe[]; added: number; replaced: number; skipped: number } {
  const byName = new Map(existing.map((r) => [norm(r.name), r]));
  let added = 0, replaced = 0, skipped = 0;
  const out = [...existing];
  for (const recipe of incoming) {
    const twin = byName.get(norm(recipe.name));
    if (!twin) {
      out.push(recipe);
      byName.set(norm(recipe.name), recipe);
      added++;
    } else if (mode === "replace") {
      const i = out.findIndex((r) => r.id === twin.id);
      out[i] = { ...recipe, id: twin.id };
      replaced++;
    } else skipped++;
  }
  return { recipes: out, added, replaced, skipped };
}

export function duplicateCustomRecipe(recipe: CustomRecipe, newId: string): CustomRecipe {
  return { ...recipe, id: newId, source: "manual", name: `${recipe.name} (2)` };
}

/* ---------------- ingredient text -> catalogue ---------------- */

/** Generic IT/DE/EN synonyms for catalogue ingredients. */
const SYNONYMS: Record<string, string> = {
  pomodori: "tomato", pomodoro: "tomato", tomaten: "tomato",
  cetriolo: "cucumber", cetrioli: "cucumber", gurke: "cucumber",
  peperoni: "bell_pepper", peperone: "bell_pepper", paprika: "bell_pepper",
  zucchine: "zucchini", zucchina: "zucchini",
  melanzane: "eggplant", melanzana: "eggplant", aubergine: "eggplant",
  spinaci: "spinach", spinat: "spinach",
  insalata: "lettuce", lattuga: "lettuce", kopfsalat: "lettuce",
  carote: "carrot", carota: "carrot", karotten: "carrot", mohren: "carrot",
  cipolle: "onion", cipolla: "onion", zwiebeln: "onion", zwiebel: "onion",
  aglio: "garlic", knoblauch: "garlic",
  patate: "potato", patata: "potato", kartoffeln: "potato",
  "patate dolci": "sweet_potato", avocado: "avocado",
  limone: "lemon", limoni: "lemon", zitrone: "lemon",
  mele: "apple", mela: "apple", apfel: "apple",
  banane: "banana", banana: "banana",
  fragole: "strawberries", erdbeeren: "strawberries",
  funghi: "mushroom", champignons: "mushroom",
  broccoli: "broccoli", brokkoli: "broccoli",
  cavolfiore: "cauliflower", blumenkohl: "cauliflower",
  fagiolini: "green_beans", "grune bohnen": "green_beans",
  basilico: "basil", basilikum: "basil",
  prezzemolo: "parsley", petersilie: "parsley",
  zenzero: "ginger", ingwer: "ginger",
  olive: "olives", oliven: "olives", crauti: "sauerkraut",
  "pane integrale": "wholegrain_bread", vollkornbrot: "wholegrain_bread",
  "pan bauletto": "toast_bread", pancarre: "toast_bread", toastbrot: "toast_bread",
  panini: "bread_roll", panino: "bread_roll", brotchen: "bread_roll",
  croissant: "croissant", brioche: "croissant",
  tortillas: "tortilla_wrap", tortilla: "tortilla_wrap", wrap: "tortilla_wrap",
  "pasta per pizza": "pizza_dough", "base pizza": "pizza_dough",
  pollo: "chicken_breast", "petto di pollo": "chicken_breast",
  hahnchen: "chicken_breast", "hahnchenbrust": "chicken_breast",
  tacchino: "turkey_breast", "petto di tacchino": "turkey_breast", pute: "turkey_breast",
  "carne macinata": "ground_beef", macinato: "ground_beef",
  hackfleisch: "ground_beef", manzo: "ground_beef", rindfleisch: "ground_beef",
  wurstel: "pork_sausage", salsiccia: "pork_sausage", bratwurst: "pork_sausage",
  prosciutto: "ham", schinken: "ham", pancetta: "bacon", speck: "bacon",
  salmone: "salmon_fillet", lachs: "salmon_fillet",
  merluzzo: "cod_fillet", kabeljau: "cod_fillet", pesce: "cod_fillet",
  gamberi: "shrimp", gamberetti: "shrimp", garnelen: "shrimp",
  tonno: "tuna_canned", thunfisch: "tuna_canned",
  latte: "milk", milch: "milk",
  yogurt: "yogurt_greek", joghurt: "yogurt_greek",
  quark: "quark", gouda: "gouda", formaggio: "gouda", kase: "gouda",
  mozzarella: "mozzarella", parmigiano: "parmesan", parmesan: "parmesan",
  feta: "feta", ricotta: "ricotta",
  burro: "butter", butter: "butter",
  panna: "cream", sahne: "cream",
  uova: "egg", uovo: "egg", eier: "egg", ei: "egg",
  hummus: "hummus", tofu: "tofu",
  piselli: "frozen_peas", erbsen: "frozen_peas",
  "frutti di bosco": "frozen_berries", beeren: "frozen_berries",
  mais: "corn", spaghetti: "spaghetti", penne: "penne", pasta: "penne",
  riso: "rice", reis: "rice", avena: "oats", haferflocken: "oats",
  farina: "flour", mehl: "flour", quinoa: "quinoa", couscous: "couscous",
  "spaghettini cinesi": "rice_noodles", "noodles di riso": "rice_noodles",
  lenticchie: "lentils_red", linsen: "lentils_red",
  ceci: "chickpeas", kichererbsen: "chickpeas",
  "fagioli neri": "black_beans", fagioli: "kidney_beans", bohnen: "kidney_beans",
  "pomodori pelati": "canned_tomato", passata: "canned_tomato",
  "olio d'oliva": "olive_oil", olio: "olive_oil", olivenol: "olive_oil",
  miele: "honey", honig: "honey",
  "burro di arachidi": "peanut_butter", marmellata: "jam",
  "frutta secca": "mixed_nuts", noci: "walnuts", walnusse: "walnuts",
  mandorle: "almonds", mandeln: "almonds", pesto: "pesto",
  "salsa di soia": "soy_sauce", sojasauce: "soy_sauce",
  "latte di cocco": "coconut_milk", kokosmilch: "coconut_milk",
  "pasta di curry": "curry_paste", muesli: "muesli", cereali: "muesli",
  nutella: "chocolate_spread", pangrattato: "breadcrumbs",
  zucchero: "sugar", zucker: "sugar", caffe: "coffee", kaffee: "coffee",
  te: "tea", "latte d'avena": "oat_milk", hafermilch: "oat_milk",
  biscotti: "biscuits", kekse: "biscuits",
  merendina: "snack_cake", merendine: "snack_cake",
  "pizza surgelata": "frozen_pizza", tiefkuhlpizza: "frozen_pizza",
};

function mapIngredientName(rawName: string): string | null {
  const q = norm(rawName).replace(/\([^)]*\)/g, "").trim();
  if (!q) return null;
  if (SYNONYMS[q]) return SYNONYMS[q];
  for (const def of INGREDIENTS) {
    if (Object.values(def.names).some((n) => norm(n) === q)) return def.id;
  }
  // Longest synonym contained in the text ("petto di pollo a fette").
  let best: string | null = null, bestLen = 0;
  for (const [syn, id] of Object.entries(SYNONYMS)) {
    if (syn.length > bestLen && new RegExp(`(^|\\s)${syn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(q)) {
      best = id; bestLen = syn.length;
    }
  }
  return best;
}

export interface ParsedIngredientLine {
  raw: string;
  ingredientId: string | null;
  /** Per-serving qty in catalogue unit; null = quantity not declared. */
  qtyPerServing: number | null;
}

/** Parse one ingredient ("Pomodori 400 g", "2 uova", "Olio q.b.").
 *  Conversions declared: kg/l ×1000, cucchiaio/tbsp 15, cucchiaino/tsp 5,
 *  spicchio/fetta/foglia = 1 piece where the catalogue counts pieces. */
export function parseIngredientLine(line: string, servings: number): ParsedIngredientLine {
  const raw = line.trim();
  const text = norm(raw);
  const qtyMatch = text.match(/(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(kg|g|ml|l|cucchiai|cucchiaio|cucchiaini|cucchiaino|tbsp|tsp|spicchi|spicchio|fette|fetta|foglie|foglia|ciuffo|mazzetto|rametti|rametto|pizzico|q\.b\.)?\b/);
  let qty: number | null = null;
  let unitWord = "";
  let namePart = text;
  if (qtyMatch && qtyMatch.index !== undefined) {
    const numText = qtyMatch[1].replace(",", ".").replace(/\s/g, "");
    qty = numText.includes("/")
      ? Number(numText.split("/")[0]) / Number(numText.split("/")[1])
      : Number(numText);
    unitWord = qtyMatch[2] ?? "";
    namePart = (text.slice(0, qtyMatch.index) + " "
      + text.slice(qtyMatch.index + qtyMatch[0].length)).trim();
  }
  const ingredientId = mapIngredientName(namePart) ?? mapIngredientName(text);
  if (!ingredientId || qty === null || !(qty > 0)) {
    return { raw, ingredientId, qtyPerServing: null };
  }
  const def = ingredientById.get(ingredientId)!;
  const per = qty / Math.max(1, servings);
  let converted: number | null = null;
  if (unitWord === "kg") converted = def.unit === "g" ? per * 1000 : null;
  else if (unitWord === "g") converted = def.unit === "g" ? per : null;
  else if (unitWord === "ml") converted = def.unit === "ml" ? per : null;
  else if (unitWord === "l") converted = def.unit === "ml" ? per * 1000 : null;
  else if (["cucchiaio", "cucchiai", "tbsp"].includes(unitWord)) {
    converted = def.unit === "pc" ? null : per * 15;
  } else if (["cucchiaino", "cucchiaini", "tsp"].includes(unitWord)) {
    converted = def.unit === "pc" ? null : per * 5;
  } else if (["spicchio", "spicchi", "fetta", "fette", "foglia", "foglie",
    "ciuffo", "mazzetto", "rametto", "rametti"].includes(unitWord)) {
    converted = def.unit === "pc" ? per : null;
  } else if (unitWord === "pizzico" || unitWord === "q.b.") converted = null;
  else converted = per; // bare count in catalogue unit
  return {
    raw, ingredientId,
    qtyPerServing: converted !== null && converted > 0
      ? Math.round(converted * 10) / 10 : null,
  };
}

export function splitIngredientText(text: string): string[] {
  return text.split(/\r?\n|;/).flatMap((chunk) =>
    chunk.includes("\n") ? [chunk] : chunk.split(/,(?![^()]*\))/))
    .map((x) => x.trim()).filter(Boolean);
}

/** Custom recipe -> optimizer Recipe. Vegetarian is derived from the
 *  meat/fish flags (+ tag); kidFriendly only when the book says so. */
export function customRecipeToRecipe(cr: CustomRecipe): Recipe {
  const servings = cr.servings ?? 4;
  const lines = splitIngredientText(cr.ingredientsText);
  const ingredients: { id: string; qty: number }[] = [];
  const unmapped: string[] = [];
  for (const line of lines) {
    const parsed = parseIngredientLine(line, servings);
    if (parsed.ingredientId && parsed.qtyPerServing !== null) {
      const twin = ingredients.find((i) => i.id === parsed.ingredientId);
      if (twin) twin.qty = Math.round((twin.qty + parsed.qtyPerServing) * 10) / 10;
      else ingredients.push({ id: parsed.ingredientId, qty: parsed.qtyPerServing });
    } else {
      unmapped.push(line);
    }
  }
  const extraTags = new Set<string>();
  if (cr.meat) { extraTags.add("meat"); extraTags.add("animal"); }
  if (cr.fish) { extraTags.add("fish"); extraTags.add("animal"); }
  if (cr.dairy) { extraTags.add("dairy"); extraTags.add("animal"); }
  if (cr.vegan) { extraTags.delete("meat"); extraTags.delete("fish"); extraTags.delete("dairy"); extraTags.delete("animal"); }
  const mainProtein = cr.meat ? "meat" : cr.fish ? "fish"
    : cr.legume ? "legume" : cr.dairy ? "dairy" : "vegetable";
  return {
    id: cr.id,
    names: { en: cr.name, it: cr.name, de: cr.name },
    mealTypes: ["lunch", "dinner"],
    minutes: cr.prepTime,
    kcal: cr.calories,
    protein: null,
    mainProtein,
    cuisine: "custom",
    ingredients,
    steps: { en: [], it: [], de: [] },
    leftover: true,
    kidFriendly: Boolean(cr.kids.trim()),
    source: "custom",
    sourceUrl: cr.url || undefined,
    unmappedIngredients: unmapped,
    extraTags: [...extraTags],
    quantityBasis: cr.servings ? "custom-servings" : "custom-assumed-4",
    customMeta: {
      frequencyNum: cr.frequencyNum,
      frequencyTime: cr.frequencyTime,
      incompatibleMembers: cr.incompatibleMembers,
      kids: cr.kids,
      temperature: cr.temperature,
      quick: cr.quick,
      noIngredients: !cr.ingredientsText.trim(),
      servings: cr.servings,
      vegetarianTag: cr.vegetarian || cr.vegan,
      glutenFreeTag: cr.glutenFree,
      lactoseFreeTag: cr.lactoseFree,
    },
  };
}

export function customRecipesToRecipes(list: CustomRecipe[]): Recipe[] {
  return list.map(customRecipeToRecipe);
}
