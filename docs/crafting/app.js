const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'afkcraft-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
// known holds the recipes ticked by hand. price (copper) and time (seconds) hold typed corrections.
saved.basis = saved.aims ? saved.basis : 'swing'; saved.aims = true; // the 7-day prices arrived later than the other choices
const S = { prof: saved.skill ? 'Engineering' : 'both', skill: 300, alchemy: 300, spec: '', hours: 2, cut: 5, parts: 'best', budget: '', share: 25, region: 'us', basis: 'safe', sort: 'profit', learn: false, known: {}, price: {}, time: {}, ...saved };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

const byItem = new Map(RECIPES.filter(r => !r.cooldown).map(r => [r.item, r]));
const nameOf = id => byItem.get(id)?.name || MATERIALS[id] || 'Item ' + id;
let fromFile = false;
const App = window.go?.main?.App;
const unbase64 = s => Uint8Array.from(atob(s || ''), c => c.charCodeAt(0));
let week = null, market = {}, realms = {}, scan = null, scanName = '', scanSaved = 0, chars = [], open = null;

function money(copper) {
  if (copper == null) return '–';
  const c = Math.round(Math.abs(copper)), g = Math.floor(c / 10000), s = Math.floor(c % 10000 / 100);
  const text = g >= 100 ? g.toLocaleString() + 'g' : g ? `${g}g ${s}s` : s ? `${s}s ${c % 100}c` : `${c}c`;
  return (copper < 0 && c ? '−' : '') + text;
}
const duration = s => s < 90 ? `${+s.toFixed(1)} sec` : s < 5400 ? `${+(s / 60).toFixed(1)} min` : `${+(s / 3600).toFixed(1)} hr`;

const char = () => chars.find(c => c.name + '|' + c.realm === S.char);
const HAND = { Engineering: 'skill', Alchemy: 'alchemy' }, PRONE = { goblin: 'Goblin', gnome: 'Gnomish' };
const uses = prof => S.prof === 'both' || S.prof === prof;
const skill = prof => char()?.skills[prof] || +S[HAND[prof]] || 300;
function knows(r) {
  if (!uses(r.prof) || r.skill > skill(r.prof) || (r.spec && r.spec !== S.spec)) return false;
  const c = char();
  if (c?.spells.has(r.spell)) return true;
  return r.source === 'T' || !!S.known[r.spell];
}
// A typed price wins. Vendors sell their goods without a limit, so never pay more than that.
function price(id) {
  if (S.price[id] != null) return S.price[id];
  const ah = scan?.items.get(id)?.price, vendor = VENDOR[id];
  return ah == null ? vendor ?? null : vendor == null ? ah : Math.min(ah, vendor);
}
// week holds US PvE Horde prices and their averages over 7 days, collected hourly. It only counts for that auction house.
const weekFits = () => !!week && S.region === 'us' && (!Object.keys(realms).length || /pve/i.test($('realm').value) && /horde/i.test($('realm').value));
const aim = id => S.basis === 'swing' && weekFits() && week.items[id]?.low ? week.items[id] : null;
const seconds = r => S.time[r.spell] ?? r.seconds;
const listed = id => scan?.items.get(id)?.listed;
const sales = id => market.region?.items.get(id);
const usualOf = id => market.realm?.items.get(id)?.marketValue || (weekFits() && week.items[id]?.usual) || scan?.items.get(id)?.usual || null;
// What a finished item is expected to sell for. Today's price can be a spike, so by default the usual price
// and what buyers paid on average cap it.
function salePrice(id) {
  const p = price(id), a = aim(id);
  if (a && S.price[id] == null) return a.high;
  if (p == null || S.price[id] != null || S.basis !== 'safe') return p;
  return Math.min(p, usualOf(id) || p, sales(id)?.avgSalePrice || p);
}
// What to pay for a material: with the 7-day prices, what its daily lows average out to.
function buyPrice(id) {
  const a = aim(id);
  return a && S.price[id] == null ? Math.min(a.low, VENDOR[id] ?? a.low) : price(id);
}
const math = (parts, prices = { price: buyPrice, salePrice }) => crafting({ recipes: RECIPES, ...prices, seconds, canMake: knows, cut: (+S.cut || 0) / 100, parts });
const usualPrice = id => S.price[id] ?? VENDOR[id] ?? usualOf(id) ?? price(id);
// How many sell per day. TSM's number is an average over the region's auction houses. Forever AH counts every auction
// that vanishes early, and most of those look cancelled and relisted, so only a quarter are counted as sales.
const SOLD = 0.25;
const volumeOf = id => market.region ? sales(id)?.soldPerDay || 0 : weekFits() ? (week.items[id]?.sold || 0) * SOLD : null;
const sessionOf = plan => {
  const id = plan.recipe.item, volume = volumeOf(id) ?? scan.items.get(id)?.usualListed;
  return limit(plan, {
    seconds: (+S.hours || 1) * 3600,
    budget: +S.budget > 0 ? S.budget * 10000 : null,
    have: id => VENDOR[id] != null ? null : listed(id),
    sellable: volume == null ? null : volume * S.share / 100,
  });
};
// The fastest plan can run out of a part that hardly anyone sells, so compare the ways of getting parts.
function choose(r, maths) {
  let top = null;
  for (const m of maths) {
    const plan = m.bestPlan(r);
    if (!plan) continue;
    const run = sessionOf(plan);
    if (!top || run.profit > top.run.profit) top = { plan, run };
  }
  return top;
}
const LIMITS = { time: () => 'your time', cooldown: () => 'its cooldown', budget: () => 'your gold', sales: () => 'likely sales', materials: run => `${nameOf(run.id)} for sale` };
const limitText = run => LIMITS[run.by](run);
const percent = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100)).toLocaleString()}%`;

// Reasons not to trust a craft's gold per hour.
function cautions(plan, usualMath) {
  const out = [], x = scan.items.get(plan.recipe.item), a = aim(plan.recipe.item);
  if (a && S.price[plan.recipe.item] == null && a.highDays < 3) out.push([`High on ${a.highDays} of ${a.days} days`, `Most days it never got to ${money(a.high)}. A few spikes pulled the average up.`]);
  if (S.price[plan.recipe.item] == null && x) {
    if (scan.day && x.day && x.day < scan.day) out.push([`Not listed for ${scan.day - x.day}d`, 'It was not on the auction house in your last scan. This is its last known price.']);
    const usual = usualOf(plan.recipe.item);
    if (!a && usual && x.price > usual * 1.5) out.push(['Price is high', `It is usually listed for about ${money(usual)}.`]);
    if (x.listed != null && x.listed < 3 && x.day === scan.day) out.push([`Only ${x.listed} listed`, 'One seller can set any price.']);
  }
  const sold = volumeOf(plan.recipe.item);
  if (sold != null && !(sold >= 1)) out.push(['Rarely sells', 'Less than one a day sells on an average auction house.']);
  const steady = usualMath.bestPlan(plan.recipe);
  if (plan.profit > 0 && steady && steady.profit <= 0) out.push(a
    ? ['Needs good timing', 'It only pays if you buy near the low and sell near the high. At average prices it loses money.', 'soft']
    : ['May not last', 'It loses money at the usual prices of the item and its materials.']);
  for (const m of flat(plan.mats)) {
    const y = scan.items.get(m.id);
    if (S.price[m.id] != null || VENDOR[m.id] != null || !y) continue;
    if (scan.day && y.day && y.day < scan.day) out.push(['Material not listed', `${nameOf(m.id)} was not on the auction house in your last scan.`]);
  }
  return out;
}
const flat = mats => mats.flatMap(m => m.how === 'buy' ? [m] : flat(m.mats));
// Soft ones are worth knowing but don't make a craft a bad pick.
const risks = list => list.filter(c => !c[2]);
const tags = list => [...new Map(list.map(c => [c[0], c[1]])).entries()].map(([t, why]) => `<span class="tag" title="${esc(why)}">${esc(t)}</span>`).join('');
const planWords = plan => {
  const made = plan.mats.filter(m => m.how === 'make').map(m => nameOf(m.id));
  return made.length ? `Make your own ${made.join(' and ')}.` : 'Buy every material and craft it on repeat.';
};

function render() {
  $('charWrap').hidden = !chars.length;
  $('char').innerHTML = '<option value="">Set by hand</option>' + chars.map(c => `<option value="${esc(c.name + '|' + c.realm)}">${esc(c.name)}${Object.entries(c.skills).map(([p, n]) => `, ${p.toLowerCase()} ${n}`).join('')}</option>`).join('');
  $('char').value = char() ? S.char : '';
  for (const [prof, id] of Object.entries(HAND)) {
    $(id).value = skill(prof); $(id).disabled = !!char()?.skills[prof];
    $(id).parentElement.hidden = !uses(prof);
  }
  $('spec').parentElement.hidden = !uses('Engineering');
  for (const k of ['prof', 'spec', 'hours', 'cut', 'parts', 'budget', 'share', 'basis', 'sort', 'region']) if (document.activeElement !== $(k)) $(k).value = S[k];
  $('learn').checked = S.learn;
  const c = char();
  $('knownMsg').textContent = c?.spells.size
    ? `Recipes TSM lists for ${c.name}: ${c.spells.size}.`
    : 'Trainer recipes up to your skill count as known. For other recipes, turn on "Show recipes I don\'t know yet" below and tick the ones you have.';
  const dated = m => new Date(m.updated).toLocaleDateString();
  $('marketMsg').textContent = weekFits() && !market.region ? '' : market.region ? `TSM sales data from ${dated(market.region)}${market.realm ? ` and auction house prices from ${dated(market.realm)}` : ''}.` : 'No TSM sales data loaded, so the app can\'t tell how fast things sell.';
  if (!scan) {
    $('best').innerHTML = '<h2>Best craft right now</h2><p class="sub">Your answer shows here once prices are loaded.</p>';
    $('rank').tBodies[0].innerHTML = '<tr><td colspan="8" class="sub">No prices loaded.</td></tr>';
    $('gaps').hidden = true;
    return;
  }
  const maths = (S.parts === 'best' ? ['best', 'buy', 'make'] : [S.parts]).map(parts => math(parts));
  const usualMath = math(S.parts, { price: usualPrice }), rows = [], gaps = [];
  let better = null;
  for (const r of RECIPES) {
    if (!uses(r.prof)) continue;
    const known = knows(r), pick = choose(r, maths);
    if (pick) pick.cautions = cautions(pick.plan, usualMath);
    if (!known && pick && !r.cooldown && !risks(pick.cautions).length && pick.run.profit > (better?.run.profit || 0)) better = pick;
    if (!known && !S.learn) continue;
    if (pick) rows.push({ ...pick, known });
    else gaps.push({ r, missing: maths[0].missing(r) });
  }
  const order = { profit: x => x.run.profit, hour: x => x.plan.perHour, return: x => x.plan.profit / x.plan.cost }[S.sort] || (x => x.run.profit);
  rows.sort((a, b) => order(b) - order(a) || b.plan.perHour - a.plan.perHour);
  renderBest(rows.filter(x => x.known), better);
  $('rank').tBodies[0].innerHTML = rows.map(rowHtml).join('') || '<tr><td colspan="8" class="sub">None of your crafts have prices in this scan.</td></tr>';
  $('gaps').hidden = !gaps.length;
  $('gaps').querySelector('summary').textContent = `${gaps.length} not ranked, because something is missing`;
  $('gaps').querySelector('ul').innerHTML = gaps.map(({ r, missing }) => `<li>${esc(r.name)}: ${missing.map(x => x.what === 'time'
    ? `craft time not checked <input style="width:110px" type="number" min="0.1" step="any" data-time="${r.spell}" aria-label="Craft time for ${esc(r.name)} in seconds" placeholder="seconds">`
    : `no price for ${esc(nameOf(x.id))}`).join(', ')}</li>`).join('');
}

const waits = r => `It can be cast again after ${r.cooldown < 5400 ? duration(r.cooldown) : `${Math.round(r.cooldown / 3600)} hr`} and needs a Philosopher's Stone.`;
function renderBest(rows, better) {
  const all = rows.filter(x => x.run.profit > 0).sort((a, b) => b.run.profit - a.run.profit);
  // A transmute takes seconds and then waits, so it is an extra and never the craft to leave running.
  const paying = all.filter(x => !x.plan.recipe.cooldown), extra = all.find(x => x.plan.recipe.cooldown && !risks(x.cautions).length);
  const transmute = extra ? `<p class="sub">${esc(extra.plan.recipe.name)} adds ${money(extra.run.profit)} for ${duration(extra.run.seconds)} of casting. ${esc(waits(extra.plan.recipe))}</p>` : '';
  const top = paying.find(x => !risks(x.cautions).length) || paying[0];
  if (!top) {
    $('best').innerHTML = '<h2>Best craft right now</h2><p>Nothing you can craft on repeat makes a profit at these prices and limits.</p>' + transmute;
    return;
  }
  const { plan: p, run } = top, risky = paying[0] !== top ? paying[0] : null;
  $('best').innerHTML = `<h2>Best craft right now</h2><div class="big">${money(run.profit)} profit</div>
<p><b>${esc(p.recipe.name)}</b>${tags(top.cautions)}<br>${esc(planWords(p))}</p>
<table><tbody>
<tr><td>Upfront gold for materials</td><td class="n"><b>${money(run.upfront)}</b></td></tr>
<tr><td>Crafts</td><td class="n">${run.crafts.toLocaleString()} in ${duration(run.seconds)}</td></tr>
<tr><td>Limited by</td><td class="n" style="white-space:normal">${esc(limitText(run))}</td></tr>
<tr><td>Profit per craft${p.recipe.makes > 1 ? ` (makes ${p.recipe.makes})` : ''}</td><td class="n">${money(p.profit)}, ${percent(p.profit / p.cost)}</td></tr>
<tr><td>Per hour on paper</td><td class="n">${money(p.perHour)}</td></tr>
</tbody></table>
${aimsHtml(p)}
${volumeOf(p.recipe.item) != null ? `<p class="sub">About ${volumeText(volumeOf(p.recipe.item))} sell per day${market.region ? ' on an average auction house' : '. This is a rough guess from auctions that vanish early'}.</p>` : scan.items.get(p.recipe.item)?.usualListed == null ? '<p class="sub">Your scans don\'t say how many of these are usually listed, so selling isn\'t limited here.</p>' : ''}
${transmute}
${risky ? `<p class="sub">${esc(risky.plan.recipe.name)} shows ${money(risky.run.profit)}, but its prices look unreliable: ${esc(risks(risky.cautions).map(c => c[1]).join(' '))}</p>` : ''}
${better && better.run.profit > run.profit ? `<p class="sub">Not marked as known: ${esc(better.plan.recipe.name)} would make ${money(better.run.profit)}${better.plan.recipe.spec && better.plan.recipe.spec !== S.spec ? ` (${PRONE[better.plan.recipe.spec]} only)` : ''}.</p>` : ''}
<div class="acts"><button data-open="${p.recipe.spell}">Show materials</button></div>`;
}

// The prices to aim for, how often they came up, and when. Hours are stored in UTC and shown in local time.
const clock = h => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), h % 24)).toLocaleTimeString([], { hour: 'numeric' });
const when = slot => slot ? `${clock(slot[0])} to ${clock(slot[0] + 3)}` : 'No clear pattern';
function aimsHtml(p) {
  const parts = [...new Map(flat(p.mats).map(m => [m.id, m])).values()].filter(m => aim(m.id) && VENDOR[m.id] !== m.money), out = aim(p.recipe.item);
  if (!out) return '';
  const row = (id, a, sell) => {
    const now = price(id), target = sell ? salePrice(id) : buyPrice(id), good = now != null && (sell ? now >= target * 0.99 : now <= target * 1.01), slot = sell ? a.dear : a.cheap;
    return `<tr><td>${sell ? 'Sell' : 'Buy'} ${esc(nameOf(id))}</td><td class="n" data-l="Aim for"><b>${money(target)}</b></td><td class="n ${good ? 'good' : ''}" data-l="Now">${money(now)}</td><td class="n" data-l="Reached">${sell ? a.highDays : a.lowDays} of ${a.days} days</td><td data-l="Best">${esc(when(slot))}${slot ? ` <span class="sub">${percent(slot[1] / 100)}</span>` : ''}</td></tr>`;
  };
  return `<div class="scroll"><table class="aims"><thead><tr><th></th><th class="n">Aim for</th><th class="n">Now</th><th class="n">Reached</th><th>Usually best</th></tr></thead><tbody>${parts.map(m => row(m.id, aim(m.id))).join('')}${row(p.recipe.item, out, true)}</tbody></table></div>
<p class="sub">Buy prices average each day's lowest price over the last 7 days, and sell prices each day's highest. The most extreme days are left out. A price in green is good right now. Times are yours, from up to 28 days.</p>`;
}
const volumeText = n => n >= 10 ? Math.round(n).toLocaleString() : String(+n.toFixed(1));
function rowHtml({ plan: p, run, known, cautions: c }) {
  const r = p.recipe, on = open === r.spell, x = scan.items.get(r.item), usual = usualOf(r.item), sold = volumeOf(r.item);
  return `<tr class="row" id="r${r.spell}"><td><button class="open" data-toggle="${r.spell}" aria-expanded="${on}">${esc(r.name)}</button>${r.makes > 1 ? `<span class="sub"> ×${r.makes}</span>` : ''}${known ? '' : '<span class="tag plain">Not known</span>'}${tags(c)}</td>
<td class="n ${run.profit > 0 ? 'good' : 'bad'}" data-l="Profit">${money(run.profit)}</td><td data-l="Crafts">${run.crafts.toLocaleString()} <span class="sub">${esc(limitText(run))}</span></td><td class="n" data-l="Upfront">${money(run.upfront)}</td>
<td class="n" data-l="Return">${percent(p.profit / p.cost)}</td><td class="n" data-l="Per hour">${money(p.perHour)}</td><td class="n" data-l="Vs usual">${x && usual ? percent(x.price / usual - 1) : '–'}</td><td class="n" data-l="Sold/day">${sold == null ? '–' : volumeText(sold)}</td></tr>${on ? detailHtml(p, run) : ''}`;
}

function historyHtml(id) {
  const r = market.realm?.items.get(id), g = sales(id), w = weekFits() && week.items[id]?.low ? week.items[id] : null, line = (label, value) => `<tr><td>${label}</td><td class="n">${value}</td></tr>`;
  return `<table><tbody>${line('Lowest price now', money(scan.items.get(id)?.price))}
${w ? line('Average of daily lows, 7 days', money(w.low)) + line('Average price, 7 days', money(w.usual)) + line('Average of daily highs, 7 days', money(w.high)) + (g ? '' : line('Sold per day, estimate', volumeText(w.sold * SOLD))) : ''}
${r ? line('Usual price, 14 days', money(r.marketValue || null)) + line('Usual price, 60 days', money(r.historical || null)) : ''}
${g ? line('Average sale price, region', money(g.avgSalePrice || null)) + line('Sold per day', volumeText(g.soldPerDay)) + line('Listings that sell', `${Math.round(g.saleRate * 100)}%`) : ''}</tbody></table>
${scansHtml(id)}`;
}
function scansHtml(id) {
  const x = scan.items.get(id);
  if (!(x?.history.length > 1)) return '';
  const prices = x.history.map(h => h.price), ago = d => d === scan.day ? 'Last scan' : `${scan.day - d}d earlier`;
  return `<table><thead><tr><th>Scan</th><th class="n">Lowest price</th><th class="n">Listed</th></tr></thead><tbody>${x.history.slice(0, 8).map(h => `<tr><td>${ago(h.day)}</td><td class="n">${money(h.price)}</td><td class="n">${h.listed == null ? '–' : h.listed.toLocaleString()}</td></tr>`).join('')}</tbody></table>
<p class="sub">Over ${prices.length} scan day${prices.length > 1 ? 's' : ''}: ${money(Math.min(...prices))} to ${money(Math.max(...prices))}${x.usualListed == null ? '' : `, usually ${x.usualListed.toLocaleString()} listed`}.</p>`;
}

function detailHtml(p, run) {
  const r = p.recipe, n = Math.max(1, run.crafts), s = session(p, n), usual = math(S.parts, { price: usualPrice }).bestPlan(r);
  const ways = [['Buy the parts', 'buy'], ['Make the parts', 'make'], ['Fastest mix', 'best']].map(([label, parts]) => [label, math(parts).bestPlan(r)]).filter(x => x[1]);
  return `<tr class="detail"><td colspan="8">${aimsHtml(p)}<div class="cols">
<div><h3>One craft</h3><table><tbody>${p.mats.map(m => `<tr><td>${m.qty} ${esc(nameOf(m.id))} <span class="sub">${m.how === 'make' ? 'made' : VENDOR[m.id] === m.money ? 'vendor' : 'bought'}</span></td><td class="n">${money(m.money * m.qty)}</td></tr>`).join('')}
<tr><td>Materials</td><td class="n">${money(p.cost)}</td></tr>
<tr><td>Sells for, after the cut</td><td class="n">${money(p.sale)}</td></tr>
<tr><td><b>Profit</b></td><td class="n"><b>${money(p.profit)}</b></td></tr>
${usual ? `<tr><td>Profit at usual prices</td><td class="n ${usual.profit > 0 ? '' : 'bad'}">${money(usual.profit)}</td></tr>` : ''}
<tr><td>Time${p.seconds > seconds(r) ? `, with ${duration(p.seconds - seconds(r))} for parts` : ''}</td><td class="n">${duration(p.seconds)}</td></tr></tbody></table></div>
<div><h3>Prices and sales</h3>${historyHtml(r.item)}</div>
<div><h3>Buying or making parts</h3><table><thead><tr><th></th><th class="n">Profit</th><th class="n">Time</th><th class="n">Per hour</th><th class="n">Gold tied up per hour</th></tr></thead><tbody>${ways.map(([l, w]) => `<tr><td>${l}</td><td class="n">${money(w.profit)}</td><td class="n">${duration(w.seconds)}</td><td class="n">${money(w.perHour)}</td><td class="n">${money(w.cost / w.span * 3600)}</td></tr>`).join('')}</tbody></table><p class="sub">Per hour on paper, if everything sold.${r.cooldown ? ` ${esc(waits(r))}` : ''}</p></div>
<div><h3>Shopping list for ${n.toLocaleString()} craft${n > 1 ? 's' : ''}</h3><table><tbody>${s.buy.map(b => `<tr><td>${b.qty.toLocaleString()} ${esc(nameOf(b.id))}${VENDOR[b.id] == null && listed(b.id) != null ? ` <span class="sub">${listed(b.id).toLocaleString()} listed</span>` : ''}</td><td class="n">${money(buyPrice(b.id) * b.qty)}</td></tr>`).join('')}
<tr><td><b>Upfront gold</b></td><td class="n"><b>${money(s.buy.reduce((a, b) => a + buyPrice(b.id) * b.qty, 0))}</b></td></tr></tbody></table>
${s.make.length ? `<p class="sub">Craft first: ${s.make.map(x => `${x.crafts.toLocaleString()} × ${esc(nameOf(x.id))}`).join(', ')}.</p>` : ''}</div>
</div>
<div class="edit"><div><label for="ep">Sells for, each (gold)</label><input id="ep" type="number" min="0" step="any" data-price="${r.item}" value="${+(salePrice(r.item) / 10000).toFixed(4)}"></div>
<div><label for="et">Craft time (sec)</label><input id="et" type="number" min="0.1" step="any" data-time="${r.spell}" value="${seconds(r)}"></div>
${S.price[r.item] != null || S.time[r.spell] != null ? `<button data-reset="${r.spell}">Undo my changes</button>` : ''}
${r.source === 'S' && !char()?.spells.has(r.spell) ? `<label class="check"><input type="checkbox" data-known="${r.spell}" ${S.known[r.spell] ? 'checked' : ''}> I know this recipe</label>` : ''}
<a href="https://www.wowhead.com/forever/spell=${r.spell}" target="_blank" rel="noopener">Recipe on Wowhead</a></div></td></tr>`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-toggle],[data-open],[data-reset]');
  if (!t) return;
  if (t.dataset.reset) {
    const r = RECIPES.find(x => x.spell === +t.dataset.reset);
    delete S.price[r.item]; delete S.time[r.spell]; save(); render();
    return;
  }
  const id = +(t.dataset.toggle || t.dataset.open);
  open = t.dataset.toggle && open === id ? null : id;
  render();
  const row = $('r' + id);
  row?.querySelector('.open').focus({ preventScroll: true });
  if (t.dataset.open) row?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.addEventListener('change', e => {
  const d = e.target.dataset, v = +e.target.value;
  if (d.price) { if (v > 0) S.price[d.price] = v * 10000; else delete S.price[d.price]; }
  else if (d.time) { if (v > 0) S.time[d.time] = v; else delete S.time[d.time]; }
  else if (d.known) S.known[d.known] = e.target.checked;
  else return;
  save();
  // Redraw after the browser has moved the focus, so a Tab or a click still lands.
  setTimeout(() => { const id = document.activeElement?.id; render(); if (id) $(id)?.focus({ preventScroll: true }); });
});
for (const k of ['prof', 'skill', 'alchemy', 'spec', 'hours', 'cut', 'parts', 'budget', 'share', 'basis', 'sort', 'region']) $(k).addEventListener('change', e => {
  S[k] = k === 'budget' && !(+e.target.value > 0) ? '' : e.target.type === 'number' ? Math.max(+e.target.min, +e.target.value || +e.target.min) : e.target.value;
  e.target.value = S[k]; save(); render();
  if (k === 'region') { market = {}; scan = null; useRealm(); findMarket(); }
});
$('learn').addEventListener('change', e => { S.learn = e.target.checked; save(); render(); });
$('char').addEventListener('change', e => { useChar(e.target.value); save(); render(); });

// The hourly prices stand in for a scan when there is none, or when they are newer than it.
function blend(own) {
  const items = new Map(own?.items);
  for (const [id, w] of Object.entries(week.items)) if (w.listed) items.set(+id, { usual: null, usualListed: null, history: [], day: own?.day || 0, ...items.get(+id), price: w.now, listed: w.listed, ...(own && { day: own.day }) });
  return { items, day: own?.day || 0, live: true };
}
function useRealm() {
  scan = realms[$('realm').value] || null;
  if (weekFits() && (!scan || week.updated > scanSaved)) {
    const at = new Date(week.updated);
    $('status').className = 'banner ok';
    $('status').textContent = `Using US PvE Horde prices from ${at.toLocaleDateString()} ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, collected hourly from Forever AH${scan ? ', because they are newer than your scan' : '. Load your own scan if you play on another auction house'}.`;
    scan = blend(scan);
  } else if (scan) {
    const when = new Date(scanSaved);
    $('status').className = 'banner ok';
    $('status').textContent = `Using ${scanName}, ${$('realm').value}, saved ${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. ${scan.items.size.toLocaleString()} prices.`;
    // Prices typed over an older scan give way to a newer one.
    const stamp = $('realm').value + '|' + scanSaved;
    if (S.stamp !== stamp) { S.price = {}; S.stamp = stamp; save(); }
  } else fail('Load your Auctionator scan to see results.');
  render();
}
function loadScan(text, name, when) {
  const found = readAuctionator(text), names = Object.keys(found || {});
  if (!names.length) return false;
  realms = found; scanName = name; scanSaved = when;
  names.sort((a, b) => found[b].items.size - found[a].items.size);
  $('realm').innerHTML = names.map(n => `<option>${esc(n)}</option>`).join('');
  $('realm').value = names.includes(S.realm) ? S.realm : names[0];
  $('realmWrap').hidden = names.length < 2;
  $('scanBox').open = false;
  useRealm();
  findMarket();
  return true;
}
// Picking a character also picks the professions TSM has seen on it.
function useChar(id) {
  S.char = id;
  const have = Object.keys(char()?.skills || {});
  if (have.length) S.prof = have.length > 1 ? 'both' : have[0];
}
function loadTSM(text) {
  chars = readTSM(text).sort((a, b) => b.spells.size - a.spells.size);
  if (S.char == null && chars.length) useChar(chars[0].name + '|' + chars[0].realm);
  render();
}
function loadMarket(text) {
  const m = readMarket(text);
  if (!m) return false;
  market[m.kind] = m;
  render();
  return true;
}
// TSM calls the PvE auction houses "normal".
function realmFile() {
  const name = $('realm').value, type = /pvp/i.test(name) ? 'pvp' : /pve|normal/i.test(name) ? 'normal' : '', side = name.match(/horde|alliance/i)?.[0].toLowerCase();
  return type && side ? `${S.region}/realm/${type}-${side}` : null;
}
// The app downloads the files. TSM's site doesn't let web pages do that, so there you pick them yourself.
// A small job in this project's repository collects the hourly prices, so visitors don't each have to ask Forever AH.
async function findWeek() {
  try {
    const w = await (await fetch('https://raw.githubusercontent.com/exrin/wow-forever-consumes/prices/us-pve-horde.json')).json();
    // Old prices are worse than none.
    week = Date.now() - w.updated < 2 * 864e5 ? w : null;
  } catch (e) {}
  if (week) { if (!scan) $('scanBox').open = false; useRealm(); }
  else if (!scan && !App) fail('The hourly prices could not be loaded. Load your Auctionator scan to see results.');
}
let marketRun = 0;
async function findMarket() {
  const run = ++marketRun, site = 'https://public-data.tradeskillmaster.com/forever/', realm = realmFile();
  $('csvRegion').href = `${site}${S.region}/region/items.csv`;
  $('csvRealm').href = `${site}${realm || S.region + '/region'}/items.csv`;
  if (!App) return;
  for (const [kind, path] of [['region', S.region + '/region'], ['realm', realm]]) {
    let text = null;
    try { if (path) text = await bytesOf(unbase64(await App.ReadMarket(path))); } catch (e) {}
    if (run !== marketRun) return;
    delete market[kind];
    if (!text || !loadMarket(text)) render();
  }
}
const fail = text => {
  if (scan?.live) { $('autoMsg').textContent = text; return; }
  $('status').className = 'banner warn'; $('status').textContent = text; };
findWeek();
setInterval(findWeek, 18e5);
$('realm').addEventListener('change', () => { S.realm = $('realm').value; save(); useRealm(); market = {}; findMarket(); });
$('file').addEventListener('change', async e => {
  for (const f of e.target.files) {
    try {
      const text = await bytesOf(await f.arrayBuffer());
      if (/TradeSkillMasterDB/.test(text)) loadTSM(text);
      else if (loadMarket(text)) continue;
      else if (!loadScan(text, f.name, f.lastModified)) fail(`There are no Auctionator prices in ${f.name}. Scan the auction house, type /reload, then pick Auctionator.lua again.`);
      else fromFile = true;
    } catch (err) { fail(`Couldn't read ${f.name}: ${err.message}`); }
  }
});

// The Windows app finds the files by itself.
if (App) {
  let files = [], last = 0, busy = false;
  const current = () => files[$('scanFile').selectedIndex];
  const read = async () => {
    const f = current();
    if (!f || busy) return;
    busy = true;
    try {
      const m = await App.ScanModified(f.path);
      const text = await bytesOf(unbase64(await App.ReadScan(f.path)));
      last = m; fromFile = false;
      if (loadScan(text, f.label, m)) $('autoMsg').textContent = 'New scans load by themselves after you /reload or log out.';
      else fail('That scan has no prices yet. Scan the auction house, then type /reload.');
      try { loadTSM(await bytesOf(unbase64(await App.ReadTSM(f.path)))); } catch (e) { chars = []; render(); }
    } catch (e) { fail("Couldn't read that scan: " + (e?.message || e)); } finally { busy = false; }
  };
  const find = async () => {
    fail('Looking for your scan…');
    try {
      files = await App.FindScans(S.wowPath || '') || [];
      $('scanWrap').hidden = files.length < 2;
      if (!files.length) { fail("I couldn't find Auctionator.lua. Scan with Auctionator and type /reload, or choose your World of Warcraft folder under Scan file."); return; }
      $('scanFile').innerHTML = files.map(f => `<option>${esc(f.label)}</option>`).join('');
      $('scanFile').selectedIndex = Math.max(0, files.findIndex(f => f.path === S.scanPath));
      await read();
    } catch (e) { fail('Search failed: ' + (e?.message || e)); }
  };
  $('auto').hidden = false; $('csvHelp').hidden = true;
  $('findBtn').addEventListener('click', find);
  $('chooseBtn').addEventListener('click', async () => { const p = await App.ChooseFolder().catch(() => ''); if (p) { S.wowPath = p; save(); find(); } });
  $('scanFile').addEventListener('change', () => { S.scanPath = current()?.path; save(); read(); });
  // Wait until the file has been still for 2 seconds, so a half-saved scan is never read.
  setInterval(async () => {
    const f = current();
    if (!f || busy || fromFile) return;
    try { const m = await App.ScanModified(f.path); if (m !== last && Date.now() - m > 2000) read(); } catch (e) {}
  }, 10000);
  $('other').href = 'https://exrin.github.io/wow-forever-consumes/';
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="https://"]'); if (a) { e.preventDefault(); window.runtime.BrowserOpenURL(a.href); } });
  render(); find();
} else { render(); findMarket(); }
