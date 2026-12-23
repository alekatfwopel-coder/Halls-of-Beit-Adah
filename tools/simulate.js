/* Plays the computer players against each other and reports balance numbers.
   node tools/simulate.js [games] [level] [players] [rollouts] [first seed] */
const E = require('../game/engine.js'), AI = require('../game/ai.js');
function run(np, games, levels, opt = {}) {
  const T = { seat: Array(np).fill(0), glory: 0, win: 0, gap: 0, turns: 0, recalls: 0, forced: 0, early: 0, visits: {}, built: {}, builtWin: {}, kills: 0, razes: 0, src: {}, block: [[0,0],[0,0],[0,0]], open: [[0,0],[0,0],[0,0]], want: [[0,0],[0,0],[0,0]], w: {}, tithes: 0, cardVisit: {}, lvl: {}, wsrc: {} };
  for (let g = 0; g < games; g++) {
    const seed = (g + (opt.from || 0)) * 7919 + 13, r = E.rng(seed + 1), s = E.newGame(np, seed, opt.cfg);
    const lv = Array.from({ length: np }, (_, i) => levels[(i + g) % levels.length]);
    const mine = s.P.map(() => ({ src: {}, built: [] }));
    while (!s.over && s.turns < 2000) {
      const p = s.turn, inHand = s.P[p].loc.map((l, k) => l === E.HAND ? k + 2 : 0).filter(Boolean);
      const op = s.halls.map((h, i) => i).filter(i => E.open(s.halls[i]));
      T.open[s.tide][0] += op.length; T.open[s.tide][1]++;
      inHand.forEach(w => op.forEach(h => { T.block[s.tide][1]++; if (!E.canPlace(s, p, w, h)) T.block[s.tide][0]++; }));
      // Tightness: with every hall empty, is the turn this player would like most actually legal?
      if (inHand.length && !s.claim) {
        const dream = E.clone(s); dream.halls.forEach(h => { h.occ = []; });
        let bv = -1e9, b = null;
        for (const x of AI.turnsFrom(dream, [], [])) { const v = AI.score(x.s, p); if (x.seq[0].t === 'place' && v > bv) { bv = v; b = x.seq[0]; } }
        T.want[s.tide][1]++; if (b && !E.canPlace(s, p, b.w, b.h)) T.want[s.tide][0]++;
      }
      const seq = AI.choose(s, lv[p], r, opt.ai && opt.ai[p] || {});
      const m = seq[0];
      if (m.t === 'recall') { T.recalls++; if (inHand.length) { T.early++; if (!E.moves(s).some(x => x.t === 'place')) T.forced++; } }
      else if (m.t === 'place') { const id = s.halls[m.h].card; T.visits[id] = (T.visits[id] || 0) + 1; T.w[m.w + id] = (T.w[m.w + id] || 0) + 1; }
      s.ev = [];
      seq.forEach(x => E.apply(s, x));
      for (const e of s.ev) {
        if (e.t === 'kill') T.kills++;
        if (e.t === 'raze') T.razes++;
        if (e.t === 'build') { T.built[e.card] = (T.built[e.card] || 0) + 1; mine[e.p].built.push(e.card); }
        if (e.t === 'gain' && e.why === 'tithe') T.tithes++;
        if (e.t === 'gain' && e.kind === 'glory') { const k = e.why.replace(/\d/, ''); T.src[k] = (T.src[k] || 0) + e.n; mine[e.p].src[k] = (mine[e.p].src[k] || 0) + e.n; }
      }
      s.ev = null;
    }
    const st = E.standings(s); T.seat[st[0]]++; T.win += s.P[st[0]].glory; T.gap += s.P[st[0]].glory - s.P[st[1]].glory; T.turns += s.turns;
    s.P.forEach(p => T.glory += p.glory);
    T.lvl[lv[st[0]]] = (T.lvl[lv[st[0]]] || 0) + 1;
    new Set(mine[st[0]].built).forEach(c => T.builtWin[c] = (T.builtWin[c] || 0) + 1);
    for (const k in mine[st[0]].src) T.wsrc[k] = (T.wsrc[k] || 0) + mine[st[0]].src[k];
  }
  return T;
}
function report(np, n, T) {
  const f = (x, d = 1) => (x).toFixed(d);
  console.log(`\n== ${np} players, ${n} games`);
  console.log('seat wins %', T.seat.map(x => f(100 * x / n, 0)).join(' '), '| by level', JSON.stringify(T.lvl));
  console.log('avg glory', f(T.glory / n / np), 'winner', f(T.win / n), 'margin', f(T.gap / n), '| turns', f(T.turns / n), 'per player', f(T.turns / n / np));
  console.log('recalls', f(T.recalls / n), 'with courtiers still in hand', f(100 * T.early / T.recalls, 0) + '%', 'forced (no legal place)', f(100 * T.forced / T.recalls, 0) + '%');
  console.log('open halls by age', T.open.map(o => f(o[0] / o[1])).join(' / '), '| blocked % by age', T.block.map(o => f(100 * o[0] / o[1], 0)).join(' / '), '| first choice blocked %', T.want.map(o => f(100 * o[0] / o[1], 0)).join(' / '));
  console.log('kills', f(T.kills / n), 'razes', f(T.razes / n), 'tithes', f(T.tithes / n), 'built', f(Object.values(T.built).reduce((a, b) => a + b, 0) / n));
  console.log('glory sources /player', Object.entries(T.src).map(([k, v]) => k + ' ' + f(v / n / np)).join(', '));
  console.log('  winner sources     ', Object.entries(T.wsrc).map(([k, v]) => k + ' ' + f(v / n)).join(', '));
  const tot = Object.values(T.visits).reduce((a, b) => a + b, 0);
  console.log('visits/game', Object.entries(T.visits).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + f(v / n)).join(', '));
  console.log('base strengths', E.BASE.map(b => b.id + ' ' + [2, 3, 4, 5].map(w => T.w[w + b.id] || 0).map(x => f(100 * x / (T.visits[b.id] || 1), 0)).join('/')).join('  '));
  console.log('card: built% / win rate of builder / visits when built');
  console.log(E.CARDS.map(c => `  ${c.id.padEnd(9)} ${f(100 * (T.built[c.id] || 0) / n, 0).padStart(3)}  ${f(100 * (T.builtWin[c.id] || 0) / (T.built[c.id] || 1), 0).padStart(3)}  ${f((T.visits[c.id] || 0) / (T.built[c.id] || 1))}`).join('\n'));
}
module.exports = { run, report };
if (require.main === module) {
  const n = +process.argv[2] || 300, ai = { sims: +process.argv[5] || 8 }, lv = (process.argv[3] || 'schemer').split(','), nps = process.argv[4] ? [+process.argv[4]] : [2, 3, 4];
  for (const np of nps) { const t0 = Date.now(); report(np, n, run(np, n, lv, { ai: Array(np).fill(ai), from: +process.argv[6] || 0 })); console.log((Date.now() - t0) / n + ' ms/game'); }
}
