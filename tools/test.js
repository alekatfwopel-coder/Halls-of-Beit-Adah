/* Checks the rules engine. node tools/test.js */
const assert = require('assert'), E = require('../game/engine.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const put = (s, p, w, h) => { s.halls[h].occ.push({ p, w }); s.P[p].loc[w - 2] = h; };
const own = (s, i, card, p) => { s.halls[i].card = card; s.halls[i].owner = p; };
const G = (np = 3, cfg) => { const s = E.newGame(np, 1, cfg); s.ev = []; return s; };

t('treasury pays strength minus 1', () => { const s = G(); E.apply(s, { t: 'place', w: 5, h: 0 }); assert.equal(s.P[0].gold, 7); assert.equal(s.turn, 1); });
t('a courtier must be weaker than everyone inside', () => { const s = G(); put(s, 1, 4, 0); assert(!E.canPlace(s, 0, 5, 0)); assert(!E.canPlace(s, 0, 4, 0)); assert(E.canPlace(s, 0, 3, 0)); });
t('a 2 locks the hall', () => { const s = G(); put(s, 1, 2, 0); [2, 3, 4, 5].forEach(w => assert(!E.canPlace(s, 0, w, 0))); });
t('your own courtiers lock you out too', () => { const s = G(); put(s, 0, 3, 0); assert(!E.canPlace(s, 0, 4, 0)); });
t('a killing costs 3 blades, pays 1 glory, and the next weakest still counts', () => {
  const s = G(); put(s, 1, 4, 0); put(s, 2, 2, 0); s.P[0].blades = 2; assert(!E.canPlace(s, 0, 3, 0, true)); s.P[0].blades = 3;
  assert(!E.canPlace(s, 0, 5, 0, true)); assert(E.canPlace(s, 0, 3, 0, true));
  E.apply(s, { t: 'place', w: 3, h: 0, kill: true });
  assert.equal(s.P[0].blades, 0); assert.equal(s.P[0].glory, 1); assert.equal(s.P[2].loc[0], E.CRYPT);
});
t('the crypt needs a ransom', () => { const s = G(); s.P[0].loc = [E.CRYPT, 0, -1, -1]; s.halls[0].occ = [{ p: 0, w: 3 }]; s.P[0].gold = 2;
  const a = E.apply(E.clone(s), { t: 'recall', pay: [] }), b = E.apply(E.clone(s), { t: 'recall', pay: [2] });
  assert.equal(a.P[0].loc[0], E.CRYPT); assert.equal(a.P[0].loc[1], E.HAND); assert.equal(b.P[0].loc[0], E.HAND); assert.equal(b.P[0].gold, 0); assert.equal(b.clock, 1); });
t('no recall with everyone in hand and somewhere to go', () => { const s = G(); assert(!E.moves(s).some(m => m.t === 'recall')); });
t('tithe goes to the owner only when a rival enters', () => { const s = G(); own(s, 4, 'coins', 1); E.apply(s, { t: 'place', w: 5, h: 4 }); assert.equal(s.P[1].gold, 5); E.apply(s, { t: 'place', w: 4, h: 4 }); assert.equal(s.P[1].gold, 9); });
t('building: discount, terrace price, razing', () => {
  const s = G(); s.market = ['coins', 'feast', 'altar']; s.P[0].gold = 10; own(s, 7, 'arena', 1); put(s, 2, 5, 7); s.P[0].blades = 2;
  assert.equal(s.halls[7].terrace, 2); E.apply(s, { t: 'place', w: 4, h: 1 }); E.apply(s, { t: 'build', card: 'coins', plot: 7 });
  assert.equal(s.P[0].gold, 6); assert.equal(s.P[0].blades, 0); assert.equal(s.halls[7].owner, 0); assert.equal(s.P[2].loc[3], E.CRYPT); assert.equal(s.market.length, 3);
});
t('pit of knives splits 5 as 2 + 2 + 1', () => { const s = G(); E.apply(s, { t: 'place', w: 5, h: 2 }); ['0', '0'].forEach(() => E.apply(s, { t: 'opt', i: 0 })); E.apply(s, { t: 'opt', i: 1, x: 1 }); assert.equal(s.P[0].blades, 3); assert.equal(s.P[0].gold, 4); assert.equal(s.turn, 1); });
t('the first Tide with fixed prizes', () => {
  const s = G(3, { ...E.CONFIG, scoring: 'prizes' }); s.clock = 6; put(s, 0, 5, 0); put(s, 1, 4, 4); own(s, 4, 'altar', 2); own(s, 5, 'coins', 1); s.P[2].loc[0] = E.CRYPT;
  [5, 3, 0].forEach((v, i) => { s.P[i].inf = v; s.P[i].glory = 4; });
  E.apply(s, { t: 'recall', pay: [] });
  assert.deepEqual(s.P.map(p => p.glory), [9, 8, 4]);          // +5 | +3 and a hall +1 | scapegoat -2 and a hall +2
  assert.deepEqual(s.P.map(p => p.inf), [0, 3, 0]);
  assert.equal(s.P[2].loc[0], E.HAND); assert.equal(s.P[1].loc[2], E.CRYPT); assert(s.halls[4].drowned); assert(!s.halls[5].drowned); assert.equal(s.tide, 1); assert.equal(s.clock, 0);
});
t('edicts are claimed in throne order, before anyone resets, and the turn order survives', () => {
  const s = G(); s.edicts = ['miser', 'crowd', 'armoury']; s.edeck = ['reserve', 'host', 'mourner']; s.clock = 6; put(s, 0, 5, 0); put(s, 1, 4, 0); put(s, 2, 3, 0);
  [1, 5, 3].forEach((v, i) => { s.P[i].inf = v; s.P[i].gold = 6; s.P[i].glory = 4; });
  E.apply(s, { t: 'recall', pay: [] });
  assert.equal(s.turn, 1); assert.equal(E.moves(s).length, 3); assert.equal(s.tide, 0);
  E.apply(s, { t: 'claim', e: 'miser' }); assert.equal(s.P[1].glory, 10); assert.equal(s.turn, 2); assert(!s.edicts.includes('miser'));
  E.apply(s, { t: 'claim', e: 'crowd' }); assert.equal(s.P[2].glory, 7);
  assert.equal(s.P[0].glory, 2); assert.equal(s.P[1].inf, 0); assert.equal(s.P[2].inf, 3); assert.equal(s.tide, 1); assert.equal(s.turn, 1); assert.deepEqual(s.edicts, ['armoury', 'reserve', 'host']);
});
t('ties at court go to the latest mover', () => { const s = G(); s.P[0].inf = 3; s.P[0].infAt = 1; s.P[1].inf = 3; s.P[1].infAt = 2; assert.equal(E.ranking(s)[0], 1); });
t('3,000 random games finish and never break the board', () => {
  for (let g = 0; g < 3000; g++) {
    const np = 2 + g % 3, r = E.rng(g), s = E.newGame(np, g, { ...E.CONFIG, scoring: g % 2 ? 'edicts' : 'prizes' });
    while (!s.over) {
      const m = E.moves(s); assert(m.length, 'stuck'); E.apply(s, m[Math.floor(r() * m.length)]); assert(s.turns < 3000);
      s.halls.forEach((h, i) => { h.occ.forEach((o, k) => { assert(!k || o.w < h.occ[k - 1].w); assert.equal(s.P[o.p].loc[o.w - 2], i); }); assert(!h.drowned || !h.occ.length); });
      s.P.forEach((p, q) => { assert(p.gold >= 0 && p.blades >= 0 && p.glory >= 0 && p.inf >= 0); p.loc.forEach((l, k) => assert(l < 0 || s.halls[l].occ.some(o => o.p === q && o.w === k + 2))); });
    }
  }
});
console.log(n + ' checks passed');
