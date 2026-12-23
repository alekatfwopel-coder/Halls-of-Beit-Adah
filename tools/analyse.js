/* Scoring analysis: node tools/analyse.js players games seed [rollouts]. Prints one JSON line to merge. */
const E = require('../game/engine.js'), AI = require('../game/ai.js');
const [np, games, from, sims] = [+process.argv[2], +process.argv[3], +process.argv[4] || 0, +process.argv[5] || 4];
const cfg = { ...E.CONFIG, ...JSON.parse(process.argv[6] || '{}') };
const rows = [];
for (let g = 0; g < games; g++) {
  const seed = (from + g) * 7919 + 77, r = E.rng(seed), s = E.newGame(np, seed, cfg);
  const src = s.P.map(() => ({})), acts = s.P.map(() => ({})), lead = [], built = s.P.map(() => 0); const claims = []; let flips = 0, prev = -1;
  while (!s.over) {
    const p = s.turn, before = s.tide, seq = AI.choose(s, 'tyrant', r, { sims });
    const id = seq[0].t !== 'place' ? seq[0].t : s.halls[seq[0].h].card; acts[p][id] = (acts[p][id] || 0) + 1;
    if (seq[0].t === 'claim') claims.push([seq[0].e, E.EDICT[seq[0].e].f(s, p), s.edicts.length, s.tide, s.edicts.map(e => [e, E.EDICT[e].f(s, p)])]);
    s.ev = []; seq.forEach(m => E.apply(s, m));
    for (const e of s.ev) { if (e.t === 'build') built[e.p]++; if (e.t === 'gain' && e.kind === 'glory') { const k = e.why.replace(/\d/, ''); src[e.p][k] = (src[e.p][k] || 0) + e.n; } }
    s.ev = null;
    const top = s.P.map((q, i) => i).sort((a, b) => s.P[b].glory - s.P[a].glory)[0]; if (prev >= 0 && top !== prev) flips++; prev = top;
    if (s.tide !== before) lead.push(s.P.map(q => q.glory));
  }
  rows.push({ np, win: E.standings(s)[0], glory: s.P.map(p => p.glory), src, acts, built, lead, claims, flips, turns: s.turns });
}
console.log(JSON.stringify(rows));
