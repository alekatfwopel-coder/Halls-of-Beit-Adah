/* Halls of Beit Adah: the rules engine.
   Pure game logic with no display code. Runs in the browser (window.Beit) and in Node (require).

   A turn is: one `place` or `recall`, then zero or more `opt` / `build` steps while
   state.pending is set, ending with `done` (or automatically when nothing is left to choose). */
(function (root) {
'use strict';

const STRENGTHS = [2, 3, 4, 5];

/* Every number you are likely to want to tweak lives here. */
const CONFIG = {
  startGold: { 2: [3, 4], 3: [3, 4, 5], 4: [3, 4, 5, 6] },
  startBlades: 1,
  market: 3,
  clock: { 2: [5, 4, 4], 3: [7, 6, 5], 4: [9, 8, 7] },   // recalls in each age
  plots: { 2: [1, 1, 1], 3: [1, 2, 1], 4: [2, 2, 1] },   // low, middle, high terrace
  terraceCost: [0, 1, 3],
  killCost: 2, killGlory: 1,
  razeCost: 2,
  ransom: 2,
  prizes: { 2: [[4], [5], [7]], 3: [[5, 3], [7, 4], [10, 6]], 4: [[5, 3, 1], [7, 4, 2], [10, 6, 3]] },   // throne prizes per tide
  scapegoat: 2,
  scoring: 'edicts',                                     // 'edicts', or 'prizes' for the fixed throne prizes
  edictsShown: { 2: 3, 3: 3, 4: 4 },
  claims: { 2: 2, 3: 2, 4: 3 },                          // how many houses claim an edict at each Tide
  spent: 'zero',                                         // what winning costs: 'zero' or 'half'
  leftoverPerGlory: 3
};

/* The four halls of the Inner Court. Always open, never drown, owned by nobody. */
const BASE = [
  { id: 'treasury', name: 'The Treasury', text: 'Gain gold equal to strength minus 1.', auto: 'gold', off: -1 },
  { id: 'masons', name: "The Masons' Court", text: 'Build a hall. Its cost drops by strength minus 1.', build: -1 },
  { id: 'knives', name: 'The Pit of Knives', text: '', opts: [
    { pts: 2, max: 2, eff: 'blade', n: 1 },
    { pts: 1, max: 1, eff: 'stealGold', n: 1 } ] },
  { id: 'throne', name: 'The Throne Room', text: 'Gain influence equal to strength minus 1.', auto: 'inf', off: -1 }
];

/* The supply of halls players can build.
   cost: gold. glory: scored by the owner at every Tide the hall is standing.
   tithe: what the owner gains whenever a rival enters. */
const CARDS = [
  { id: 'coins', name: 'House of Coins', cost: 4, glory: 1, tithe: ['gold', 1], text: 'Gain gold equal to strength.', auto: 'gold', off: 0 },
  { id: 'feast', name: 'Hall of Feasts', cost: 7, glory: 2, tithe: ['glory', 1], text: 'Gain glory equal to strength minus 1.', auto: 'glory', off: -1 },
  { id: 'serpent', name: 'Shrine of the Serpent', cost: 6, glory: 2, tithe: ['gold', 1], text: 'Pay any gold up to strength. Gain that much glory, plus 1.', opts: [
    { pts: 0, max: 1, eff: 'offer' } ] },
  { id: 'masks', name: 'Hall of Masks', cost: 5, glory: 1, tithe: ['gold', 1], opts: [
    { pts: 2, max: 2, eff: 'stealGold', n: 2, once: true },
    { pts: 1, max: 1, eff: 'inf', n: 1 } ] },
  { id: 'whispers', name: 'Whispering Gallery', cost: 5, glory: 1, tithe: ['inf', 1], opts: [
    { pts: 2, max: 2, eff: 'inf', n: 2 },
    { pts: 1, max: 1, eff: 'slander', n: 2 } ] },
  { id: 'altar', name: 'The Black Altar', cost: 6, glory: 2, tithe: ['glory', 1], opts: [
    { pts: 1, max: 1, eff: 'gold', n: 1 },
    { pts: 2, max: 2, eff: 'sacrifice', n: 3 } ] },
  { id: 'arena', name: 'The Red Arena', cost: 5, glory: 1, tithe: ['blade', 1], opts: [
    { pts: 2, max: 2, eff: 'blade', n: 1 },
    { pts: 1, max: 2, eff: 'glory', n: 1 } ] },
  { id: 'poison', name: "Poisoner's Garden", cost: 5, glory: 1, tithe: ['blade', 1], opts: [
    { pts: 2, max: 2, eff: 'stealGlory', n: 1 },
    { pts: 1, max: 1, eff: 'gold', n: 1 } ] },
  { id: 'star', name: 'The Fallen Star', cost: 5, glory: 1, tithe: ['glory', 1], opts: [
    { pts: 1, max: 2, eff: 'glory', n: 1 },
    { pts: 3, max: 1, eff: 'hasten' } ] },
  { id: 'embalm', name: 'The Embalmers', cost: 5, glory: 1, tithe: ['gold', 1], opts: [
    { pts: 1, max: 2, eff: 'gold', n: 1 },
    { pts: 2, max: 1, eff: 'raise' } ] },
  { id: 'scaffold', name: "Executioner's Yard", cost: 5, glory: 1, tithe: ['blade', 1], opts: [
    { pts: 1, max: 2, eff: 'gold', n: 1 },
    { pts: 2, max: 1, eff: 'execute' } ] },
  { id: 'bones', name: 'Oracle of Bones', cost: 6, glory: 2, tithe: ['inf', 1], text: 'Gain influence equal to strength.', auto: 'inf', off: 0 },
  { id: 'beasts', name: 'The Menagerie', cost: 6, glory: 2, tithe: ['gold', 1], opts: [
    { pts: 1, max: 1, eff: 'gold', n: 1 },
    { pts: 2, max: 2, eff: 'beast', n: 3 } ] },
  { id: 'gardens', name: 'The Hanging Gardens', cost: 7, glory: 3, tithe: ['gold', 1], opts: [
    { pts: 1, max: 1, eff: 'gold', n: 2 },
    { pts: 1, max: 1, eff: 'inf', n: 1 },
    { pts: 1, max: 1, eff: 'glory', n: 1 },
    { pts: 2, max: 1, eff: 'blade', n: 1 } ] }
];
/* Edicts: what the dying queen will reward. At a Tide each house except the last claims one, in throne order. */
const inHalls = (s, p) => s.P[p].loc.filter(l => l >= 0).length;
const EDICTS = [
  { id: 'builder', name: 'The Builder', text: '4 glory for each hall you own', f: (s, p) => 4 * s.halls.filter(h => h.owner === p && open(h)).length },
  { id: 'butcher', name: 'The Butcher', text: '2 glory for each courtier you have killed this game', f: (s, p) => 2 * s.P[p].kills },
  { id: 'miser', name: 'The Miser', text: '1 glory for each gold you hold, up to 8', f: (s, p) => Math.min(8, s.P[p].gold) },
  { id: 'armoury', name: 'The Armoury', text: '2 glory for each blade you hold, up to 6', f: (s, p) => Math.min(6, 2 * s.P[p].blades) },
  { id: 'crowd', name: 'The Crowd', text: '3 glory for each courtier you have in the halls', f: (s, p) => 3 * inHalls(s, p) },
  { id: 'reserve', name: 'The Reserve', text: '2 glory for each courtier in your hand', f: (s, p) => 2 * s.P[p].loc.filter(l => l === HAND).length },
  { id: 'doorkeeper', name: 'The Doorkeeper', text: '4 glory for each hall where your courtier is the weakest', f: (s, p) => 4 * s.halls.filter(h => h.occ.length && weakest(h).p === p).length },
  { id: 'host', name: 'The Host', text: '5 glory for each rival courtier in your halls', f: (s, p) => 5 * s.halls.reduce((a, h) => a + (h.owner === p ? h.occ.filter(o => o.p !== p).length : 0), 0) },
  { id: 'mourner', name: 'The Mourner', text: '3 glory for each rival courtier in the Crypt', f: (s, p) => 3 * s.P.reduce((a, q, i) => a + (i === p ? 0 : q.loc.filter(l => l === CRYPT).length), 0) },
  { id: 'insider', name: 'The Insider', text: '4 glory for each Inner Court hall you have a courtier in', f: (s, p) => 4 * s.halls.filter(h => h.base && h.occ.some(o => o.p === p)).length }
];
const EDICT = {}; EDICTS.forEach(e => EDICT[e.id] = e);
const CARD = {}; CARDS.forEach(c => CARD[c.id] = c);

function optText(o) {
  switch (o.eff) {
    case 'gold': return `Gain ${o.n} gold`;
    case 'inf': return `Gain ${o.n} influence`;
    case 'glory': return `Gain ${o.n} glory`;
    case 'blade': return `Gain ${o.n} blade${o.n > 1 ? 's' : ''}`;
    case 'stealGold': return `Steal ${o.n} gold from ${o.once ? 'a different rival each time' : 'a rival'}`;
    case 'stealGlory': return `Steal ${o.n} glory from a rival`;
    case 'slander': return `A rival loses ${o.n} influence`;
    case 'sacrifice': return `Pay 1 blade, gain ${o.n} glory`;
    case 'beast': return `Pay 2 gold, gain ${o.n} glory`;
    case 'offer': return 'Pay gold up to your strength, gain that much glory plus 1';
    case 'hasten': return 'Push the water clock 1 space';
    case 'raise': return 'Take back one of your other courtiers';
    case 'execute': return 'Kill the weakest courtier in any hall, for free';
  }
}

/* ---------- setup ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function newGame(np, seed, cfg) {
  const C = cfg || CONFIG, r = rng(seed == null ? Math.random() * 2 ** 32 : seed);
  const halls = BASE.map(b => ({ card: b.id, base: true, owner: -1, terrace: 3, occ: [] }));
  C.plots[np].forEach((n, t) => { for (let i = 0; i < n; i++) halls.push({ card: null, base: false, owner: -1, terrace: t, occ: [], drowned: false }); });
  const deck = shuffle(CARDS.map(c => c.id), r);
  const s = {
    np, tide: 0, clock: 0, turn: 0, stamp: 0, over: false, pending: null, turns: 0, first: 0,
    halls, market: deck.splice(0, C.market), deck,
    P: Array.from({ length: np }, (_, i) => ({ gold: C.startGold[np][i], blades: C.startBlades, glory: 0, inf: 0, infAt: 0, loc: [-1, -1, -1, -1], kills: 0 })),
    edicts: [], edeck: [], claim: null, ev: null, C
  };
  if (C.scoring === 'edicts') { s.edeck = shuffle(EDICTS.map(e => e.id), r); s.edicts = s.edeck.splice(0, C.edictsShown[np]); }
  return s;
}
/* loc: -1 in hand, -2 in the crypt, otherwise the index of the hall */
const HAND = -1, CRYPT = -2;

function clone(s) {
  return {
    np: s.np, tide: s.tide, clock: s.clock, turn: s.turn, stamp: s.stamp, over: s.over, turns: s.turns, first: s.first,
    pending: s.pending ? { ...s.pending, used: s.pending.used.slice(), hit: s.pending.hit.slice() } : null,
    halls: s.halls.map(h => ({ card: h.card, base: h.base, owner: h.owner, terrace: h.terrace, drowned: h.drowned, occ: h.occ.slice() })),
    market: s.market.slice(), deck: s.deck.slice(),
    P: s.P.map(p => ({ gold: p.gold, blades: p.blades, glory: p.glory, inf: p.inf, infAt: p.infAt, loc: p.loc.slice(), kills: p.kills })),
    edicts: s.edicts.slice(), edeck: s.edeck.slice(), claim: s.claim ? { order: s.claim.order.slice(), rank: s.claim.rank.slice(), after: s.claim.after } : null,
    ev: null, C: s.C
  };
}

/* ---------- helpers ---------- */
const def = h => h.base ? BASE.find(b => b.id === h.card) : CARD[h.card];
const open = h => !h.drowned && h.card !== null;
const weakest = h => h.occ.length ? h.occ[h.occ.length - 1] : null;      // occupants are always in falling order
const clockLen = s => s.C.clock[s.np][s.tide];
const say = (s, e) => { if (s.ev) s.ev.push(e); };

function gain(s, p, kind, n, why) {
  if (!n) return;
  const P = s.P[p], key = kind === 'blade' ? 'blades' : kind;
  const v = Math.max(0, P[key] + n), d = v - P[key];
  P[key] = v;
  if (kind === 'inf' && d) P.infAt = ++s.stamp;                         // latest arrival sits on top and wins ties
  if (d) say(s, { t: 'gain', p, kind, n: d, why });
}
function kill(s, hi, by) {
  const h = s.halls[hi], v = h.occ.pop();
  s.P[v.p].loc[v.w - 2] = CRYPT;
  s.P[by].kills++;
  say(s, { t: 'kill', p: by, victim: v.p, w: v.w, h: hi });
  gain(s, by, 'glory', s.C.killGlory, 'kill');
}
/* Influence order, first place to last. */
const ranking = s => s.P.map((_, i) => i).sort((a, b) => s.P[b].inf - s.P[a].inf || s.P[b].infAt - s.P[a].infAt);

function canPlace(s, p, w, hi, withKill) {
  const h = s.halls[hi];
  if (!open(h) || s.P[p].loc[w - 2] !== HAND) return false;
  const v = weakest(h);
  if (!withKill) return !v || w < v.w;
  if (!v || v.p === p || s.P[p].blades < s.C.killCost) return false;
  const next = h.occ[h.occ.length - 2];
  return !next || w < next.w;
}

function buildCost(s, cardId, plot, w) {
  return Math.max(0, CARD[cardId].cost + s.C.terraceCost[s.halls[plot].terrace] - (w - 1));
}
function buildMoves(s) {
  const q = s.pending, P = s.P[s.turn], out = [];
  s.halls.forEach((h, i) => {
    if (h.base || h.drowned) return;
    const rival = h.card !== null && h.owner !== s.turn;
    if (rival && P.blades < s.C.razeCost) return;
    s.market.forEach(c => { if (P.gold >= buildCost(s, c, i, q.w)) out.push({ t: 'build', card: c, plot: i }); });
  });
  return out;
}
function optMoves(s, ordered) {
  const q = s.pending, d = def(s.halls[q.h]), me = s.turn, P = s.P[me], out = [];
  d.opts.forEach((o, i) => {
    if (q.used[i] >= o.max || o.pts > q.pts || (ordered && i < q.last)) return;
    const add = x => out.push(x === undefined ? { t: 'opt', i } : { t: 'opt', i, x });
    const rivals = f => s.P.forEach((r, j) => { if (j !== me && f(r) && !(o.once && q.hit.includes(j))) add(j); });
    switch (o.eff) {
      case 'stealGold': rivals(r => r.gold > 0); break;
      case 'stealGlory': rivals(r => r.glory > 0); break;
      case 'slander': rivals(r => r.inf > 0); break;
      case 'sacrifice': if (P.blades >= 1) add(); break;
      case 'beast': if (P.gold >= 2) add(); break;
      case 'offer': for (let k = Math.min(q.w, P.gold); k >= 1; k--) add(k); break;
      case 'raise': P.loc.forEach((l, k) => { if (l !== HAND && k + 2 !== q.w) add(k + 2); }); break;
      case 'execute': s.halls.forEach((h, j) => { const v = open(h) && weakest(h); if (v && v.p !== me) add(j); }); break;
      default: add();
    }
  });
  return out;
}

/* All legal steps from here. `ordered` trims permutations for the computer players. */
function moves(s, ordered) {
  if (s.over) return [];
  if (s.claim) return s.edicts.map(e => ({ t: 'claim', e }));
  if (s.pending) return (s.pending.build ? buildMoves(s) : optMoves(s, ordered)).concat({ t: 'done' });
  const p = s.turn, out = [];
  for (let k = 0; k < 4; k++) {
    if (s.P[p].loc[k] !== HAND) continue;
    for (let h = 0; h < s.halls.length; h++) {
      if (canPlace(s, p, k + 2, h, false)) out.push({ t: 'place', w: k + 2, h });
      if (canPlace(s, p, k + 2, h, true)) out.push({ t: 'place', w: k + 2, h, kill: true });
    }
  }
  if (canRecall(s, out.length)) {
    const dead = s.P[p].loc.map((l, k) => l === CRYPT ? k + 2 : 0).filter(Boolean);
    const afford = Math.min(dead.length, Math.floor(s.P[p].gold / s.C.ransom));
    for (let m = 0; m < 1 << dead.length; m++) {
      const pay = dead.filter((_, i) => m >> i & 1);
      if (pay.length <= afford) out.push({ t: 'recall', pay });
    }
  }
  return out;
}
/* You may recall once at least one courtier has left your hand, and must when you cannot place. */
function canRecall(s, placeable) {
  return s.P[s.turn].loc.some(l => l !== HAND) || !placeable;
}

/* ---------- doing things ---------- */
function apply(s, m) {
  const me = s.turn, P = s.P[me];
  if (m.t === 'place') {
    const h = s.halls[m.h], d = def(h);
    if (m.kill) { P.blades -= s.C.killCost; kill(s, m.h, me); }
    h.occ.push({ p: me, w: m.w }); P.loc[m.w - 2] = m.h;
    say(s, { t: 'place', p: me, w: m.w, h: m.h });
    if (h.owner >= 0 && h.owner !== me) gain(s, h.owner, d.tithe[0], d.tithe[1], 'tithe');
    if (d.auto) { gain(s, me, d.auto, m.w + d.off, 'hall'); return endTurn(s); }
    s.pending = { h: m.h, w: m.w, pts: m.w, used: d.opts ? d.opts.map(() => 0) : [], hit: [], last: 0, build: d.build !== undefined };
    if (moves(s).length === 1) return endTurn(s);
    return s;
  }
  if (m.t === 'recall') {
    m.pay.forEach(w => { P.gold -= s.C.ransom; P.loc[w - 2] = HAND; });
    s.halls.forEach(h => { h.occ = h.occ.filter(o => o.p !== me); });
    P.loc.forEach((l, k) => { if (l >= 0) P.loc[k] = HAND; });
    say(s, { t: 'recall', p: me, pay: m.pay.slice() });
    s.clock++;
    say(s, { t: 'clock', n: s.clock });
    return endTurn(s);
  }
  if (m.t === 'build') {
    const h = s.halls[m.plot];
    P.gold -= buildCost(s, m.card, m.plot, s.pending.w);
    if (h.card !== null) {
      if (h.owner !== me) P.blades -= s.C.razeCost;
      say(s, { t: 'raze', p: me, owner: h.owner, card: h.card, h: m.plot });
      h.occ.forEach(o => { s.P[o.p].loc[o.w - 2] = CRYPT; });
      h.occ = [];
    }
    h.card = m.card; h.owner = me;
    s.market.splice(s.market.indexOf(m.card), 1);
    say(s, { t: 'build', p: me, card: m.card, h: m.plot });
    return endTurn(s);
  }
  if (m.t === 'opt') {
    const q = s.pending, o = def(s.halls[q.h]).opts[m.i], x = m.x;
    q.pts -= o.pts; q.used[m.i]++; q.last = m.i;
    switch (o.eff) {
      case 'stealGold': { const n = Math.min(o.n, s.P[x].gold); q.hit.push(x); gain(s, x, 'gold', -n, 'robbed'); gain(s, me, 'gold', n, 'steal'); break; }
      case 'stealGlory': { const n = Math.min(o.n, s.P[x].glory); gain(s, x, 'glory', -n, 'robbed'); gain(s, me, 'glory', n, 'steal'); break; }
      case 'slander': gain(s, x, 'inf', -o.n, 'slander'); break;
      case 'sacrifice': gain(s, me, 'blade', -1, 'pay'); gain(s, me, 'glory', o.n, 'hall'); break;
      case 'beast': gain(s, me, 'gold', -2, 'pay'); gain(s, me, 'glory', o.n, 'hall'); break;
      case 'offer': gain(s, me, 'gold', -x, 'pay'); gain(s, me, 'glory', x + 1, 'hall'); break;
      case 'hasten': s.clock++; say(s, { t: 'clock', n: s.clock, p: me }); break;
      case 'raise': {
        const l = P.loc[x - 2];
        if (l >= 0) s.halls[l].occ = s.halls[l].occ.filter(v => !(v.p === me && v.w === x));
        P.loc[x - 2] = HAND; say(s, { t: 'raise', p: me, w: x }); break;
      }
      case 'execute': kill(s, x, me); break;
      default: gain(s, me, o.eff, o.n, 'hall');
    }
    if (moves(s).length === 1) return endTurn(s);
    return s;
  }
  if (m.t === 'claim') {
    s.edicts.splice(s.edicts.indexOf(m.e), 1);
    say(s, { t: 'claim', p: me, e: m.e });
    gain(s, me, 'glory', EDICT[m.e].f(s, me), 'throne' + s.claim.rank.indexOf(me));
    s.claim.order.shift();
    return nextClaim(s);
  }
  if (m.t === 'done') return endTurn(s);
  throw new Error('Unknown move ' + JSON.stringify(m));
}

function endTurn(s) {
  s.pending = null; s.turns++;
  while (s.market.length < s.C.market && s.deck.length) s.market.push(s.deck.shift());
  if (s.clock >= clockLen(s)) { tide(s); if (s.claim) return s; }
  if (!s.over) s.turn = (s.turn + 1) % s.np;
  return s;
}

function tide(s) {
  const t = s.tide;
  say(s, { t: 'tide', n: t });
  // 1. The Reckoning: claims or prizes in throne order. Last place takes the blame instead.
  const rank = ranking(s);
  if (s.C.scoring === 'edicts') {
    s.claim = { order: rank.slice(0, s.C.claims[s.np]).filter(p => s.P[p].inf > 0), rank, after: (s.turn + 1) % s.np };
    return nextClaim(s);
  }
  const prize = s.C.prizes[s.np][t];
  rank.forEach((p, i) => { if (i < s.np - 1 && s.P[p].inf > 0) gain(s, p, 'glory', prize[i], 'throne' + i); });
  settle(s, rank);
}
function nextClaim(s) {
  if (s.claim.order.length) { s.turn = s.claim.order[0]; return s; }
  const { rank, after } = s.claim; s.claim = null;
  settle(s, rank);
  if (!s.over) { while (s.edicts.length < s.C.edictsShown[s.np] && s.edeck.length) s.edicts.push(s.edeck.shift()); s.turn = after; }
  return s;
}
function settle(s, rank) {
  const t = s.tide;
  say(s, { t: 'settle' });
  gain(s, rank[s.np - 1], 'glory', -s.C.scapegoat, 'scapegoat');
  // 2. Standing halls score
  s.halls.forEach(h => { if (h.owner >= 0 && open(h)) gain(s, h.owner, 'glory', CARD[h.card].glory, 'standing'); });
  if (t === 2) return finish(s);
  if (s.C.spent === 'half') s.P.forEach(p => { p.inf >>= 1; }); else s.P[rank[0]].inf = 0;
  // 3. The Crypt opens
  s.P.forEach(p => p.loc.forEach((l, k) => { if (l === CRYPT) p.loc[k] = HAND; }));
  // 4. The lowest terrace drowns with everyone in it
  s.halls.forEach((h, i) => {
    if (h.terrace !== t) return;
    h.occ.forEach(o => { s.P[o.p].loc[o.w - 2] = CRYPT; });
    say(s, { t: 'drown', h: i, card: h.card, owner: h.owner });
    h.occ = []; h.drowned = true; h.card = null; h.owner = -1;
  });
  s.tide++; s.clock = 0;
}

function finish(s) {
  s.P.forEach((p, i) => gain(s, i, 'glory', Math.floor((p.gold + p.blades) / s.C.leftoverPerGlory), 'hoard'));
  s.over = true;
  say(s, { t: 'over' });
}
/* Final order. Ties go to more influence. */
const standings = s => s.P.map((_, i) => i).sort((a, b) => s.P[b].glory - s.P[a].glory || s.P[b].inf - s.P[a].inf || s.P[b].infAt - s.P[a].infAt);

const api = { STRENGTHS, CONFIG, BASE, CARDS, CARD, EDICTS, EDICT, HAND, CRYPT, newGame, clone, moves, apply, canPlace, canRecall, buildCost, def, open, weakest, ranking, standings, clockLen, optText, rng };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Beit = api;
})(typeof self !== 'undefined' ? self : this);
