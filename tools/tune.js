/* Breeds the computer players' weights: a challenger replaces the champion when it wins more than its share.
   node tools/tune.js [rounds] */
const E = require('../game/engine.js'), AI = require('../game/ai.js');
const rounds = +process.argv[2] || 60, r = E.rng(+process.argv[3] || 5);
const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283 * r());
function duel(a, b, n, base) {           // a's wins relative to its fair share, over 2 to 4 players
  let sc = 0, k = 0;
  for (const np of [2, 3, 4]) for (let g = 0; g < n; g++) {
    const s = E.newGame(np, base + g), rr = E.rng(base + g), seat = g % np;
    while (!s.over && s.turns < 600) AI.choose(s, 'schemer', rr, { w: s.turn === seat ? a : b }).forEach(m => E.apply(s, m));
    sc += (E.standings(s)[0] === seat ? np : 0); k++;
  }
  return sc / k;
}
let W = { ...AI.W }; const W0 = { ...W }; let step = .35;
for (let i = 0; i < rounds; i++) {
  const c = {}; for (const k in W) c[k] = r() < .5 ? W[k] : Math.max(0, W[k] * Math.exp(gauss() * step) + (W[k] < .05 ? r() * .1 : 0));
  const q = duel(c, W, 60, i * 1000 + 7);
  if (q > 1.08 && duel(c, W, 200, i * 1000 + 507) > 1.06) { W = c; console.log(i, 'new champion'); }
  if (i % 40 === 39) step *= .8;
}
for (const k in W) W[k] = +W[k].toFixed(3);
console.log(JSON.stringify(W)); console.log('against the start', duel(W, W0, 400, 9e6));
