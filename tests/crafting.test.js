const test = require('node:test');
const assert = require('node:assert');
const { RECIPES, MATERIALS } = require('../docs/crafting/data.js');
const { crafting, session, limit } = require('../docs/crafting/engine.js');
const { readAuctionator, readTSM, readMarket } = require('../docs/crafting/scan.js');

const setup = (prices, extra) => crafting({ recipes: RECIPES, price: id => prices[id] ?? null, seconds: r => r.seconds, canMake: () => true, cut: 0.05, parts: 'best', ...extra });
const recipe = name => RECIPES.find(r => r.name === name);

test('every recipe is complete and appears once', () => {
  const items = new Set(RECIPES.map(r => r.item));
  assert.equal(items.size, RECIPES.length);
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
["f@Horde - Realm@internalData@crafts"] = {[12586] = {["profession"] = "Engineering", ["players"] = {["Ann"] = true}}, [1] = {["profession"] = "Alchemy", ["players"] = {["Bob"] = true}}},
["s@Ann - Horde - Realm@internalData@playerProfessions"] = {["Engineering"] = {["level"] = 290}},
}`;
  const [c, ...rest] = readTSM(lua);
  assert.equal(rest.length, 0);
  assert.deepEqual([c.name, c.skill, [...c.spells]], ['Ann', 290, [12586]]);
});

test('reads TSM price files, even with commas in a name', () => {
  const m = readMarket('itemId,name,marketValue,historical,avgSalePrice,saleRate,soldPerDay,updatedAt\n16006,Delicate Arcanite Converter,279794,378900,375250,0.425,10.413,2026-12-26T08:51:06Z\n5,"A, B",1,2,3,0.5,4,2026-12-25T08:51:06Z\n');
  assert.equal(m.kind, 'region');
  assert.equal(m.updated, '2026-12-26T08:51:06Z');
  assert.deepEqual([m.items.get(16006).soldPerDay, m.items.get(5).marketValue], [10.413, 1]);
  assert.equal(readMarket('itemId,name,marketValue,minBuyout,recent,historical,updatedAt\n1,A,1,2,3,4,x').kind, 'realm');
  assert.equal(readMarket('AUCTIONATOR_PRICE_DATABASE = {}'), null);
});
