// SPDX-License-Identifier: GPL-3.0-or-later

// Renders assets/icon.svg into the PNG sizes the manifest lists. Run `pnpm icons`
// after changing the drawing (one-time: pnpm exec playwright install chromium).
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const SIZES = [16, 32, 48, 128];
const svg = readFileSync("assets/icon.svg", "utf8");

mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
try {
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: `public/icons/icon-${size}.png`, omitBackground: true });
    await page.close();
  }
} finally {
  await browser.close();
}
