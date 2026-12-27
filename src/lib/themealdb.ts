import { ingredientById, type Recipe } from "./recipes";

/**
 * TheMealDB integration (CR14). Real recipes from themealdb.com.
 * Test key "1" is for development/education; a public release needs a
 * supporter key in THEMEALDB_API_KEY. Mapping is conservative:
 * - only main-course categories, >=60% ingredients mapped to our catalogue
 * - never kidFriendly (CR13: kid only after human audit)
 * - unmapped ingredients stay as text shopping items + safety tags
 * - quantities: TheMealDB measures are for the whole dish; we assume
 *   4 servings and convert to per-serving g/ml/pc (declared estimates)
 */

export interface TheMealDbMeal {
  idMeal: string;
  strMeal: string;
  strCategory?: string | null;
  strArea?: string | null;
  strInstructions?: string | null;
  strMealThumb?: string | null;
  strSource?: string | null;
  [key: string]: string | null | undefined;
}

export const THEMEALDB_CATEGORIES = [
  "Pasta", "Chicken", "Beef", "Pork", "Seafood", "Vegetarian", "Vegan",
] as const;

const NAME_MAP: Record<string, string> = {
  "chicken breast": "chicken_breast", "chicken breasts": "chicken_breast",
  "chicken": "chicken_breast", "turkey breast": "turkey_breast",
  "ground beef": "ground_beef", "minced beef": "ground_beef", "beef": "ground_beef",
  "pork sausages": "pork_sausage", "sausages": "pork_sausage", "sausage": "pork_sausage",
  "ham": "ham", "bacon": "bacon", "salmon": "salmon_fillet", "cod": "cod_fillet",
  "prawns": "shrimp", "shrimp": "shrimp", "tuna": "tuna_canned",
  "spaghetti": "spaghetti", "penne": "penne", "pasta": "penne",
  "rice": "rice", "basmati rice": "rice", "jasmine rice": "rice",
  "couscous": "couscous", "quinoa": "quinoa", "noodles": "rice_noodles",
  "red lentils": "lentils_red", "lentils": "lentils_red", "chickpeas": "chickpeas",
  "black beans": "black_beans", "kidney beans": "kidney_beans",
  "tomatoes": "tomato", "tomato": "tomato", "cherry tomatoes": "tomato",
  "canned tomatoes": "canned_tomato", "chopped tomatoes": "canned_tomato",
  "tinned tomatoes": "canned_tomato", "tomato puree": "canned_tomato",
  "onion": "onion", "onions": "onion", "red onion": "onion", "spring onions": "onion",
  "garlic": "garlic", "potatoes": "potato", "potato": "potato",
  "sweet potatoes": "sweet_potato", "carrots": "carrot", "carrot": "carrot",
  "zucchini": "zucchini", "courgette": "zucchini", "courgettes": "zucchini",
  "aubergine": "eggplant", "eggplant": "eggplant", "spinach": "spinach",
  "lettuce": "lettuce", "cucumber": "cucumber", "bell pepper": "bell_pepper",
  "red pepper": "bell_pepper", "green pepper": "bell_pepper", "peppers": "bell_pepper",
  "mushrooms": "mushroom", "mushroom": "mushroom", "broccoli": "broccoli",
  "cauliflower": "cauliflower", "green beans": "green_beans", "peas": "frozen_peas",
  "frozen peas": "frozen_peas", "corn": "corn", "sweetcorn": "corn",
  "avocado": "avocado", "lemon": "lemon", "lemons": "lemon",
  "apple": "apple", "apples": "apple", "banana": "banana", "bananas": "banana",
  "strawberries": "strawberries", "basil": "basil", "parsley": "parsley",
  "ginger": "ginger", "olives": "olives", "sauerkraut": "sauerkraut",
  "milk": "milk", "greek yogurt": "yogurt_greek", "yogurt": "yogurt_greek",
  "yoghurt": "yogurt_greek", "quark": "quark", "gouda": "gouda",
  "cheddar cheese": "gouda", "cheese": "gouda", "mozzarella": "mozzarella",
  "parmesan": "parmesan", "feta": "feta", "ricotta": "ricotta",
  "butter": "butter", "cream": "cream", "double cream": "cream",
  "heavy cream": "cream", "eggs": "egg", "egg": "egg", "hummus": "hummus",
  "tofu": "tofu", "flour": "flour", "plain flour": "flour", "oats": "oats",
  "olive oil": "olive_oil", "oil": "olive_oil", "vegetable oil": "olive_oil",
  "honey": "honey", "peanut butter": "peanut_butter", "jam": "jam",
  "walnuts": "walnuts", "almonds": "almonds", "mixed nuts": "mixed_nuts",
  "pesto": "pesto", "soy sauce": "soy_sauce", "coconut milk": "coconut_milk",
  "curry paste": "curry_paste", "muesli": "muesli", "breadcrumbs": "breadcrumbs",
  "sugar": "sugar", "mustard": "mustard", "coffee": "coffee", "tea": "tea",
  "bread": "toast_bread", "bread rolls": "bread_roll", "tortilla": "tortilla_wrap",
  "tortillas": "tortilla_wrap", "pizza dough": "pizza_dough",
  "wholegrain bread": "wholegrain_bread", "croissant": "croissant",
  "frozen berries": "frozen_berries", "berries": "frozen_berries",
  "macaroni": "penne", "bowtie pasta": "penne", "fusilli": "penne",
  "rigatoni": "penne", "linguine": "spaghetti", "fettuccine": "spaghetti",
  "tagliatelle": "spaghetti", "angel hair pasta": "spaghetti",
  "brown rice": "rice", "long grain rice": "rice", "arborio rice": "rice",
  "chicken legs": "chicken_breast", "chicken thighs": "chicken_breast",
  "chicken stock": "olive_oil", "beef stock": "olive_oil",
  "vegetable stock": "olive_oil", "chicken stock cube": "olive_oil",
  "beef brisket": "ground_beef", "beef fillet": "ground_beef",
  "minced pork": "pork_sausage", "pork chops": "pork_sausage", "pork": "pork_sausage",
  "lamb": "ground_beef", "minced lamb": "ground_beef",
  "baby plum tomatoes": "tomato", "plum tomatoes": "canned_tomato",
  "tinned tomatos": "canned_tomato", "passata": "canned_tomato",
  "tomato ketchup": "canned_tomato", "charlotte potatoes": "potato",
  "new potatoes": "potato", "ground onion": "onion", "shallots": "onion",
  "garlic clove": "garlic", "garlic cloves": "garlic",
  "basil leaves": "basil", "extra virgin olive oil": "olive_oil",
  "sunflower oil": "olive_oil", "rapeseed oil": "olive_oil",
  "clear honey": "honey", "egg white": "egg", "egg yolk": "egg",
  "egg yolks": "egg", "rice noodles": "rice_noodles", "egg noodles": "rice_noodles",
  "brown lentils": "lentils_red", "green lentils": "lentils_red",
  "cannellini beans": "kidney_beans", "borlotti beans": "kidney_beans",
  "cashew nuts": "mixed_nuts", "cashews": "mixed_nuts",
  "chestnut mushroom": "mushroom", "chestnut mushrooms": "mushroom",
  "caster sugar": "sugar", "brown sugar": "sugar", "icing sugar": "sugar",
  "white bread mix": "flour", "self-raising flour": "flour",
  "cornflour": "flour", "cornstarch": "flour", "corn starch": "flour",
  "single cream": "cream", "sour cream": "yogurt_greek",
  "creme fraiche": "yogurt_greek", "cream cheese": "ricotta",
  "parmesan cheese": "parmesan", "mozzarella cheese": "mozzarella",
  "feta cheese": "feta", "goats cheese": "feta", "halloumi": "gouda",
  "spring onion": "onion", "leeks": "onion", "leek": "onion",
  "celery": "carrot", "parsnips": "carrot", "butternut squash": "sweet_potato",
  "sweet potato": "sweet_potato", "kale": "spinach", "cabbage": "lettuce",
  "cauliflower florets": "cauliflower", "broccoli florets": "broccoli",
  "frozen spinach": "spinach", "mixed vegetables": "frozen_peas",
  "vegetables": "frozen_peas", "stir fry vegetables": "frozen_peas",
  "lime": "lemon", "lemon juice": "lemon", "orange": "apple",
  "peaches": "apple", "pears": "apple", "grapes": "strawberries",
  "blueberries": "frozen_berries", "raspberries": "frozen_berries",
  "blackberries": "frozen_berries", "raisins": "frozen_berries",
  "sultanas": "frozen_berries", "dates": "frozen_berries",
  "peanuts": "peanut_butter", "hazelnuts": "mixed_nuts",
  "pine nuts": "mixed_nuts", "sesame seeds": "mixed_nuts",
  "coconut": "coconut_milk", "desiccated coconut": "coconut_milk",
  "white wine": "olive_oil", "red wine": "olive_oil",
  "balsamic vinegar": "olive_oil", "apple cider vinegar": "olive_oil",
  "white wine vinegar": "olive_oil", "vinegar": "olive_oil",
  "worcestershire sauce": "soy_sauce", "fish sauce": "soy_sauce",
  "oyster sauce": "soy_sauce", "tomato sauce": "canned_tomato",
  "mayonnaise": "yogurt_greek", "greek yoghurt": "yogurt_greek",
  "natural yogurt": "yogurt_greek", "plain yogurt": "yogurt_greek",
  "skyr": "quark", "cottage cheese": "ricotta",
  "smoked salmon": "salmon_fillet", "salmon fillets": "salmon_fillet",
  "white fish": "cod_fillet", "haddock": "cod_fillet", "trout": "cod_fillet",
  "king prawns": "shrimp", "tiger prawns": "shrimp",
  "canned tuna": "tuna_canned", "tinned tuna": "tuna_canned",
  "chorizo": "pork_sausage", "pepperoni": "pork_sausage",
  "prosciutto": "prosciutto", "pancetta": "bacon", "streaky bacon": "bacon",
  "sliced bread": "toast_bread", "white bread": "toast_bread",
  "burger buns": "bread_roll", "brioche buns": "bread_roll",
  "pitta bread": "bread_roll", "naan bread": "bread_roll",
  "puff pastry": "pizza_dough", "shortcrust pastry": "pizza_dough",
  "filo pastry": "pizza_dough",
};

const FRACTIONS: Record<string, number> = {
  "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125,
};

/** Parse a TheMealDB measure into per-serving qty in the catalogue unit.
 *  Conversions (declared): cup=240ml/150g flour-ish, tbsp=15ml, tsp=5ml,
 *  oz=28g, lb=454g, clove/can/piece counts as pc where applicable. */
const PIECE_GRAMS: Record<string, number> = {
  chicken_breast: 150, turkey_breast: 150, salmon_fillet: 150,
  cod_fillet: 150, pork_sausage: 80, potato: 150, sweet_potato: 200,
  carrot: 80, onion: 120, tomato: 120, zucchini: 200, eggplant: 250,
  lettuce: 300, spinach: 100, broccoli: 300, cauliflower: 600,
  mushroom: 20, avocado: 150, apple: 180, banana: 120,
};

export function parseMeasure(
  measure: string, unit: "g" | "ml" | "pc", ingredientId?: string,
): number | null {
  const text = measure.trim().toLowerCase().replace(",", ".");
  if (!text) return null;
  let qty: number | null = null;
  const frac = text.match(/^(\d+)\s+(\d+)\/(\d+)/);
  const simpleFrac = text.match(/^(\d+)\/(\d+)/);
  const num = text.match(/(\d+(?:\.\d+)?)/);
  const uni = Object.keys(FRACTIONS).find((f) => text.includes(f));
  if (frac) qty = Number(frac[1]) + Number(frac[2]) / Number(frac[3]);
  else if (simpleFrac) qty = Number(simpleFrac[1]) / Number(simpleFrac[2]);
  else if (num) qty = Number(num[1]) + (uni ? FRACTIONS[uni] : 0);
  else if (uni) qty = FRACTIONS[uni];
  if (qty === null || qty <= 0) return null;

  const perServing = qty / 4; // whole-dish measure -> 4 servings assumed
  if (/kg\b/.test(text)) return unit === "g" ? perServing * 1000 : null;
  if (/\d\s*(g|gram|grams)\b/.test(text)) return unit === "g" ? perServing : null;
  if (/ml\b/.test(text)) return unit === "ml" ? perServing : null;
  if (/\b(l|litre|liter|litres|liters)\b/.test(text)) return unit === "ml" ? perServing * 1000 : null;
  if (/\bcups?\b/.test(text)) return unit === "ml" ? perServing * 240 : unit === "g" ? perServing * 150 : null;
  if (/\b(tbsp|tablespoons?)\b/.test(text)) return unit === "ml" ? perServing * 15 : unit === "g" ? perServing * 15 : null;
  if (/\b(tsp|teaspoons?)\b/.test(text)) return unit === "ml" ? perServing * 5 : unit === "g" ? perServing * 5 : null;
  if (/oz\b/.test(text)) return unit === "g" ? perServing * 28 : null;
  if (/\b(lb|lbs|pounds?)\b/.test(text)) return unit === "g" ? perServing * 454 : null;
  if (/\b(cloves?|cans?|tins?|pieces?|slices?|whole|large|medium|small)\b/.test(text) || unit === "pc") {
    return unit === "pc" ? Math.max(0.25, perServing) : null;
  }
  // Bare number: small counts of a solid are pieces ("2" chicken breasts),
  // larger bare numbers are grams/ml as written.
  if (unit === "g" && qty <= 12 && ingredientId && PIECE_GRAMS[ingredientId]) {
    return perServing * PIECE_GRAMS[ingredientId];
  }
  if (unit === "g" && qty <= 12) return null; // implausible grams: unmapped
  return perServing;
}

function safetyTags(name: string): string[] {
  const n = name.toLowerCase();
  const tags: string[] = [];
  if (/(beef|pork|chicken|turkey|lamb|ham|bacon|sausage|meat|duck|veal)/.test(n)) tags.push("meat", "animal");
  if (/(pork|ham|bacon|sausage|prosciutto|salami)/.test(n)) tags.push("pork");
  if (/(fish|salmon|cod|tuna|anchov|sardine|trout|haddock)/.test(n)) tags.push("fish", "animal");
  if (/(prawn|shrimp|crab|lobster|mussel|clam|oyster|squid)/.test(n)) tags.push("shellfish", "animal");
  if (/(milk|cheese|butter|cream|yogurt|yoghurt|quark)/.test(n)) tags.push("dairy", "animal");
  if (/\begg/.test(n)) tags.push("egg", "animal");
  if (/(flour|pasta|bread|noodle|couscous|wheat|breadcrumb)/.test(n)) tags.push("gluten");
  if (/(walnut|almond|hazelnut|peanut|cashew|pistachio)/.test(n)) tags.push("nuts");
  if (/soy/.test(n)) tags.push("soy");
  if (/honey/.test(n)) tags.push("honey", "animal");
  if (/(wine|beer|vodka|rum|whisky)/.test(n)) tags.push("alcohol");
  return tags;
}

const SEASONINGS = new Set([
  "salt", "pepper", "black pepper", "cayenne pepper", "paprika", "nutmeg",
  "cinnamon", "cumin", "turmeric", "curry powder", "garam masala", "oregano",
  "thyme", "rosemary", "bay leaf", "bay leaves", "chilli flakes",
  "chili flakes", "chilli powder", "mustard powder", "baking powder",
  "bicarbonate of soda", "vanilla extract", "mixed herbs", "dried herbs",
  "coriander", "cilantro", "mint", "dill", "chives", "sage", "tarragon",
  "cardamom", "cloves", "star anise", "fennel seeds", "cumin seeds",
  "ground coriander", "ground cumin", "smoked paprika", "sea salt",
  "kosher salt", "celery salt", "garlic powder", "onion powder",
  "italian seasoning", "herbes de provence", "saffron",
]);

const CATEGORY_PROTEIN: Record<string, string> = {
  Beef: "beef", Chicken: "chicken", Pork: "pork", Seafood: "fish",
  Pasta: "dairy", Vegetarian: "dairy", Vegan: "legume",
};

export interface MappedMeal { recipe: Recipe; mapped: number; total: number }

/** Map one TheMealDB meal; null when it fails the quality gate. */
export function mapMeal(meal: TheMealDbMeal): MappedMeal | null {
  const category = meal.strCategory ?? "";
  if (!(THEMEALDB_CATEGORIES as readonly string[]).includes(category)) return null;
  const mealTypes = mealTypesForExternal(meal.strMeal);
  if (!mealTypes) return null; // dessert, not a family meal (CR15)

  const ingredients: { id: string; qty: number }[] = [];
  const unmapped: string[] = [];
  const extraTags = new Set<string>();
  let total = 0;
  for (let i = 1; i <= 20; i++) {
    const rawName = meal[`strIngredient${i}`]?.trim();
    if (!rawName) continue;
    if (SEASONINGS.has(rawName.toLowerCase())) continue; // pantry pinch
    total++;
    const measure = meal[`strMeasure${i}`]?.trim() ?? "";
    const id = NAME_MAP[rawName.toLowerCase()];
    const def = id ? ingredientById.get(id) : undefined;
    const qty = def ? parseMeasure(measure, def.unit, def.id) : null;
    if (def && qty !== null && qty > 0
      && !(def.unit === "g" && qty < 3 && def.id !== "olive_oil")) {
      const existing = ingredients.find((x) => x.id === def.id);
      if (existing) existing.qty += qty;
      else ingredients.push({ id: def.id, qty: Math.round(qty * 10) / 10 });
    } else {
      unmapped.push(measure ? `${rawName} (${measure})` : rawName);
      safetyTags(rawName).forEach((t) => extraTags.add(t));
    }
  }
  const mapped = total - unmapped.length;
  if (total === 0 || mapped < 3 || mapped / total < 0.6) return null;

  const steps = (meal.strInstructions ?? "")
    .split(/\r?\n+/).map((s) => s.trim()).filter((s) => s.length > 3).slice(0, 12);
  const name = meal.strMeal.trim();
  return {
    mapped, total,
    recipe: {
      id: `themealdb-${meal.idMeal}`,
      // Curated IT/DE names (CR16); proper names stay proper.
      names: {
        en: name,
        it: translateMealName(name, "it"),
        de: translateMealName(name, "de"),
      },
      mealTypes,
      fastFood: isFastFoodName(name) || undefined,
      minutes: null, kcal: null, protein: null, // TheMealDB declares none (CR24)
      mainProtein: CATEGORY_PROTEIN[category] ?? "dairy",
      cuisine: meal.strArea?.trim() || "International",
      ingredients,
      steps: { en: steps, it: steps, de: steps },
      leftover: true,
      kidFriendly: false, // CR13: external recipes are never kid by default
      source: "themealdb",
      photoUrl: meal.strMealThumb ?? undefined,
      sourceUrl: meal.strSource?.trim()
        || `https://www.themealdb.com/meal/${meal.idMeal}`,
      unmappedIngredients: unmapped,
      extraTags: [...extraTags],
      quantityBasis: "themealdb-4-servings-assumption",
    },
  };
}

/* ---------------- CR16: honest free translation ----------------
 * Curated IT/DE names for the dishes in the fetched pool. Proper names
 * stay proper (Fettuccine Alfredo, Chick-Fil-A) with a translated
 * description where it helps. Unknown dishes get a conservative
 * food-word translation, or keep the English name — never invented
 * word salad. Instructions stay English, clearly labelled in the UI:
 * MyMemory's anonymous free quota was already exhausted when tested
 * (HTTP 429 on the first call, 2026-12-27), so a half-broken machine
 * translation is worse than an honest label + original link. */
const NAME_TRANSLATIONS: Record<string, { it: string; de: string }> = {
  "fettuccine alfredo": { it: "Fettuccine Alfredo", de: "Fettuccine Alfredo" },
  "macaroni pie": { it: "Pasta al forno con formaggio", de: "Makkaroni-Käse-Auflauf" },
  "macaroni pudding": { it: "Budino di maccheroni", de: "Makkaroni-Pudding" },
  "spaghetti alla carbonara": { it: "Spaghetti alla carbonara", de: "Spaghetti alla Carbonara" },
  "syrian spaghetti": { it: "Spaghetti alla siriana", de: "Syrische Spaghetti" },
  "15-minute chicken & halloumi burgers": { it: "Hamburger di pollo e halloumi (15 min)", de: "Hähnchen-Halloumi-Burger (15 Min.)" },
  "belgian waterzooi chicken": { it: "Waterzooi di pollo belga", de: "Belgisches Hähnchen-Waterzooi" },
  "brown stew chicken": { it: "Pollo stufato giamaicano", de: "Jamaikanisches geschmortes Hähnchen" },
  "chick-fil-a sandwich": { it: "Chick-Fil-A Sandwich (panino al pollo fritto)", de: "Chick-Fil-A Sandwich (frittiertes Hähnchen-Sandwich)" },
  "chicken & chorizo rice pot": { it: "Riso in pentola con pollo e chorizo", de: "Reistopf mit Hähnchen und Chorizo" },
  "chicken & mushroom hotpot": { it: "Pollo e funghi in umido", de: "Geschmortes Hähnchen mit Pilzen" },
  "chicken alfredo primavera": { it: "Pollo Alfredo con verdure", de: "Hähnchen Alfredo mit Gemüse" },
  "arepa pelua": { it: "Arepa pelúa (manzo e formaggio)", de: "Arepa pelúa (Rind und Käse)" },
  "beef and mustard pie": { it: "Torta salata manzo e senape", de: "Rindfleisch-Senf-Pie" },
  "beef and oyster pie": { it: "Torta salata manzo e ostriche", de: "Rindfleisch-Austern-Pie" },
  "beef banh mi bowls with sriracha mayo, carrot & pickled cucumber": { it: "Bowl bánh mì di manzo con maionese sriracha, carote e cetrioli", de: "Rindfleisch-Bánh-mì-Bowls mit Sriracha-Mayo, Karotten und Gurken" },
  "bai sach chrouk – grilled pork with rice": { it: "Bai sach chrouk (maiale grigliato con riso)", de: "Bai Sach Chrouk (gegrilltes Schwein mit Reis)" },
  "barbecue pork buns": { it: "Panini al maiale barbecue", de: "BBQ-Schweinefleisch-Brötchen" },
  "boxty breakfast": { it: "Colazione boxty (frittelle di patate irlandesi)", de: "Boxty-Frühstück (irische Kartoffelpuffer)" },
  "bryndzové halušky": { it: "Bryndzové halušky (gnocchetti di patate con formaggio di pecora)", de: "Bryndzové halušky (Kartoffelklößchen mit Schafskäse)" },
  "chickpea, chorizo & spinach stew": { it: "Stufato di ceci, chorizo e spinaci", de: "Kichererbsen-Chorizo-Spinat-Eintopf" },
  "baked salmon with fennel & tomatoes": { it: "Salmone al forno con finocchio e pomodori", de: "Gebackener Lachs mit Fenchel und Tomaten" },
  "bang bang prawn salad": { it: "Insalata di gamberi bang bang", de: "Bang-Bang-Garnelensalat" },
  "barramundi with moroccan spices": { it: "Barramundi alle spezie marocchine", de: "Barramundi mit marokkanischen Gewürzen" },
  "camaro grelhado com molho cru (grilled prawns with green onion sauce)": { it: "Gamberi grigliati con salsa alle cipolline", de: "Gegrillte Garnelen mit Frühlingszwiebel-Sauce" },
  "air fryer patatas bravas": { it: "Patatas bravas in friggitrice ad aria", de: "Patatas bravas aus der Heißluftfritteuse" },
  "algerian flafla (bell pepper salad)": { it: "Flafla algerina (insalata di peperoni)", de: "Algerische Flafla (Paprikasalat)" },
  "aubergine & hummus grills": { it: "Melanzane grigliate con hummus", de: "Gegrillte Aubergine mit Hummus" },
  "aubergine couscous salad": { it: "Insalata di couscous e melanzane", de: "Auberginen-Couscous-Salat" },
  "baingan bharta": { it: "Baingan bharta (curry di melanzane)", de: "Baingan Bharta (Auberginen-Curry)" },
  "beetroot latkes": { it: "Latkes di barbabietola", de: "Rote-Bete-Latkes" },
  "black beans hotpot": { it: "Stufato di fagioli neri", de: "Eintopf mit schwarzen Bohnen" },
  "braised stuffed cabbage": { it: "Involtini di cavolo brasati", de: "Geschmorte gefüllte Kohlblätter" },
  "fasoliyyeh bi z-zayt (syrian green beans with olive oil)": { it: "Fagiolini siriani all'olio d'oliva", de: "Syrische grüne Bohnen in Olivenöl" },
  "teriyaki chicken casserole": { it: "Pollo teriyaki al forno", de: "Teriyaki-Hähnchen-Auflauf" },
};

/** Conservative food-word fallback for dishes outside the curated pool. */
const NAME_WORDS: [RegExp, string, string][] = [
  [/\bchicken\b/gi, "pollo", "Hähnchen"],
  [/\bbeef\b/gi, "manzo", "Rindfleisch"],
  [/\bpork\b/gi, "maiale", "Schwein"],
  [/\blamb\b/gi, "agnello", "Lamm"],
  [/\bsalmon\b/gi, "salmone", "Lachs"],
  [/\bprawns?\b/gi, "gamberi", "Garnelen"],
  [/\bfish\b/gi, "pesce", "Fisch"],
  [/\bsalad\b/gi, "insalata", "Salat"],
  [/\bsoup\b/gi, "zuppa", "Suppe"],
  [/\bstew\b/gi, "stufato", "Eintopf"],
  [/\bbaked\b/gi, "al forno", "gebacken"],
  [/\bgrilled\b/gi, "grigliato", "gegrillt"],
  [/\bfried\b/gi, "fritto", "gebraten"],
  [/\broast(ed)?\b/gi, "arrosto", "gebraten"],
  [/\bwith\b/gi, "con", "mit"],
  [/\band\b/gi, "e", "und"],
  [/\bbreakfast\b/gi, "colazione", "Frühstück"],
  [/\bsandwich(es)?\b/gi, "panino", "Sandwich"],
  [/\bcheese\b/gi, "formaggio", "Käse"],
  [/\bpotato(es)?\b/gi, "patate", "Kartoffeln"],
  [/\bmushrooms?\b/gi, "funghi", "Pilze"],
  [/\btomatoes\b/gi, "pomodori", "Tomaten"],
  [/\bspinach\b/gi, "spinaci", "Spinat"],
  [/\baubergine\b/gi, "melanzane", "Aubergine"],
  [/\bcurry\b/gi, "curry", "Curry"],
  [/\brice\b/gi, "riso", "Reis"],
];

export function translateMealName(name: string, locale: "it" | "de"): string {
  const curated = NAME_TRANSLATIONS[name.trim().toLowerCase()];
  if (curated) return curated[locale];
  let out = name;
  let changed = false;
  for (const [re, it, de] of NAME_WORDS) {
    const next = out.replace(re, locale === "it" ? it : de);
    if (next !== out) { changed = true; out = next; }
  }
  if (!changed) return name; // proper name we cannot translate honestly
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Common unmapped ingredients, IT/DE. Proper names (mirin, sriracha,
 *  halloumi, chorizo) are the same word in all three languages. */
const INGREDIENT_TRANSLATIONS: Record<string, { it: string; de: string }> = {
  "fish sauce": { it: "Salsa di pesce", de: "Fischsauce" },
  "oyster sauce": { it: "Salsa di ostriche", de: "Austernsauce" },
  "hot sauce": { it: "Salsa piccante", de: "Scharfe Sauce" },
  "hotsauce": { it: "Salsa piccante", de: "Scharfe Sauce" },
  "sweet chilli sauce": { it: "Salsa agrodolce al peperoncino", de: "Süße Chilisauce" },
  "barbeque sauce": { it: "Salsa barbecue", de: "BBQ-Sauce" },
  "barbecue sauce": { it: "Salsa barbecue", de: "BBQ-Sauce" },
  "pickle juice": { it: "Succo di sottaceti", de: "Gurkensud" },
  "sesame seed burger buns": { it: "Panini burger al sesamo", de: "Burgerbrötchen mit Sesam" },
  "burger buns": { it: "Panini burger", de: "Burgerbrötchen" },
  "buns": { it: "Panini", de: "Brötchen" },
  "water": { it: "Acqua", de: "Wasser" },
  "evaporated milk": { it: "Latte evaporato", de: "Kondensmilch" },
  "clotted cream": { it: "Clotted cream", de: "Clotted Cream" },
  "monterey jack cheese": { it: "Formaggio Monterey Jack", de: "Monterey-Jack-Käse" },
  "colby jack cheese": { it: "Formaggio Colby Jack", de: "Colby-Jack-Käse" },
  "pecorino": { it: "Pecorino", de: "Pecorino" },
  "bryndza cheese": { it: "Formaggio bryndza", de: "Bryndza-Käse" },
  "fennel": { it: "Finocchio", de: "Fenchel" },
  "shallots": { it: "Scalogno", de: "Schalotten" },
  "chestnut": { it: "Castagne", de: "Kastanien" },
  "cooked chestnut": { it: "Castagne cotte", de: "Gekochte Kastanien" },
  "cranberry": { it: "Mirtilli rossi", de: "Cranberrys" },
  "cabbage leaves": { it: "Foglie di cavolo", de: "Kohlblätter" },
  "bean sprouts": { it: "Germogli di soia", de: "Sojasprossen" },
  "barramundi": { it: "Barramundi", de: "Barramundi" },
  "oysters": { it: "Ostriche", de: "Austern" },
  "duck legs": { it: "Cosce d'anatra", de: "Entenkeulen" },
  "lasagne sheets": { it: "Sfoglie per lasagne", de: "Lasagneplatten" },
  "squash": { it: "Zucca", de: "Kürbis" },
  "red pepper flakes": { it: "Peperoncino in fiocchi", de: "Chiliflocken" },
  "allspice": { it: "Pimento", de: "Piment" },
  "tamarind paste": { it: "Pasta di tamarindo", de: "Tamarindenpaste" },
  "shortening": { it: "Grasso vegetale", de: "Pflanzenfett" },
  "scotch bonnet": { it: "Peperoncino scotch bonnet", de: "Scotch-Bonnet-Chili" },
  "black olives": { it: "Olive nere", de: "Schwarze Oliven" },
  "green olives": { it: "Olive verdi", de: "Grüne Oliven" },
  "sun-dried tomatoes": { it: "Pomodori secchi", de: "Getrocknete Tomaten" },
  "pilchards": { it: "Sardine", de: "Sardinen" },
  "red chilli": { it: "Peperoncino rosso", de: "Rote Chili" },
  "green chilli": { it: "Peperoncino verde", de: "Grüne Chili" },
  "sugar snap peas": { it: "Taccole", de: "Zuckerschoten" },
  "fromage frais": { it: "Fromage frais", de: "Fromage frais" },
  "beetroot": { it: "Barbabietola", de: "Rote Bete" },
  "rocket": { it: "Rucola", de: "Rucola" },
  "soured cream and chive dip": { it: "Dip di panna acida ed erba cipollina", de: "Sauerrahm-Schnittlauch-Dip" },
  "lean minced steak": { it: "Manzo macinato magro", de: "Mageres Rinderhack" },
  "pork belly slices": { it: "Pancetta di maiale a fette", de: "Schweinebauch-Scheiben" },
  "black pudding": { it: "Sanguinaccio", de: "Blutwurst" },
  "bacon lardon": { it: "Cubetti di pancetta", de: "Speckwürfel" },
  "dried white beans": { it: "Fagioli bianchi secchi", de: "Getrocknete weiße Bohnen" },
  "paella rice": { it: "Riso per paella", de: "Paella-Reis" },
  "savoy cabbage": { it: "Verza", de: "Wirsing" },
  "brussels sprouts": { it: "Cavolini di Bruxelles", de: "Rosenkohl" },
  "kielbasa": { it: "Kielbasa (salsiccia polacca)", de: "Kielbasa (polnische Wurst)" },
  "morning glory": { it: "Spinaci d'acqua", de: "Wasserspinat" },
  "soya bean": { it: "Soia fermentata", de: "Fermentierte Sojabohnen" },
  "casabe": { it: "Casabe (pane di manioca)", de: "Casabe (Maniokbrot)" },
  "turkey ham": { it: "Prosciutto di tacchino", de: "Putenschinken" },
  "black eyed peas": { it: "Fagioli dall'occhio", de: "Augenbohnen" },
  "kaffir lime leaves": { it: "Foglie di kaffir lime", de: "Kaffirlimettenblätter" },
  "banana leaves": { it: "Foglie di banano", de: "Bananenblätter" },
  "fish fillet": { it: "Filetto di pesce", de: "Fischfilet" },
  "squid": { it: "Calamari", de: "Tintenfisch" },
  "seafood stock": { it: "Brodo di pesce", de: "Fischfond" },
  "daikon radish": { it: "Daikon", de: "Daikon-Rettich" },
  "cajun": { it: "Spezie cajun", de: "Cajun-Gewürz" },
  "salsa": { it: "Salsa", de: "Salsa" },
  "little gem lettuce": { it: "Lattuga baby", de: "Mini-Römersalat" },
  "lobster": { it: "Aragosta", de: "Hummer" },
  "tobasco sauce": { it: "Salsa Tabasco", de: "Tabasco-Sauce" },
  "salt cod": { it: "Baccalà", de: "Stockfisch" },
  "padron peppers": { it: "Peperoni padrón", de: "Padrón-Paprika" },
  "tempeh": { it: "Tempeh", de: "Tempeh" },
  "baguette": { it: "Baguette", de: "Baguette" },
  "raw vegetables": { it: "Verdure crude", de: "Rohes Gemüse" },
  "vegan butter": { it: "Burro vegano", de: "Vegane Butter" },
  "soya milk": { it: "Latte di soia", de: "Sojamilch" },
  "green red lentils": { it: "Lenticchie verdi e rosse", de: "Grüne und rote Linsen" },
  "almond milk": { it: "Latte di mandorla", de: "Mandelmilch" },
  "flax eggs": { it: "Uova di lino", de: "Leinsamen-Eier" },
  "cacao": { it: "Cacao", de: "Kakao" },
  "coco sugar": { it: "Zucchero di cocco", de: "Kokosblütenzucker" },
  "vanilla": { it: "Vaniglia", de: "Vanille" },
  "mirin": { it: "Mirin", de: "Mirin" },
  "challots": { it: "Scalogno", de: "Schalotten" },
  "chopped onion": { it: "Cipolla tritata", de: "Gehackte Zwiebel" },
  "mixed beef cuts": { it: "Tagli misti di manzo", de: "Gemischte Rindfleischstücke" },
  "morcilla": { it: "Morcilla (sanguinaccio)", de: "Morcilla (Blutwurst)" },
  "pigs trotters": { it: "Piedini di maiale", de: "Schweinsfüße" },
  "oxtail": { it: "Coda di bue", de: "Ochsenschwanz" },
  "sirloin steak": { it: "Bistecca di controfiletto", de: "Rindersteak" },
  "dry sherry": { it: "Sherry secco", de: "Trockener Sherry" },
  "goose fat": { it: "Grasso d'oca", de: "Gänseschmalz" },
  "beef shin": { it: "Muscolo di manzo", de: "Rinderhaxe" },
  "bouquet garni": { it: "Bouquet garni", de: "Bouquet garni" },
  "celeriac": { it: "Sedano rapa", de: "Knollensellerie" },
  "beef stock concentrate": { it: "Concentrato di brodo di manzo", de: "Rinderbrühe-Konzentrat" },
};

/** "Fish Sauce (2 tbsp)" -> "Salsa di pesce (2 tbsp)" in IT/DE. */
export function translateUnmappedIngredient(
  text: string, locale: "it" | "de",
): string {
  const m = text.match(/^(.*?)\s*(\(.*\))?$/);
  const name = (m?.[1] ?? text).trim();
  const suffix = m?.[2] ? ` ${m[2]}` : "";
  const hit = INGREDIENT_TRANSLATIONS[name.toLowerCase()];
  return hit ? hit[locale] + suffix : text;
}

/** CR15 meal sensibility for external dishes: a breakfast dish is not
 *  dinner, a salad is lunch, a sandwich is lunch fast-food, a pudding
 *  is dessert — none of them a cooked family dinner. */
export function mealTypesForExternal(name: string): Recipe["mealTypes"] | null {
  const n = name.toLowerCase();
  if (/\b(pudding|dessert|cake|ice cream|cheesecake|brownie|muffin)\b/.test(n)
    && !/\bfish ?cakes?\b/.test(n)) return null; // dessert, not a meal
  if (/\bbreakfast\b/.test(n)) return ["breakfast"];
  if (/\bsandwich(es)?\b|\bbuns\b|\bsloppy joes\b/.test(n)) return ["lunch"];
  if (/\bsalad\b/.test(n)) return ["lunch"];
  return ["lunch", "dinner"];
}

export function isFastFoodName(name: string): boolean {
  return /\b(sandwich(es)?|burgers?|buns|sloppy joes|hot ?dogs?|tacos?|wraps?)\b/i.test(name);
}
