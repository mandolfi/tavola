// Tavola — ultra-complete "at home" ingredient catalogue.
// Every recipe ingredient (recipes.ts) is included so the optimizer
// recognises it; hundreds of extra supermarket items sit alongside.
// Names in EN/IT/DE. No prices here: extras are inventory-only until a
// recipe uses them (they still subtract from the shopping list by id/name).
import { INGREDIENTS, ingredientById, type Locale } from "./recipes";
import type { Location } from "./core";
import { INGREDIENT_ICONS } from "./catalog-icons";

export { INGREDIENT_ICONS };

/** Per-ingredient icon (CR10); null when no sensible emoji exists —
 *  never fall back to the subgroup icon, which depicts another food. */
export function iconFor(entry: CatalogEntry): string | null {
  return INGREDIENT_ICONS[entry.id] || null;
}

export type CatalogCategory =
  | "fridge" | "meat" | "fish" | "vegetables" | "fruit" | "pantry"
  | "pastaRice" | "bread" | "frozen" | "spices" | "drinks"
  | "breakfastSweets" | "other";

export const CATALOG_CATEGORIES: { id: CatalogCategory; icon: string; location: Location }[] = [
  { id: "fridge", icon: "🧀", location: "fridge" },
  { id: "meat", icon: "🥩", location: "fridge" },
  { id: "fish", icon: "🐟", location: "fridge" },
  { id: "vegetables", icon: "🥦", location: "fridge" },
  { id: "fruit", icon: "🍎", location: "fridge" },
  { id: "pantry", icon: "🥫", location: "pantry" },
  { id: "pastaRice", icon: "🍝", location: "pantry" },
  { id: "bread", icon: "🍞", location: "pantry" },
  { id: "frozen", icon: "❄️", location: "freezer" },
  { id: "spices", icon: "🌶️", location: "pantry" },
  { id: "drinks", icon: "🥤", location: "pantry" },
  { id: "breakfastSweets", icon: "🥐", location: "pantry" },
  { id: "other", icon: "🧺", location: "pantry" },
];

export interface CatalogEntry {
  id: string;
  names: Record<Locale, string>;
  category: CatalogCategory;
  unit: "g" | "ml" | "pc";
  /** sensible pre-filled quantity, in `unit` */
  defaultQty: number;
  /** one pack, in `unit` (for "confezioni") */
  packSize: number;
  location: Location;
  /** true when a recipe uses it (optimizer + shopping list know it) */
  inRecipes: boolean;
}

// Recipe ingredients -> catalogue category.
const RECIPE_CATEGORY: Record<string, CatalogCategory> = {
  tomato: "vegetables", cucumber: "vegetables", bell_pepper: "vegetables",
  zucchini: "vegetables", eggplant: "vegetables", spinach: "vegetables",
  lettuce: "vegetables", carrot: "vegetables", onion: "vegetables",
  garlic: "vegetables", potato: "vegetables", sweet_potato: "vegetables",
  avocado: "fruit", lemon: "fruit", apple: "fruit", banana: "fruit",
  strawberries: "fruit", mushroom: "vegetables", broccoli: "vegetables",
  cauliflower: "vegetables", green_beans: "vegetables", basil: "vegetables",
  parsley: "vegetables", ginger: "vegetables", olives: "pantry",
  sauerkraut: "fridge",
  wholegrain_bread: "bread", toast_bread: "bread", bread_roll: "bread",
  croissant: "breakfastSweets", tortilla_wrap: "bread", pizza_dough: "fridge",
  chicken_breast: "meat", turkey_breast: "meat", ground_beef: "meat",
  pork_sausage: "meat", ham: "meat", bacon: "meat",
  salmon_fillet: "fish", cod_fillet: "fish", shrimp: "fish", tuna_canned: "fish",
  milk: "fridge", yogurt_greek: "fridge", quark: "fridge", gouda: "fridge",
  mozzarella: "fridge", parmesan: "fridge", feta: "fridge", ricotta: "fridge",
  butter: "fridge", cream: "fridge", egg: "fridge", hummus: "fridge", tofu: "fridge",
  frozen_peas: "frozen", frozen_berries: "frozen", corn: "frozen",
  spaghetti: "pastaRice", penne: "pastaRice", rice: "pastaRice",
  oats: "breakfastSweets", flour: "pantry", quinoa: "pastaRice",
  couscous: "pastaRice", rice_noodles: "pastaRice", lentils_red: "pantry",
  chickpeas: "pantry", black_beans: "pantry", kidney_beans: "pantry",
  canned_tomato: "pantry", olive_oil: "pantry", honey: "breakfastSweets",
  peanut_butter: "breakfastSweets", jam: "breakfastSweets",
  mixed_nuts: "breakfastSweets", walnuts: "pantry", almonds: "pantry",
  pesto: "pantry", soy_sauce: "spices", coconut_milk: "pantry",
  curry_paste: "spices", muesli: "breakfastSweets",
  chocolate_spread: "breakfastSweets", breadcrumbs: "pantry", sugar: "pantry",
  mustard: "spices", coffee: "breakfastSweets", tea: "drinks",
  oat_milk: "drinks", orange_juice: "drinks", apple_juice: "drinks",
  mineral_water: "drinks",
  biscuits: "breakfastSweets", snack_cake: "breakfastSweets", frozen_pizza: "frozen",
  dish_soap: "other", toilet_paper: "other", paper_towels: "other",
};

type Row = [id: string, en: string, it: string, de: string, unit: "g" | "ml" | "pc", qty: number];
const rows = (category: CatalogCategory, list: Row[]): CatalogEntry[] => {
  const loc = CATALOG_CATEGORIES.find((c) => c.id === category)!.location;
  return list.map(([id, en, it, de, unit, qty]) => ({
    id, names: { en, it, de }, category, unit,
    defaultQty: qty, packSize: qty, location: loc, inRecipes: false,
  }));
};

const EXTRAS: CatalogEntry[] = [
  ...rows("fridge", [
    ["skyr", "Skyr", "Skyr", "Skyr", "g", 500],
    ["cottage_cheese", "Cottage cheese", "Fiocchi di latte", "Hüttenkäse", "g", 200],
    ["cream_cheese", "Cream cheese", "Formaggio spalmabile", "Frischkäse", "g", 200],
    ["mascarpone", "Mascarpone", "Mascarpone", "Mascarpone", "g", 250],
    ["burrata", "Burrata", "Burrata", "Burrata", "g", 125],
    ["camembert", "Camembert", "Camembert", "Camembert", "g", 250],
    ["brie", "Brie", "Brie", "Brie", "g", 200],
    ["emmental", "Emmental", "Emmentaler", "Emmentaler", "g", 250],
    ["cheddar", "Cheddar", "Cheddar", "Cheddar", "g", 200],
    ["halloumi", "Halloumi", "Halloumi", "Halloumi", "g", 225],
    ["provolone", "Provolone", "Provolone", "Provolone", "g", 200],
    ["pecorino", "Pecorino", "Pecorino", "Pecorino", "g", 200],
    ["sour_cream", "Sour cream", "Panna acida", "Saure Sahne", "g", 200],
    ["creme_fraiche", "Crème fraîche", "Crème fraîche", "Crème fraîche", "g", 200],
    ["kefir", "Kefir", "Kefir", "Kefir", "ml", 500],
    ["buttermilk", "Buttermilk", "Latticello", "Buttermilch", "ml", 500],
    ["chocolate_milk", "Chocolate milk", "Latte al cioccolato", "Kakaomilch", "ml", 500],
    ["fruit_yogurt", "Fruit yogurt", "Yogurt alla frutta", "Fruchtjoghurt", "g", 150],
    ["pudding", "Pudding cups", "Budino", "Pudding", "g", 400],
    ["rice_pudding", "Rice pudding", "Budino di riso", "Milchreis", "g", 500],
    ["fresh_pasta", "Fresh pasta", "Pasta fresca", "Frische Pasta", "g", 250],
    ["gnocchi", "Gnocchi", "Gnocchi", "Gnocchi", "g", 500],
    ["ravioli", "Ravioli", "Ravioli", "Ravioli", "g", 250],
    ["tortellini", "Tortellini", "Tortellini", "Tortellini", "g", 250],
    ["puff_pastry", "Puff pastry", "Pasta sfoglia", "Blätterteig", "g", 275],
    ["fresh_yeast", "Fresh yeast", "Lievito fresco", "Frische Hefe", "g", 42],
    ["margarine", "Margarine", "Margarina", "Margarine", "g", 250],
    ["plant_yogurt", "Plant yogurt", "Yogurt vegetale", "Pflanzenjoghurt", "g", 400],
    ["soy_milk", "Soy milk", "Latte di soia", "Sojamilch", "ml", 1000],
    ["almond_milk", "Almond milk", "Latte di mandorla", "Mandelmilch", "ml", 1000],
    ["guacamole", "Guacamole", "Guacamole", "Guacamole", "g", 200],
    ["tzatziki", "Tzatziki", "Tzatziki", "Tzatziki", "g", 200],
    ["mayonnaise", "Mayonnaise", "Maionese", "Mayonnaise", "g", 250],
    ["ketchup", "Ketchup", "Ketchup", "Ketchup", "g", 500],
    ["salad_dressing", "Salad dressing", "Salsa per insalata", "Salatdressing", "ml", 250],
    ["coleslaw", "Coleslaw", "Insalata di cavolo", "Krautsalat", "g", 300],
    ["tempeh", "Tempeh", "Tempeh", "Tempeh", "g", 200],
    ["seitan", "Seitan", "Seitan", "Seitan", "g", 200],
  ]),
  ...rows("meat", [
    ["chicken_wings", "Chicken wings", "Ali di pollo", "Hähnchenflügel", "g", 600],
    ["chicken_thigh", "Chicken thighs", "Cosce di pollo", "Hähnchenschenkel", "g", 600],
    ["whole_chicken", "Whole chicken", "Pollo intero", "Ganzes Hähnchen", "pc", 1],
    ["duck_breast", "Duck breast", "Petto d'anatra", "Entenbrust", "g", 350],
    ["beef_steak", "Beef steak", "Bistecca di manzo", "Rindersteak", "g", 400],
    ["mixed_mince", "Mixed ground meat", "Macinato misto", "Gemischtes Hackfleisch", "g", 500],
    ["pork_chop", "Pork chops", "Braciole di maiale", "Schweinekoteletts", "g", 500],
    ["pork_fillet", "Pork fillet", "Filetto di maiale", "Schweinefilet", "g", 500],
    ["pork_mince", "Ground pork", "Macinato di maiale", "Schweinehackfleisch", "g", 500],
    ["lamb_chop", "Lamb chops", "Costolette d'agnello", "Lammkoteletts", "g", 400],
    ["lamb_mince", "Ground lamb", "Macinato d'agnello", "Lammhackfleisch", "g", 400],
    ["veal", "Veal", "Vitello", "Kalbfleisch", "g", 400],
    ["beef_goulash", "Beef goulash meat", "Manzo per spezzatino", "Rindergulasch", "g", 500],
    ["pork_schnitzel", "Pork schnitzel", "Cotoletta di maiale", "Schweineschnitzel", "g", 400],
    ["salami", "Salami", "Salame", "Salami", "g", 150],
    ["mortadella", "Mortadella", "Mortadella", "Mortadella", "g", 150],
    ["prosciutto", "Prosciutto crudo", "Prosciutto crudo", "Rohschinken", "g", 100],
    ["chorizo", "Chorizo", "Chorizo", "Chorizo", "g", 200],
    ["pepperoni", "Pepperoni", "Salame piccante", "Peperoni-Salami", "g", 150],
    ["wiener", "Wiener sausages", "Würstel", "Wiener Würstchen", "g", 400],
    ["leberwurst", "Liver sausage", "Paté di fegato", "Leberwurst", "g", 125],
    ["fleischwurst", "Fleischwurst", "Mortadella tedesca", "Fleischwurst", "g", 400],
    ["turkey_slices", "Turkey slices", "Fesa di tacchino", "Putenaufschnitt", "g", 150],
    ["chicken_slices", "Chicken slices", "Petto di pollo affettato", "Hähnchenaufschnitt", "g", 150],
    ["cevapcici", "Ćevapčići", "Ćevapčići", "Ćevapčići", "g", 400],
    ["ready_meatballs", "Ready meatballs", "Polpette pronte", "Fertige Frikadellen", "g", 400],
  ]),
  ...rows("fish", [
    ["tuna_steak", "Tuna steak", "Trancio di tonno", "Thunfischsteak", "g", 300],
    ["sea_bass", "Sea bass", "Branzino", "Wolfsbarsch", "pc", 1],
    ["sea_bream", "Sea bream", "Orata", "Dorade", "pc", 1],
    ["trout", "Trout", "Trota", "Forelle", "pc", 1],
    ["mackerel", "Mackerel", "Sgombro", "Makrele", "g", 300],
    ["herring", "Herring", "Aringa", "Hering", "g", 300],
    ["sardines_canned", "Canned sardines", "Sardine in scatola", "Sardinen in der Dose", "g", 125],
    ["anchovies", "Anchovies", "Acciughe", "Sardellen", "g", 50],
    ["smoked_salmon", "Smoked salmon", "Salmone affumicato", "Räucherlachs", "g", 150],
    ["fish_fingers", "Fish fingers", "Bastoncini di pesce", "Fischstäbchen", "g", 450],
    ["calamari", "Calamari", "Calamari", "Calamari", "g", 400],
    ["mussels", "Mussels", "Cozze", "Muscheln", "g", 500],
    ["octopus", "Octopus", "Polpo", "Oktopus", "g", 500],
    ["crab", "Crab meat", "Polpa di granchio", "Krebsfleisch", "g", 200],
    ["surimi", "Surimi sticks", "Surimi", "Surimi-Sticks", "g", 250],
    ["herring_salad", "Herring salad", "Insalata di aringhe", "Heringssalat", "g", 200],
  ]),
];
const EXTRAS2: CatalogEntry[] = [
  ...rows("vegetables", [
    ["cherry_tomato", "Cherry tomatoes", "Pomodorini", "Kirschtomaten", "g", 250],
    ["radish", "Radishes", "Ravanelli", "Radieschen", "g", 200],
    ["spring_onion", "Spring onions", "Cipollotti", "Frühlingszwiebeln", "pc", 1],
    ["leek", "Leek", "Porro", "Lauch", "pc", 1],
    ["celery", "Celery", "Sedano", "Sellerie", "pc", 1],
    ["fennel", "Fennel", "Finocchio", "Fenchel", "pc", 1],
    ["kale", "Kale", "Cavolo riccio", "Grünkohl", "g", 300],
    ["white_cabbage", "White cabbage", "Cavolo bianco", "Weißkohl", "pc", 1],
    ["red_cabbage", "Red cabbage", "Cavolo rosso", "Rotkohl", "pc", 1],
    ["savoy_cabbage", "Savoy cabbage", "Verza", "Wirsing", "pc", 1],
    ["brussels_sprouts", "Brussels sprouts", "Cavoletti di Bruxelles", "Rosenkohl", "g", 500],
    ["asparagus", "Asparagus", "Asparagi", "Spargel", "g", 500],
    ["artichoke", "Artichokes", "Carciofi", "Artischocken", "pc", 2],
    ["corn_cob", "Corn on the cob", "Pannocchia", "Maiskolben", "pc", 2],
    ["fresh_peas", "Fresh peas", "Piselli freschi", "Frische Erbsen", "g", 300],
    ["pumpkin", "Pumpkin", "Zucca", "Kürbis", "pc", 1],
    ["butternut", "Butternut squash", "Zucca butternut", "Butternut-Kürbis", "pc", 1],
    ["beetroot", "Beetroot", "Barbabietola", "Rote Bete", "g", 500],
    ["parsnip", "Parsnips", "Pastinaca", "Pastinaken", "g", 400],
    ["celeriac", "Celeriac", "Sedano rapa", "Knollensellerie", "pc", 1],
    ["chili_pepper", "Chili peppers", "Peperoncino fresco", "Chilischoten", "pc", 3],
    ["dill", "Fresh dill", "Aneto fresco", "Frischer Dill", "pc", 1],
    ["coriander", "Fresh coriander", "Coriandolo fresco", "Frischer Koriander", "pc", 1],
    ["mint", "Fresh mint", "Menta fresca", "Frische Minze", "pc", 1],
    ["rosemary", "Fresh rosemary", "Rosmarino fresco", "Frischer Rosmarin", "pc", 1],
    ["thyme", "Fresh thyme", "Timo fresco", "Frischer Thymian", "pc", 1],
    ["chives", "Chives", "Erba cipollina", "Schnittlauch", "pc", 1],
    ["rocket", "Rocket", "Rucola", "Rucola", "g", 125],
    ["lambs_lettuce", "Lamb's lettuce", "Valeriana", "Feldsalat", "g", 100],
    ["iceberg", "Iceberg lettuce", "Insalata iceberg", "Eisbergsalat", "pc", 1],
    ["romaine", "Romaine lettuce", "Lattuga romana", "Römersalat", "pc", 1],
    ["pak_choi", "Pak choi", "Pak choi", "Pak Choi", "pc", 2],
    ["bean_sprouts", "Bean sprouts", "Germogli di soia", "Sojasprossen", "g", 200],
    ["edamame", "Edamame", "Edamame", "Edamame", "g", 300],
    ["shiitake", "Shiitake mushrooms", "Funghi shiitake", "Shiitake-Pilze", "g", 150],
    ["porcini", "Porcini mushrooms", "Funghi porcini", "Steinpilze", "g", 200],
    ["red_onion", "Red onions", "Cipolle rosse", "Rote Zwiebeln", "g", 500],
    ["shallot", "Shallots", "Scalogno", "Schalotten", "g", 250],
  ]),
  ...rows("fruit", [
    ["pear", "Pears", "Pere", "Birnen", "pc", 4],
    ["orange", "Oranges", "Arance", "Orangen", "pc", 4],
    ["mandarin", "Mandarins", "Mandarini", "Mandarinen", "g", 750],
    ["grapefruit", "Grapefruit", "Pompelmo", "Grapefruit", "pc", 2],
    ["lime", "Lime", "Lime", "Limette", "pc", 2],
    ["kiwi", "Kiwi", "Kiwi", "Kiwi", "pc", 4],
    ["mango", "Mango", "Mango", "Mango", "pc", 1],
    ["pineapple", "Pineapple", "Ananas", "Ananas", "pc", 1],
    ["grapes", "Grapes", "Uva", "Trauben", "g", 500],
    ["blueberries", "Blueberries", "Mirtilli", "Heidelbeeren", "g", 250],
    ["raspberries", "Raspberries", "Lamponi", "Himbeeren", "g", 250],
    ["blackberries", "Blackberries", "More", "Brombeeren", "g", 250],
    ["cherries", "Cherries", "Ciliegie", "Kirschen", "g", 500],
    ["peach", "Peaches", "Pesche", "Pfirsiche", "pc", 4],
    ["nectarine", "Nectarines", "Nettarine", "Nektarinen", "pc", 4],
    ["plum", "Plums", "Susine", "Pflaumen", "g", 500],
    ["apricot", "Apricots", "Albicocche", "Aprikosen", "g", 500],
    ["melon", "Melon", "Melone", "Melone", "pc", 1],
    ["watermelon", "Watermelon", "Anguria", "Wassermelone", "pc", 1],
    ["pomegranate", "Pomegranate", "Melograno", "Granatapfel", "pc", 1],
    ["fig", "Figs", "Fichi", "Feigen", "g", 250],
    ["persimmon", "Persimmon", "Cachi", "Kaki", "pc", 2],
    ["passion_fruit", "Passion fruit", "Frutto della passione", "Passionsfrucht", "pc", 3],
    ["coconut", "Coconut", "Cocco", "Kokosnuss", "pc", 1],
  ]),
  ...rows("pantry", [
    ["white_beans", "Canned white beans", "Fagioli bianchi in scatola", "Weiße Bohnen in der Dose", "g", 400],
    ["borlotti_beans", "Borlotti beans", "Fagioli borlotti", "Borlotti-Bohnen", "g", 400],
    ["canned_peas", "Canned peas", "Piselli in scatola", "Erbsen in der Dose", "g", 400],
    ["canned_mushrooms", "Canned mushrooms", "Funghi in scatola", "Champignons in der Dose", "g", 400],
    ["roasted_peppers", "Roasted peppers in jar", "Peperoni arrostiti in vasetto", "Geröstete Paprika im Glas", "g", 340],
    ["sun_dried_tomato", "Sun-dried tomatoes", "Pomodori secchi", "Getrocknete Tomaten", "g", 200],
    ["capers", "Capers", "Capperi", "Kapern", "g", 100],
    ["tomato_paste", "Tomato paste", "Concentrato di pomodoro", "Tomatenmark", "g", 200],
    ["passata", "Tomato passata", "Passata di pomodoro", "Passierte Tomaten", "g", 500],
    ["vegetable_stock", "Vegetable stock cubes", "Dado vegetale", "Gemüsebrühwürfel", "pc", 12],
    ["chicken_stock", "Chicken stock cubes", "Dado di pollo", "Hühnerbrühwürfel", "pc", 12],
    ["polenta", "Polenta", "Polenta", "Polenta", "g", 500],
    ["dried_beans", "Dried beans", "Fagioli secchi", "Getrocknete Bohnen", "g", 500],
    ["brown_lentils", "Brown lentils", "Lenticchie marroni", "Braune Linsen", "g", 500],
    ["split_peas", "Split peas", "Piselli secchi spezzati", "Schälerbsen", "g", 500],
    ["chickpea_flour", "Chickpea flour", "Farina di ceci", "Kichererbsenmehl", "g", 500],
    ["cornflour", "Cornflour", "Amido di mais", "Maisstärke", "g", 400],
    ["wholemeal_flour", "Wholemeal flour", "Farina integrale", "Vollkornmehl", "g", 1000],
    ["baking_powder", "Baking powder", "Lievito per dolci", "Backpulver", "pc", 5],
    ["dry_yeast", "Dry yeast", "Lievito secco", "Trockenhefe", "pc", 7],
    ["vanilla_sugar", "Vanilla sugar", "Zucchero vanigliato", "Vanillezucker", "pc", 5],
    ["cocoa", "Cocoa powder", "Cacao in polvere", "Kakaopulver", "g", 250],
    ["dark_chocolate", "Dark chocolate", "Cioccolato fondente", "Dunkle Schokolade", "g", 100],
    ["milk_chocolate", "Milk chocolate", "Cioccolato al latte", "Milchschokolade", "g", 100],
    ["raisins", "Raisins", "Uvetta", "Rosinen", "g", 250],
    ["dates", "Dates", "Datteri", "Datteln", "g", 250],
    ["dried_apricots", "Dried apricots", "Albicocche secche", "Getrocknete Aprikosen", "g", 250],
    ["sunflower_seeds", "Sunflower seeds", "Semi di girasole", "Sonnenblumenkerne", "g", 200],
    ["pumpkin_seeds", "Pumpkin seeds", "Semi di zucca", "Kürbiskerne", "g", 200],
    ["chia_seeds", "Chia seeds", "Semi di chia", "Chiasamen", "g", 200],
    ["flaxseed", "Flaxseed", "Semi di lino", "Leinsamen", "g", 200],
    ["sesame_seeds", "Sesame seeds", "Semi di sesamo", "Sesam", "g", 200],
    ["pine_nuts", "Pine nuts", "Pinoli", "Pinienkerne", "g", 100],
    ["cashews", "Cashews", "Anacardi", "Cashewkerne", "g", 200],
    ["hazelnuts", "Hazelnuts", "Nocciole", "Haselnüsse", "g", 200],
    ["pistachios", "Pistachios", "Pistacchi", "Pistazien", "g", 200],
    ["balsamic_vinegar", "Balsamic vinegar", "Aceto balsamico", "Balsamico-Essig", "ml", 250],
    ["apple_cider_vinegar", "Apple cider vinegar", "Aceto di mele", "Apfelessig", "ml", 500],
    ["white_vinegar", "White wine vinegar", "Aceto di vino bianco", "Weißweinessig", "ml", 500],
    ["sunflower_oil", "Sunflower oil", "Olio di girasole", "Sonnenblumenöl", "ml", 1000],
    ["rapeseed_oil", "Rapeseed oil", "Olio di colza", "Rapsöl", "ml", 1000],
    ["coconut_oil", "Coconut oil", "Olio di cocco", "Kokosöl", "g", 500],
    ["sesame_oil", "Sesame oil", "Olio di sesamo", "Sesamöl", "ml", 250],
    ["maple_syrup", "Maple syrup", "Sciroppo d'acero", "Ahornsirup", "ml", 250],
    ["brown_sugar", "Brown sugar", "Zucchero di canna", "Brauner Zucker", "g", 500],
    ["powdered_sugar", "Powdered sugar", "Zucchero a velo", "Puderzucker", "g", 250],
    ["salt", "Salt", "Sale", "Salz", "g", 500],
  ]),
];
const EXTRAS3: CatalogEntry[] = [
  ...rows("pastaRice", [
    ["fusilli", "Fusilli", "Fusilli", "Fusilli", "g", 500],
    ["tagliatelle", "Tagliatelle", "Tagliatelle", "Tagliatelle", "g", 500],
    ["lasagne_sheets", "Lasagne sheets", "Sfoglie per lasagne", "Lasagneplatten", "g", 250],
    ["macaroni", "Macaroni", "Maccheroni", "Makkaroni", "g", 500],
    ["rigatoni", "Rigatoni", "Rigatoni", "Rigatoni", "g", 500],
    ["farfalle", "Farfalle", "Farfalle", "Farfalle", "g", 500],
    ["orzo", "Orzo pasta", "Risoni", "Orzo-Nudeln", "g", 500],
    ["risotto_rice", "Risotto rice", "Riso per risotto", "Risottoreis", "g", 1000],
    ["basmati_rice", "Basmati rice", "Riso basmati", "Basmatireis", "g", 1000],
    ["jasmine_rice", "Jasmine rice", "Riso jasmine", "Jasminreis", "g", 1000],
    ["brown_rice", "Brown rice", "Riso integrale", "Naturreis", "g", 1000],
    ["wild_rice", "Wild rice", "Riso selvatico", "Wildreis", "g", 500],
    ["sushi_rice", "Sushi rice", "Riso per sushi", "Sushireis", "g", 500],
    ["udon", "Udon noodles", "Noodles udon", "Udon-Nudeln", "g", 300],
    ["soba", "Soba noodles", "Noodles soba", "Soba-Nudeln", "g", 300],
    ["instant_noodles", "Instant noodles", "Noodles istantanei", "Instant-Nudeln", "pc", 5],
    ["spaetzle", "Spätzle", "Spätzle", "Spätzle", "g", 500],
    ["bulgur", "Bulgur", "Bulgur", "Bulgur", "g", 500],
    ["millet", "Millet", "Miglio", "Hirse", "g", 500],
    ["barley", "Pearl barley", "Orzo perlato", "Graupen", "g", 500],
    ["semolina", "Semolina", "Semolino", "Grieß", "g", 500],
    ["spelt", "Spelt grains", "Farro", "Dinkel", "g", 500],
  ]),
  ...rows("bread", [
    ["rye_bread", "Rye bread", "Pane di segale", "Roggenbrot", "g", 500],
    ["sourdough", "Sourdough bread", "Pane a lievitazione naturale", "Sauerteigbrot", "g", 750],
    ["ciabatta", "Ciabatta", "Ciabatta", "Ciabatta", "pc", 2],
    ["baguette", "Baguette", "Baguette", "Baguette", "pc", 1],
    ["pretzel", "Pretzels", "Bretzel", "Brezeln", "pc", 4],
    ["brioche", "Brioche", "Brioche", "Brioche", "g", 400],
    ["pita", "Pita bread", "Pane pita", "Pitabrot", "pc", 6],
    ["naan", "Naan bread", "Pane naan", "Naan-Brot", "pc", 2],
    ["crispbread", "Crispbread", "Pane croccante", "Knäckebrot", "g", 250],
    ["rusks", "Rusks", "Fette biscottate", "Zwieback", "g", 225],
    ["crackers", "Crackers", "Cracker", "Cracker", "g", 200],
    ["rice_cakes", "Rice cakes", "Gallette di riso", "Reiswaffeln", "g", 100],
    ["breadsticks", "Breadsticks", "Grissini", "Grissini", "g", 125],
    ["cake", "Cake", "Torta", "Kuchen", "pc", 1],
    ["muffins", "Muffins", "Muffin", "Muffins", "pc", 4],
  ]),
  ...rows("frozen", [
    ["frozen_fries", "Frozen fries", "Patatine surgelate", "Tiefkühl-Pommes", "g", 1000],
    ["frozen_veg_mix", "Frozen mixed vegetables", "Verdure miste surgelate", "Tiefkühl-Gemüsemischung", "g", 750],
    ["frozen_spinach", "Frozen spinach", "Spinaci surgelati", "Tiefkühlspinat", "g", 450],
    ["frozen_broccoli", "Frozen broccoli", "Broccoli surgelati", "Tiefkühlbrokkoli", "g", 750],
    ["frozen_cauliflower", "Frozen cauliflower", "Cavolfiore surgelato", "Tiefkühlblumenkohl", "g", 750],
    ["frozen_green_beans", "Frozen green beans", "Fagiolini surgelati", "Tiefkühl-Bohnen", "g", 750],
    ["frozen_corn", "Frozen corn", "Mais surgelato", "Tiefkühlmais", "g", 750],
    ["frozen_mango", "Frozen mango", "Mango surgelato", "Tiefkühlmango", "g", 500],
    ["ice_cream", "Ice cream", "Gelato", "Eiscreme", "ml", 500],
    ["frozen_fish", "Frozen fish fillets", "Filetti di pesce surgelati", "Tiefkühl-Fischfilets", "g", 500],
    ["frozen_shrimp", "Frozen shrimp", "Gamberetti surgelati", "Tiefkühlgarnelen", "g", 300],
    ["frozen_chicken", "Frozen chicken", "Pollo surgelato", "Tiefkühlhähnchen", "g", 1000],
    ["frozen_meatballs", "Frozen meatballs", "Polpette surgelate", "Tiefkühl-Frikadellen", "g", 500],
    ["gyoza", "Gyoza dumplings", "Gyoza", "Gyoza", "g", 400],
    ["frozen_herbs", "Frozen herbs", "Erbe surgelate", "Tiefkühlkräuter", "g", 50],
    ["frozen_bread_rolls", "Frozen bread rolls", "Panini surgelati", "Tiefkühlbrötchen", "pc", 6],
  ]),
  ...rows("spices", [
    ["black_pepper", "Black pepper", "Pepe nero", "Schwarzer Pfeffer", "g", 50],
    ["paprika_spice", "Paprika powder", "Paprica in polvere", "Paprikapulver", "g", 50],
    ["cumin", "Cumin", "Cumino", "Kreuzkümmel", "g", 50],
    ["turmeric", "Turmeric", "Curcuma", "Kurkuma", "g", 50],
    ["cinnamon", "Cinnamon", "Cannella", "Zimt", "g", 50],
    ["oregano", "Dried oregano", "Origano secco", "Getrockneter Oregano", "g", 20],
    ["curry_powder", "Curry powder", "Curry in polvere", "Currypulver", "g", 50],
    ["chili_flakes", "Chili flakes", "Peperoncino in fiocchi", "Chiliflocken", "g", 50],
    ["nutmeg", "Nutmeg", "Noce moscata", "Muskatnuss", "g", 30],
    ["bay_leaves", "Bay leaves", "Alloro", "Lorbeerblätter", "g", 10],
    ["mixed_herbs", "Mixed herbs", "Erbe miste", "Kräutermischung", "g", 30],
    ["garam_masala", "Garam masala", "Garam masala", "Garam Masala", "g", 50],
    ["ras_el_hanout", "Ras el hanout", "Ras el hanout", "Ras el Hanout", "g", 50],
    ["herbes_de_provence", "Herbes de Provence", "Erbe di Provenza", "Kräuter der Provence", "g", 30],
    ["tabasco", "Tabasco", "Tabasco", "Tabasco", "ml", 60],
    ["sriracha", "Sriracha", "Sriracha", "Sriracha", "ml", 200],
    ["bbq_sauce", "BBQ sauce", "Salsa barbecue", "BBQ-Sauce", "ml", 300],
    ["worcestershire", "Worcestershire sauce", "Salsa Worcestershire", "Worcestersauce", "ml", 150],
    ["pesto_rosso", "Red pesto", "Pesto rosso", "Rotes Pesto", "g", 190],
    ["vegetable_bouillon_powder", "Bouillon powder", "Brodo granulare", "Brühepulver", "g", 250],
  ]),
  ...rows("drinks", [
    ["sparkling_water", "Sparkling water", "Acqua frizzante", "Sprudelwasser", "ml", 1500],
    ["cola", "Cola", "Cola", "Cola", "ml", 1500],
    ["lemonade", "Lemonade", "Limonata", "Limonade", "ml", 1500],
    ["iced_tea", "Iced tea", "Tè freddo", "Eistee", "ml", 1500],
    ["apple_spritzer", "Apple spritzer", "Succo di mela frizzante", "Apfelschorle", "ml", 1500],
    ["grape_juice", "Grape juice", "Succo d'uva", "Traubensaft", "ml", 1000],
    ["multivitamin_juice", "Multivitamin juice", "Succo multivitaminico", "Multivitaminsaft", "ml", 1000],
    ["smoothie", "Smoothie", "Smoothie", "Smoothie", "ml", 750],
    ["beer", "Beer", "Birra", "Bier", "ml", 500],
    ["alcohol_free_beer", "Alcohol-free beer", "Birra analcolica", "Alkoholfreies Bier", "ml", 500],
    ["white_wine", "White wine", "Vino bianco", "Weißwein", "ml", 750],
    ["red_wine", "Red wine", "Vino rosso", "Rotwein", "ml", 750],
    ["prosecco", "Prosecco", "Prosecco", "Prosecco", "ml", 750],
    ["kombucha", "Kombucha", "Kombucha", "Kombucha", "ml", 330],
    ["coconut_water", "Coconut water", "Acqua di cocco", "Kokoswasser", "ml", 1000],
    ["espresso_beans", "Espresso beans", "Caffè in grani", "Espressobohnen", "g", 1000],
    ["coffee_capsules", "Coffee capsules", "Capsule caffè", "Kaffeekapseln", "pc", 10],
    ["herbal_tea", "Herbal tea", "Tisana", "Kräutertee", "pc", 20],
  ]),
  ...rows("breakfastSweets", [
    ["cornflakes", "Cornflakes", "Cornflakes", "Cornflakes", "g", 500],
    ["granola", "Granola", "Granola", "Granola", "g", 500],
    ["chocolate_muesli", "Chocolate muesli", "Muesli al cioccolato", "Schoko-Müsli", "g", 750],
    ["apricot_jam", "Apricot jam", "Marmellata di albicocche", "Aprikosenmarmelade", "g", 340],
    ["almond_butter", "Almond butter", "Crema di mandorle", "Mandelmus", "g", 250],
    ["speculoos_spread", "Speculoos spread", "Crema speculoos", "Spekulatius-Aufstrich", "g", 400],
    ["protein_bar", "Protein bars", "Barrette proteiche", "Proteinriegel", "pc", 4],
    ["muesli_bar", "Muesli bars", "Barrette ai cereali", "Müsliriegel", "pc", 6],
    ["chocolate_bar", "Chocolate bars", "Barrette di cioccolato", "Schokoladentafeln", "pc", 2],
    ["gummy_bears", "Gummy bears", "Orsetti gommosi", "Gummibärchen", "g", 200],
    ["crisps", "Crisps", "Patatine", "Chips", "g", 200],
    ["tortilla_chips", "Tortilla chips", "Nachos", "Tortilla-Chips", "g", 200],
    ["popcorn", "Popcorn", "Popcorn", "Popcorn", "g", 200],
    ["pretzel_sticks", "Pretzel sticks", "Salatini", "Salzstangen", "g", 250],
    ["roasted_peanuts", "Roasted peanuts", "Arachidi tostate", "Geröstete Erdnüsse", "g", 200],
    ["waffles", "Waffles", "Waffle", "Waffeln", "pc", 6],
    ["pancake_mix", "Pancake mix", "Preparato per pancake", "Pfannkuchen-Mischung", "g", 400],
  ]),
  ...rows("other", [
    ["laundry_detergent", "Laundry detergent", "Detersivo bucato", "Waschmittel", "ml", 1500],
    ["dishwasher_tabs", "Dishwasher tabs", "Pastiglie lavastoviglie", "Spülmaschinentabs", "pc", 30],
    ["trash_bags", "Trash bags", "Sacchi spazzatura", "Müllbeutel", "pc", 20],
    ["aluminium_foil", "Aluminium foil", "Carta stagnola", "Alufolie", "pc", 1],
    ["baking_paper", "Baking paper", "Carta forno", "Backpapier", "pc", 1],
    ["cling_film", "Cling film", "Pellicola", "Frischhaltefolie", "pc", 1],
    ["sponges", "Sponges", "Spugne", "Schwämme", "pc", 6],
    ["cleaning_spray", "Cleaning spray", "Spray detergente", "Reinigungsspray", "ml", 500],
    ["shampoo", "Shampoo", "Shampoo", "Shampoo", "ml", 250],
    ["toothpaste", "Toothpaste", "Dentifricio", "Zahnpasta", "ml", 75],
    ["soap", "Soap", "Sapone", "Seife", "pc", 1],
    ["tissues", "Tissues", "Fazzoletti", "Taschentücher", "pc", 10],
    ["batteries", "Batteries", "Batterie", "Batterien", "pc", 4],
    ["cat_food", "Cat food", "Cibo per gatti", "Katzenfutter", "g", 400],
    ["dog_food", "Dog food", "Cibo per cani", "Hundefutter", "g", 800],
  ]),
];

const fromRecipes: CatalogEntry[] = INGREDIENTS.map((def) => {
  const category = RECIPE_CATEGORY[def.id] ?? "other";
  return {
    id: def.id,
    names: def.names,
    category,
    unit: def.unit,
    defaultQty: def.packSize,
    packSize: def.packSize,
    location: CATALOG_CATEGORIES.find((c) => c.id === category)!.location,
    inRecipes: true,
  };
});

export const CATALOG: CatalogEntry[] = [...fromRecipes, ...EXTRAS, ...EXTRAS2, ...EXTRAS3];
export const catalogById = new Map(CATALOG.map((e) => [e.id, e]));

export function catalogInCategory(category: CatalogCategory): CatalogEntry[] {
  return CATALOG.filter((e) => e.category === category)
    .sort((a, b) => Number(b.inRecipes) - Number(a.inRecipes) || a.id.localeCompare(b.id));
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Instant search across EN/IT/DE names and ids, accent-insensitive. */
export function searchCatalog(query: string, limit = 40): CatalogEntry[] {
  const q = norm(query);
  if (!q) return [];
  return CATALOG.filter(
    (e) => norm(e.id.replace(/_/g, " ")).includes(q) ||
      Object.values(e.names).some((n) => norm(n).includes(q)),
  ).slice(0, limit);
}

/** Match a free-text inventory name to a recipe ingredient id, if any. */
export function recipeIdForName(name: string): string | null {
  const q = norm(name);
  if (!q) return null;
  if (ingredientById.has(q.replace(/\s+/g, "_"))) return q.replace(/\s+/g, "_");
  for (const def of INGREDIENTS) {
    if (Object.values(def.names).some((n) => norm(n) === q)) return def.id;
  }
  const entry = CATALOG.find((e) => Object.values(e.names).some((n) => norm(n) === q));
  return entry && ingredientById.has(entry.id) ? entry.id : null;
}

/* ---------------- Simplified expiry buckets ---------------- */

export type ExpiryBucket = "thisWeek" | "nextWeek" | "afterNextWeek" | "longLife";
export const EXPIRY_BUCKETS: { id: ExpiryBucket; days: number }[] = [
  { id: "thisWeek", days: 4 },
  { id: "nextWeek", days: 10 },
  { id: "afterNextWeek", days: 21 },
  { id: "longLife", days: 180 },
];

export function expiryDateFor(bucket: ExpiryBucket, today = new Date()): string {
  const days = EXPIRY_BUCKETS.find((b) => b.id === bucket)?.days ?? 10;
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function bucketForDate(iso: string, today = new Date()): ExpiryBucket {
  const days = Math.round((new Date(iso + "T12:00:00").getTime() - today.getTime()) / 86400000);
  if (days <= 5) return "thisWeek";
  if (days <= 12) return "nextWeek";
  if (days <= 30) return "afterNextWeek";
  return "longLife";
}

/* ---------------- Subgroups (feedback point 4) ----------------
 * The flat 410-item list was too much reading. Each category splits into
 * small subgroups with an icon; inside a subgroup items sort A–Z in the
 * UI language. Assignment is by id below; anything unlisted falls into
 * the category's first (general) subgroup, so new items never vanish. */
export interface CatalogSubgroup {
  id: string;
  category: CatalogCategory;
  icon: string;
  names: Record<Locale, string>;
}
const sub = (category: CatalogCategory, id: string, icon: string, en: string, it: string, de: string): CatalogSubgroup =>
  ({ id, category, icon, names: { en, it, de } });

export const CATALOG_SUBGROUPS: CatalogSubgroup[] = [
  sub("fridge", "milkYogurt", "🥛", "Milk, yogurt & quark", "Latte, yogurt e quark", "Milch, Joghurt & Quark"),
  sub("fridge", "cheese", "🧀", "Cheese", "Formaggi", "Käse"),
  sub("fridge", "eggsButter", "🥚", "Eggs, butter & cream", "Uova, burro e panna", "Eier, Butter & Sahne"),
  sub("fridge", "freshPasta", "🍝", "Fresh pasta & dough", "Pasta fresca e impasti", "Frische Pasta & Teig"),
  sub("fridge", "dipsSpreads", "🥣", "Dips & spreads", "Salse e creme", "Dips & Aufstriche"),
  sub("fridge", "plantProtein", "🌱", "Tofu & plant protein", "Tofu e proteine vegetali", "Tofu & Pflanzenprotein"),
  sub("meat", "poultry", "🍗", "Poultry", "Pollame", "Geflügel"),
  sub("meat", "beef", "🥩", "Beef", "Manzo", "Rind"),
  sub("meat", "pork", "🐖", "Pork", "Maiale", "Schwein"),
  sub("meat", "lambVeal", "🐑", "Lamb & veal", "Agnello e vitello", "Lamm & Kalb"),
  sub("meat", "coldCuts", "🥓", "Cold cuts & ham", "Salumi e prosciutto", "Aufschnitt & Schinken"),
  sub("meat", "sausages", "🌭", "Sausages & ready meat", "Salsicce e carne pronta", "Würste & Fertigfleisch"),
  sub("fish", "freshFish", "🐟", "Fresh fish", "Pesce fresco", "Frischer Fisch"),
  sub("fish", "cannedSmoked", "🥫", "Canned & smoked", "In scatola e affumicato", "Dose & geräuchert"),
  sub("fish", "seafood", "🦐", "Seafood", "Frutti di mare", "Meeresfrüchte"),
  sub("vegetables", "saladsLeaves", "🥗", "Salads & leaves", "Insalate e foglie", "Salate & Blätter"),
  sub("vegetables", "rootsOnions", "🥔", "Potatoes, roots & onions", "Patate, radici e cipolle", "Kartoffeln, Wurzeln & Zwiebeln"),
  sub("vegetables", "cookingVeg", "🍆", "Vegetables to cook", "Verdure da cuocere", "Gemüse zum Kochen"),
  sub("vegetables", "herbs", "🌿", "Fresh herbs & chili", "Erbe fresche e peperoncino", "Frische Kräuter & Chili"),
  sub("fruit", "everydayFruit", "🍎", "Everyday fruit", "Frutta di tutti i giorni", "Alltagsobst"),
  sub("fruit", "berries", "🍓", "Berries", "Frutti di bosco", "Beeren"),
  sub("fruit", "stoneMelon", "🍑", "Stone fruit & melon", "Pesche, susine e melone", "Steinobst & Melone"),
  sub("fruit", "tropical", "🥭", "Tropical & citrus special", "Tropicale e speciali", "Tropisch & Spezial"),
  sub("pantry", "cansJars", "🥫", "Cans & jars", "Scatole e vasetti", "Dosen & Gläser"),
  sub("pantry", "legumes", "🫘", "Beans, lentils & peas", "Fagioli, lenticchie e piselli", "Bohnen, Linsen & Erbsen"),
  sub("pantry", "flourBaking", "🌾", "Flour & baking", "Farine e dolci da forno", "Mehl & Backen"),
  sub("pantry", "nutsSeeds", "🥜", "Nuts, seeds & dried fruit", "Frutta secca e semi", "Nüsse, Samen & Trockenobst"),
  sub("pantry", "oilsVinegars", "🫒", "Oils, vinegars & syrups", "Oli, aceti e sciroppi", "Öle, Essig & Sirup"),
  sub("pastaRice", "pasta", "🍝", "Pasta", "Pasta", "Pasta"),
  sub("pastaRice", "rice", "🍚", "Rice", "Riso", "Reis"),
  sub("pastaRice", "noodles", "🍜", "Asian noodles", "Noodles asiatici", "Asia-Nudeln"),
  sub("pastaRice", "grains", "🌾", "Other grains", "Altri cereali", "Andere Getreide"),
  sub("bread", "loavesRolls", "🍞", "Loaves & rolls", "Pane e panini", "Brot & Brötchen"),
  sub("bread", "flatbreads", "🫓", "Flatbreads & wraps", "Focacce e tortilla", "Fladenbrote & Wraps"),
  sub("bread", "crispSnacks", "🥨", "Crispbread & crackers", "Pane croccante e cracker", "Knäckebrot & Cracker"),
  sub("bread", "sweetBakery", "🧁", "Cake & sweet bakery", "Torte e dolci da forno", "Kuchen & Süßgebäck"),
  sub("frozen", "frozenVeg", "🥦", "Frozen vegetables", "Verdure surgelate", "Tiefkühlgemüse"),
  sub("frozen", "frozenMeals", "🍕", "Frozen meals", "Piatti surgelati", "Tiefkühlgerichte"),
  sub("frozen", "frozenFishMeat", "🍤", "Frozen fish & meat", "Pesce e carne surgelati", "Tiefkühl-Fisch & Fleisch"),
  sub("frozen", "iceCreamFruit", "🍦", "Ice cream & frozen fruit", "Gelato e frutta surgelata", "Eis & Tiefkühlobst"),
  sub("spices", "driedSpices", "🌶️", "Dried spices", "Spezie secche", "Getrocknete Gewürze"),
  sub("spices", "herbMixes", "🌿", "Herb mixes", "Miscele di erbe", "Kräutermischungen"),
  sub("spices", "saucesPastes", "🧴", "Sauces & pastes", "Salse e paste", "Saucen & Pasten"),
  sub("drinks", "waterJuice", "🧃", "Water & juice", "Acqua e succhi", "Wasser & Saft"),
  sub("drinks", "softDrinks", "🥤", "Soft drinks", "Bibite", "Softdrinks"),
  sub("drinks", "coffeeTea", "☕", "Coffee & tea", "Caffè e tè", "Kaffee & Tee"),
  sub("drinks", "alcohol", "🍺", "Beer & wine", "Birra e vino", "Bier & Wein"),
  sub("breakfastSweets", "cereals", "🥣", "Cereals, oats & coffee", "Cereali, avena e caffè", "Müsli, Hafer & Kaffee"),
  sub("breakfastSweets", "sweetSpreads", "🍯", "Honey & sweet spreads", "Miele e creme dolci", "Honig & süße Aufstriche"),
  sub("breakfastSweets", "snacksSweets", "🍫", "Snacks & sweets", "Snack e dolci", "Snacks & Süßes"),
  sub("other", "cleaning", "🧽", "Cleaning", "Pulizia", "Reinigung"),
  sub("other", "paper", "🧻", "Paper & foil", "Carta e pellicole", "Papier & Folien"),
  sub("other", "bathroom", "🧴", "Bathroom", "Bagno", "Bad"),
  sub("other", "pets", "🐾", "Pets", "Animali", "Haustiere"),
];

const SUBGROUP_OF: Record<string, string> = {};
const assign = (subgroup: string, ids: string) => {
  for (const id of ids.split(/\s+/).filter(Boolean)) SUBGROUP_OF[id] = subgroup;
};
assign("milkYogurt", "milk yogurt_greek quark skyr cottage_cheese kefir buttermilk chocolate_milk fruit_yogurt pudding rice_pudding plant_yogurt soy_milk almond_milk sour_cream creme_fraiche");
assign("cheese", "gouda mozzarella parmesan feta ricotta cream_cheese mascarpone burrata camembert brie emmental cheddar halloumi provolone pecorino");
assign("eggsButter", "egg butter cream margarine");
assign("freshPasta", "fresh_pasta gnocchi ravioli tortellini puff_pastry pizza_dough fresh_yeast");
assign("dipsSpreads", "hummus guacamole tzatziki mayonnaise ketchup salad_dressing coleslaw sauerkraut");
assign("plantProtein", "tofu tempeh seitan");
assign("poultry", "chicken_breast turkey_breast chicken_wings chicken_thigh whole_chicken duck_breast");
assign("beef", "ground_beef beef_steak mixed_mince beef_goulash");
assign("pork", "pork_chop pork_fillet pork_mince pork_schnitzel");
assign("lambVeal", "lamb_chop lamb_mince veal");
assign("coldCuts", "ham bacon salami mortadella prosciutto chorizo pepperoni leberwurst fleischwurst turkey_slices chicken_slices");
assign("sausages", "pork_sausage wiener cevapcici ready_meatballs");
assign("freshFish", "salmon_fillet cod_fillet tuna_steak sea_bass sea_bream trout mackerel herring");
assign("cannedSmoked", "tuna_canned sardines_canned anchovies smoked_salmon herring_salad");
assign("seafood", "shrimp calamari mussels octopus crab surimi fish_fingers");
assign("saladsLeaves", "lettuce spinach cucumber rocket lambs_lettuce iceberg romaine pak_choi bean_sprouts");
assign("rootsOnions", "potato sweet_potato carrot onion garlic ginger beetroot parsnip celeriac red_onion shallot radish spring_onion leek celery fennel");
assign("cookingVeg", "tomato cherry_tomato bell_pepper zucchini eggplant mushroom broccoli cauliflower green_beans kale white_cabbage red_cabbage savoy_cabbage brussels_sprouts asparagus artichoke corn_cob fresh_peas pumpkin butternut edamame shiitake porcini");
assign("herbs", "basil parsley dill coriander mint rosemary thyme chives chili_pepper");
assign("everydayFruit", "apple banana lemon pear orange mandarin grapefruit lime kiwi grapes");
assign("berries", "strawberries blueberries raspberries blackberries cherries");
assign("stoneMelon", "peach nectarine plum apricot melon watermelon fig persimmon");
assign("tropical", "avocado mango pineapple pomegranate passion_fruit coconut");
assign("cansJars", "canned_tomato olives roasted_peppers sun_dried_tomato capers tomato_paste passata canned_peas canned_mushrooms vegetable_stock chicken_stock pesto coconut_milk");
assign("legumes", "lentils_red chickpeas black_beans kidney_beans white_beans borlotti_beans dried_beans brown_lentils split_peas");
assign("flourBaking", "flour wholemeal_flour chickpea_flour cornflour baking_powder dry_yeast vanilla_sugar cocoa polenta breadcrumbs sugar brown_sugar powdered_sugar salt");
assign("nutsSeeds", "walnuts almonds raisins dates dried_apricots sunflower_seeds pumpkin_seeds chia_seeds flaxseed sesame_seeds pine_nuts cashews hazelnuts pistachios dark_chocolate milk_chocolate");
assign("oilsVinegars", "olive_oil balsamic_vinegar apple_cider_vinegar white_vinegar sunflower_oil rapeseed_oil coconut_oil sesame_oil maple_syrup");
assign("pasta", "spaghetti penne fusilli tagliatelle lasagne_sheets macaroni rigatoni farfalle orzo spaetzle");
assign("rice", "rice risotto_rice basmati_rice jasmine_rice brown_rice wild_rice sushi_rice");
assign("noodles", "rice_noodles udon soba instant_noodles");
assign("grains", "quinoa couscous bulgur millet barley semolina spelt");
assign("loavesRolls", "wholegrain_bread toast_bread bread_roll rye_bread sourdough ciabatta baguette pretzel brioche");
assign("flatbreads", "tortilla_wrap pita naan");
assign("crispSnacks", "crispbread rusks crackers rice_cakes breadsticks");
assign("sweetBakery", "croissant cake muffins");
assign("frozenVeg", "frozen_peas corn frozen_veg_mix frozen_spinach frozen_broccoli frozen_cauliflower frozen_green_beans frozen_corn frozen_herbs");
assign("frozenMeals", "frozen_pizza frozen_fries gyoza frozen_bread_rolls");
assign("frozenFishMeat", "frozen_fish frozen_shrimp frozen_chicken frozen_meatballs");
assign("iceCreamFruit", "frozen_berries frozen_mango ice_cream");
assign("driedSpices", "black_pepper paprika_spice cumin turmeric cinnamon curry_powder chili_flakes nutmeg garam_masala ras_el_hanout");
assign("herbMixes", "oregano bay_leaves mixed_herbs herbes_de_provence");
assign("saucesPastes", "soy_sauce curry_paste mustard tabasco sriracha bbq_sauce worcestershire pesto_rosso vegetable_bouillon_powder");
assign("waterJuice", "mineral_water sparkling_water orange_juice apple_juice grape_juice multivitamin_juice smoothie coconut_water oat_milk apple_spritzer");
assign("softDrinks", "cola lemonade iced_tea kombucha");
assign("coffeeTea", "tea espresso_beans coffee_capsules herbal_tea");
assign("alcohol", "beer alcohol_free_beer white_wine red_wine prosecco");
assign("cereals", "oats muesli cornflakes granola chocolate_muesli pancake_mix coffee");
assign("sweetSpreads", "honey peanut_butter jam apricot_jam almond_butter speculoos_spread chocolate_spread");
assign("snacksSweets", "biscuits snack_cake mixed_nuts protein_bar muesli_bar chocolate_bar gummy_bears crisps tortilla_chips popcorn pretzel_sticks roasted_peanuts biscuits waffles");
assign("cleaning", "dish_soap laundry_detergent dishwasher_tabs trash_bags sponges cleaning_spray");
assign("paper", "toilet_paper paper_towels aluminium_foil baking_paper cling_film tissues batteries");
assign("bathroom", "shampoo toothpaste soap");
assign("pets", "cat_food dog_food");

export function subgroupOf(entry: CatalogEntry): CatalogSubgroup {
  const id = SUBGROUP_OF[entry.id];
  return CATALOG_SUBGROUPS.find((g) => g.id === id && g.category === entry.category)
    ?? CATALOG_SUBGROUPS.find((g) => g.category === entry.category)!;
}

/** Subgroups of a category that have items, with A–Z entries in `locale`. */
export function subgroupsInCategory(
  category: CatalogCategory, locale: Locale,
): { subgroup: CatalogSubgroup; entries: CatalogEntry[] }[] {
  return CATALOG_SUBGROUPS
    .filter((g) => g.category === category)
    .map((subgroup) => ({
      subgroup,
      entries: CATALOG
        .filter((e) => e.category === category && subgroupOf(e).id === subgroup.id)
        .sort((a, b) => a.names[locale].localeCompare(b.names[locale], locale)),
    }))
    .filter((g) => g.entries.length > 0);
}

/** Frequently/recently used: catalogue entries already in the inventory,
 *  most-stocked first — one tap to re-add the usual things. */
export function frequentEntries(
  inventory: { ingredientId: string }[], limit = 12,
): CatalogEntry[] {
  const counts = new Map<string, number>();
  for (const item of inventory) {
    if (item.ingredientId && catalogById.has(item.ingredientId)) {
      counts.set(item.ingredientId, (counts.get(item.ingredientId) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => catalogById.get(id)!);
}
