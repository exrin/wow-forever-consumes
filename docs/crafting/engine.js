// The gold-per-hour math. Money is in copper and time in seconds.
//
// A part such as Solid Blasting Powder can be bought or made. Making it saves money but costs time, so the
// choice depends on what an hour is worth. bestPlan starts from the plan with the most profit, sees what an
// hour earns, charges that for the time spent on parts, and repeats until the plan stops changing. That gives
// the plan with the highest gold per hour.

// opts: recipes, price(id) -> copper or null, canMake(recipe) -> bool, seconds(recipe) -> number or null,
//       salePrice(id) (what the finished item sells for, price(id) if left out), cut (auction house cut, 0.05), parts: 'best' | 'buy' | 'make'
function crafting(opts) {
  const salePrice = opts.salePrice || opts.price;
  // Something with a cooldown can't be made in quantity, so it is always bought when it is a part.
  const byItem = new Map(opts.recipes.filter(r => !r.cooldown).map(r => [r.item, r]));

  // Cost of one of an item when an hour is worth `rate` per second.
  function part(id, rate, depth) {
    const price = opts.price(id);
    const buy = price == null ? null : { id, how: 'buy', money: price, time: 0 };
    const r = byItem.get(id);
    if (!r || depth > 8 || !opts.canMake(r) || opts.seconds(r) == null) return buy;
    if (opts.parts === 'buy' && buy) return buy;
    const made = make(r, rate, depth + 1);
    if (!made) return buy;
    const one = { id, how: 'make', recipe: r, money: made.money / r.makes, time: made.time / r.makes, mats: made.mats };
    if (opts.parts === 'make' || !buy) return one;
    return one.money + rate * one.time < buy.money ? one : buy;
  }

  // Cost of one craft: its materials plus the time to craft it and any parts made for it.
  function make(r, rate, depth) {
    let money = 0, time = opts.seconds(r);
    const mats = [];
    for (const m of r.mats) {
      const p = part(m.id, rate, depth);
      if (!p) return null;
      money += p.money * m.qty;
      time += p.time * m.qty;
      mats.push({ ...p, qty: m.qty });
    }
    return { money, time, mats };
  }

  function planAt(r, rate) {
    const c = make(r, rate, 0);
    if (!c) return null;
    const sale = salePrice(r.item) * r.makes * (1 - opts.cut);
    const profit = sale - c.money;
    // span is how long until the next craft can start, which for a transmute is its cooldown.
    const span = Math.max(c.time, r.cooldown || 0);
    return { recipe: r, sale, cost: c.money, profit, seconds: c.time, span, perHour: profit / span * 3600, mats: c.mats };
  }

  // null when a price or the craft time is missing. missing() says which.
  function bestPlan(r) {
    if (salePrice(r.item) == null || opts.seconds(r) == null) return null;
    let plan = planAt(r, 0);
    for (let i = 0; plan && i < 50; i++) {
      const next = planAt(r, Math.max(0, plan.perHour / 3600));
      if (next.perHour <= plan.perHour + 1e-6) break;
      plan = next;
    }
    return plan;
  }

  function missing(r) {
    const out = [];
    if (opts.seconds(r) == null) out.push({ what: 'time' });
    if (salePrice(r.item) == null) out.push({ what: 'price', id: r.item });
    for (const m of r.mats) if (!part(m.id, 0, 0)) out.push({ what: 'price', id: m.id });
    return out;
  }

  return { bestPlan, missing };
}

// What to buy and make for `crafts` crafts of a plan. Parts are made in whole crafts.
function session(plan, crafts) {
  const need = new Map(), steps = new Map();
  const addTo = (map, id, n, extra) => {
    const e = map.get(id) || { id, qty: 0, ...extra };
    e.qty += n;
    map.set(id, e);
  };
  const walk = (mats, times) => {
    for (const m of mats) {
      if (m.how === 'buy') addTo(need, m.id, m.qty * times);
      else {
        addTo(steps, m.id, m.qty * times, { recipe: m.recipe });
        walk(m.mats, m.qty * times / m.recipe.makes);
      }
    }
  };
  walk(plan.mats, crafts);
  const up = n => Math.ceil(n - 1e-6);
  return {
    buy: [...need.values()].map(e => ({ id: e.id, qty: up(e.qty) })),
    make: [...steps.values()].map(e => ({ id: e.id, recipe: e.recipe, crafts: up(e.qty / e.recipe.makes) })),
  };
}

// How many crafts are realistic, and what stops there being more. have(id) is how many of a material can be
// bought and sellable is how many finished items can be sold. null means no known limit.
function limit(plan, { seconds, budget, have, sellable }) {
  let best = { crafts: Math.floor(seconds / plan.seconds), by: 'time' };
  const cap = (crafts, by, id) => { if (crafts < best.crafts) best = { crafts: Math.max(0, Math.floor(crafts + 1e-6)), by, id }; };
  // The first craft starts right away, then one more each time the cooldown ends.
  if (plan.recipe.cooldown) cap(1 + Math.floor((seconds - plan.seconds) / plan.recipe.cooldown), 'cooldown');
  if (budget != null && plan.cost > 0) cap(budget / plan.cost, 'budget');
  // Work out what 1,000 crafts need, so parts that come several at a time are shared out.
  for (const b of session(plan, 1000).buy) if (have(b.id) != null) cap(have(b.id) / b.qty * 1000, 'materials', b.id);
  if (sellable != null) cap(Math.max(1, sellable / plan.recipe.makes), 'sales');
  return { ...best, profit: best.crafts * plan.profit, upfront: best.crafts * plan.cost, seconds: best.crafts * plan.seconds };
}

if (typeof module !== 'undefined') module.exports = { crafting, session, limit };
