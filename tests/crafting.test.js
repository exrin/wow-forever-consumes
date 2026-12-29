const test = require('node:test');
const assert = require('node:assert');
const { RECIPES, MATERIALS } = require('../docs/crafting/data.js');
const { crafting, session, limit } = require('../docs/crafting/engine.js');
const { summarize } = require('../docs/crafting/history.js');
const { readAuctionator, readTSM, readMarket } = require('../docs/crafting/scan.js');

const setup = (prices, extra) => crafting({ recipes: RECIPES, price: id => prices[id] ?? null, seconds: r => r.seconds, canMake: () => true, cut: 0.05, parts: 'best', ...extra });
const recipe = name => RECIPES.find(r => r.name === name);

test('every recipe is complete and appears once', () => {
  const repeat = RECIPES.filter(r => !r.cooldown), items = new Set(repeat.map(r => r.item));
  assert.equal(items.size, repeat.length);
  assert.equal(new Set(RECIPES.map(r => r.spell)).size, RECIPES.length);
  for (const r of RECIPES) for (const m of r.mats) assert.ok(items.has(m.id) || MATERIALS[m.id], `${r.name} uses unnamed item ${m.id}`);
});

test('profit and gold per hour when parts are bought', () => {
  // Solid Dynamite: 1 powder + 1 silk -> 2, 8 seconds.
  const p = setup({ 10507: 1000, 10505: 300, 4306: 100 }, { parts: 'buy' }).bestPlan(recipe('Solid Dynamite'));
  assert.equal(p.profit, 2 * 1000 * 0.95 - 400);
  assert.equal(p.perHour, 1500 / 8 * 3600);
});

test('making a part counts its time', () => {
  const p = setup({ 10507: 1000, 7912: 50, 4306: 100 }).bestPlan(recipe('Solid Dynamite'));
  assert.equal(p.cost, 200);
  assert.equal(p.seconds, 16);
});

test('the best mix beats every other way of getting the parts', () => {
  // Checked against trying all four buy/make choices by hand.
  const prices = { 10646: 9000, 4338: 100, 10505: 700, 7912: 100, 3860: 400, 10560: 900 };
  const r = recipe('Goblin Sapper Charge');
  let top = -Infinity;
  for (const [pm, pt] of [[700, 0], [200, 8]]) for (const [um, ut] of [[900, 0], [500 + pm, 8 + pt]])
    top = Math.max(top, (9000 * 0.95 - 100 - 3 * pm - um) / (25 + 3 * pt + ut) * 3600);
  assert.ok(Math.abs(setup(prices).bestPlan(r).perHour - top) < 1e-6);
});

test('nothing is ranked on a missing price', () => {
  const m = setup({ 10507: 1000, 4306: 100 });
  assert.equal(m.bestPlan(recipe('Solid Dynamite')), null);
  assert.deepEqual(m.missing(recipe('Solid Dynamite')), [{ what: 'price', id: 10505 }]);
});

test('the shopping list follows made parts down to raw materials', () => {
  const p = setup({ 10507: 1000, 7912: 50, 4306: 100 }).bestPlan(recipe('Solid Dynamite'));
  const s = session(p, 10);
  assert.deepEqual(s.buy.sort((a, b) => a.id - b.id), [{ id: 4306, qty: 10 }, { id: 7912, qty: 20 }]);
  assert.equal(s.make[0].crafts, 10);
});

test('a session stops at the tightest limit', () => {
  // Bought parts: 1 powder (300) + 1 silk (100) make 2, profit 1500, 8 seconds.
  const p = setup({ 10507: 1000, 10505: 300, 4306: 100 }, { parts: 'buy' }).bestPlan(recipe('Solid Dynamite'));
  const run = o => { const r = limit(p, { seconds: 3600, budget: null, have: () => null, sellable: null, ...o }); return [r.crafts, r.by]; };
  assert.deepEqual(run({}), [450, 'time']);
  assert.deepEqual(run({ budget: 4000 }), [10, 'budget']);
  assert.deepEqual(run({ have: id => id === 4306 ? 30 : 900 }), [30, 'materials']);
  assert.deepEqual(run({ have: () => 0 }), [0, 'materials']);
  assert.deepEqual(run({ budget: 40000, sellable: 50 }), [25, 'sales']);
  const r = limit(p, { seconds: 3600, budget: 4000, have: () => null, sellable: null });
  assert.deepEqual([r.upfront, r.profit, r.seconds], [4000, 15000, 80]);
});

test('a transmute waits for its cooldown and is never made as a part', () => {
  const p = setup({ 3577: 10000, 3575: 1000 }).bestPlan(recipe('Transmute: Iron to Gold'));
  assert.equal(p.perHour, 8500);
  const run = seconds => { const r = limit(p, { seconds, budget: null, have: () => null, sellable: null }); return [r.crafts, r.by]; };
  assert.deepEqual([run(1800), run(7200), run(7230)], [[1, 'cooldown'], [2, 'cooldown'], [3, 'cooldown']]);
  // Arcanite Converter needs Arcanite Bars. Without a bar price it can't be ranked, though the bar can be transmuted.
  const m = setup({ 12359: 100, 12363: 100 });
  assert.ok(m.missing(RECIPES.find(r => r.item === 16006)).some(x => x.id === 12360));
});

test('engineering can use parts made with alchemy', () => {
  const r = RECIPES.find(x => x.prof === 'Engineering' && x.mats.some(m => m.id === 9061));
  const prices = Object.fromEntries(r.mats.map(m => [m.id, 5000]));
  Object.assign(prices, { [r.item]: 100000, 9061: null, 4625: 100, 9260: 100, 3372: 40 });
  assert.ok(setup(prices).bestPlan(r));
  assert.equal(setup(prices, { canMake: x => x.prof === 'Engineering' }).bestPlan(r), null);
});

test('reads plain and packed Auctionator realms', () => {
  // {"10507": {"m": 1000}} in CBOR, with byte string keys as the addon writes them.
  const packed = '\\161\\069' + '10507' + '\\161\\065m\\025\\003\\232';
  const lua = `AUCTIONATOR_PRICE_DATABASE = {
["__dbversion"] = 8,
["A"] = {["4306"] = {["m"] = 120, ["h"] = {["2500"] = 130, ["2499"] = 90, ["2498"] = 100, ["2497"] = 110}, ["l"] = {["2500"] = 120}, ["a"] = {["2500"] = 44}}, ["7912"] = {["m"] = 50, ["h"] = {["2490"] = 50}}},
["B"] = {["serialized"] = true, "${packed}"},
}`;
  const r = readAuctionator(lua);
  const silk = r.A.items.get(4306);
  assert.deepEqual([silk.price, silk.listed, silk.usual, silk.day], [120, 44, 100, 2500]);
  assert.deepEqual([silk.usualListed, silk.history.length, silk.history[1].price], [44, 4, 90]);
  assert.equal(r.A.day, 2500);
  assert.equal(r.A.items.get(7912).day, 2490);
  assert.equal(r.B.items.get(10507).price, 1000);
});

test('reads known recipes and skill from TSM', () => {
  const lua = `TradeSkillMasterDB = {
["f@Horde - Realm@internalData@crafts"] = {[12586] = {["profession"] = "Engineering", ["players"] = {["Ann"] = true}}, [2329] = {["profession"] = "Alchemy", ["players"] = {["Ann"] = true}}, [1] = {["profession"] = "Cooking", ["players"] = {["Bob"] = true}}},
["s@Ann - Horde - Realm@internalData@playerProfessions"] = {["Engineering"] = {["level"] = 290}, ["Alchemy"] = {["level"] = 120}, ["Cooking"] = {["level"] = 5}},
}`;
  const [c, ...rest] = readTSM(lua);
  assert.equal(rest.length, 0);
  assert.deepEqual([c.name, c.skills, [...c.spells].sort()], ['Ann', { Engineering: 290, Alchemy: 120 }, [12586, 2329]]);
});

test('reads TSM price files, even with commas in a name', () => {
  const m = readMarket('itemId,name,marketValue,historical,avgSalePrice,saleRate,soldPerDay,updatedAt\n16006,Delicate Arcanite Converter,279794,378900,375250,0.425,10.413,2026-12-26T08:51:06Z\n5,"A, B",1,2,3,0.5,4,2026-12-25T08:51:06Z\n');
  assert.equal(m.kind, 'region');
  assert.equal(m.updated, '2026-12-26T08:51:06Z');
  assert.deepEqual([m.items.get(16006).soldPerDay, m.items.get(5).marketValue], [10.413, 1]);
  assert.equal(readMarket('itemId,name,marketValue,minBuyout,recent,historical,updatedAt\n1,A,1,2,3,4,x').kind, 'realm');
  assert.equal(readMarket('AUCTIONATOR_PRICE_DATABASE = {}'), null);
});

test('prices to aim for average the daily lows and highs', () => {
  const at = Date.UTC(2026, 11, 29), points = [];
  // 28 days: 100 all day, 80 from 09:00 to 11:59 UTC and 130 from 23:00 to 01:59 UTC.
  for (let h = 28 * 24 - 1; h >= 0; h--) { const t = at - h * 36e5, u = new Date(t).getUTCHours(); points.push({ at: t, price: u >= 9 && u < 12 ? 80 : u >= 23 || u < 2 ? 130 : 100 }); }
  const s = summarize(points);
  assert.deepEqual([s.low, s.high, s.lowDays, s.highDays, s.days], [80, 130, 7, 7, 7]);
  assert.deepEqual([s.cheap[0], s.dear[0]], [9, 23]);
  // One freak day changes nothing. Two lift the average, and the count of days shows it.
  const spikes = (...at) => summarize(points.map((p, i) => ({ ...p, price: at.includes(points.length - i) ? 600 : 100 })));
  const one = spikes(5), two = spikes(5, 30);
  assert.deepEqual([one.low, one.high, one.highDays, one.cheap], [100, 100, 7, undefined]);
  assert.deepEqual([two.high, two.highDays], [200, 2]);
  // Too little history gives a current price and nothing to aim for.
  assert.deepEqual(summarize(points.slice(-40)), { now: 130 });
});
