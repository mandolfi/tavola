export type Locale = "it" | "en" | "de";
export type Tag = "fish" | "meat" | "legume" | "pasta" | "burger" | "toast" | "veg";
export const TAGS: Tag[] = ["veg", "pasta", "legume", "fish", "meat", "burger", "toast"];

export interface Amount { id: string; qty: number }

export interface Dish {
  id: string;
  name: string;
  tags: Tag[];
  minutes: number;
  /** per adult portion */
  ingredients: Amount[];
  /** people who do not eat it */
  notFor: string[];
  /** still good the next evening */
  keeps: boolean;
  status: "ok" | "new" | "banned";
  recipe?: string;
  /** only for fixed evenings: never picked by the planner */
  habitOnly?: boolean;
}

export interface Person {
  id: string;
  name: string;
  /** portion size: 1 adult, less for children */
  portion: number;
  dislikes: string[];
  allergies: string[];
  /** at home for dinner, Monday..Sunday */
  home: boolean[];
  breakfast: Amount[];
}

export interface PantryItem {
  id: string;
  ingredient: string | null;
  name: string;
  qty: number;
  useBy?: string;
}

export interface Part { dishId: string; people: string[]; leftover?: boolean }
export type Broken = "max" | "veg" | "repeat" | "minutes" | "nothing";
export interface Meal { date: string; parts: Part[]; locked?: boolean; broken?: Broken[] }
export interface Plan { start: string; meals: Meal[]; approved: boolean; rolled?: boolean }

export interface Rules {
  fishMin: number; fishMax: number; legumeMin: number; meatMax: number; pastaMax: number;
  burgerMax: number; toastMax: number; maxMinutes: number; vegAlways: boolean; leftoverMin: number;
}

export type Channel = "picnic" | "shop";

export interface State {
  v: 1;
  people: Person[];
  pantry: PantryItem[];
  dishes: Dish[];
  rules: Rules;
  /** weekday (0 = Monday) -> dish always eaten that evening */
  fixed: Record<string, string>;
  plan: Plan | null;
  /** plan still being eaten while next week is already planned */
  current: Plan | null;
  history: { start: string; dishIds: string[] }[];
  /** remembered choice per ingredient */
  channel: Record<string, Channel>;
  done: Record<string, boolean>;
  extras: { id: string; name: string; channel: Channel }[];
}
