import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const base = process.env.BASE_URL || "http://localhost:3100";
const exe = process.env.CHROMIUM_PATH ||
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell`;
mkdirSync("screenshots", { recursive: true });

const browser = await chromium.launch({ executablePath: exe });
const results = [];

async function shot(page, name) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `screenshots/${name}.png` });
  results.push(`${name}: overflowX=${overflow}px url=${page.url()}`);
}

// Mobile flow: landing -> demo objective switch -> login demo -> app week ->
// meal detail -> home -> family -> accept -> compare -> in person
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
mobile.on("console", (m) => { if (m.type() === "error") results.push(`console-error: ${m.text()}`); });
mobile.on("pageerror", (e) => results.push(`page-error: ${e.message}`));

await mobile.goto(`${base}/en`, { waitUntil: "networkidle" });
await shot(mobile, "01-landing-mobile");
await mobile.getByRole("button", { name: "Spend less" }).scrollIntoViewIfNeeded();
const before = await mobile.getByTestId("demo-total").innerText();
await mobile.getByRole("button", { name: "Fewer calories" }).click();
await mobile.waitForTimeout(600);
const after = await mobile.getByTestId("demo-total").innerText();
results.push(`demo objective change: total ${before} -> ${after}`);
await shot(mobile, "02-demo-mobile");

await mobile.goto(`${base}/en/login`, { waitUntil: "networkidle" });
await shot(mobile, "03-login-mobile");
await mobile.getByLabel("Email").fill("demo@tavola.local");
await mobile.getByLabel("Password").fill("demo-password");
await mobile.getByRole("button", { name: "Enter demo household" }).click();
await mobile.waitForURL("**/en/app");
await mobile.waitForTimeout(1200);
await shot(mobile, "04-week-mobile");

// Meal detail: tap first dinner card
await mobile.locator("button", { hasText: "Dinner" }).first().click();
await mobile.waitForTimeout(500);
await shot(mobile, "05-meal-detail-mobile");
await mobile.getByLabel("Close").click();

await mobile.getByRole("button", { name: "At home" }).last().click();
await mobile.waitForTimeout(400);
await shot(mobile, "06-home-mobile");

await mobile.getByRole("button", { name: "Family" }).last().click();
await mobile.waitForTimeout(400);
await shot(mobile, "07-family-mobile");

await mobile.getByRole("button", { name: "Week" }).last().click();
await mobile.waitForTimeout(400);
await mobile.getByRole("button", { name: /Accept plan/ }).click();
await mobile.waitForTimeout(800);
await shot(mobile, "08-compare-mobile");
await mobile.getByRole("button", { name: "In person" }).click();
await mobile.waitForTimeout(400);
await shot(mobile, "09-inperson-mobile");
await mobile.getByRole("button", { name: "List", exact: true }).click();
await mobile.waitForTimeout(400);
await shot(mobile, "10-list-mobile");

// Desktop landing + Italian landing
const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await desktop.goto(`${base}/en`, { waitUntil: "networkidle" });
await shot(desktop, "11-landing-desktop");
await desktop.goto(`${base}/it`, { waitUntil: "networkidle" });
await shot(desktop, "12-landing-it");
await desktop.goto(`${base}/de/app`, { waitUntil: "networkidle" });
await desktop.waitForTimeout(1000);
await shot(desktop, "13-app-de-desktop");

await browser.close();
console.log(results.join("\n"));
