// Turns hourly prices into prices to aim for. points: [{at (ms), price}], oldest first, in copper.
//
// The last 7 days are cut into 24-hour stretches, counted back from the newest price. The price to buy at (low)
// is the average of the days' lowest prices, and the price to sell at (high) is the average of their highest. Both
// leave out the most extreme day at each end, so one freak spike doesn't set the target. lowDays and highDays say on how many days the price got there.
const DAY = 864e5;
const middle = a => average([...a].sort((x, y) => x - y).slice(1, -1));
const average = a => a.reduce((x, y) => x + y, 0) / a.length;

function summarize(all) {
  if (!all.length) return null;
  const end = all.at(-1).at, days = [];
  for (const p of all) (days[Math.floor((end - p.at) / DAY)] ??= []).push(p);
  // A day with only a few prices can't show its low and high.
  const full = days.map(d => d?.length >= 8 ? d : null), week = full.slice(0, 7).filter(Boolean);
  const out = { now: all.at(-1).price };
  if (week.length < 5) return out;
  const lows = week.map(d => Math.min(...d.map(p => p.price))), highs = week.map(d => Math.max(...d.map(p => p.price)));
  const low = Math.round(middle(lows)), high = Math.round(middle(highs));
  return {
    ...out, low, high, usual: Math.round(average(week.flat().map(p => p.price))), days: week.length,
    lowDays: lows.filter(x => x <= low * 1.01).length, highDays: highs.filter(x => x >= high * 0.99).length,
    ...hours(full.filter(Boolean)),
  };
}

// The 3 hours of the day (UTC, by their first hour) when the price is usually furthest below and above that day's
// average, over up to 28 days. Left out unless the gap is 2% or more and shows on at least two days in three.
function hours(days) {
  if (days.length < 14) return {};
  const found = [];
  for (let h = 0; h < 24; h++) {
    const gaps = [];
    for (const d of days) {
      const at = d.filter(p => (new Date(p.at).getUTCHours() - h + 24) % 24 < 3);
      if (at.length) gaps.push(average(at.map(p => p.price)) / average(d.map(p => p.price)) - 1);
    }
    if (gaps.length < 14) continue;
    const gap = average(gaps), agree = gaps.filter(g => Math.sign(g) === Math.sign(gap)).length / gaps.length;
    if (Math.abs(gap) >= 0.02 && agree >= 2 / 3) found.push([h, Math.round(gap * 100)]);
  }
  found.sort((a, b) => a[1] - b[1]);
  return { ...(found[0]?.[1] < 0 && { cheap: found[0] }), ...(found.at(-1)?.[1] > 0 && { dear: found.at(-1) }) };
}

if (typeof module !== 'undefined') module.exports = { summarize };
