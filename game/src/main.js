// Emberfall Deck — an original roguelike deckbuilder.
//
// You are the last ember-keeper climbing a burning tower. Each run crosses
// a branching map of rooms — battles, elites, campfires, a merchant and a
// boss at the top. Combat is card-driven: a deck, a hand of five, three
// energy a turn, and enemies whose intents are shown above their heads so
// every decision is informed. Win a fight and draft one of three cards
// into your deck; rest to heal or temper a card; spend gold at the
// merchant. Die, and the tower keeps your ashes. Beat the Ashen Warden
// and the ember survives the night.
//
// Controls: click a card to play it (attack cards then click a target, or
// press 1–9 to pick a card and 1–3 to pick its target), E or the End Turn
// button to end the turn, click map nodes to travel, M mute, R new run
// after a run ends. No libraries, no network, canvas only; all sound is
// synthesised with WebAudio.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seedParam = Number(params.get('seed') || 0);

// ---------- seeded random ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(seedParam || Date.now() % 100000);
const ri = (n) => Math.floor(rng() * n);
const pick = (arr) => arr[ri(arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = ri(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- audio ----------
let audio = null, muted = false;
function ensureAudio() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (audio && audio.state === 'suspended') audio.resume();
}
function tone(freq, dur, type = 'sine', gain = 0.07, slide = 0) {
  if (!audio || muted) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator(), g = audio.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(audio.destination);
  osc.start(t); osc.stop(t + dur);
}
const sfx = {
  draw: () => tone(520, 0.06, 'triangle', 0.03, 160),
  hit: () => tone(160, 0.14, 'sawtooth', 0.07, -70),
  block: () => tone(300, 0.12, 'square', 0.04, -60),
  hurt: () => tone(220, 0.25, 'sawtooth', 0.07, -110),
  pick: () => { tone(784, 0.14, 'sine', 0.07); setTimeout(() => tone(1175, 0.2, 'sine', 0.07), 80); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.38, 'triangle', 0.09), i * 135)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.42, 'triangle', 0.09), i * 170)),
  coin: () => { tone(1318, 0.1, 'sine', 0.06); setTimeout(() => tone(1760, 0.16, 'sine', 0.06), 70); },
};

// ---------- cards ----------
const CARDS = {
  strike:   { name: 'Ember Strike', cost: 1, kind: 'attack', icon: '🗡️', color: '#b8452e', text: 'Deal 6 damage.', dmg: 6 },
  guard:    { name: 'Ashen Guard', cost: 1, kind: 'skill', icon: '🛡️', color: '#3e6b8a', text: 'Gain 5 Block.', block: 5 },
  heavy:    { name: 'Cinder Maul', cost: 2, kind: 'attack', icon: '🔨', color: '#b8452e', text: 'Deal 14 damage.', dmg: 14 },
  twin:     { name: 'Twin Sparks', cost: 1, kind: 'attack', icon: '✨', color: '#c46a2e', text: 'Deal 4 damage twice.', dmg: 4, hits: 2 },
  sweep:    { name: 'Flame Sweep', cost: 1, kind: 'attack', icon: '🔥', color: '#b8452e', text: 'Deal 5 damage to ALL enemies.', dmg: 5, all: true },
  venom:    { name: 'Smoulder', cost: 1, kind: 'skill', icon: '☠️', color: '#5d7a3a', text: 'Apply 4 Poison.', poison: 4 },
  hex:      { name: 'Dimming Hex', cost: 1, kind: 'skill', icon: '🌑', color: '#5a4a8a', text: 'Apply 2 Weak and 2 Vulnerable.', weak: 2, vuln: 2 },
  stoke:    { name: 'Stoke the Fire', cost: 1, kind: 'power', icon: '💪', color: '#8a5a2e', text: 'Gain 2 Strength.', strength: 2 },
  draw2:    { name: 'Kindling Thoughts', cost: 0, kind: 'skill', icon: '🍃', color: '#3a7a6b', text: 'Draw 2 cards.', draw: 2 },
  energy:   { name: 'Second Wind', cost: 0, kind: 'skill', icon: '🌬️', color: '#3a7a6b', text: 'Gain 1 Energy. Exhaust.', energy: 1, exhaust: true },
  wall:     { name: 'Obsidian Wall', cost: 2, kind: 'skill', icon: '🧱', color: '#3e6b8a', text: 'Gain 12 Block.', block: 12 },
  leech:    { name: 'Ember Leech', cost: 1, kind: 'attack', icon: '🦇', color: '#8a2e4e', text: 'Deal 7 damage. Heal 3.', dmg: 7, heal: 3 },
  execute:  { name: 'Final Spark', cost: 2, kind: 'attack', icon: '⚡', color: '#c46a2e', text: 'Deal 10 damage. +10 if the target is below half health.', dmg: 10, execute: 10 },
  plate:    { name: 'Ironbark Plate', cost: 1, kind: 'power', icon: '🌲', color: '#3e6b8a', text: 'Gain 3 Block at the start of each turn.', plating: 3 },
  fury:     { name: 'Wildfire', cost: 3, kind: 'attack', icon: '☄️', color: '#b8452e', text: 'Deal 9 damage to ALL enemies twice.', dmg: 9, hits: 2, all: true },
  mend:     { name: 'Warmth', cost: 1, kind: 'skill', icon: '🕯️', color: '#8a7a3a', text: 'Heal 6. Exhaust.', heal: 6, exhaust: true },
};
const POOL = ['heavy', 'twin', 'sweep', 'venom', 'hex', 'stoke', 'draw2', 'energy', 'wall', 'leech', 'execute', 'plate', 'fury', 'mend'];
const makeCard = (id) => ({ id, up: false });
function cardText(card) {
  const c = CARDS[card.id];
  if (!card.up) return c.text;
  return c.text.replace(/\d+/g, (m) => String(Math.ceil(Number(m) * 1.5)));
}
const upVal = (card, v) => (card.up ? Math.ceil(v * 1.5) : v);

// ---------- enemies ----------
const FOES = {
  imp:    { name: 'Cinder Imp', icon: '👺', hp: [24, 30], moves: [['attack', 6], ['attack', 7], ['buff', 2]] },
  hound:  { name: 'Ash Hound', icon: '🐺', hp: [30, 38], moves: [['attack', 8], ['attack', 5], ['attack', 10]] },
  cultist:{ name: 'Pale Cultist', icon: '🧙', hp: [26, 34], moves: [['buff', 3], ['attack', 6], ['attack', 9]] },
  golem:  { name: 'Obsidian Golem', icon: '🗿', hp: [52, 62], moves: [['attack', 11], ['block', 10], ['attack', 14]] },
  witch:  { name: 'Smoke Witch', icon: '🧹', hp: [40, 48], moves: [['debuff', 2], ['attack', 9], ['attack', 12]] },
  elite1: { name: 'Pyre Knight', icon: '♞', hp: [78, 86], moves: [['attack', 13], ['block', 12], ['attack', 16], ['buff', 2]] },
  elite2: { name: 'Magma Serpent', icon: '🐍', hp: [72, 82], moves: [['attack', 10], ['attack', 10], ['debuff', 2], ['attack', 18]] },
  boss:   { name: 'The Ashen Warden', icon: '👑', hp: [128, 128], moves: [['attack', 15], ['buff', 3], ['attack', 12], ['block', 16], ['attack', 21]] },
};
function makeEnemy(id, scale = 1) {
  const f = FOES[id];
  const hp = Math.round((f.hp[0] + ri(f.hp[1] - f.hp[0] + 1)) * scale);
  return {
    id, name: f.name, icon: f.icon, hp, maxHp: hp, block: 0,
    strength: 0, weak: 0, vuln: 0, poison: 0,
    moves: f.moves, moveIdx: ri(f.moves.length), intent: null,
    shake: 0, flash: 0,
  };
}
function rollIntent(e) {
  e.intent = e.moves[e.moveIdx % e.moves.length];
  e.moveIdx++;
}

// ---------- run state ----------
const state = {
  screen: 'title', // title | map | combat | reward | rest | shop | win | lose
  hp: 72, maxHp: 72, gold: 60, deck: [], relics: [],
  map: [], current: null, floor: 0,
  combat: null, reward: null, shop: null,
  message: '', messageUntil: 0, particles: [], floaters: [],
  kills: 0, turns: 0, cardsPlayed: 0,
};

function say(text, seconds = 3) {
  state.message = text;
  state.messageUntil = performance.now() / 1000 + seconds;
  statusEl.textContent = text;
}

function buildMap() {
  // 8 rows of branching rooms, then the boss. Row 0 is the entrance fight.
  const rows = [];
  const kindsByRow = [
    ['fight'], ['fight', 'fight'], ['fight', 'rest', 'fight'],
    ['elite', 'fight', 'shop'], ['fight', 'fight', 'rest'],
    ['shop', 'elite', 'fight'], ['rest', 'fight'], ['elite', 'rest'],
  ];
  kindsByRow.forEach((kinds, r) => {
    rows.push(kinds.map((kind, i) => ({
      row: r, col: i, kind, id: r + '-' + i, done: false,
      x: 0, y: 0, next: [],
    })));
  });
  rows.push([{ row: 8, col: 0, kind: 'boss', id: '8-0', done: false, x: 0, y: 0, next: [] }]);
  for (let r = 0; r < rows.length - 1; r++) {
    for (const node of rows[r]) {
      const targets = rows[r + 1].filter((n) => Math.abs(n.col - node.col) <= 1 || rows[r + 1].length === 1);
      node.next = targets.map((n) => n.id);
    }
    // make sure every node above is reachable from below
    for (const above of rows[r + 1]) {
      if (!rows[r].some((n) => n.next.includes(above.id))) {
        const nearest = rows[r].reduce((a, b) => (Math.abs(b.col - above.col) < Math.abs(a.col - above.col) ? b : a));
        nearest.next.push(above.id);
      }
    }
  }
  // layout: bottom row near the bottom of the screen, boss at the top
  rows.forEach((rowNodes, r) => {
    rowNodes.forEach((node, i) => {
      node.x = W / 2 + (i - (rowNodes.length - 1) / 2) * 230 + (r % 2 ? 26 : -26);
      node.y = 634 - r * 58;
    });
  });
  return rows;
}

function newRun() {
  if (!seedParam) rng = mulberry32(Date.now() % 100000);
  state.hp = state.maxHp = 72;
  state.gold = 60;
  state.deck = [
    ...Array(5).fill('strike'), ...Array(4).fill('guard'), 'twin',
  ].map(makeCard);
  state.relics = [];
  state.map = buildMap();
  state.current = null;
  state.floor = 0;
  state.kills = 0; state.turns = 0; state.cardsPlayed = 0;
  state.screen = 'map';
  say('Choose your first room, ember-keeper.', 3.4);
}

function reachableNodes() {
  if (!state.current) return state.map[0];
  const cur = state.map.flat().find((n) => n.id === state.current);
  return state.map.flat().filter((n) => cur.next.includes(n.id));
}

function enterNode(node) {
  state.current = node.id;
  state.floor = node.row + 1;
  if (node.kind === 'fight' || node.kind === 'elite' || node.kind === 'boss') startCombat(node);
  else if (node.kind === 'rest') { state.screen = 'rest'; say('A campfire. Heal, or temper a card.', 3); }
  else if (node.kind === 'shop') {
    state.shop = {
      cards: shuffle([...POOL]).slice(0, 3).map((id) => ({ id, price: 45 + ri(35), sold: false })),
      healPrice: 35, healed: false,
    };
    state.screen = 'shop';
    say('The merchant grins. "Embers for gold, keeper."', 3);
  }
}

// ---------- combat ----------
function startCombat(node) {
  const row = node.row;
  let foes;
  if (node.kind === 'boss') foes = [makeEnemy('boss')];
  else if (node.kind === 'elite') foes = [makeEnemy(pick(['elite1', 'elite2']))];
  else if (row <= 1) foes = [makeEnemy(pick(['imp', 'hound']))];
  else if (row <= 4) foes = rng() < 0.5 ? [makeEnemy(pick(['hound', 'cultist', 'golem']))] : [makeEnemy('imp'), makeEnemy(pick(['hound', 'cultist']))];
  else foes = rng() < 0.5 ? [makeEnemy(pick(['golem', 'witch']))] : [makeEnemy(pick(['cultist', 'witch'])), makeEnemy('hound')];
  foes.forEach(rollIntent);
  state.combat = {
    node, enemies: foes,
    drawPile: shuffle(state.deck.map((c) => ({ ...c }))),
    hand: [], discard: [], exhaustPile: [],
    energy: 3, maxEnergy: 3, block: 0, strength: 0, plating: 0,
    weak: 0, vuln: 0, selected: -1, over: false, enemyTurnAt: 0,
  };
  state.screen = 'combat';
  drawCards(5);
  say(foes.map((f) => f.name).join(' and ') + ' — watch their intents!', 3);
}

function drawCards(n) {
  const c = state.combat;
  for (let i = 0; i < n; i++) {
    if (!c.drawPile.length) {
      if (!c.discard.length) break;
      c.drawPile = shuffle(c.discard);
      c.discard = [];
    }
    if (c.hand.length < 10) c.hand.push(c.drawPile.pop());
  }
  sfx.draw();
}

function floater(x, y, text, color) {
  state.floaters.push({ x, y, text, color, life: 1.1 });
}
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.283, sp = 40 + rng() * 160;
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.7, color });
  }
}
const enemyPos = (i, total) => ({ x: 760 + i * 210 - (total - 1) * 105, y: 300 });
const playerPos = { x: 300, y: 330 };

function damageEnemy(e, raw, idx) {
  const c = state.combat;
  let dmg = raw + c.strength;
  if (e.vuln > 0) dmg = Math.floor(dmg * 1.5);
  const blocked = Math.min(e.block, dmg);
  e.block -= blocked;
  dmg -= blocked;
  e.hp -= dmg;
  e.shake = 1; e.flash = 1;
  const pos = enemyPos(idx, c.enemies.length);
  floater(pos.x, pos.y - 110, dmg > 0 ? '-' + dmg : 'Blocked', dmg > 0 ? '#ffb454' : '#9fc6e8');
  burst(pos.x, pos.y - 30, '#ff8a5a', 14);
  sfx.hit();
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    state.kills++;
    burst(pos.x, pos.y - 30, '#ffd166', 34);
    floater(pos.x, pos.y - 140, 'Slain!', '#ffd166');
  }
}

function playCard(handIdx, targetIdx) {
  const c = state.combat;
  if (!c || c.over) return;
  const card = c.hand[handIdx];
  if (!card) return;
  const def = CARDS[card.id];
  if (def.cost > c.energy) { say('Not enough energy.', 1.6); return; }
  const needsTarget = def.kind === 'attack' && !def.all || def.poison || def.weak;
  const alive = c.enemies.map((e, i) => [e, i]).filter(([e]) => !e.dead);
  if (needsTarget && (targetIdx === undefined || c.enemies[targetIdx]?.dead)) {
    if (alive.length === 1) targetIdx = alive[0][1];
    else { c.selected = handIdx; say('Choose a target for ' + def.name + '.', 1.8); return; }
  }
  c.energy -= def.cost;
  c.hand.splice(handIdx, 1);
  c.selected = -1;
  state.cardsPlayed++;
  const target = targetIdx !== undefined ? c.enemies[targetIdx] : null;
  if (def.dmg) {
    const targets = def.all ? alive : [[target, targetIdx]];
    for (let h = 0; h < (def.hits || 1); h++) {
      for (const [e, i] of targets) {
        if (e.dead) continue;
        let dmg = upVal(card, def.dmg);
        if (def.execute && e.hp < e.maxHp / 2) dmg += upVal(card, def.execute);
        damageEnemy(e, dmg, i);
      }
    }
  }
  if (def.block) { c.block += upVal(card, def.block); floater(playerPos.x, playerPos.y - 130, '+' + upVal(card, def.block) + ' Block', '#9fc6e8'); sfx.block(); }
  if (def.poison && target) { target.poison += upVal(card, def.poison); floater(enemyPos(targetIdx, c.enemies.length).x, 190, '☠️ ' + target.poison, '#a8d86b'); }
  if (def.weak && target) { target.weak += def.weak; target.vuln += def.vuln; }
  if (def.strength) { c.strength += upVal(card, def.strength); floater(playerPos.x, playerPos.y - 130, '+' + upVal(card, def.strength) + ' Strength', '#ffb454'); }
  if (def.plating) { c.plating += upVal(card, def.plating); floater(playerPos.x, playerPos.y - 130, 'Ironbark +' + upVal(card, def.plating), '#9fc6e8'); }
  if (def.draw) drawCards(upVal(card, def.draw));
  if (def.energy) c.energy += def.energy;
  if (def.heal) {
    const healed = Math.min(state.maxHp - state.hp, upVal(card, def.heal));
    state.hp += healed;
    floater(playerPos.x, playerPos.y - 150, '+' + healed + ' HP', '#7bf1a8');
  }
  if (def.exhaust) c.exhaustPile.push(card); else c.discard.push(card);
  checkCombatEnd();
}

function checkCombatEnd() {
  const c = state.combat;
  if (!c || c.over) return;
  if (c.enemies.every((e) => e.dead)) {
    c.over = true;
    const node = c.node;
    node.done = true;
    if (node.kind === 'boss') {
      state.screen = 'win';
      sfx.win();
      say('The Ashen Warden falls. The ember survives!', 5);
      return;
    }
    const gold = node.kind === 'elite' ? 55 + ri(30) : 18 + ri(20);
    state.gold += gold;
    state.reward = {
      gold,
      cards: shuffle([...POOL]).slice(0, 3),
      elite: node.kind === 'elite',
    };
    setTimeout(() => { if (state.screen === 'combat') state.screen = 'reward'; }, 650);
    sfx.coin();
    say('Victory! +' + gold + ' gold. Draft a card.', 3);
  }
}

function endTurn() {
  const c = state.combat;
  if (!c || c.over) return;
  c.discard.push(...c.hand);
  c.hand = [];
  c.selected = -1;
  state.turns++;
  // enemies act
  for (const [i, e] of c.enemies.entries()) {
    if (e.dead) continue;
    if (e.poison > 0) {
      e.hp -= e.poison;
      floater(enemyPos(i, c.enemies.length).x, 190, '☠️ -' + e.poison, '#a8d86b');
      e.poison = Math.max(0, e.poison - 1);
      if (e.hp <= 0) { e.dead = true; state.kills++; continue; }
    }
    e.block = 0;
    const [kind, val] = e.intent;
    if (kind === 'attack') {
      let dmg = val + e.strength;
      if (e.weak > 0) dmg = Math.floor(dmg * 0.75);
      if (c.vuln > 0) dmg = Math.floor(dmg * 1.5);
      const blocked = Math.min(c.block, dmg);
      c.block -= blocked;
      dmg -= blocked;
      state.hp -= dmg;
      floater(playerPos.x, playerPos.y - 140, dmg > 0 ? '-' + dmg : 'Blocked!', dmg > 0 ? '#ff6b6b' : '#9fc6e8');
      burst(playerPos.x, playerPos.y - 40, dmg > 0 ? '#ff6b6b' : '#9fc6e8', 12);
      if (dmg > 0) sfx.hurt(); else sfx.block();
    } else if (kind === 'block') {
      e.block += val;
      floater(enemyPos(i, c.enemies.length).x, 190, '🛡️ ' + val, '#9fc6e8');
    } else if (kind === 'buff') {
      e.strength += val;
      floater(enemyPos(i, c.enemies.length).x, 190, '💪 +' + val, '#ffb454');
    } else if (kind === 'debuff') {
      c.weak += val; c.vuln += 1;
      floater(playerPos.x, playerPos.y - 140, 'Weakened!', '#c9a8e8');
    }
    e.weak = Math.max(0, e.weak - 1);
    e.vuln = Math.max(0, e.vuln - 1);
    rollIntent(e);
  }
  if (state.hp <= 0) {
    state.hp = 0;
    state.screen = 'lose';
    sfx.lose();
    say('The ember goes out on floor ' + state.floor + '.', 5);
    return;
  }
  checkCombatEnd();
  if (c.over) return;
  // new player turn
  c.block = c.plating;
  c.energy = c.maxEnergy;
  c.weak = Math.max(0, c.weak - 1);
  c.vuln = Math.max(0, c.vuln - 1);
  drawCards(5);
}

// ---------- input ----------
let clickZones = [];
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);
  for (const zone of [...clickZones].reverse()) {
    if (mx >= zone.x && mx <= zone.x + zone.w && my >= zone.y && my <= zone.y + zone.h) {
      zone.action();
      return;
    }
  }
});
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  ensureAudio();
  if (k === 'm') { muted = !muted; say(muted ? 'Sound off.' : 'Sound on.', 1.2); return; }
  if (state.screen === 'title' && (k === 'enter' || k === ' ')) { newRun(); return; }
  if ((state.screen === 'win' || state.screen === 'lose') && (k === 'enter' || k === 'r')) { state.screen = 'title'; return; }
  if (state.screen === 'combat') {
    if (k === 'e') { endTurn(); return; }
    const n = Number(k);
    if (n >= 1 && n <= 9) {
      const c = state.combat;
      if (c.selected >= 0 && n <= c.enemies.length) playCard(c.selected, n - 1);
      else if (n <= c.hand.length) playCard(n - 1);
    }
  }
});

// ---------- drawing helpers ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = word; yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function drawBackground(now) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241118'); g.addColorStop(0.55, '#180d14'); g.addColorStop(1, '#0e0810');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // rising embers
  const r = mulberry32(99);
  for (let i = 0; i < 46; i++) {
    const bx = r() * W, speed = 14 + r() * 30, phase = r() * 6.28;
    const y = H - ((now * speed + phase * 120) % (H + 40));
    const x = bx + Math.sin(now * 1.4 + phase) * 14;
    ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(now * 2 + phase));
    ctx.fillStyle = '#ffb454';
    ctx.beginPath(); ctx.arc(x, y, 1.6 + r() * 1.6, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // tower silhouette
  ctx.fillStyle = 'rgba(10,6,12,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, 560); ctx.lineTo(180, 500); ctx.lineTo(360, 560);
  ctx.lineTo(560, 470); ctx.lineTo(760, 560); ctx.lineTo(960, 500); ctx.lineTo(1140, 560);
  ctx.lineTo(W, 520); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}

function drawTopBar() {
  ctx.fillStyle = 'rgba(20,12,18,0.85)';
  ctx.fillRect(0, 0, W, 52);
  ctx.strokeStyle = 'rgba(255,180,84,0.35)';
  ctx.beginPath(); ctx.moveTo(0, 52); ctx.lineTo(W, 52); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 24px Georgia, serif'; ctx.fillStyle = '#ffd166';
  ctx.fillText('🔥 Emberfall Deck', 22, 27);
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillStyle = '#ff8a8a';
  ctx.fillText('❤️ ' + state.hp + ' / ' + state.maxHp, 330, 27);
  ctx.fillStyle = '#ffd166';
  ctx.fillText('🪙 ' + state.gold, 500, 27);
  ctx.fillStyle = '#c6d2ee';
  ctx.fillText('🂠 Deck ' + state.deck.length, 620, 27);
  ctx.fillText('🏰 Floor ' + Math.max(1, state.floor) + ' / 9', 780, 27);
  ctx.fillStyle = '#8fa3cc'; ctx.font = '16px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('M sound ' + (muted ? 'off' : 'on'), W - 22, 27);
  ctx.textAlign = 'left';
}

function drawCard(card, x, y, w, h, opts = {}) {
  const def = CARDS[card.id];
  const lift = opts.selected ? -18 : opts.hover ? -8 : 0;
  y += lift;
  ctx.save();
  if (opts.dim) ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#1d1420';
  roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = opts.selected ? '#ffd166' : def.color;
  ctx.lineWidth = opts.selected ? 3.5 : 2.2;
  ctx.stroke();
  ctx.fillStyle = def.color;
  roundRect(x, y, w, 40, 12); ctx.fill();
  ctx.fillRect(x, y + 28, w, 12);
  // cost orb
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(x + 20, y + 20, 15, 0, 6.283); ctx.fill();
  ctx.strokeStyle = '#8a6a1e'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#3a2a08';
  ctx.font = 'bold 19px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(def.cost), x + 20, y + 21);
  ctx.fillStyle = '#fff4e0';
  ctx.font = 'bold 15.5px Georgia, serif';
  ctx.fillText(def.name + (card.up ? '+' : ''), x + w / 2 + 12, y + 21);
  ctx.font = '44px Georgia, serif';
  ctx.fillText(def.icon, x + w / 2, y + 82);
  ctx.fillStyle = '#8fa3cc';
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText(def.kind.toUpperCase(), x + w / 2, y + 116);
  ctx.fillStyle = '#e8e2d4';
  ctx.font = '15px Georgia, serif';
  wrapText(cardText(card), x + w / 2, y + 140, w - 22, 19);
  ctx.restore();
  return { x, y, w, h };
}

const NODE_STYLE = {
  fight: { icon: '⚔️', label: 'Battle', color: '#b8452e' },
  elite: { icon: '💀', label: 'Elite', color: '#8a2e6b' },
  rest: { icon: '🏕️', label: 'Campfire', color: '#3a7a6b' },
  shop: { icon: '🪙', label: 'Merchant', color: '#b8862e' },
  boss: { icon: '👑', label: 'THE WARDEN', color: '#d4af37' },
};

function drawMap(now) {
  drawBackground(now);
  drawTopBar();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a89bb8';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('The Burning Tower — pick a glowing room. Every path ends at the Warden.', W / 2, 122);
  const all = state.map.flat();
  const reachable = new Set(reachableNodes().map((n) => n.id));
  // paths
  for (const node of all) {
    for (const nextId of node.next) {
      const target = all.find((n) => n.id === nextId);
      const active = node.id === state.current || (!state.current && node.row === 0);
      ctx.strokeStyle = active && reachable.has(nextId) ? 'rgba(255,209,102,0.85)' : 'rgba(150,130,170,0.30)';
      ctx.lineWidth = active && reachable.has(nextId) ? 3 : 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.moveTo(node.x, node.y); ctx.lineTo(target.x, target.y); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const node of all) {
    const style = NODE_STYLE[node.kind];
    const isReachable = reachable.has(node.id);
    const isCurrent = node.id === state.current;
    const r = node.kind === 'boss' ? 34 : 27;
    if (isReachable) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 4);
      ctx.fillStyle = `rgba(255,209,102,${0.16 + 0.14 * pulse})`;
      ctx.beginPath(); ctx.arc(node.x, node.y, r + 12 + pulse * 4, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = node.done ? '#2a2230' : '#241722';
    ctx.beginPath(); ctx.arc(node.x, node.y, r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = isCurrent ? '#7bf1a8' : isReachable ? '#ffd166' : style.color;
    ctx.lineWidth = isReachable || isCurrent ? 3.2 : 2;
    ctx.stroke();
    ctx.font = (node.kind === 'boss' ? 32 : 25) + 'px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.globalAlpha = node.done && !isCurrent ? 0.45 : 1;
    ctx.fillText(node.done && !isCurrent ? '✓' : style.icon, node.x, node.y + 1);
    ctx.globalAlpha = 1;
    ctx.fillStyle = isReachable ? '#ffe9bd' : '#9a8fb0';
    ctx.font = 'bold 13.5px Georgia, serif';
    ctx.fillText(style.label, node.x, node.y + r + 13);
    if (isReachable) {
      clickZones.push({ x: node.x - r - 8, y: node.y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, action: () => { ensureAudio(); enterNode(node); } });
    }
  }
  drawMessage(now);
}

function intentLabel(e) {
  const [kind, val] = e.intent;
  if (kind === 'attack') {
    let dmg = val + e.strength;
    if (e.weak > 0) dmg = Math.floor(dmg * 0.75);
    return '⚔️ ' + dmg;
  }
  if (kind === 'block') return '🛡️ ' + val;
  if (kind === 'buff') return '💪 +' + val;
  return '🌑 Hex';
}

function drawCombat(now) {
  drawBackground(now);
  drawTopBar();
  const c = state.combat;
  // player
  const bob = Math.sin(now * 2.4) * 5;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const glow = ctx.createRadialGradient(playerPos.x, playerPos.y, 0, playerPos.x, playerPos.y, 150);
  glow.addColorStop(0, 'rgba(255,170,80,0.30)'); glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(playerPos.x, playerPos.y, 150, 0, 6.283); ctx.fill();
  ctx.font = '104px Georgia, serif';
  ctx.fillText('🧝', playerPos.x, playerPos.y + bob);
  ctx.font = '40px Georgia, serif';
  ctx.fillText('🏮', playerPos.x + 58, playerPos.y + 26 + bob);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Ember-Keeper', playerPos.x, playerPos.y + 86);
  // player hp / block
  drawHpBar(playerPos.x - 85, playerPos.y + 100, 170, state.hp, state.maxHp, '#e85a5a');
  const pStats = [];
  if (c.block) pStats.push('🛡️ ' + c.block);
  if (c.strength) pStats.push('💪 ' + c.strength);
  if (c.plating) pStats.push('🌲 ' + c.plating + '/turn');
  if (c.weak) pStats.push('Weak ' + c.weak);
  if (c.vuln) pStats.push('Vuln ' + c.vuln);
  ctx.fillStyle = '#c6d2ee'; ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText(pStats.join('   '), playerPos.x, playerPos.y + 136);

  // enemies
  c.enemies.forEach((e, i) => {
    if (e.dead) return;
    const pos = enemyPos(i, c.enemies.length);
    const shakeX = e.shake > 0 ? Math.sin(now * 60) * 7 * e.shake : 0;
    e.shake = Math.max(0, e.shake - 0.04);
    e.flash = Math.max(0, e.flash - 0.04);
    const ebob = Math.sin(now * 2 + i * 2) * 5;
    // intent bubble
    ctx.fillStyle = 'rgba(24,14,24,0.92)';
    roundRect(pos.x - 52, pos.y - 168, 104, 38, 12); ctx.fill();
    ctx.strokeStyle = e.intent[0] === 'attack' ? '#ff8a5a' : '#8fa3cc';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffe9bd';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(intentLabel(e), pos.x, pos.y - 148);
    ctx.font = '96px Georgia, serif';
    if (e.flash > 0) { ctx.save(); ctx.globalAlpha = 0.75; }
    ctx.fillText(e.icon, pos.x + shakeX, pos.y + ebob);
    if (e.flash > 0) ctx.restore();
    ctx.fillStyle = '#f4e9d8';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(e.name, pos.x, pos.y + 78);
    drawHpBar(pos.x - 80, pos.y + 92, 160, Math.max(0, e.hp), e.maxHp, '#e85a5a');
    const stats = [];
    if (e.block) stats.push('🛡️ ' + e.block);
    if (e.strength) stats.push('💪 ' + e.strength);
    if (e.poison) stats.push('☠️ ' + e.poison);
    if (e.weak) stats.push('Weak ' + e.weak);
    if (e.vuln) stats.push('Vuln ' + e.vuln);
    ctx.fillStyle = '#c6d2ee'; ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText(stats.join('   '), pos.x, pos.y + 126);
    if (c.selected >= 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 6);
      ctx.strokeStyle = `rgba(255,209,102,${0.5 + 0.5 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 78, 0, 6.283); ctx.stroke();
    }
    clickZones.push({
      x: pos.x - 85, y: pos.y - 175, w: 170, h: 300,
      action: () => { if (c.selected >= 0) playCard(c.selected, i); },
    });
  });

  // energy orb
  const ex = 92, ey = 560;
  const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 52);
  eg.addColorStop(0, '#ffe9a8'); eg.addColorStop(0.6, '#ffb454'); eg.addColorStop(1, '#c46a2e');
  ctx.fillStyle = eg;
  ctx.beginPath(); ctx.arc(ex, ey, 46, 0, 6.283); ctx.fill();
  ctx.strokeStyle = '#8a5a1e'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#3a2408';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(c.energy + '/' + c.maxEnergy, ex, ey + 2);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('ENERGY', ex, ey + 66);

  // piles
  ctx.fillStyle = '#a89bb8'; ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('🂠 Draw ' + c.drawPile.length, 92, 656);
  ctx.fillText('🗑️ Discard ' + c.discard.length, 92, 682);

  // hand
  const hand = c.hand;
  const cw = 158, ch = 218;
  const totalW = hand.length * (cw + 12) - 12;
  const startX = Math.max(190, (W - totalW) / 2 + 60);
  hand.forEach((card, i) => {
    const x = startX + i * (cw + 12), y = H - ch - 14;
    const def = CARDS[card.id];
    drawCard(card, x, y, cw, ch, { selected: c.selected === i, dim: def.cost > c.energy });
    ctx.fillStyle = '#8fa3cc'; ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText(String(i + 1), x + cw - 14, y + ch - 12);
    clickZones.push({ x, y: y - 20, w: cw, h: ch + 20, action: () => playCard(i) });
  });

  // end turn button
  const bx = W - 196, by = 428, bw = 164, bh = 58;
  ctx.fillStyle = '#7a2e1e';
  roundRect(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ffe9bd';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('End Turn ⏭', bx + bw / 2, by + bh / 2 + 1);
  clickZones.push({ x: bx, y: by, w: bw, h: bh, action: () => endTurn() });
  ctx.fillStyle = '#8fa3cc'; ctx.font = '14px Georgia, serif';
  ctx.fillText('or press E', bx + bw / 2, by + bh + 18);

  drawFx();
  drawMessage(now);
}

function drawHpBar(x, y, w, hp, maxHp, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(x, y, w, 18, 8); ctx.fill();
  ctx.fillStyle = color;
  const frac = Math.max(0, Math.min(1, hp / maxHp));
  if (frac > 0) { roundRect(x + 2, y + 2, (w - 4) * frac, 14, 6); ctx.fill(); }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13.5px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(hp + ' / ' + maxHp, x + w / 2, y + 10);
}

function drawFx() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.fillStyle = f.color;
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawMessage(now) {
  if (!state.message || now > state.messageUntil) return;
  ctx.font = 'bold 20px Georgia, serif';
  const w = ctx.measureText(state.message).width + 48;
  ctx.fillStyle = 'rgba(18,10,16,0.90)';
  roundRect((W - w) / 2, 62, w, 42, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,84,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(state.message, W / 2, 84);
}

function drawReward(now) {
  drawBackground(now);
  drawTopBar();
  ctx.textAlign = 'center';
  ctx.font = '56px Georgia, serif';
  ctx.fillText('🏆', W / 2, 150);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText((state.reward.elite ? 'Elite slain!' : 'Victory!') + '  +' + state.reward.gold + ' gold', W / 2, 216);
  ctx.fillStyle = '#a89bb8';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText('Draft one card into your deck — or skip to keep it lean.', W / 2, 254);
  state.reward.cards.forEach((id, i) => {
    const x = W / 2 - 270 + i * 190, y = 300;
    drawCard(makeCard(id), x, y, 172, 238);
    clickZones.push({
      x, y, w: 172, h: 238,
      action: () => {
        state.deck.push(makeCard(id));
        sfx.pick();
        say(CARDS[id].name + ' added to your deck.', 2.4);
        state.screen = 'map';
      },
    });
  });
  const bx = W / 2 - 90, by = 584;
  ctx.fillStyle = '#2a2230';
  roundRect(bx, by, 180, 52, 12); ctx.fill();
  ctx.strokeStyle = '#8fa3cc'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#c6d2ee'; ctx.font = 'bold 20px Georgia, serif'; ctx.textBaseline = 'middle';
  ctx.fillText('Skip ➜', W / 2, by + 27);
  clickZones.push({ x: bx, y: by, w: 180, h: 52, action: () => { state.screen = 'map'; } });
  drawMessage(now);
}

function drawRest(now) {
  drawBackground(now);
  drawTopBar();
  ctx.textAlign = 'center';
  ctx.font = '84px Georgia, serif';
  ctx.fillText('🏕️', W / 2, 210);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 38px Georgia, serif';
  ctx.fillText('A quiet campfire', W / 2, 292);
  const heal = Math.floor(state.maxHp * 0.3);
  const options = [
    { icon: '❤️', title: 'Rest', text: 'Heal ' + heal + ' HP', action: () => {
      state.hp = Math.min(state.maxHp, state.hp + heal);
      markDoneAndMap('Rested. +' + heal + ' HP.');
    } },
    { icon: '🔨', title: 'Temper', text: 'Upgrade a random card', action: () => {
      const candidates = state.deck.filter((c) => !c.up);
      if (candidates.length) {
        const card = pick(candidates);
        card.up = true;
        markDoneAndMap(CARDS[card.id].name + ' tempered to ' + CARDS[card.id].name + '+!');
      } else markDoneAndMap('Every card already gleams.');
    } },
  ];
  options.forEach((opt, i) => {
    const x = W / 2 - 300 + i * 320, y = 350, w = 280, h = 190;
    ctx.fillStyle = 'rgba(30,20,32,0.92)';
    roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '54px Georgia, serif';
    ctx.fillText(opt.icon, x + w / 2, y + 62);
    ctx.fillStyle = '#ffe9bd'; ctx.font = 'bold 27px Georgia, serif';
    ctx.fillText(opt.title, x + w / 2, y + 116);
    ctx.fillStyle = '#c6d2ee'; ctx.font = '18px Georgia, serif';
    ctx.fillText(opt.text, x + w / 2, y + 150);
    clickZones.push({ x, y, w, h, action: opt.action });
  });
  drawMessage(now);
}
function markDoneAndMap(text) {
  const node = state.map.flat().find((n) => n.id === state.current);
  if (node) node.done = true;
  sfx.pick();
  say(text, 2.6);
  state.screen = 'map';
}

function drawShop(now) {
  drawBackground(now);
  drawTopBar();
  ctx.textAlign = 'center';
  ctx.font = '72px Georgia, serif';
  ctx.fillText('🧌', W / 2, 168);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText('The Ember Merchant', W / 2, 238);
  ctx.fillStyle = '#a89bb8'; ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText('"Fine cards, keeper. No refunds, no questions."', W / 2, 270);
  state.shop.cards.forEach((item, i) => {
    const x = W / 2 - 380 + i * 200, y = 310;
    drawCard(makeCard(item.id), x, y, 172, 238, { dim: item.sold || state.gold < item.price });
    ctx.fillStyle = item.sold ? '#6b6076' : '#ffd166';
    ctx.font = 'bold 21px Georgia, serif'; ctx.textBaseline = 'middle';
    ctx.fillText(item.sold ? 'SOLD' : '🪙 ' + item.price, x + 86, y + 268);
    if (!item.sold) {
      clickZones.push({
        x, y, w: 172, h: 290,
        action: () => {
          if (state.gold < item.price) { say('Not enough gold.', 1.8); return; }
          state.gold -= item.price;
          item.sold = true;
          state.deck.push(makeCard(item.id));
          sfx.coin();
          say(CARDS[item.id].name + ' bought!', 2.2);
        },
      });
    }
  });
  // heal offer + leave
  const hx = W / 2 + 250, hy = 330;
  ctx.fillStyle = 'rgba(30,20,32,0.92)';
  roundRect(hx, hy, 180, 200, 14); ctx.fill();
  ctx.strokeStyle = '#3a7a6b'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.font = '48px Georgia, serif';
  ctx.fillText('🍲', hx + 90, hy + 58);
  ctx.fillStyle = '#ffe9bd'; ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Hot Stew', hx + 90, hy + 108);
  ctx.fillStyle = '#c6d2ee'; ctx.font = '16px Georgia, serif';
  ctx.fillText('Heal 25 HP', hx + 90, hy + 136);
  ctx.fillStyle = state.shop.healed ? '#6b6076' : '#ffd166';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(state.shop.healed ? 'EATEN' : '🪙 ' + state.shop.healPrice, hx + 90, hy + 170);
  if (!state.shop.healed) {
    clickZones.push({
      x: hx, y: hy, w: 180, h: 200,
      action: () => {
        if (state.gold < state.shop.healPrice) { say('Not enough gold.', 1.8); return; }
        state.gold -= state.shop.healPrice;
        state.shop.healed = true;
        state.hp = Math.min(state.maxHp, state.hp + 25);
        sfx.coin();
        say('Warm stew. +25 HP.', 2.2);
      },
    });
  }
  const bx = W / 2 - 110, by = 622;
  ctx.fillStyle = '#7a2e1e';
  roundRect(bx, by, 220, 54, 12); ctx.fill();
  ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = '#ffe9bd'; ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText('Leave ➜', W / 2, by + 28);
  clickZones.push({ x: bx, y: by, w: 220, h: 54, action: () => markDoneAndMap('Back to the climb.') });
  drawMessage(now);
}

function drawTitle(now) {
  drawBackground(now);
  ctx.textAlign = 'center';
  const glow = ctx.createRadialGradient(W / 2, 280, 0, W / 2, 280, 360);
  glow.addColorStop(0, 'rgba(255,150,70,0.28)'); glow.addColorStop(1, 'rgba(255,150,70,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.font = '72px Georgia, serif';
  ctx.fillText('🔥', W / 2, 176 + Math.sin(now * 2.2) * 5);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 66px Georgia, serif';
  ctx.fillText('Emberfall Deck', W / 2, 262);
  ctx.fillStyle = '#ffb454';
  ctx.font = 'italic 23px Georgia, serif';
  ctx.fillText('Climb the burning tower. Build your deck. Face the Ashen Warden.', W / 2, 306);
  ctx.fillStyle = '#d8cfe4';
  ctx.font = '20px Georgia, serif';
  const lines = [
    'A branching map of battles, elites, campfires and a merchant —',
    'every enemy shows its intent, so every card you play is a real choice.',
    'Draft a card after each victory, temper your favourites at the fire,',
    'and spend your gold before the Warden spends you.',
    'Click cards to play them · E ends the turn · keys 1–9 work too.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 366 + i * 33));
  const pulse = 0.75 + 0.25 * Math.sin(now * 4);
  ctx.fillStyle = `rgba(123,241,168,${pulse})`;
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('Click or press Enter to begin the climb', W / 2, 598);
  clickZones.push({ x: 0, y: 0, w: W, h: H, action: () => newRun() });
}

function drawEnd(now, won) {
  drawBackground(now);
  drawTopBar();
  ctx.textAlign = 'center';
  ctx.font = '84px Georgia, serif';
  ctx.fillText(won ? '🌅' : '🌑', W / 2, 208);
  ctx.fillStyle = '#f4e9d8';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(won ? 'The ember survives the night!' : 'The ember goes out…', W / 2, 296);
  ctx.fillStyle = '#d8cfe4';
  ctx.font = '23px Georgia, serif';
  ctx.fillText(
    'Reached floor ' + Math.max(1, state.floor) + ' / 9  ·  ' + state.kills + ' foes slain  ·  ' +
    state.cardsPlayed + ' cards played  ·  deck of ' + state.deck.length,
    W / 2, 356,
  );
  ctx.fillStyle = '#a89bb8';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText(won ? 'Dawn breaks over a tower that no longer burns.' : 'The tower keeps your ashes. Another keeper will climb.', W / 2, 402);
  const pulse = 0.75 + 0.25 * Math.sin(now * 4);
  ctx.fillStyle = `rgba(123,241,168,${pulse})`;
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillText('Click or press Enter for a new run', W / 2, 508);
  clickZones.push({ x: 0, y: 0, w: W, h: H, action: () => { state.screen = 'title'; } });
}

function draw(now) {
  clickZones = [];
  if (state.screen === 'title') drawTitle(now);
  else if (state.screen === 'map') drawMap(now);
  else if (state.screen === 'combat') drawCombat(now);
  else if (state.screen === 'reward') drawReward(now);
  else if (state.screen === 'rest') drawRest(now);
  else if (state.screen === 'shop') drawShop(now);
  else if (state.screen === 'win') drawEnd(now, true);
  else if (state.screen === 'lose') drawEnd(now, false);
}

// ---------- staged screenshots ----------
function stageShot() {
  if (!shot) return;
  if (shot === 'title') {
    state.screen = 'title';
  } else if (shot === 'map') {
    newRun();
    state.current = state.map[2][1].id;
    state.map[0][0].done = true;
    state.map[1][0].done = true;
    state.map[2][1].done = true;
    state.floor = 3; state.gold = 118; state.hp = 58;
    state.deck.push(makeCard('heavy'), makeCard('venom'));
    state.screen = 'map';
    say('Floor 3 charted — the elite glows above.', 30);
  } else if (shot === 'combat') {
    newRun();
    state.deck.push(makeCard('heavy'), makeCard('sweep'), makeCard('stoke'));
    state.floor = 6; state.hp = 54; state.gold = 132;
    const node = { row: 5, col: 1, kind: 'elite', id: 'shot', done: false, next: [] };
    state.current = 'shot';
    startCombat(node);
    const c = state.combat;
    c.hand = [makeCard('heavy'), makeCard('guard'), makeCard('venom'), makeCard('twin'), makeCard('draw2')];
    c.enemies[0].hp = Math.floor(c.enemies[0].maxHp * 0.62);
    c.enemies[0].poison = 3;
    c.block = 5; c.strength = 2;
    say(c.enemies[0].name + ' telegraphs its move — block, burn, or set up?', 30);
  } else if (shot === 'reward') {
    newRun();
    state.floor = 4; state.gold = 96; state.hp = 61;
    state.reward = { gold: 34, cards: ['fury', 'plate', 'execute'], elite: false };
    state.screen = 'reward';
    say('Victory! Draft a card into your deck.', 30);
  }
  draw(performance.now() / 1000);
  window.__shotReady = true;
}

// ---------- main loop ----------
let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  const now = t / 1000;
  for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) { f.y -= 42 * dt; f.life -= dt; }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  draw(now);
  if (shot) window.__shotReady = true;
  requestAnimationFrame(frame);
}
if (shot) stageShot();
statusEl.textContent = 'Emberfall Deck. Press Enter or click to begin the climb.';
requestAnimationFrame(frame);
