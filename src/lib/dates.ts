/** Calendar days as yyyy-mm-dd strings, computed in UTC to avoid DST drift. */
export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
/** 0 = Monday .. 6 = Sunday */
export const weekday = (iso: string) => (new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7;
export const todayIso = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The Saturday the planned week starts on (today, if today is Saturday). */
export const nextSaturday = (today: string) => addDays(today, (5 - weekday(today) + 7) % 7);
