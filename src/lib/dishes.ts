import type { Amount, Dish, Tag } from "./types";

const dish = (id: string, name: string, tags: Tag[], minutes: number, list: string, extra: Partial<Dish> = {}): Dish => ({
  id, name, tags, minutes, notFor: [], keeps: false, status: "ok",
  ingredients: list.split(" ").map((x): Amount => { const [ing, qty] = x.split(":"); return { id: ing, qty: Number(qty) }; }),
  ...extra,
});

/** Starting dishes; quantities are editable planning assumptions. */
export const STARTER_DISHES: Dish[] = [
  dish("pasta-zucchine", "Pasta con le zucchine", ["pasta", "veg"], 25, "penne:90 zucchini:150 parmesan:15 olive_oil:10"),
  dish("pasta-tonno", "Pasta al tonno", ["pasta", "fish"], 20, "spaghetti:90 tuna_canned:60 canned_tomato:120 olive_oil:10"),
  dish("pasta-pomodoro", "Pasta al pomodoro", ["pasta", "veg"], 20, "spaghetti:90 canned_tomato:150 basil:0.2 parmesan:15"),
  dish("pasta-pesto", "Pasta al pesto e piselli", ["pasta", "veg"], 20, "penne:90 pesto:30 frozen_peas:60"),
  dish("schnitzel", "Schnitzel, patate e carote", ["meat", "veg"], 30, "chicken_breast:130 breadcrumbs:25 egg:0.5 potato:200 carrot:100"),
  dish("hamburger", "Hamburger con insalata", ["meat", "burger", "veg"], 25, "ground_beef:120 bread_roll:1 tomato:60 lettuce:0.2 gouda:20"),
  dish("zuppa-lenticchie", "Zuppa di lenticchie", ["legume", "veg"], 30, "lentils_red:80 carrot:100 onion:50 canned_tomato:100", { keeps: true }),
  dish("zuppa-ceci", "Zuppa di ceci e spinaci", ["legume", "veg"], 25, "chickpeas:130 spinach:80 canned_tomato:100 onion:50", { keeps: true }),
  dish("zuppa-fagioli", "Zuppa di fagioli", ["legume", "veg"], 30, "kidney_beans:130 carrot:80 potato:100 onion:50", { keeps: true }),
  dish("salmone", "Salmone, patate e fagiolini", ["fish", "veg"], 30, "salmon_fillet:130 potato:200 green_beans:120 lemon:0.25"),
  dish("piadina-verdure", "Piadina con verdure", ["veg"], 20, "tortilla_wrap:2 zucchini:80 bell_pepper:0.5 mozzarella:60"),
  dish("piadina-prosciutto", "Piadina prosciutto e mozzarella", ["meat", "veg"], 15, "tortilla_wrap:2 ham:60 mozzarella:60 tomato:80"),
  dish("toast", "Toast e verdure crude", ["toast", "veg"], 15, "toast_bread:100 ham:40 gouda:40 carrot:80 cucumber:0.3"),
  dish("gnocchi-forno", "Gnocchi al forno", ["veg"], 25, "potato:200 flour:60 canned_tomato:150 mozzarella:70"),
  dish("frittata", "Frittata di zucchine", ["veg"], 20, "egg:2 zucchini:120 parmesan:15", { keeps: true }),
  dish("riso-verdure", "Riso saltato con uova e verdure", ["veg"], 25, "rice:80 egg:1 frozen_peas:60 carrot:60 soy_sauce:10"),
];

/** Ideas not tried yet: at most one per week, kept or dropped after dinner. */
export const NEW_DISHES: Dish[] = [
  dish("n-merluzzo", "Merluzzo al pomodoro con patate", ["fish", "veg"], 30, "cod_fillet:140 canned_tomato:120 potato:180 olives:15", { status: "new", recipe: "Lessa le patate a pezzi. In padella scalda pomodori e olive, aggiungi il merluzzo e cuoci coperto 12 minuti." }),
  dish("n-couscous", "Couscous con ceci e verdure", ["legume", "veg"], 20, "couscous:80 chickpeas:100 zucchini:100 bell_pepper:0.5", { status: "new", keeps: true, recipe: "Salta zucchine e peperone, aggiungi i ceci. Unisci il couscous gonfiato con acqua calda salata." }),
  dish("n-quesadilla", "Quesadilla funghi e spinaci", ["veg"], 20, "tortilla_wrap:2 mushroom:80 spinach:60 gouda:60", { status: "new", recipe: "Cuoci funghi e spinaci, farcisci le tortillas col formaggio e dorale in padella 3 minuti per lato." }),
  dish("n-patata-dolce", "Curry di ceci e patata dolce", ["legume", "veg"], 30, "chickpeas:120 sweet_potato:150 coconut_milk:100 curry_paste:15 rice:70", { status: "new", keeps: true, recipe: "Rosola la pasta di curry, aggiungi patata dolce a cubetti e latte di cocco, cuoci 20 minuti, poi i ceci. Servi col riso." }),
  dish("n-polpette", "Polpette di tacchino e couscous", ["meat", "veg"], 30, "turkey_breast:120 couscous:70 zucchini:100 egg:0.3", { status: "new", recipe: "Trita il tacchino, impasta con l'uovo, forma polpette e cuocile in padella. Servi con couscous e zucchine." }),
];
