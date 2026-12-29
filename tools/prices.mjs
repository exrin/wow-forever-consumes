// Collects US PvE Horde prices for the crafting page from Forever AH (https://forever-ah.com/api/), which reads
// Blizzard's auction house API about once an hour.
//   node tools/prices.mjs <folder>          add the newest prices to the folder's history and write the page's file
//   node tools/prices.mjs <folder> --check  only see if the site answers
// Current prices take 5 requests a run. An item's past is only asked for once, when it isn't in the history yet.
// It sends one request at a time, about one a second, and waits when the site says it is busy.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { RECIPES, MATERIALS } = require('../docs/crafting/data.js');
const { summarize } = require('../docs/crafting/history.js');

const HOUSE = 6; // House 114. Its prices match TradeSkillMaster's US PvE Horde file.
const API = `https://forever-ah.com/v1/houses/${HOUSE}`, HOUR = 36e5, KEEP = 28 * 24;
const [dir, check] = process.argv.slice(2);
if (!dir) throw Error('Say which folder to write to.');
mkdirSync(dir, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function get(path) {
  for (let i = 0; i < 15; i++) {
    let r = null;
    try { r = await fetch(API + path, { signal: AbortSignal.timeout(45000) }); if (r.ok) { const body = await r.json(); await wait(1000); return body; } } catch (e) { r = null; }
    if (r && r.status < 500 && r.status !== 429) throw Error(`${path}: ${r.status} ${await r.text()}`);
    await wait(1000 * ((+r?.headers.get('retry-after') || 2) + i * 2));
  }
  throw Error(`${path}: still busy`);
}
// One listing far below the rest is a bargain you can't plan on, so it counts as 80% of the cheapest tenth.
const priceOf = p => Math.max(p.min_unit, Math.round((p.p10_unit || 0) * 0.8));

const ids = [...new Set([...RECIPES.map(r => r.item), ...Object.keys(MATERIALS).map(Number)])];
const rows = new Map();
for (let i = 0; i < ids.length; i += 100)
  for (const r of (await get(`/market?limit=500&ids=${ids.slice(i, i + 100)}`)).rows) if (r.current?.min_unit > 0) rows.set(r.item.item_id, r);
console.log(`${rows.size} of ${ids.length} items are listed.`);
if (rows.size < 100) throw Error('Too few items, so nothing was written.');
if (check) process.exit();

// history.json: {id: {start (hours since 1970), prices: [one per hour, null when unknown]}}
const file = `${dir}/history.json`, history = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
const add = (id, at, price) => {
  const hour = Math.floor(at / HOUR), h = history[id] ??= { start: hour, prices: [] };
  if (hour < h.start) return;
  while (h.prices.length < hour - h.start) h.prices.push(null);
  h.prices[hour - h.start] = price;
  const extra = h.prices.length - KEEP;
  if (extra > 0) { h.prices.splice(0, extra); h.start += extra; }
};
const save = () => writeFileSync(file, JSON.stringify(history));
const from = new Date(Date.now() - KEEP * HOUR).toISOString().slice(0, 19) + 'Z';
const started = Date.now();
let failed = 0, asked = 0, later = 0;
for (const [id, row] of rows) {
  if (!history[id]) {
    // Without its past, leave the item out and ask again next time. Stop asking after a while, so a first run
    // has something to show within the hour.
    if (Date.now() - started > 40 * 6e4) { later++; continue; }
    try { for (const p of (await get(`/items/${id}/history?resolution=hour&from=${from}`)).points) if (p.min_unit > 0) add(id, Date.parse(p.ts), priceOf(p)); }
    catch (e) { failed++; console.error(e.message); continue; }
    if (++asked % 20 === 0) save();
  }
  add(id, Date.parse(row.current.ts), priceOf(row.current));
}
save();

const items = {}, updated = Math.max(...[...rows.values()].map(r => Date.parse(r.current.ts)));
for (const [id, h] of Object.entries(history)) {
  const row = rows.get(+id), points = h.prices.map((price, k) => ({ at: (h.start + k) * HOUR, price })).filter(p => p.price > 0 && p.at > updated - KEEP * HOUR);
  const s = summarize(points);
  if (s) items[id] = { ...s, listed: row?.current.quantity || 0, sold: Math.round((row?.stats?.sold_per_day || 0) * 10) / 10 };
}
writeFileSync(`${dir}/us-pve-horde.json`, JSON.stringify({ market: 'US PvE Horde', updated, items }));
console.log(`Wrote ${Object.keys(items).length} items. Asked for the past of ${asked}, ${failed} failed, ${later} left for next time.`);
