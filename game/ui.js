/* Halls of Beit Adah: the table. Draws the state, turns taps into moves, runs the computer players. */
{
'use strict';
const E = Beit, A = BeitArt, C = E.CONFIG, I = A.icon;
const $ = q => document.querySelector(q), app = $('#app'), modal = $('#modal'), floats = $('#float');
const KEY = 'beit-adah-v1', PREF = 'beit-adah-pref';
const LEVEL = { human: 'Person', courtier: 'Courtier (easy)', schemer: 'Schemer (medium)', tyrant: 'Tyrant (hard)' };
const PACE = { slow: 2600, normal: 1500, fast: 550 };
const TERRACE = ['Low terrace', 'Middle terrace', 'High terrace'], ORD = ['first', 'second', 'third'];
const KIND = { gold: 'gold', blade: 'blade', inf: 'influence', glory: 'glory' };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let G = null;                       // the game in progress: {s, seats, tally, log}
let run = 0;                        // raised to cancel a waiting computer turn
let ui = {};                        // what the person is part-way through choosing
let busy = false;                   // true while a Tide is rolling in, when nobody may act
let snap = null, canUndo = false, closeModal = null;
let pref = { np: 3, seats: ['human', 'schemer', 'schemer', 'schemer'], pace: 'normal', scoring: 'edicts' };
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
pref = { ...pref, ...store.get(PREF) };

const wait = ms => new Promise(r => setTimeout(r, ms));
const human = p => G.seats[p].kind === 'human';
const house = p => A.HOUSES[G.seats[p].house];
const style = p => `--c:${house(p).c};--i:${house(p).ink};--own:${house(p).c};--ownink:${house(p).ink}`;
const pc = (p, w) => A.courtier(G.seats[p].house, w);
const emb = (p, n) => A.emblem(G.seats[p].house, n);
const dot = p => `<span class="dot" style="background:${house(p).c};color:${house(p).ink}">${emb(p, 16)}</span>`;
const nm = p => `<b style="--hc:${['#ffc64d', '#86b4ff', '#ff8d76', '#5fdca4'][G.seats[p].house]}">${house(p).name}</b>`;
const title = h => E.def(h).name;
const plural = (n, k) => k === 'blade' && n !== 1 ? 'blades' : KIND[k];
const defs = id => E.CARD[id] || E.BASE.find(b => b.id === id);

/* ---------- words and pictures for what a hall does ---------- */
function optShort(o) {
  const n = k => `<span>+${o.n}</span>${I(k, KIND[k])}`;
  switch (o.eff) {
    case 'stealGold': return `Steal ${o.n} ${I('gold', 'gold')}`;
    case 'stealGlory': return `Steal ${o.n} ${I('glory', 'glory')}`;
    case 'slander': return `Rival −${o.n} ${I('inf', 'influence')}`;
    case 'sacrifice': return `1 ${I('blade', 'blade')} for ${o.n} ${I('glory', 'glory')}`;
    case 'beast': return `2 ${I('gold', 'gold')} for ${o.n} ${I('glory', 'glory')}`;
    case 'hasten': return `Clock +1 ${I('water')}`;
    case 'raise': return 'Take back a courtier';
    case 'execute': return `Kill anywhere ${I('skull')}`;
    default: return n(o.eff);
  }
}
function acts(d) {
  const amt = o => o < 0 ? `strength −${-o}` : 'strength';
  if (d.auto) return `<div>${I(d.auto, KIND[d.auto])} = ${amt(d.off)}</div>`;
  if (d.build) return `<div>Build a hall ${I('hall')}</div><div>It costs strength −1 less ${I('gold', 'gold')}</div>`;
  if (d.id === 'serpent') return `<div>Pay ${I('gold', 'gold')} up to strength</div><div>Gain that ${I('glory', 'glory')} +1</div>`;
  return d.opts.map(o => `<div><span class="pips" title="Costs ${o.pts} strength">${'<i></i>'.repeat(o.pts)}</span>${optShort(o)}${o.max > 1 ? `<span class="x">×${o.max}</span>` : ''}</div>`).join('');
}
const longText = d => d.text || d.opts.map(o => `${o.pts} strength: ${E.optText(o).toLowerCase()}${o.max > 1 ? ` (up to ${o.max} times)` : ' (once)'}`).join('. ') + '.';
const meta = c => `<span title="Glory for its owner at every Tide it stands">${I('glory', 'glory')} ${c.glory} each Tide</span><span title="Owner gains this when a rival enters">Tithe ${c.tithe[1]} ${I(c.tithe[0], KIND[c.tithe[0]])}</span>`;

/* ---------- title screen ---------- */
function menu() {
  run++; G = null; ui = {}; busy = false;
  const saved = store.get(KEY);
  app.innerHTML = `<main class="title">${A.poster()}<section class="setup"><h1>Halls of Beit Adah</h1>
    <p>Queen Adah is dying, the sea is climbing the palace steps, and the great houses still want the throne.</p>
    <div class="seg" role="group" aria-label="Number of players">${[2, 3, 4].map(n => `<button data-a="np" data-n="${n}" aria-pressed="${pref.np === n}">${n} players</button>`).join('')}</div>
    <div class="seg" role="group" aria-label="Throne scoring">${[['edicts', 'Claim edicts (new)'], ['prizes', 'Fixed prizes']].map(([k, n]) => `<button data-a="scoring" data-k="${k}" aria-pressed="${pref.scoring === k}">${n}</button>`).join('')}</div>
    ${A.HOUSES.slice(0, pref.np).map((h, i) => `<div class="seat">${A.courtier(i, 5)}<b>House ${h.name}<small>${h.line}</small></b><select id="seat${i}" data-seat="${i}" aria-label="Who plays House ${h.name}">${Object.entries(LEVEL).map(([k, v]) => `<option value="${k}"${pref.seats[i] === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>`).join('')}
    <div class="go"><button class="btn" data-a="start">Start a game</button>${saved ? '<button class="btn alt" data-a="resume">Continue last game</button>' : ''}<button class="btn alt" data-a="rules">How to play</button></div></section></main>`;
}
function start() {
  const np = pref.np, order = Array.from({ length: np }, (_, i) => i), off = Math.floor(Math.random() * np);
  G = { s: E.newGame(np, null, { ...C, scoring: pref.scoring }), seats: order.map(i => { const h = (i + off) % np; return { house: h, kind: pref.seats[h] }; }), tally: order.map(() => ({})), log: [] };
  G.log.push(`<p class="big">House ${house(0).name} goes first.</p>`);
  go();
}
function go() { const o = G.s; o.edicts = o.edicts || []; o.edeck = o.edeck || []; o.claim = o.claim || null;                  // games saved before edicts existed
   ui = {}; busy = false; snap = null; canUndo = false; modal.innerHTML = ''; save(); draw(); if (G.s.over) return finale(); loop(); }
function save() { if (G && !G.s.pending) store.set(KEY, { s: G.s, seats: G.seats, tally: G.tally, log: G.log.slice(-60), tideEv: G.tideEv }); }
const copy = g => JSON.parse(JSON.stringify(g));

/* ---------- drawing the table ---------- */
const TERR_PLACE = t => 2 - t;                                   // high terrace on the left, low on the right
function legal() { return !busy && human(G.s.turn) && !G.s.over ? E.moves(G.s) : []; }

function slots(h) {
  const low = h.occ.length ? h.occ[h.occ.length - 1].w : 9;
  return `<div class="slots">${[5, 4, 3, 2].map(w => { const o = h.occ.find(x => x.w === w); return o ? `<span class="shut" style="background:${house(o.p).d}"><i data-pc="${o.p}-${w}" style="display:contents">${pc(o.p, w)}</i></span>` : `<span class="${w >= low ? 'shut' : ''}">${w}</span>`; }).join('')}</div>`;
}
function slotSay(h) {
  if (!h.occ.length) return 'Empty.';
  const low = E.weakest(h).w;
  return `Holds ${h.occ.map(o => `${house(o.p).name}'s ${A.RANK[o.w]} (${o.w})`).join(', ')}. ${low === 2 ? 'Locked.' : `Open to strength ${low - 1} or less.`}`;
}
function tile(i, mv) {
  const s = G.s, h = s.halls[i];
  let cls = '', give = '';
  if (s.pending && s.pending.build && ui.card) {
    if (mv.some(m => m.t === 'build' && m.card === ui.card && m.plot === i)) {
      const raze = h.card !== null && h.owner !== s.turn;
      cls = raze ? 'killlit' : 'lit';
      give = `<span class="give">${h.card !== null ? 'Raze: ' : ''}${E.buildCost(s, ui.card, i, s.pending.w)} ${I('gold', 'gold')}${raze ? `${C.razeCost} ${I('blade', 'blades')}` : ''}</span>`;
    }
  } else if (ui.sel) {
    const free = mv.some(m => m.t === 'place' && m.h === i && m.w === ui.sel && !m.kill), k = mv.some(m => m.t === 'place' && m.h === i && m.w === ui.sel && m.kill);
    if (free || k) {
      const d = E.def(h); cls = free ? 'lit' : 'killlit';
      give = `<span class="give">${!free ? `Kill first: ${s.C.killCost} ${I('blade', 'blades')}` : d.auto ? `+${ui.sel + d.off} ${I(d.auto, KIND[d.auto])}` : d.build ? `${ui.sel - 1} ${I('gold', 'gold')} off` : `${ui.sel} to spend`}</span>`;
    }
  }
  const own = h.owner >= 0 ? style(h.owner) : '';
  if (h.card === null) {
    return `<button class="hall plot ${cls}" id="h${i}" data-a="hall" data-h="${i}">${h.drowned ? `${I('water')}Drowned<small>Lost to the ${ORD[h.terrace]} Tide</small>` : `${I('hall')}Empty plot<small>${C.terraceCost[h.terrace] ? `+${C.terraceCost[h.terrace]} gold to build here` : 'Cheapest ground'}</small>${give}`}</button>`;
  }
  const d = E.def(h);
  return `<button class="hall ${cls}" id="h${i}" data-a="hall" data-h="${i}" style="${own}" aria-label="${d.name}. ${longText(d)} ${h.owner >= 0 ? `Owned by ${house(h.owner).name}. ` : ''}${slotSay(h)}">${A.pic(d.id)}${h.owner >= 0 ? `<span class="flag">${emb(h.owner, 21)}</span>` : ''}${give}<h3>${d.name}</h3><div class="acts">${acts(d)}</div>${h.base ? '' : `<div class="meta">${meta(d)}</div>`}${slots(h)}</button>`;
}
function card(id, mv) {
  const c = E.CARD[id], s = G.s, build = s.pending && s.pending.build && human(s.turn), can = build && mv.some(m => m.card === id);
  return `<button class="card ${ui.card === id ? 'sel' : ''} ${build && !can ? 'off' : ''}" data-a="card" data-c="${id}">${A.pic(id)}<div><h3>${c.name}</h3><div class="acts">${acts(c)}</div><div class="foot"><span>Cost ${c.cost} ${I('gold', 'gold')}</span><span>${I('glory', 'glory')} ${c.glory} each Tide</span><span>Tithe ${c.tithe[1]} ${I(c.tithe[0], KIND[c.tithe[0]])}</span></div></div></button>`;
}
function panel(p) {
  const P = G.s.P[p], h = house(p);
  return `<section class="pl ${p === G.s.turn && !G.s.over ? 'now' : ''}" id="pl${p}" style="${style(p)}" aria-label="House ${h.name}"><header>${emb(p, 22)}${h.name} <small>${human(p) ? '' : LEVEL[G.seats[p].kind].split(' ')[0]}</small><span title="Glory">${I('glory', 'glory')}${P.glory}</span></header>
    <div class="res"><b title="Gold">${I('gold', 'gold')}${P.gold}</b><b title="Blades">${I('blade', 'blades')}${P.blades}</b><b title="Influence">${I('inf', 'influence')}${P.inf}</b>
    <span class="men">${[5, 4, 3, 2].map(w => { const l = P.loc[w - 2]; return l === E.HAND ? `<i title="${A.RANK[w]} in hand">${w}</i>` : l === E.CRYPT ? `<i class="dead" title="${A.RANK[w]} in the Crypt">${w}${I('skull', w + ' in the Crypt')}</i>` : `<i class="out" title="${A.RANK[w]} in ${title(G.s.halls[l])}">${w}</i>`; }).join('')}</span></div></section>`;
}
const useEdicts = () => G.s.C.scoring === 'edicts';
function throne() {
  const s = G.s, r = s.claim ? s.claim.rank : E.ranking(s), top = Math.max(1, ...s.P.map(p => p.inf)), pz = C.prizes[s.np][s.tide], ed = useEdicts();
  return `<section class="court2"><h3>Race for the throne <span>${I('inf')}</span></h3><ol>${r.map((p, i) => {
    const last = i === s.np - 1, has = s.P[p].inf > 0, blame = `−${C.scapegoat} ${I('glory', 'glory')}`;
    const pick = ed && has && i < C.claims[s.np] ? ['1st', '2nd', '3rd'][i] + ' pick' : '', fixed = !ed && !last ? `+${has ? pz[i] : 0} ${I('glory', 'glory')}` : '';
    return `<li title="At the next Tide">${dot(p)}${I('inf', 'influence')}${s.P[p].inf}<span class="bar"><i style="width:${100 * s.P[p].inf / top}%"></i></span><span>${pick || fixed}${last ? ' ' + blame : ''}${!pick && !fixed && !last ? 'no pick' : ''}</span></li>`;
  }).join('')}</ol></section>`;
}
function edictRow() {
  const s = G.s; if (!useEdicts() || s.over) return '';
  return `<section class="edicts" aria-label="Edicts to claim at the next Tide"><b>Edicts</b>${s.edicts.map(e => { const d = E.EDICT[e]; return `<div><h3>${d.name}</h3><p>${d.text}</p><span class="worth">${s.P.map((_, p) => `<i style="background:${house(p).c};color:${house(p).ink}" title="Worth ${d.f(s, p)} to ${house(p).name} right now">${emb(p, 14)}${d.f(s, p)}</i>`).join('')}</span></div>`; }).join('')}</section>`;
}
function draw() {
  const s = G.s, mv = legal(), len = E.clockLen(s), focus = document.activeElement && document.activeElement.id;
  const lg = $('.log'), scroll = $('.board') ? $('.board').scrollTop : 0;
  const plots = s.halls.map((h, i) => i).filter(i => !s.halls[i].base).sort((a, b) => s.halls[b].terrace - s.halls[a].terrace);
  let seen = -1;
  const sea = [17, 34, 47][s.tide] + 13 * s.clock / len;
  app.innerHTML = `<main class="table" style="--np:${s.np}">
  <div class="top"><h1>Halls of Beit Adah</h1><div class="clock" title="The water clock moves 1 space whenever anyone recalls"><b>${s.over ? 'The palace is gone' : `The ${ORD[s.tide]} Tide in ${len - s.clock}`}</b>${Array.from({ length: len }, (_, i) => `<i class="${i < s.clock ? 'on' : ''} ${i === len - 1 ? 'last' : ''}"></i>`).join('')}</div>
    <div class="menu"><button data-a="rules">Rules</button><select id="pace" aria-label="Speed of computer turns">${Object.keys(PACE).map(k => `<option value="${k}"${pref.pace === k ? ' selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select><button data-a="menu">Menu</button></div></div>
  <div class="board ${ui.sel || ui.card ? 'dimmed' : ''}" style="--sea:${sea}%">${A.sky(s.tide)}<div class="sea"></div>
    ${edictRow()}<div class="row court">${s.halls.slice(0, 4).map((_, i) => tile(i, mv)).join('')}</div>
    <div class="row stairs" style="--n:${plots.length}">${plots.map(i => { const h = s.halls[i], lab = h.terrace !== seen; seen = h.terrace; return `<div class="step ${h.drowned ? 'under' : ''}" style="--d:${TERR_PLACE(h.terrace)}">${lab ? `<span class="terr">${TERRACE[h.terrace]}</span>` : ''}${tile(i, mv)}</div>`; }).join('')}</div>
    <div class="supply"><b>For sale</b>${s.market.map(c => card(c, mv)).join('') || 'Every hall has been built.'}</div></div>
  <aside class="side">${s.P.map((_, p) => panel(p)).join('')}${throne()}<div class="log" tabindex="0" aria-label="What has happened">${G.log.slice(-60).join('')}</div></aside>
  <div class="dock">${dock(mv)}</div></main>`;
  $('.log').scrollTop = 1e6; $('.board').scrollTop = scroll;
  if (focus && document.getElementById(focus)) document.getElementById(focus).focus({ preventScroll: true });
}

/* ---------- the dock: whose turn, what to choose ---------- */
const undoBtn = () => canUndo ? '<button class="btn alt" id="undo" data-a="undo">Undo</button>' : '';
function dock(mv) {
  const s = G.s, p = s.turn, P = s.P[p];
  if (s.over) return `<div class="say"><h2>House ${house(E.standings(s)[0]).name} outlives the flood</h2></div><div class="side-btns"><button class="btn" data-a="finale">Final scores</button><button class="btn alt" data-a="menu">New game</button></div>`;
  if (busy) return `<div class="say"><h2>The sea is rising</h2><p>${G.last || ''}</p></div>`;
  if (s.claim) {
    const h = human(p) ? `House ${house(p).name}, claim an edict` : `House ${house(p).name} is choosing an edict`;
    return `<div class="say"><h2>${h}</h2>${human(p) ? `<p>The Tide is here. Take the edict that pays you best, or the one a rival needs.</p><div class="opts">${s.edicts.map(e => `<button class="opt" data-a="claim" data-e="${e}">${E.EDICT[e].name} <span>+${E.EDICT[e].f(s, p)} ${I('glory', 'glory')}</span></button>`).join('')}</div>` : `<p>${G.last || ''}</p>`}</div><div class="side-btns">${undoBtn()}</div>`;
  }
  if (!human(p)) return `${pc(p, 5).replace('class="pc ', 'style="width:66px;height:84px;flex:none" class="pc ')}<div class="say"><h2>House ${house(p).name} is scheming</h2><p>${G.last || ''}</p></div><div class="side-btns">${undoBtn()}</div>`;
  if (s.pending) return pendingDock(mv);
  const recall = mv.filter(m => m.t === 'recall'), places = mv.filter(m => m.t === 'place'), dead = P.loc.map((l, k) => l === E.CRYPT ? k + 2 : 0).filter(Boolean);
  if (ui.recall) {
    const pay = ui.recall, n = Math.floor(P.gold / C.ransom);
    return `<div class="say"><h2>Who comes back from the Crypt?</h2><p>Each ransom costs ${C.ransom} gold. Anyone you leave stays dead until the next Tide.</p><div class="opts">${dead.map(w => `<button class="opt" data-a="ransom" data-w="${w}" aria-pressed="${pay.includes(w)}" ${!pay.includes(w) && pay.length >= n ? 'disabled style="opacity:.5"' : ''}>${pay.includes(w) ? I('gold') : I('skull')} ${A.RANK[w]} (${w}): ${pay.includes(w) ? `pay ${C.ransom} gold` : 'leave'}</button>`).join('')}</div></div><div class="side-btns"><button class="btn" data-a="dorecall">Recall</button><button class="btn alt" data-a="cancel">Go back</button></div>`;
  }
  if (ui.kill) {
    const h = s.halls[ui.kill.h], v = E.weakest(h), free = places.some(m => m.h === ui.kill.h && m.w === ui.sel && !m.kill);
    return `<div class="say"><h2>Kill ${house(v.p).name}'s ${A.RANK[v.w]} (${v.w})?</h2><p>It costs ${s.C.killCost} blades and earns ${C.killGlory} glory. The body goes to the Crypt, and your ${A.RANK[ui.sel]} walks into ${title(h)}.</p></div><div class="side-btns"><button class="btn red" data-a="dokill">Kill, then enter</button>${free ? '<button class="btn" data-a="enter">Just enter</button>' : ''}<button class="btn alt" data-a="cancel">Go back</button></div>`;
  }
  const ends = s.clock + 1 >= E.clockLen(s);
  let head = `House ${house(p).name}, it's your turn`, text = 'Pick a courtier to send into a hall, or recall everyone you have out.';
  if (ui.sel) { const any = places.some(m => m.w === ui.sel); head = `Send your ${A.RANK[ui.sel]} (${ui.sel})`; text = any ? 'Tap a lit hall. Red halls need a killing first.' : 'No hall will take this courtier. Pick a weaker one, or recall.'; }
  else if (!places.length) text = 'You cannot place anyone, so you must recall.';
  else if (G.since && G.since.length) text = G.since.slice(1 - s.np).join('<br>');
  return `<div class="say"><h2>${head}</h2><p>${text}</p></div>
  <div class="hand">${[5, 4, 3, 2].map(w => { const l = P.loc[w - 2], here = l === E.HAND; return `<button class="tok ${ui.sel === w ? 'sel' : ''}" id="tok${w}" data-a="tok" data-w="${w}" ${here ? '' : 'disabled'} aria-pressed="${ui.sel === w}">${pc(p, w)}${here ? A.RANK[w] : l === E.CRYPT ? 'In the Crypt' : 'Sent out'}</button>`; }).join('')}</div>
  <div class="side-btns"><button class="btn ${ends ? 'red' : ''}" id="recall" data-a="recall" ${recall.length ? '' : 'disabled title="You have nobody out to recall"'}>${ends ? 'Recall and bring the Tide' : 'Recall everyone'}</button>${undoBtn()}</div>`;
}
function pendingDock(mv) {
  const s = G.s, q = s.pending, h = s.halls[q.h], d = E.def(h), P = s.P[s.turn];
  const done = `<div class="side-btns"><button class="btn" id="done" data-a="done">${q.build ? 'Build nothing' : 'Finish turn'}</button>${undoBtn()}</div>`;
  if (q.build) {
    return `<div class="say"><h2>${ui.card ? `Where will ${E.CARD[ui.card].name} stand?` : 'Choose a hall to build'}</h2><p>You have ${P.gold} gold and ${q.w - 1} off the price. ${ui.card ? longText(E.CARD[ui.card]) + ' Tap a lit plot. Red means tearing down a rival, which also costs 2 blades.' : mv.length > 1 ? 'Pick one from the halls for sale. High ground costs more but drowns later.' : 'You cannot afford any of them.'}</p>
      <div class="opts">${s.market.map(c => { const can = mv.some(m => m.card === c); return `<button class="opt ${can ? '' : 'off'}" data-a="card" data-c="${c}" ${can ? '' : 'disabled'} ${ui.card === c ? 'style="box-shadow:0 0 0 3px #7fe9ff"' : ''}>${E.CARD[c].name} <span>${Math.max(0, E.CARD[c].cost - q.w + 1)} ${I('gold', 'gold')}</span></button>`; }).join('')}</div></div>${done}`;
  }
  return `<div class="say"><h2>${d.name}<span class="left" role="img" aria-label="${q.pts} strength left">${d.id === 'serpent' ? '' : Array.from({ length: q.w }, (_, i) => `<i class="${i < q.pts ? '' : 'gone'}"></i>`).join('')}</span></h2>
    <div class="opts">${d.opts.map((o, i) => {
      const can = mv.filter(m => m.t === 'opt' && m.i === i), left = o.max - q.used[i];
      const lab = `<span class="pips">${'<i></i>'.repeat(o.pts)}</span>${E.optText(o)}${o.max > 1 ? ` <span style="opacity:.7">(${left} left)</span>` : ''}`;
      if (!can.length) return `<div class="opt off">${lab}</div>`;
      if (can[0].x === undefined) return `<button class="opt" data-a="opt" data-i="${i}">${lab}</button>`;
      return `<div class="opt">${lab} ${can.map(m => `<button data-a="opt" data-i="${i}" data-x="${m.x}" ${/steal|slander/.test(o.eff) ? `style="${style(m.x)}"` : ''}>${target(o, m.x)}</button>`).join('')}</div>`;
    }).join('')}</div></div>${done}`;
}
function target(o, x) {
  const s = G.s;
  if (o.eff === 'offer') return `${x} ${I('gold', 'gold')}`;
  if (o.eff === 'raise') return `${A.RANK[x]} (${x})`;
  if (o.eff === 'execute') { const v = E.weakest(s.halls[x]); return `${house(v.p).name}'s ${A.RANK[v.w]} in ${title(s.halls[x])}`; }
  const k = { stealGold: ['gold', 'gold'], stealGlory: ['glory', 'glory'], slander: ['inf', 'inf'] }[o.eff];
  return `${house(x).name} ${s.P[x][k[1]]} ${I(k[0], KIND[k[0]])}`;
}

/* ---------- telling the story of a turn ---------- */
function describe(p, evs) {
  const out = [], got = {}, stop = evs.findIndex(e => e.t === 'tide' || e.t === 'settle'), L = stop < 0 ? evs : evs.slice(0, stop);
  L.forEach((e, i) => {
    if (e.t === 'place') out.push(`sends the ${A.RANK[e.w]} (${e.w}) to ${title(G.s.halls[e.h].card ? G.s.halls[e.h] : { card: 'x' }) || ''}`);
    if (e.t === 'kill') out.push(`kills ${nm(e.victim)}'s ${A.RANK[e.w]} (${e.w})`);
    if (e.t === 'build') out.push(`builds ${E.CARD[e.card].name}`);
    if (e.t === 'raze') out.push(`tears down ${e.owner === e.p ? 'its own' : nm(e.owner) + "'s"} ${E.CARD[e.card].name}`);
    if (e.t === 'recall') out.push(`recalls everyone${e.pay.length ? `, paying ransom for ${e.pay.map(w => A.RANK[w]).join(' and ')}` : ''}`);
    if (e.t === 'claim') out.push(`claims ${E.EDICT[e.e].name}`);
    if (e.t === 'raise') out.push(`takes back the ${A.RANK[e.w]}`);
    if (e.t === 'clock' && e.p !== undefined) out.push('pushes the water clock');
    if (e.t === 'gain') {
      if (e.why === 'tithe') out.push(`${nm(e.p)} collects ${e.n} ${plural(e.n, e.kind)} in tithe`);
      else if (e.why === 'robbed' || e.why === 'slander') out.push(`makes ${nm(e.p)} lose ${-e.n} ${plural(-e.n, e.kind)}`);
      else if (e.p === p && e.why !== 'kill') got[e.kind] = (got[e.kind] || 0) + e.n;
    }
  });
  const g = Object.entries(got).filter(([, n]) => n).map(([k, n]) => `${n > 0 ? '+' : '−'}${Math.abs(n)} ${plural(Math.abs(n), k)}`);
  return `${nm(p)}${out.length ? ' ' + out.join(', ') : ''}${g.length ? `${out.length ? ', ' : ' '}${g.join(', ')}` : ''}.`;
}
/* A hall can be replaced or drowned by the time we speak of it, so names are read before the move. */
function step(p, seq) {
  const s = G.s, evs = s.ev = [];
  const src = {}; for (const m of seq) if (m.t === 'place') src[m.w] = ($(human(p) ? `#tok${m.w}` : `#pl${p}`) || $('.dock')).getBoundingClientRect();
  const names = s.halls.map(h => h.card);
  seq.forEach(m => E.apply(s, m)); s.ev = null;
  const live = s.halls; G.s = { ...s, halls: live.map((h, i) => ({ ...h, card: names[i] })) };
  const line = describe(p, evs); G.s = s;
  evs.forEach(e => { if (e.t === 'gain' && e.kind === 'glory') { const k = e.why.startsWith('throne') ? 'throne' : e.why === 'pay' ? 'hall' : e.why; G.tally[e.p][k] = (G.tally[e.p][k] || 0) + e.n; } });
  if (human(p)) G.since = []; else (G.since = G.since || []).push(line);
  G.last = line; G.log.push(`<p>${line}</p>`); $('#live').textContent = line.replace(/<[^>]+>/g, '');
  if (evs.some(e => e.t === 'tide')) G.log.push(`<p class="big">The ${ORD[evs.find(e => e.t === 'tide').n]} Tide</p>`);
  if (G.tideEv) G.tideEv = G.tideEv.concat(evs); else if (evs.some(e => e.t === 'tide')) G.tideEv = evs.slice(evs.findIndex(e => e.t === 'tide'));
  ui = {}; draw(); show(evs, src);
  return evs;
}
function show(evs, src) {
  if (calm) return;
  for (const e of evs) if (e.t === 'place') {
    const el = $(`[data-pc="${e.p}-${e.w}"] svg`); if (!el || !src[e.w]) continue;
    const b = el.getBoundingClientRect(), a = src[e.w];
    el.getAnimations().forEach(x => x.cancel());
    const c = el.cloneNode(true); Object.assign(c.style, { position: 'absolute', left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    floats.append(c); el.style.visibility = 'hidden';
    c.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(1.500)` }, { transform: 'scale(1.350)', offset: .8 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)' }).finished.finally(() => { c.remove(); el.style.visibility = ''; });
  }
  const n = {}, cut = evs.findIndex(e => e.t === 'tide' || e.t === 'settle');
  evs.slice(0, cut < 0 ? undefined : cut).forEach(e => {
    if (e.t !== 'gain') return;
    const r = $(`#pl${e.p}`).getBoundingClientRect(), k = n[e.p] = (n[e.p] || 0) + 1, f = document.createElement('span');
    f.innerHTML = `${dot(e.p)}${e.n > 0 ? '+' : '−'}${Math.abs(e.n)} ${I(e.kind)}`; if (e.n < 0) f.style.background = '#a3171f';
    f.style.left = r.left + 14 + ((k - 1) % 3) * 104 + 'px'; f.style.top = Math.max(40, r.top + 10) + 'px';
    floats.append(f);
    f.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none', offset: .15 }, { opacity: 1, transform: 'translateY(-8px)', offset: .75 }, { opacity: 0, transform: 'translateY(-26px)' }], { duration: 1500, delay: (k - 1) * 90, fill: 'backwards' }).finished.finally(() => f.remove());
  });
}

/* ---------- turns ---------- */
async function loop() {
  const me = ++run;
  while (G && !G.s.over && !human(G.s.turn)) {
    await wait(PACE[pref.pace]); if (me !== run) return;
    const p = G.s.turn, seq = BeitAI.choose(G.s, G.seats[p].kind, Math.random, { sims: 14, width: 7 });
    canUndo = false;
    const evs = step(p, seq); save();
    if (!(await after(evs, me))) return;
  }
}
async function after(evs, me) {
  if (!G.tideEv || G.s.claim) return true;                       // no Tide, or houses are still claiming edicts
  busy = true; draw();
  await wait(calm ? 0 : 900); if (me !== run) return false;
  busy = false; draw();
  if (G.s.over) { G.tideEv = null; finale(evs); return false; }
  const all = G.tideEv; G.tideEv = null; save();
  await tideBox(all);
  return me === run;
}
async function act(m) {
  const s = G.s, p = s.turn;
  if (!s.pending) { snap = copy({ s, seats: G.seats, tally: G.tally, log: G.log, tideEv: G.tideEv, last: G.last, since: G.since }); }
  canUndo = true;
  const evs = step(p, [m]);
  if (snap.s.deck.length !== G.s.deck.length || snap.s.edeck.length !== G.s.edeck.length) { canUndo = false; draw(); }   // something new was revealed
  if (G.s.pending) return;
  save();
  const me = ++run;
  if (await after(evs, me)) loop();
}
function undo() { if (!snap || !canUndo) return; run++; busy = false; G = copy(snap); ui = {}; canUndo = false; snap = null; save(); draw(); }

/* ---------- windows ---------- */
function box(head, body, w, must) {
  return new Promise(res => {
    modal.innerHTML = `<div class="veil"><section class="box" role="dialog" aria-modal="true" aria-label="${head}" style="--w:${w}px"><header><h2>${head}</h2><button class="btn" id="shut" data-a="shut">${must || 'Close'}</button></header><div class="in">${body}</div></section></div>`;
    closeModal = () => { modal.innerHTML = ''; closeModal = null; res(); };
    $('#shut').focus({ preventScroll: true });
  });
}
const who = p => `<span class="who">${dot(p)}${house(p).name}</span>`;
function tideRows(evs) {
  const at = evs.slice(evs.findIndex(e => e.t === 'tide')), sum = (p, f) => at.filter(e => e.t === 'gain' && e.p === p && f(e.why)).reduce((a, e) => a + e.n, 0), sg = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
  return `<table><tr><th>House</th><th class="n">Throne</th><th class="n">Halls</th><th class="n">Blame</th><th class="n">Glory</th></tr>${G.s.P.map((P, p) => `<tr><td>${who(p)}</td><td class="n">${sg(sum(p, w => w.startsWith('throne')))}</td><td class="n">${sg(sum(p, w => w === 'standing'))}</td><td class="n">${sg(sum(p, w => w === 'scapegoat'))}</td><td class="n">${P.glory} ${I('glory')}</td></tr>`).join('')}</table>`;
}
const wave = '<svg class="wave" viewBox="0 0 600 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 14c50-18 90 10 150 0s90-14 150 0 100 10 150 0 100-12 150 0v20H0z" fill="#1593a0" stroke="#d7fff2" stroke-width="4"/></svg>';
function tideBox(evs) {
  const c1 = evs.find(e => e.t === 'claim'), win = c1 || evs.find(e => e.t === 'gain' && e.why === 'throne0'), t = evs.find(e => e.t === 'tide').n, lost = evs.filter(e => e.t === 'drown' && e.card), dead = G.s.P.flatMap((P, p) => P.loc.map((l, k) => l === E.CRYPT ? `${nm(p)}'s ${A.RANK[k + 2]}` : '').filter(Boolean));
  
  return box(`The ${ORD[t]} Tide`, `${wave}<p>${win ? `${nm(win.p)} had the most influence, won the throne and starts again from 0 influence.` : 'Nobody held any influence at court.'} ${evs.filter(e => e.t === 'claim').map(e => { const g = evs[evs.indexOf(e) + 1]; return `${nm(e.p)} claimed ${E.EDICT[e.e].name} for ${g && g.t === 'gain' && g.why.startsWith('throne') ? g.n : 0}.`; }).join(' ')} The earlier dead walk out of the Crypt.</p>${tideRows(evs)}
    <h3>The ${TERRACE[t].toLowerCase()} is under water</h3><p>${lost.length ? `Lost: ${lost.map(e => `${E.CARD[e.card].name} (${nm(e.owner)})`).join(', ')}.` : 'Nothing had been built there.'} ${dead.length ? `Drowned and now in the Crypt: ${dead.join(', ')}.` : 'Nobody was caught inside.'}</p>
    <p>The next Tide comes after ${E.clockLen(G.s)} recalls.</p>`, 620, 'Carry on');
}
function finale(evs) {
  const s = G.s, r = E.standings(s), rows = [['throne', useEdicts() ? 'Edicts' : 'Throne prizes'], ['hall', 'Hall actions'], ['steal', 'Stolen glory'], ['standing', 'Standing halls'], ['tithe', 'Tithes'], ['kill', 'Killings'], ['hoard', 'Hoard'], ['scapegoat', 'Scapegoat'], ['robbed', 'Glory stolen from you']];
  store.set(KEY, null);
  box('The palace is gone', `<div class="big1">${pc(r[0], 5)}<div><h2>House ${house(r[0]).name} wins</h2><p>${s.P[r[0]].glory} glory. ${s.P[r[0]].glory === s.P[r[1]].glory ? 'The tie went to the house with more influence.' : `House ${house(r[1]).name} finished ${s.P[r[0]].glory - s.P[r[1]].glory} behind.`} Theirs is the name the survivors will carry over the water.</p></div></div>
    <table><tr><th>Glory from</th>${r.map(p => `<th class="n">${who(p)}</th>`).join('')}</tr>${rows.filter(([k]) => r.some(p => G.tally[p][k])).map(([k, n]) => `<tr><td>${n}</td>${r.map(p => `<td class="n">${String(G.tally[p][k] || 0).replace('-', '−')}</td>`).join('')}</tr>`).join('')}<tr><td><b>Total</b></td>${r.map(p => `<td class="n" style="font-size:22px">${s.P[p].glory}</td>`).join('')}</tr></table>
    <p class="go"><button class="btn" data-a="again">Play again</button><button class="btn alt" data-a="menu">Main menu</button></p>`, 720, 'See the board');
}
function inspect(i) {
  const h = G.s.halls[i];
  if (h.card === null) return box(h.drowned ? 'Drowned' : 'Empty plot', `<p>${h.drowned ? 'Nothing can be built here again.' : `A free plot on the ${TERRACE[h.terrace].toLowerCase()}. Building here costs ${C.terraceCost[h.terrace] || 'no'} extra gold. ${h.terrace < 2 ? `It drowns at the ${ORD[h.terrace]} Tide.` : 'It stands until the end.'} To build, send a courtier to the Masons' Court.`}</p>`, 480);
  return box(title(h), `<div class="insp">${A.pic(h.card)}<div><p>${longText(E.def(h))}</p>${h.base ? '<p>Part of the Inner Court. It never drowns and nobody owns it.</p>' : `<p>Owned by ${nm(h.owner)}, who scores ${E.CARD[h.card].glory} glory for it at every Tide and gains ${E.CARD[h.card].tithe[1]} ${KIND[E.CARD[h.card].tithe[0]]} when a rival enters. ${h.terrace < 2 ? `It drowns at the ${ORD[h.terrace]} Tide.` : 'It stands until the end.'}</p>`}<p><b>${slotSay(h)}</b></p></div></div>`, 600);
}
const demoSlots = (list, seats) => `<div class="slots">${[5, 4, 3, 2].map(w => { const o = list.find(x => x[1] === w), low = Math.min(...list.map(x => x[1])); return o ? `<span class="shut" style="background:${A.HOUSES[o[0]].d}">${A.courtier(o[0], w)}</span>` : `<span class="${w >= low ? 'shut' : ''}">${w}</span>`; }).join('')}</div>`;
function rules() {
  const c = C.clock, pz = C.prizes;
  box('How to play', `
  <h3>What you want</h3><p>Have the most glory ${I('glory')} when the third Tide takes the palace. A game runs about 25 turns each.</p>
  <h3>Your turn</h3><p>Do one of two things.</p><p><b>Send a courtier.</b> Put one courtier from your hand into a hall and use that hall straight away. Stronger courtiers do more.</p><p><b>Recall.</b> Take back everyone you have in the halls and move the water clock 1 space. That is your whole turn. You may recall as soon as one courtier has left your hand. If you cannot place anyone, you must.</p>
  <h3>The lock</h3><p>A courtier must be weaker than everyone already in the hall, your own people included.</p>
  <div class="demo"><figure>${demoSlots([[2, 5]])}<figcaption>An Heir is in. Strength 4, 3 and 2 can still follow.</figcaption></figure><figure>${demoSlots([[2, 5], [1, 3]])}<figcaption>A Priest follows. Only a 2 can enter now.</figcaption></figure><figure>${demoSlots([[3, 2]])}<figcaption>A Shadow went first. The hall is locked for everyone.</figcaption></figure></div>
  <h3>Spending strength</h3><p>Some halls show red dots. Each dot costs 1 strength, and ×2 means you can buy that line twice. An Heir in the Pit of Knives can take a blade twice (2 + 2) and steal a gold (1). You may always enter a hall just to block it.</p>
  <h3>What things are for</h3><div class="key">${I('gold')}<span><b>Gold</b> builds halls and pays ransoms.</span>${I('blade')}<span><b>Blades</b> kill courtiers and tear down halls.</span>${I('inf')}<span><b>Influence</b> decides who wins the throne at each Tide.</span>${I('glory')}<span><b>Glory</b> wins the game.</span></div>
  <h3>Murder</h3><p>As you send a courtier, you may pay ${C.killCost} blades to kill the weakest rival in that hall first. You gain ${C.killGlory} glory. You still have to be weaker than whoever is left. The victim goes to the Crypt ${I('skull')}. When its owner recalls, it only comes back for a ransom of ${C.ransom} gold. Otherwise it waits for the next Tide.</p>
  <h3>Building halls</h3><p>The Masons' Court lets you buy one of the three halls for sale and put it on a plot. Your courtier takes strength minus 1 off the price. Middle plots cost ${C.terraceCost[1]} more gold and high plots ${C.terraceCost[2]} more.</p><p>Everyone can use your hall. You gain its tithe when a rival enters, and its glory at every Tide it is still standing.</p><p>There are only ${[2, 3, 4].map(n => C.plots[n].reduce((a, b) => a + b)).join(', ').replace(/, (\d)$/, ' or $1')} plots with 2, 3 or 4 players. You can build on top of any hall. Tearing down a rival's costs ${C.razeCost} blades too, and anyone inside goes to the Crypt.</p>
  <h3>The Tide</h3><p>When the water clock fills, the turn ends and the sea rises. In order:</p>
  <p><b>1. The throne.</b> Houses are ranked by influence. On a tie, whoever's influence changed most recently is ahead. Houses that have not moved yet rank in turn order. Last place loses ${C.scapegoat} glory as the scapegoat. What the others win depends on the scoring you chose:</p><p><b>Edicts.</b> Three edicts lie face up (four with 4 players). In throne order, each house with any influence claims a different one and scores it straight away. The first two houses claim, or three with 4 players. Claimed edicts are gone, and new ones are turned up after the Tide. The coloured numbers on each edict show what it is worth to every house right now.</p><div class="key" style="grid-template-columns:auto 1fr">${E.EDICTS.map(e => `<b>${e.name}</b><span>${e.text}</span>`).join('')}</div><p><b>Fixed prizes.</b> Houses gain the glory below. Last place gets no prize.</p>
  <table><tr><th>Glory prizes</th><th class="n">First Tide</th><th class="n">Second</th><th class="n">Third</th></tr>${[2, 3, 4].map(n => `<tr><td>${n} players (1st${n > 2 ? ', 2nd' : ''}${n > 3 ? ', 3rd' : ''})</td>${pz[n].map(x => `<td class="n">${x.join(', ')}</td>`).join('')}</tr>`).join('')}</table>
  <p><b>2. Halls score.</b> Owners gain glory for every hall still standing.</p><p><b>3. The winner is spent.</b> First place drops to 0 influence. Everyone else keeps theirs.</p><p><b>4. The Crypt opens.</b> The dead return to their owners' hands.</p><p><b>5. The sea takes a terrace.</b> The low terrace goes first, then the middle. Its halls and plots are gone, and anyone inside goes to the Crypt. Everyone else stays where they are.</p>
  <p>The clock runs for ${[2, 3, 4].map(n => `${c[n].join(', then ')} recalls with ${n} players`).join('; ')}.</p>
  <h3>The end</h3><p>At the third Tide, do steps 1 and 2 only. Then every ${C.leftoverPerGlory} gold and blades you have left, in any mix, are worth 1 glory. Ties go to the house with more influence.</p>
  <h3>Setting up</h3><p>Everyone starts with ${C.startBlades} blade. In turn order you start with ${C.startGold[4].join(', ')} gold.</p>
  <h3>Every hall in the supply</h3><div class="lib">${E.CARDS.map(k => `<div class="card">${A.pic(k.id)}<div><h3 style="color:var(--ink);margin:0">${k.name}</h3><div class="acts">${acts(k)}</div><div class="foot"><span>Cost ${k.cost} ${I('gold')}</span><span>${I('glory')} ${k.glory} each Tide</span><span>Tithe ${k.tithe[1]} ${I(k.tithe[0])}</span></div></div></div>`).join('')}</div>`, 880);
}

/* ---------- taps and keys ---------- */
function tapHall(i) {
  const mv = legal(), s = G.s;
  if (s.pending) {
    if (s.pending.build && ui.card) { const m = mv.find(x => x.t === 'build' && x.card === ui.card && x.plot === i); if (m) return act(m); }
    return inspect(i);
  }
  if (ui.sel) {
    const ms = mv.filter(m => m.t === 'place' && m.w === ui.sel && m.h === i);
    if (ms.some(m => m.kill)) { ui.kill = { h: i }; ui.recall = null; return draw(); }
    if (ms.length) return act(ms[0]);
  }
  inspect(i);
}
const DO = {
  np(d) { pref.np = +d.n; store.set(PREF, pref); menu(); },
  scoring(d) { pref.scoring = d.k; store.set(PREF, pref); menu(); },
  claim(d) { act({ t: 'claim', e: d.e }); },
  start, again: start, menu() { if (closeModal) closeModal(); menu(); }, rules,
  resume() { const g = store.get(KEY); if (g) { G = g; go(); } },
  shut() { if (closeModal) closeModal(); },
  finale() { finale(); },
  undo,
  tok(d) { const w = +d.w; ui = { sel: ui.sel === w ? null : w }; draw(); },
  hall(d) { tapHall(+d.h); },
  card(d) {
    const s = G.s;
    if (s.pending && s.pending.build && human(s.turn) && E.moves(s).some(m => m.card === d.c)) { ui.card = ui.card === d.c ? null : d.c; return draw(); }
    const c = E.CARD[d.c]; box(c.name, `<div class="insp">${A.pic(d.c)}<div><p>${longText(c)}</p><p>Costs ${c.cost} gold. Its owner scores ${c.glory} glory at every Tide it stands and gains ${c.tithe[1]} ${KIND[c.tithe[0]]} whenever a rival enters.</p></div></div>`, 600);
  },
  opt(d) { act(d.x === undefined ? { t: 'opt', i: +d.i } : { t: 'opt', i: +d.i, x: +d.x }); },
  done() { act({ t: 'done' }); },
  dokill() { act({ t: 'place', w: ui.sel, h: ui.kill.h, kill: true }); },
  enter() { act({ t: 'place', w: ui.sel, h: ui.kill.h }); },
  cancel() { ui = {}; draw(); },
  recall() {
    const P = G.s.P[G.s.turn], dead = P.loc.map((l, k) => l === E.CRYPT ? k + 2 : 0).filter(Boolean).sort((a, b) => b - a);
    if (dead.length && P.gold >= C.ransom) { ui = { recall: dead.slice(0, Math.floor(P.gold / C.ransom)) }; return draw(); }
    act({ t: 'recall', pay: [] });
  },
  ransom(d) { const w = +d.w, r = ui.recall; ui.recall = r.includes(w) ? r.filter(x => x !== w) : r.concat(w); draw(); },
  dorecall() { act({ t: 'recall', pay: ui.recall.slice().sort() }); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) return DO[b.dataset.a](b.dataset);
  if (e.target.classList.contains('veil') && closeModal && $('#shut').textContent === 'Close') closeModal();
});
document.addEventListener('change', e => {
  if (e.target.id === 'pace') pref.pace = e.target.value;
  else if (e.target.dataset.seat) { pref.seats = pref.seats.slice(); pref.seats[e.target.dataset.seat] = e.target.value; }
  store.set(PREF, pref);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (closeModal) { if ($('#shut').textContent === 'Close') closeModal(); } else if (G && (ui.sel || ui.card || ui.recall)) { ui = {}; draw(); } return; }
  if (!G || closeModal || e.ctrlKey || e.metaKey || e.altKey || /SELECT|INPUT/.test(e.target.tagName) || !human(G.s.turn)) return;
  if ('2345'.includes(e.key)) { const b = $(`#tok${e.key}`); if (b && !b.disabled) b.click(); }
  if (e.key === 'r') { const b = $('#recall'); if (b && !b.disabled) b.click(); }
  if (e.key === 'u') undo();
});

/* ---------- opening ---------- */
const hot = self.claude && self.claude.hot;
const boot = d => { if (d && d.g) { G = d.g; go(); } else menu(); };
if (hot && hot.snapshot) hot.snapshot(() => ({ g: G && !G.s.over ? (G.s.pending ? snap : copy(G)) : null }));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
