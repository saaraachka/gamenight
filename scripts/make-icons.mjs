// Renders public/icons/icon.svg to the PNG sizes the manifest and iOS need.
// Uses the Playwright Chromium that's available in the dev environment.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// CommonJS require honors NODE_PATH, where the preinstalled Playwright lives.
const { chromium } = createRequire(import.meta.url)('playwright');

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const svg = readFileSync(dir + 'icon.svg', 'utf8');
const sizes = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, full] of sizes) {
  // Maskable/iOS icons get a full-bleed background and the art scaled into the safe zone.
  const inner = full ? Math.round(size * 0.8) : size;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:${full ? '#FFCF48' : 'transparent'};display:grid;place-items:center;width:${size}px;height:${size}px">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  await page.screenshot({ path: dir + name, omitBackground: !full });
  console.log('wrote', name);
}
await browser.close();
