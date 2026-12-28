export const uid = () => Math.random().toString(36).slice(2, 10);
export const fmtQty = (qty: number, unit: string) =>
  unit === "pack" ? `${Math.round(qty * 10) / 10} conf.`
  : unit === "pc" ? `${Math.round(qty * 10) / 10} pc`
  : qty >= 1000 ? `${(qty / 1000).toFixed(2).replace(/\.?0+$/, "")} ${unit === "g" ? "kg" : "l"}`
  : `${Math.round(qty)} ${unit}`;
export const eur = (cents: number) => `€${(cents / 100).toFixed(2)}`;
