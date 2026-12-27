import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { cream: "#FBF4E6", parchment: "#F5EAD3", terracotta: "#C0562F", clay: "#9C4221", olive: "#6B7F3E", deepgreen: "#234434", ink: "#2B2118", sand: "#E8DCC3" },
    fontFamily: { display: ["Georgia", "serif"] },
  } },
};
export default config;
