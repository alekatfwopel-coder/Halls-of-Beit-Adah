/* Halls of Beit Adah: the computer players.
   They read the same state a human sees (never the order of the hall deck)
   and only make moves the rules engine lists as legal. */
(function (root) {
'use strict';
const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Beit;

/* Found by tools/tune.js, which breeds these numbers through self-play. */
const W = { gold: .47, blade: 1.398, inf: .489, hand: .15, handBase: .209, tithe: 1.243, wet: .544, sure0: .197, sure1: .357, stand: 1.358, few: .414 };

/* How good the position looks for each player, in glory. */
function values(s, w) {
  w = w || W;
  const C = s.C, len = E.clockLen(s), f = s.clock / len, left = (2 - s.tide) + (1 - f);   // ages remaining
  const v = s.P.map(p => p.glory);
  if (s.over) return v;
  const rank = E.ranking(s), prize = C.prizes[s.np][s.tide];
  const live = Math.min(1, left * 1.3), sure = w.sure0 + w.sure1 * f;
  const claimed = s.P.map(() => 0);
  if (C.scoring === 'edicts') {                                     // who would claim what if the Tide came now
    const pool = s.edicts.slice(), next = s.claim ? s.claim.order : rank.slice(0, C.claims[s.np]).filter(i => s.P[i].inf > 0);
    next.forEach(i => {
      let b = -1, bv = -1; pool.forEach((e, k) => { const x = E.EDICT[e].f(s, i); if (x > bv) { bv = x; b = k; } });
      if (b >= 0) { claimed[i] = s.claim ? bv / Math.max(.01, sure) : bv; pool.splice(b, 1); }
    });
  }
  s.P.forEach((p, i) => {
    const pos = rank.indexOf(i);
    let t = C.scoring === 'edicts' ? claimed[i] : pos < s.np - 1 && p.inf > 0 ? prize[pos] : 0;
    if (pos === s.np - 1) t -= C.scapegoat;
    v[i] += sure * t + w.inf * Math.min(p.inf, 14) * (s.tide === 2 ? 1 - f : 1);
    v[i] += (p.gold > 12 ? 12 + (p.gold - 12) * .5 : p.gold) * (.33 + (w.gold - .33) * live);
    v[i] += Math.min(p.blades, 5) * (.33 + (w.blade - .33) * live);
    const inHand = p.loc.filter(l => l === E.HAND).length;
    if (inHand < 2) v[i] -= w.few * (2 - inHand) * Math.min(1, left * 2.2);
    p.loc.forEach((l, k) => {
      const worth = (w.handBase + w.hand * (k + 2)) * Math.min(1, left * 2.2);
      if (l === E.HAND) v[i] += worth;
      else if (l === E.CRYPT) v[i] -= .55 * worth;
      else if (s.halls[l].terrace === s.tide && s.tide < 2) v[i] -= w.wet * f * worth * .5;
    });
  });
  s.halls.forEach(h => {
    if (h.owner < 0) return;
    const c = E.CARD[h.card], tides = Math.min(h.terrace, 2) - s.tide + 1;
    v[h.owner] += c.glory * tides * w.stand + w.tithe * (tides - f) * (c.tithe[0] === 'glory' ? 1.3 : 1) * (.7 + .25 * (s.np - 1));
  });
  return v;
}
function score(s, me, w) {
  const v = values(s, w);
  let best = -1e9, sum = 0;
  v.forEach((x, i) => { if (i !== me) { sum += x; if (x > best) best = x; } });
  return v[me] - .55 * best - .45 * sum / (s.np - 1);
}

/* Every complete turn from here, as {seq, s}. */
function turnsFrom(s, seq, out) {
  const me = s.turn;
  for (const m of E.moves(s, true)) {
    const n = E.apply(E.clone(s), m), q = seq.concat(m);
    if (n.pending && !n.over) turnsFrom(n, q, out); else out.push({ seq: q, s: n, me });
  }
  return out;
}
function ranked(s, w) {
  const me = s.turn, all = turnsFrom(s, [], []);
  all.forEach(o => { o.v = score(o.s, me, w); });
  return all.sort((a, b) => b.v - a.v);
}
/* Hide what a player at the table could not know. */
function blind(s, r) {
  const c = E.clone(s);
  for (let i = c.deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [c.deck[i], c.deck[j]] = [c.deck[j], c.deck[i]]; }
  for (let i = c.edeck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [c.edeck[i], c.edeck[j]] = [c.edeck[j], c.edeck[i]]; }
  return c;
}

/* level: 'courtier' (easy), 'schemer' (normal), 'tyrant' (hard) */
function choose(s0, level, r, opt) {
  r = r || Math.random; opt = opt || {};
  const s = blind(s0, r), me = s.turn, list = ranked(s, opt.w);
  if (list.length === 1) return list[0].seq;
  if (level === 'courtier') {
    list.forEach(o => { o.v += (r() + r() - 1) * 7; });
    return list.sort((a, b) => b.v - a.v)[0].seq;
  }
  if (level === 'schemer') {
    list.forEach(o => { o.v += r() * .5; });
    return list.sort((a, b) => b.v - a.v)[0].seq;
  }
  const seen = new Set(), pick = [];
  for (const o of list) {                                           // keep the shortlist varied
    const k = o.seq[0].t + (o.seq[0].w || '') + '/' + o.seq[0].h;
    if (seen.has(k) && pick.length > 2) continue;
    seen.add(k); pick.push(o); if (pick.length >= (opt.width || 6)) break;
  }
  const n = opt.sims || 8, depth = (opt.depth || 3) * s.np;
  let best = null;
  pick.forEach(o => {
    let t = 0;
    for (let k = 0; k < n; k++) {
      let c = blind(o.s, r);
      for (let d = 0; d < depth && !c.over; d++) {
        const l = turnsFrom(c, [], []); let bv = -1e9, b = null;
        for (const x of l) { const v = score(x.s, c.turn, opt.w) + r() * 1.2; if (v > bv) { bv = v; b = x; } }
        c = b.s;
      }
      t += score(c, me, opt.w);
    }
    o.r = t / n + o.v * .15;
    if (!best || o.r > best.r) best = o;
  });
  return best.seq;
}
const api = { choose, values, score, W, turnsFrom };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BeitAI = api;
})(typeof self !== 'undefined' ? self : this);
