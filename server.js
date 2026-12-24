// Family Auction Night — real-time auction server
// Run: npm install && npm start

const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 100;
const MAX_NAME = 10;
const FREEZE_MS = 5000; // no bidding in the final 5 seconds of a timed round
const MAX_TIMER_SEC = 60 * 60;
// The host creates their key on the host screen the first time it's opened.
// (Optional: set HOST_KEY in the environment to pre-set it.)
const normKey = (k) => String(k || '').trim().toUpperCase();
let HOST_KEY = normKey(process.env.HOST_KEY) || null;

function lanIP() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family === 'IPv4' && !n.internal) candidates.push(n.address);
    }
  }
  return (
    candidates.find((a) => a.startsWith('192.168.')) ||
    candidates.find((a) => a.startsWith('10.')) ||
    candidates.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a)) ||
    candidates[0] ||
    'localhost'
  );
}

// On Render, RENDER_EXTERNAL_URL is set automatically, so the QR code points to the public address
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://${lanIP()}:${PORT}`).replace(/\/$/, '');
// Each game gets its own join code, so every game has a fresh QR code
// and old links stop working.
const genCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 5; i++) c += chars[crypto.randomInt(chars.length)];
  return c;
};
let gameCode = genCode();
const joinUrl = () => `${PUBLIC_URL}/?g=${gameCode}`;

// Changes every time a new version starts, so open screens can refresh themselves
const BUILD = Date.now().toString(36);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

// Page files can sit next to server.js OR inside a "public" folder; either works.
const fs = require('fs');
function pageFile(name) {
  const inPublic = path.join(__dirname, 'public', name);
  return fs.existsSync(inPublic) ? inPublic : path.join(__dirname, name);
}
const sendPage = (name) => (req, res) => res.set('Cache-Control', 'no-cache').sendFile(pageFile(name));
// Main link: players arriving from the QR code (?g=CODE) get the join page;
// everyone else gets the start page with buttons for the TV and host screens.
app.get('/', (req, res) => sendPage(req.query.g ? 'play.html' : 'home.html')(req, res));
app.get(['/host', '/host.html'], sendPage('host.html'));
app.get(['/tv', '/tv.html'], sendPage('tv.html'));
app.get('/play.html', sendPage('play.html'));
app.get('/sfx.js', sendPage('sfx.js'));
app.get(['/wheel', '/wheel-host.html'], sendPage('wheel-host.html'));
app.get('/wheel.js', sendPage('wheel.js'));
app.get(['/bingo', '/bingo-host.html'], sendPage('bingo-host.html'));
app.get('/bingo.js', sendPage('bingo.js'));
app.get('/hostauth.js', sendPage('hostauth.js'));
app.get(['/picker', '/picker-host.html'], sendPage('picker-host.html'));
app.get('/pick', (req, res) => (req.query.g ? sendPage('picker-play.html')(req, res) : res.redirect('/')));
app.get('/qr-picker.png', async (req, res) => {
  try {
    const png = await QRCode.toBuffer(pickerJoinUrl(), { width: 640, margin: 1 });
    res.type('png').set('Cache-Control', 'no-store').send(png);
  } catch (e) { res.status(500).send('QR error'); }
});
app.get('/api/host-status', (req, res) => res.set('Cache-Control', 'no-store').json({ hasKey: !!HOST_KEY }));
app.get('/qr.png', async (req, res) => {
  try {
    const png = await QRCode.toBuffer(joinUrl(), { width: 640, margin: 1 });
    res.type('png').set('Cache-Control', 'no-store').send(png);
  } catch (e) {
    res.status(500).send('QR error');
  }
});

// ---------------- Game state ----------------
const players = new Map(); // secret token -> player
const byPublicId = new Map(); // public id -> player

let game = { status: 'lobby' }; // lobby | running | ended
// Host switch: may the player who is winning bid again after a raise? (off by default)
let leaderCanRebid = false;
// Fair play rules (host only: phones and the TV never show who is blocked)
const fair = { lastWinner: false, limitOn: false, limit: 2 };
// Which game the TV shows: 'auction' or 'wheel'. Opening a game's host controls switches it.
let activeGame = 'home'; // the TV starts on the Family Game Night welcome screen

// ---------------- Spin the Wheel state ----------------
const WHEEL_MAX_ITEMS = 30;
const WHEEL_ITEM_MAX = 30; // characters per prize
const SPIN_MS = Number(process.env.SPIN_MS) || 7000; // (SPIN_MS is only set for quick tests)
const wheel = {
  items: [], // { id, text }
  restAngle: 0, // where the wheel is resting (radians), so every screen draws it the same
  spin: null, // { id, items, winnerIndex, startAngle, endAngle, duration, startedAt, done, who }
  results: [], // { text, who }
  // Special slices the host can switch on: they stay on the wheel when they land
  specials: { skip: { on: false, count: 1, used: 0 }, steal: { on: false, count: 1, used: 0 } },
  theme: 'rainbow', // prize colours: rainbow, random, or one colour
  specialsStay: true, // true: special slices stay on the wheel all game; false: each one comes off when it lands
};
const SPECIAL_TEXT = { skip: 'Skip a turn', steal: 'Steal a prize' };
const SPECIAL_MAX = 5;
// "Steal a prize" can only land once someone has won a real prize
const stealReady = () => wheel.results.length > 0;
// What's on the wheel: the host's prizes with any special slices spread evenly between them
function wheelSlices() {
  const real = wheel.items;
  const sp = [];
  const left0 = (k) => { const x = wheel.specials[k]; return x.on ? Math.max(0, x.count - (wheel.specialsStay ? 0 : x.used)) : 0; };
  const want = { skip: left0('skip'), steal: left0('steal') };
  const left = { ...want };
  while (left.skip || left.steal) {
    for (const k of ['skip', 'steal']) if (left[k]) { sp.push({ id: `${k}-${want[k] - left[k]}`, text: SPECIAL_TEXT[k], kind: k }); left[k]--; }
  }
  if (!real.length || !sp.length) return real.slice();
  const total = real.length + sp.length;
  const slots = new Set(sp.map((_, j) => Math.floor(((j + 0.5) * total) / sp.length)));
  const out = []; let r = 0, k = 0;
  for (let i = 0; i < total; i++) out.push(slots.has(i) && k < sp.length ? sp[k++] : (r < real.length ? real[r++] : sp[k++]));
  return out;
}
let wheelTimer = null;
const cleanPrize = (t) => Array.from(String(t || '').replace(/\s+/g, ' ').trim()).slice(0, WHEEL_ITEM_MAX).join('').trim();
const wheelSpinning = () => wheel.spin && !wheel.spin.done;
function resetAuction() {
  clearTimer();
  game.status = 'lobby';
  round = null;
  roundCount = 0;
  history = [];
  for (const p of players.values()) { p.money = 0; p.wins = 0; p.blockRound = 0; }
}

// The round a block applies to: the one being played, or the next one if none is running
const upcomingRound = () => (isLive() ? round.number : roundCount + 1);
function prevWinnerId() {
  const n = upcomingRound() - 1;
  const h = [...history].reverse().find((x) => x.number === n);
  return h ? h.winnerId : null;
}
// Why this player can't win the current/next round (null = they can)
function blockReason(p) {
  if (p.blockRound && p.blockRound === upcomingRound()) return 'Blocked by you';
  if (fair.lastWinner && prevWinnerId() === p.id) return 'Won last round';
  if (fair.limitOn && (p.wins || 0) >= fair.limit) return `Already won ${p.wins}`;
  return null;
}

// Close the game room: everyone is removed, games reset, and a new QR code is made
// Has the wheel been set up since the server started? If not, a host screen may restore the copy
// it saved on its device (Render's free plan restarts the app after it sleeps, which empties memory).
let wheelTouched = false;

function closeRoom() {
  // Logging out empties the wheel (prizes and prizes won); color and special-slice settings stay
  wheel.items = []; wheel.results = []; wheel.spin = null;
  wheel.specials.skip.used = 0; wheel.specials.steal.used = 0;
  wheelTouched = true;
  // Log out every host screen that's open (this tab, other tabs, other devices) before anything else is sent,
  // so none of them sneaks back in
  io.to('host').emit('hostLoggedOut');
  io.in('host').socketsLeave('host');
  for (const p of players.values()) {
    if (p.socketId) io.to(p.socketId).emit('kicked', 'The host closed this game room. Scan the new QR code on the TV to join again.');
  }
  players.clear();
  byPublicId.clear();
  resetAuction();
  gameCode = genCode();
  for (const p of pickerPlayers.values()) {
    if (p.socketId) io.to(p.socketId).emit('pick:kicked', 'The host closed this game room. Scan the new QR code on the TV to join again.');
  }
  pickerPlayers.clear(); pickerById.clear();
  pickerCode = genCode();
  picker.spin = null; picker.history = []; picker.pickedIds = new Set(); picker.lastIds = new Set();
  clearTimeout(pickerTimer);
  bingoStopAuto();
  bingo.round = 1; bingo.bag = shuffledBag(); bingo.called = []; bingo.winner = null; bingo.callId += 1;
  broadcast(); broadcastBingo(); broadcastWheel(); broadcastPicker();
}

// ---------------- Random Picker state (its own room, own QR code, own players) ----------------
const PICK_MS = 4200;
let pickerCode = genCode();
const pickerJoinUrl = () => `${PUBLIC_URL}/pick?g=${pickerCode}`;
const pickerPlayers = new Map(); // secret token -> { token, id, name, socketId, connected, joinedAt }
const pickerById = new Map();
const picker = {
  count: 1,
  noRepeat: false, // (kept in sync with rule === 'never')
  // Who can be picked again: 'any' = anyone every time, 'rest' = not twice in a row
  // (whoever was just picked sits out the next pick), 'never' = nobody twice until Clear picks
  rule: 'any',
  lastIds: new Set(), // picked in the most recent pick
  spin: null, // { id, pool: [{id,name}], picked: [{id,name}], startedAt, duration, done }
  history: [], // [[names]]
  pickedIds: new Set(),
};
let pickerTimer = null;
function broadcastPicker() {
  const list = [...pickerPlayers.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected, joinedAt: p.joinedAt, manual: !!p.manual, paused: !!p.paused }));
  io.to(['tv', 'host', 'pickplayers']).emit('pickerState', {
    count: picker.count,
    noRepeat: picker.noRepeat,
    rule: picker.rule,
    restingIds: picker.rule === 'rest' ? [...picker.lastIds] : [],
    spin: picker.spin,
    history: picker.history.slice(-12),
    pickedIds: [...picker.pickedIds],
    players: list,
    code: pickerCode,
    joinUrl: pickerJoinUrl(),
    activeGame,
    maxPlayers: MAX_PLAYERS,
    serverNow: Date.now(),
  });
  for (const p of pickerPlayers.values()) if (p.socketId) io.to(p.socketId).emit('pick:me', { id: p.id, name: p.name });
}
function registerPicker(socket) {
  const act = (fn) => (data) => { try { fn(data || {}); } catch (e) { console.error(e); } broadcastPicker(); };
  socket.on('picker:showOnTv', () => setActiveGame('picker'));
  // Host adds people by hand (no phone needed). They can always be picked.
  socket.on('picker:add', act(({ names }) => {
    const list = (Array.isArray(names) ? names : [names]).map((n) => cleanName(n)).filter(Boolean);
    const taken = [];
    for (const n of list) {
      if (pickerPlayers.size >= MAX_PLAYERS) { hostToast(socket, 'The room is full (100 people)'); break; }
      if ([...pickerPlayers.values()].some((p) => p.name.toLowerCase() === n.toLowerCase())) { taken.push(n); continue; }
      const t = 'manual-' + crypto.randomBytes(12).toString('hex');
      const p = { token: t, id: crypto.randomBytes(6).toString('hex'), name: n, socketId: null, connected: true, manual: true, joinedAt: Date.now() };
      pickerPlayers.set(t, p); pickerById.set(p.id, p);
    }
    if (taken.length) hostToast(socket, `Already in the list: ${taken.join(', ')}`);
  }));
  // Pause = take someone out of the game for now (off the TV, can't be picked). They stay logged in.
  socket.on('picker:pause', act(({ id, paused }) => {
    const p = pickerById.get(id);
    if (p) p.paused = !!paused;
  }));
  socket.on('picker:pauseAll', act(({ paused }) => {
    for (const p of pickerPlayers.values()) p.paused = !!paused;
  }));
  socket.on('picker:kick', act(({ id }) => {
    const p = pickerById.get(id);
    if (!p) return;
    if (p.socketId) io.to(p.socketId).emit('pick:kicked', 'You were removed by the host.');
    pickerPlayers.delete(p.token); pickerById.delete(p.id); picker.pickedIds.delete(p.id); picker.lastIds.delete(p.id);
  }));
  socket.on('picker:removeAll', act(() => {
    if (picker.spin && !picker.spin.done) return hostToast(socket, 'Wait for the pick to finish');
    for (const p of pickerPlayers.values()) {
      if (p.socketId) io.to(p.socketId).emit('pick:kicked', 'The host cleared the list. Scan the QR code on the TV to join again.');
    }
    pickerPlayers.clear(); pickerById.clear();
    picker.spin = null; picker.history = []; picker.pickedIds = new Set(); picker.lastIds = new Set();
  }));
  socket.on('picker:count', act(({ n }) => {
    const v = Math.round(Number(n));
    if (v >= 1 && v <= MAX_PLAYERS) picker.count = v;
  }));
  socket.on('picker:noRepeat', act(({ on }) => { picker.rule = on ? 'never' : 'any'; picker.noRepeat = !!on; }));
  socket.on('picker:rule', act(({ rule }) => {
    if (!['any', 'rest', 'never'].includes(rule)) return;
    picker.rule = rule;
    picker.noRepeat = rule === 'never';
  }));
  socket.on('picker:clear', act(() => {
    if (picker.spin && !picker.spin.done) return;
    picker.history = []; picker.pickedIds = new Set(); picker.lastIds = new Set(); picker.spin = null;
  }));
  socket.on('picker:pick', act(() => {
    if (picker.spin && !picker.spin.done) return;
    // Once someone's name is in, they're playing (they can close their phone). Only paused people sit out.
    const online = [...pickerPlayers.values()].filter((p) => !p.paused);
    let pool = online;
    if (picker.rule === 'never') pool = online.filter((p) => !picker.pickedIds.has(p.id));
    if (picker.rule === 'rest') pool = online.filter((p) => !picker.lastIds.has(p.id)); // last pick sits out
    if (!online.length) {
      return hostToast(socket, pickerPlayers.size ? 'Everyone is paused. Unpause someone to pick.' : 'Nobody has joined yet. Have everyone scan the QR code on the TV.');
    }
    if (!pool.length) {
      return hostToast(socket, picker.rule === 'rest'
        ? 'Everyone in the room was just picked, so nobody can be picked this time. Switch to "Anyone, every time" or add more people.'
        : 'Everyone has been picked! Press "Clear picks" to start over.');
    }
    const n = Math.min(picker.count, pool.length);
    if (n < picker.count) {
      const why = picker.rule === 'rest' ? ` (${online.length - pool.length} sitting out)` : '';
      hostToast(socket, `Only ${pool.length} ${pool.length === 1 ? 'person' : 'people'} can be picked${why}, so picking ${n}.`);
    }
    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const picked = shuffled.slice(0, n).map((p) => ({ id: p.id, name: p.name }));
    setActiveGame('picker');
    picker.spin = {
      id: crypto.randomBytes(4).toString('hex'),
      pool: pool.map((p) => ({ id: p.id, name: p.name })),
      // the TV flashes over everyone in the game (also people who can't be picked this time), so it stays a surprise
      show: online.map((p) => ({ id: p.id, name: p.name })),
      picked,
      startedAt: Date.now(),
      duration: PICK_MS,
      done: false,
    };
    fx('pickerStart');
    clearTimeout(pickerTimer);
    pickerTimer = setTimeout(() => {
      if (!picker.spin) return;
      picker.spin.done = true;
      for (const p of picker.spin.picked) picker.pickedIds.add(p.id);
      picker.lastIds = new Set(picker.spin.picked.map((p) => p.id)); // they sit out the next pick (if that rule is on)
      picker.history.push(picker.spin.picked.map((p) => p.name));
      fx('pickerDone', { names: picker.spin.picked.map((p) => p.name) });
      broadcastPicker();
    }, PICK_MS);
  }));
}

// Switch what the TV shows and tell every screen
const GAMES = ['home', 'auction', 'wheel', 'bingo', 'picker'];
// Pause whatever is running in a game when the TV leaves it. The host continues it with the usual buttons.
function pauseGame(g) {
  if (g === 'bingo' && bingo.autoRunning) {
    bingo.rereadOnResume = !!bingo.reading; // cut off mid-read: say that number again on Continue
    bingoStopAuto();
    bingo.speaking = null;
    fx('bingoStopVoice');
  } else if (g === 'bingo' && bingo.speaking) {
    bingo.speaking = null;
    fx('bingoStopVoice');
  }
  if (g === 'auction' && isLive() && round.endsAt) {
    round.pausedMs = Math.max(1000, round.endsAt - Date.now());
    round.endsAt = null;
    clearTimer();
  }
}
function setActiveGame(g) {
  if (!GAMES.includes(g)) return;
  if (activeGame !== g) {
    pauseGame(activeGame); // leaving a game (e.g. going Home) pauses it, so nothing keeps running off-screen
    activeGame = g;
    fx('switchGame', { game: g });
  }
  broadcast();
  broadcastWheel();
  broadcastBingo();
  broadcastPicker();
}

// ---------------- Bingo state ----------------
const BINGO_PATTERNS = ['line', 'corners', 'full', 'h', 'custom'];
const bingoLetter = (n) => (n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O');
function shuffledBag() {
  const a = Array.from({ length: 75 }, (_, i) => i + 1);
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const bingo = {
  round: 1,
  pattern: 'line',
  repeat: 2, // how many times the TV says each number: 0 (off) to 3
  gapMs: 1000, // pause between reads: 0.5, 1, 2 or 3 s
  speed: 1, // voice speed: 1 (regular) or 1.5 (a little faster)
  tvSpanish: true, // does the TV have a Spanish voice?
  rereadOnResume: false, // paused in the middle of reading: say that number again when continuing
  speaking: null, // callId the TV is reading right now (manual or automatic)
  oops: null, // what to do if the host says "Oops, not a Bingo": { reread, resumeAuto }
  spanish: false, // also say it in Spanish
  order: 'grouped', // 'grouped' = all English then all Spanish; 'alternate' = English, Spanish, English, Spanish
  customCells: [0, 6, 12, 18, 24, 4, 8, 16, 20], // host-drawn pattern (squares 0-24, 12 = FREE)
  customName: '',
  // Automatic calling: a new number every autoMs while autoRunning
  autoMs: 2000, // pause after each number is read out: 0.5, 1, 2 or 3 s
  reading: null, // callId being read out right now (automatic mode)
  autoRunning: false,
  nextAt: null,
  bag: shuffledBag(),
  called: [], // numbers in the order they were called
  winner: null, // { who, at }
  callId: 0,
};
function broadcastBingo() {
  io.to(['tv', 'host', 'wheelhost', 'bingohost']).emit('bingoState', {
    round: bingo.round,
    pattern: bingo.pattern,
    repeat: bingo.repeat,
    gapMs: bingo.gapMs,
    speed: bingo.speed,
    tvSpanish: bingo.tvSpanish,
    spanish: bingo.spanish,
    order: bingo.order,
    customCells: bingo.customCells,
    customName: bingo.customName,
    called: bingo.called,
    left: bingo.bag.length,
    winner: bingo.winner,
    callId: bingo.callId,
    auto: { running: bingo.autoRunning, ms: bingo.autoMs, effMs: effAutoMs(), nextAt: bingo.nextAt, reading: !!bingo.reading, reread: bingo.rereadOnResume },
    activeGame,
    serverNow: Date.now(),
  });
}

// Call the next number (used by the button and by automatic calling)
function bingoCallNext() {
  if (!bingo.bag.length) return false;
  if (bingo.winner) bingo.winner = null; // keep playing after a bingo
  const n = bingo.bag.pop();
  bingo.called.push(n);
  bingo.callId += 1;
  if (activeGame !== 'bingo') setActiveGame('bingo');
  fx('bingoCall', { n, letter: bingoLetter(n), ...voiceOpts(), callId: bingo.callId });
  markSpeaking();
  return true;
}
// Remember a number is being read until the TV says it's done (or a safe estimate passes)
let speakingTimer = null;
function markSpeaking() {
  const id = bingo.callId;
  bingo.speaking = effRepeat() ? id : null;
  clearTimeout(speakingTimer);
  if (!bingo.speaking) return;
  const reads = readsPerCall();
  speakingTimer = setTimeout(() => { if (bingo.speaking === id) bingo.speaking = null; }, 450 + reads * 2500 + (reads - 1) * effGap() + 2500);
}
// Speed Bingo reads each number once with short pauses (the host's own settings come back when it's off)
const effRepeat = () => bingo.repeat;
const effGap = () => bingo.gapMs;
const effAutoMs = () => bingo.autoMs;
const readsPerCall = () => effRepeat() * (bingo.spanish && bingo.tvSpanish ? 2 : 1);
const voiceOpts = () => ({ repeat: effRepeat(), speed: bingo.speed, gapMs: effGap(), spanish: bingo.spanish, order: bingo.order });
let bingoAutoTimer = null;
// After a number is called, wait until the TV has finished reading it out,
// then wait the host's chosen pause (1-5 s) before calling the next one.
function bingoAfterCall() {
  clearTimeout(bingoAutoTimer);
  if (!bingo.autoRunning) return;
  const id = bingo.callId;
  bingo.reading = id;
  bingo.nextAt = null;
  // If no TV reports back (no TV open, or voice off), estimate how long reading takes
  // (the TV normally reports back much sooner; this is only a backup so the game never gets stuck)
  const reads = readsPerCall();
  const estimate = reads ? 450 + reads * 5000 + (reads - 1) * effGap() : 300;
  bingoAutoTimer = setTimeout(() => bingoSpoken(id), estimate + 1500);
}
function bingoSpoken(id) {
  if (!bingo.autoRunning || bingo.reading !== id) return;
  bingo.reading = null;
  const pause = effAutoMs();
  bingo.nextAt = Date.now() + pause;
  clearTimeout(bingoAutoTimer);
  bingoAutoTimer = setTimeout(() => {
    if (!bingo.autoRunning) return;
    if (!bingoCallNext()) { bingoStopAuto(); fx('bingoAutoDone'); }
    else if (!bingo.bag.length) bingoStopAuto(); // that was the last number
    else bingoAfterCall();
    broadcastBingo();
  }, pause);
  broadcastBingo();
}
function bingoStopAuto() {
  bingo.autoRunning = false;
  bingo.nextAt = null;
  bingo.reading = null;
  clearTimeout(bingoAutoTimer);
}

// Bingo controls (host key required)
function registerBingo(socket) {
  const act = (fn) => (data) => { try { fn(data || {}); } catch (e) { console.error(e); } broadcastBingo(); };
  socket.on('bingo:showOnTv', () => setActiveGame('bingo'));
  socket.on('bingo:newGame', act(() => {
    bingoStopAuto();
    bingo.rereadOnResume = false;
    bingo.round = 1;
    bingo.bag = shuffledBag();
    bingo.called = [];
    bingo.winner = null;
    bingo.callId += 1;
    setActiveGame('bingo');
    fx('bingoNew', { round: 1 });
  }));
  socket.on('bingo:newRound', act(() => {
    bingoStopAuto();
    bingo.rereadOnResume = false;
    bingo.round += 1;
    bingo.bag = shuffledBag();
    bingo.called = [];
    bingo.winner = null;
    bingo.callId += 1;
    setActiveGame('bingo');
    fx('bingoNew', { round: bingo.round });
  }));
  socket.on('bingo:pattern', act(({ pattern }) => {
    if (!BINGO_PATTERNS.includes(pattern)) return;
    bingo.pattern = pattern;
    fx('bingoPattern', { pattern });
  }));
  // Host draws their own winning pattern
  socket.on('bingo:custom', act(({ cells, name }) => {
    if (Array.isArray(cells)) {
      bingo.customCells = [...new Set(cells.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 24))].sort((a, b) => a - b);
    }
    if (typeof name === 'string') bingo.customName = Array.from(name.replace(/\s+/g, ' ').trim()).slice(0, 24).join('');
    bingo.pattern = 'custom';
  }));
  socket.on('bingo:voice', act(({ gapMs, spanish, order, speed }) => {
    if (speed !== undefined && [1, 1.5].includes(Number(speed))) bingo.speed = Number(speed);
    if (gapMs !== undefined) { const g = Math.round(Number(gapMs)); if ([500, 1000, 2000, 3000].includes(g)) bingo.gapMs = g; }
    if (spanish !== undefined) bingo.spanish = !!spanish;
    if (order === 'grouped' || order === 'alternate') bingo.order = order;
  }));
  socket.on('bingo:repeat', act(({ times }) => {
    const t = Math.round(Number(times));
    if (t >= 0 && t <= 3) bingo.repeat = t;
  }));
  socket.on('bingo:next', act(() => {
    bingo.rereadOnResume = false;
    if (!bingoCallNext()) return hostToast(socket, 'All 75 numbers have been called');
    if (bingo.autoRunning) bingoAfterCall(); // calling by hand restarts the wait
  }));
  // ---- Automatic calling ----
  socket.on('bingo:autoStart', act(() => {
    const last = bingo.called[bingo.called.length - 1];
    if (bingo.rereadOnResume && last) {
      // it was paused (or BINGO! was pressed) mid-read: read that same number again, then carry on
      bingo.rereadOnResume = false;
      bingo.winner = null; bingo.oops = null; // continuing means it wasn't a bingo
      bingo.autoRunning = true;
      bingo.callId += 1;
      fx('bingoCall', { n: last, letter: bingoLetter(last), ...voiceOpts(), callId: bingo.callId, reread: true });
      markSpeaking();
      bingoAfterCall();
      return;
    }
    if (!bingo.bag.length) return hostToast(socket, 'All 75 numbers have been called. Start a new round.');
    bingo.autoRunning = true;
    bingoCallNext(); // next number right away
    if (bingo.bag.length) bingoAfterCall(); else bingoStopAuto();
  }));
  // Pause stops everything immediately, including a number being read out
  socket.on('bingo:autoPause', act(() => {
    bingo.rereadOnResume = !!bingo.reading; // was it still being read?
    bingoStopAuto();
    bingo.speaking = null;
    fx('bingoStopVoice');
  }));
  socket.on('bingo:autoInterval', act(({ seconds }) => {
    const ms = Math.round(Number(seconds) * 1000);
    if (![500, 1000, 2000, 3000].includes(ms)) return hostToast(socket, 'Pick 0.5, 1, 2 or 3 seconds');
    bingo.autoMs = ms;
    if (bingo.autoRunning && bingo.nextAt) { bingo.reading = bingo.callId; bingoSpoken(bingo.callId); } // apply right away
  }));
  socket.on('bingo:sayAgain', act(() => {
    const n = bingo.called[bingo.called.length - 1];
    if (!n) return;
    fx('bingoCall', { n, letter: bingoLetter(n), ...voiceOpts(), repeat: Math.max(1, bingo.repeat), again: true, callId: bingo.callId });
  }));
  socket.on('bingo:undo', act(() => {
    const n = bingo.called.pop();
    if (bingo.autoRunning) { bingo.callId += 1; bingo.reading = bingo.callId; bingoSpoken(bingo.callId); }
    if (!n) return;
    bingo.bag.splice(crypto.randomInt(bingo.bag.length + 1), 0, n); // back into the bag at a random spot
    bingo.callId += 1;
    hostToast(socket, `Took back ${bingoLetter(n)} ${n}`);
  }));
  socket.on('bingo:winner', act(({ who }) => {
    // stop everything right away (voice too) so the card can be checked
    bingo.oops = { reread: !!bingo.speaking, resumeAuto: bingo.autoRunning };
    bingoStopAuto();
    bingo.rereadOnResume = bingo.oops.reread; // "Continue automatic" also re-reads a cut-off number
    bingo.speaking = null;
    fx('bingoStopVoice');
    bingo.winner = { who: cleanName(who || ''), at: Date.now() };
    fx('bingoWin', { who: bingo.winner.who });
  }));
  // "Oops, not a Bingo": back to the same game; re-read the number if it was cut off, resume automatic if it was on
  socket.on('bingo:dismissWinner', act(() => {
    bingo.winner = null;
    const o = bingo.oops || {}; bingo.oops = null;
    bingo.rereadOnResume = false; // handled here
    const last = bingo.called[bingo.called.length - 1];
    if (o.reread && last) {
      bingo.callId += 1;
      fx('bingoCall', { n: last, letter: bingoLetter(last), ...voiceOpts(), callId: bingo.callId, reread: true });
      markSpeaking();
      if (o.resumeAuto) { bingo.autoRunning = true; bingoAfterCall(); }
    } else if (o.resumeAuto && bingo.bag.length) {
      bingo.autoRunning = true;
      bingo.reading = bingo.callId;
      bingoSpoken(bingo.callId); // wait the usual pause, then the next number
    }
  }));
}

function broadcastWheel() {
  io.to(['tv', 'host', 'wheelhost', 'bingohost']).emit('wheelState', {
    items: wheel.items,
    restorable: !wheelTouched, // nothing set up since the server started
    slices: wheelSlices(),
    specials: wheel.specials,
    specialsStay: wheel.specialsStay,
    theme: wheel.theme,
    stealReady: stealReady(),
    restAngle: wheel.restAngle,
    spin: wheel.spin,
    results: wheel.results.slice(-100),
    activeGame,
    max: WHEEL_MAX_ITEMS,
    serverNow: Date.now(),
  });
}
// round: { number, item, current, state: open|locked|sold|cancelled, leader, endsAt, endReason }
let round = null;
let roundCount = 0;
let history = []; // { number, item, winner, amount }
let timerHandle = null;

const toInt = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : null;
};
// Nickname rules: up to 10 regular characters (letters incl. accents, numbers, spaces, - ' .)
// PLUS up to 2 emoji. Each emoji counts once, even combined ones like 👨‍👩‍👧 or 👍🏽.
const NICK_TEXT_MAX = 10, NICK_EMOJI_MAX = 2;
function splitGraphemes(v) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(v), (x) => x.segment);
  }
  return Array.from(v);
}
const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(g);
const isText = (g) => /^[\p{L}\p{M}\p{N} .'\-]+$/u.test(g);
function nickParts(v) {
  let text = 0, emoji = 0, out = '', dropped = null;
  for (const g of splitGraphemes(String(v || '').replace(/\s+/g, ' '))) {
    if (isEmoji(g)) {
      if (emoji < NICK_EMOJI_MAX) { out += g; emoji++; } else dropped = dropped || 'emoji';
    } else if (isText(g)) {
      if (g === ' ' && (out === '' || out.endsWith(' '))) continue;
      if (text < NICK_TEXT_MAX) { out += g; text++; } else dropped = dropped || 'text';
    } else dropped = dropped || 'symbol';
  }
  return { value: out, text, emoji, dropped };
}
const cleanName = (s) => nickParts(s).value.trim();
const nameTaken = (name, exceptToken) =>
  [...players.values()].some((p) => p.token !== exceptToken && p.name.toLowerCase() === name.toLowerCase());
const isLive = () => round && (round.state === 'open' || round.state === 'locked');
const isFrozen = () => isLive() && round.endsAt && round.endsAt - Date.now() <= FREEZE_MS;

// Sound / animation cues for the TV and host screens
const fx = (type, data = {}) => io.to(['tv', 'host', 'wheelhost', 'bingohost']).emit('fx', { type, ...data });

// ---------------- Timer ----------------
function clearTimer() {
  clearTimeout(timerHandle);
  timerHandle = null;
}
function scheduleTimer() {
  clearTimer();
  if (!isLive() || !round.endsAt) return;
  timerHandle = setTimeout(onTimeUp, Math.max(0, round.endsAt - Date.now()));
}
// Remember how a round looked just before it ended, so the host can go back to it
function saveUndo() {
  round.undo = {
    state: round.state,
    leader: round.leader ? { ...round.leader } : null,
    remainingMs: round.endsAt ? Math.max(0, round.endsAt - Date.now()) : round.pausedMs || 0,
    wasPaused: !round.endsAt && !!round.pausedMs,
    historyLen: history.length,
  };
}

function onTimeUp() {
  timerHandle = null;
  if (!isLive()) return;
  if (round.endsAt && round.endsAt - Date.now() > 50) return scheduleTimer(); // time was added
  if (round.leader) {
    sell(true);
  } else {
    saveUndo();
    round.state = 'cancelled';
    round.endReason = 'nobids';
    fx('nobids');
  }
  broadcast();
}

// The bidding rules, used by phones and by the host bidding for someone without a phone
function tryBid(p, amount) {
  if (game.status !== 'running' || !round) return { ok: false, error: 'No auction right now' };
  if (round.state !== 'open') {
    return { ok: false, error: round.state === 'locked' ? `Too late — ${round.leader.name} locked it in` : 'Bidding is closed' };
  }
  if (isFrozen()) return { ok: false, error: 'Final 5 seconds — bidding is closed' };
  if (toInt(amount) !== round.current) return { ok: false, error: 'The price just changed — check the new amount' };
  if (round.leader && round.leader.id === p.id && !leaderCanRebid) return { ok: false, error: `${p.name} is already winning` };
  if (p.money < round.current) return { ok: false, error: `${p.name} doesn't have enough 💰 to bid $${round.current}` };
  const why = blockReason(p);
  // Blocked: the phone just sees an ordinary "didn't go through" (it never says they're blocked)
  if (why) return { ok: false, error: "Bid didn't go through — try again", hostError: `🚫 ${p.name} can't win this round (${why})` };
  round.leader = { id: p.id, name: p.name, amount: round.current };
  round.state = 'locked';
  fx('lock', { name: p.name, amount: round.current });
  return { ok: true };
}

function sell(auto = false) {
  if (!isLive() || !round.leader) return false;
  saveUndo();
  const p = byPublicId.get(round.leader.id);
  if (p) p.money = Math.max(0, p.money - round.leader.amount);
  round.state = 'sold';
  round.endReason = auto ? 'timeup' : 'host';
  if (p) p.wins = (p.wins || 0) + 1;
  history.push({ number: round.number, item: round.item, winner: round.leader.name, winnerId: round.leader.id, amount: round.leader.amount });
  clearTimer();
  fx('sold', { name: round.leader.name, amount: round.leader.amount, auto });
  return true;
}

function publicRound() {
  if (!round) return null;
  return {
    number: round.number,
    item: round.item,
    current: round.current,
    state: round.state,
    leader: round.leader ? { ...round.leader } : null,
    endsAt: round.endsAt,
    canUndo: !!round.undo && (round.state === 'sold' || round.state === 'cancelled'),
    timerTotal: round.timerTotal,
    pausedMs: round.pausedMs || null, // time left while the host has the timer paused
    winnerMoney: round.state === 'sold' && round.leader && byPublicId.get(round.leader.id) ? byPublicId.get(round.leader.id).money : null,
    endReason: round.endReason || null,
  };
}

function playerList() {
  return [...players.values()].map((p) => ({
    id: p.id,
    name: p.name,
    money: p.money,
    wins: p.wins || 0,
    connected: p.connected,
    manual: !!p.manual,
    joinedAt: p.joinedAt,
  }));
}

// Final ranking: most items won first; ties go to whoever has more money left
const rankPlayers = (list) => [...list].sort((a, b) => b.wins - a.wins || b.money - a.money || a.name.localeCompare(b.name));

let pending = false;
function broadcast() {
  if (pending) return;
  pending = true;
  setImmediate(() => {
    pending = false;
    const list = playerList();
    const base = {
      leaderCanRebid,
      activeGame,
      status: game.status,
      round: publicRound(),
      playerCount: list.length,
      onlineCount: list.filter((p) => p.connected).length,
      history: history.slice(-12),
      freezeMs: FREEZE_MS,
      serverNow: Date.now(),
      gameCode,
    };
    io.to('tv').emit('hostState', { ...base, players: list, joinUrl: joinUrl(), maxPlayers: MAX_PLAYERS });
    // only host screens learn who is blocked
    const hostList = list.map((p) => {
      const full = byPublicId.get(p.id);
      return { ...p, blocked: full ? blockReason(full) : null, blockedByHost: !!(full && full.blockRound && full.blockRound === upcomingRound()) };
    });
    io.to('host').emit('hostState', { ...base, players: hostList, fair, joinUrl: joinUrl(), maxPlayers: MAX_PLAYERS });

    const standings =
      game.status === 'ended'
        ? rankPlayers(list).map((p) => ({ name: p.name, money: p.money, wins: p.wins }))
        : null;
    io.to('players').emit('state', { ...base, standings });
    for (const p of players.values()) {
      if (p.socketId) io.to(p.socketId).emit('me', { id: p.id, name: p.name, money: p.money });
    }
  });
}

function hostToast(socket, msg) {
  socket.emit('toast', msg);
}

function dropLeaderIfRemoved(p) {
  if (round && round.leader && round.leader.id === p.id && round.state !== 'sold') {
    round.leader = null;
    if (round.state === 'locked') round.state = 'open';
  }
}

// Spin the Wheel controls (host key required)
function registerWheel(socket) {
  const won = (fn) => (data) => { wheelTouched = true; fn(data || {}); broadcastWheel(); };
  // A host screen puts back the wheel it saved on its device, after the app restarted and lost it
  socket.on('wheel:restore', (data = {}) => {
    if (wheelTouched || wheel.items.length || wheel.results.length) return;
    const items = (Array.isArray(data.items) ? data.items : []).map(cleanPrize).filter(Boolean).slice(0, WHEEL_MAX_ITEMS);
    const results = (Array.isArray(data.results) ? data.results : []).slice(-100)
      .map((r) => ({ text: cleanPrize(r && r.text), who: r && r.who ? String(r.who).slice(0, 40) : '' })).filter((r) => r.text);
    if (!items.length && !results.length) return;
    wheelTouched = true;
    wheel.items = items.map((text) => ({ id: crypto.randomBytes(5).toString('hex'), text }));
    wheel.results = results;
    const sp = data.specials || {};
    for (const k of ['skip', 'steal']) {
      if (!sp[k]) continue;
      wheel.specials[k].on = !!sp[k].on;
      const c = Math.round(Number(sp[k].count)); if (c >= 1 && c <= SPECIAL_MAX) wheel.specials[k].count = c;
      const u = Math.round(Number(sp[k].used)); wheel.specials[k].used = u >= 0 && u <= wheel.specials[k].count ? u : 0;
    }
    if (typeof data.specialsStay === 'boolean') wheel.specialsStay = data.specialsStay;
    if (['rainbow', 'random', 'green', 'blue', 'purple', 'pink', 'orange', 'yellow', 'teal'].includes(data.theme)) wheel.theme = data.theme;
    hostToast(socket, '🎡 Your wheel is back, just like you left it');
    broadcastWheel();
  });
  socket.on('wheel:add', won(({ texts }) => {
    const list = (Array.isArray(texts) ? texts : [texts]).map(cleanPrize).filter(Boolean);
    let added = 0;
    for (const t of list) {
      if (wheel.items.length >= WHEEL_MAX_ITEMS) { hostToast(socket, `The wheel holds up to ${WHEEL_MAX_ITEMS} prizes`); break; }
      wheel.items.push({ id: crypto.randomBytes(5).toString('hex'), text: t });
      added++;
    }
    if (added) fx('wheelAdd');
  }));
  socket.on('wheel:remove', won(({ id }) => {
    if (wheelSpinning()) return hostToast(socket, 'Wait for the wheel to stop');
    wheel.items = wheel.items.filter((i) => i.id !== id);
    if (wheel.spin && wheel.spin.done) wheel.spin = null;
  }));
  socket.on('wheel:clear', won(() => {
    if (wheelSpinning()) return hostToast(socket, 'Wait for the wheel to stop');
    wheel.items = [];
    wheel.spin = null; // nothing left showing on the wheel
    wheel.specials.skip.used = 0; wheel.specials.steal.used = 0;
  }));
  socket.on('wheel:clearResults', won(() => { wheel.results = []; }));
  socket.on('wheel:specials', won(({ kind, on, count }) => {
    if (!wheel.specials[kind]) return;
    if (wheelSpinning()) return hostToast(socket, 'Wait for the wheel to stop');
    if (wheel.spin && wheel.spin.done) wheel.spin = null; // show the updated wheel right away
    if (on !== undefined) { wheel.specials[kind].on = !!on; wheel.specials[kind].used = 0; }
    if (count !== undefined) {
      const c = Math.round(Number(count));
      if (c >= 1 && c <= SPECIAL_MAX) { wheel.specials[kind].count = c; wheel.specials[kind].used = 0; }
    }
  }));
  socket.on('wheel:theme', won(({ theme }) => {
    if (!['rainbow', 'random', 'green', 'blue', 'purple', 'pink', 'orange', 'yellow', 'teal'].includes(theme)) return;
    if (wheelSpinning()) return hostToast(socket, 'Wait for the wheel to stop');
    wheel.theme = theme;
  }));
  socket.on('wheel:specialsStay', won(({ stay }) => {
    if (wheelSpinning()) return hostToast(socket, 'Wait for the wheel to stop');
    if (wheel.spin && wheel.spin.done) wheel.spin = null;
    wheel.specialsStay = !!stay;
    wheel.specials.skip.used = 0; wheel.specials.steal.used = 0; // start again with the full number
  }));
  socket.on('wheel:dismiss', won(() => { if (wheel.spin && wheel.spin.done) wheel.spin = null; }));
  socket.on('wheel:spin', won(({ who }) => {
    if (wheelSpinning()) return;
    if (!wheel.items.length) return hostToast(socket, 'Add at least one prize first');
    const slices = wheelSlices();
    // every slice can land, except "Steal a prize" before anyone has won a real prize
    const ok = slices.map((it, i) => i).filter((i) => slices[i].kind !== 'steal' || stealReady());
    setActiveGame('wheel');
    fx('wheelStart');
    const n = slices.length;
    const seg = (Math.PI * 2) / n;
    const winnerIndex = ok[crypto.randomInt(ok.length)];
    const frac = 0.15 + Math.random() * 0.7; // land somewhere inside the slice, not on a line
    const TAU = Math.PI * 2;
    const mod = (x) => ((x % TAU) + TAU) % TAU;
    const target = mod(TAU - (winnerIndex + frac) * seg);
    const startAngle = wheel.restAngle;
    const turns = 5 + crypto.randomInt(3);
    const endAngle = startAngle + turns * TAU + mod(target - mod(startAngle));
    wheel.spin = {
      id: crypto.randomBytes(4).toString('hex'),
      items: slices,
      winnerIndex,
      startAngle,
      endAngle,
      duration: SPIN_MS,
      startedAt: Date.now(),
      done: false,
      who: cleanName(who || ''),
    };
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      const sp = wheel.spin;
      if (!sp || sp.done) return;
      const prize = sp.items[sp.winnerIndex];
      wheel.restAngle = sp.endAngle % TAU;
      if (prize.kind && !wheel.specialsStay) wheel.specials[prize.kind].used++; // comes off the wheel
      if (!prize.kind) {
        wheel.items = wheel.items.filter((i) => i.id !== prize.id); // a prize can only be won once
        wheel.results.push({ text: prize.text, who: sp.who });
      }
      // when a prize comes off, the slices shift: keep the wheel resting where it landed
      sp.done = true;
      sp.prize = prize.text;
      sp.kind = prize.kind || null;
      fx('wheelWin', { text: prize.text, who: sp.who, kind: sp.kind });
      broadcastWheel();
    }, SPIN_MS);
  }));

  socket.on('wheel:showOnTv', () => setActiveGame('wheel'));
}

// ---------------- Sockets ----------------
io.on('connection', (socket) => {
  const auth = socket.handshake.auth || {};
  socket.emit('build', BUILD);

  // ===== TV (read-only display) =====
  if (auth.role === 'tv') {
    socket.join('tv');
    socket.on('bingo:voices', ({ es } = {}) => {
      if (bingo.tvSpanish !== !!es) { bingo.tvSpanish = !!es; broadcastBingo(); }
    });
    socket.on('bingo:spoken', ({ callId } = {}) => {
      if (callId === bingo.speaking) bingo.speaking = null;
      if (callId === bingo.reading) bingoSpoken(callId);
    });
    broadcast();
    broadcastWheel();
    broadcastBingo();
    broadcastPicker();
    return;
  }

  // ===== RANDOM PICKER PLAYER (separate from Auction Night) =====
  if (auth.role === 'pickplayer') {
    let pme = null;
    socket.on('pick:join', ({ token, name, code } = {}, ack = () => {}) => {
      if (token && pickerPlayers.has(token)) {
        pme = pickerPlayers.get(token);
        pme.socketId = socket.id; pme.connected = true;
        socket.join('pickplayers');
        ack({ ok: true, token: pme.token });
        return broadcastPicker();
      }
      if (String(code || '').trim().toUpperCase() !== pickerCode) {
        return ack({ ok: false, expired: true, error: 'This QR code is from an old game room. Scan the new code on the TV.' });
      }
      const n = cleanName(name);
      if (!n) return ack({ ok: false, error: 'Pick a nickname' });
      if (pickerPlayers.size >= MAX_PLAYERS) return ack({ ok: false, error: 'The room is full (100 people)' });
      if ([...pickerPlayers.values()].some((p) => p.name.toLowerCase() === n.toLowerCase())) return ack({ ok: false, error: 'That nickname is taken' });
      const t = crypto.randomBytes(16).toString('hex');
      pme = { token: t, id: crypto.randomBytes(6).toString('hex'), name: n, socketId: socket.id, connected: true, joinedAt: Date.now() };
      pickerPlayers.set(t, pme); pickerById.set(pme.id, pme);
      socket.join('pickplayers');
      ack({ ok: true, token: t });
      fx('join', { name: n });
      broadcastPicker();
    });
    socket.on('pick:leave', () => {
      if (!pme) return;
      pickerPlayers.delete(pme.token); pickerById.delete(pme.id); picker.pickedIds.delete(pme.id);
      pme = null; broadcastPicker();
    });
    socket.on('disconnect', () => {
      if (pme && pickerPlayers.has(pme.token) && pme.socketId === socket.id) { pme.connected = false; pme.socketId = null; broadcastPicker(); }
    });
    return;
  }

  // ===== HOST =====
  if (auth.role === 'host') {
    const deny = (reason) => {
      socket.emit('hostDenied', reason);
      setTimeout(() => socket.disconnect(true), 500); // give the message time to arrive
    };
    const k = normKey(auth.key);
    if (!HOST_KEY) {
      if (!auth.create) return deny('nokey');
      if (k.length < 4) return deny('short');
      HOST_KEY = k; // first host to create a key owns the controls
      console.log('Host key created on the host screen.');
    } else if (k !== HOST_KEY) {
      return deny('wrong');
    }
    socket.join('host');
    broadcast();
    broadcastWheel();
    broadcastBingo();
    broadcastPicker();

    const on = (evt, fn) =>
      socket.on(evt, (data = {}) => {
        try {
          fn(data || {});
        } catch (e) {
          console.error(evt, e);
        }
        broadcast();
      });

    on('host:startGame', () => {
      if (game.status !== 'running') fx('gameStart');
      game.status = 'running';
    });
    on('host:endGame', () => {
      if (isLive()) {
        round.state = 'cancelled';
        round.endReason = 'host';
      }
      clearTimer();
      game.status = 'ended';
      fx('gameEnd');
    });
    // New game: rounds, money and sold items start over. Same room, same QR code, everyone stays.
    on('host:newGame', () => {
      resetAuction();
      fx('newGame');
    });
    // Logging out closes the room: everyone leaves and the next room gets a new QR code
    on('host:closeRoom', () => closeRoom());

    // Which game is on the TV
    on('host:showGame', ({ game: g }) => setActiveGame(g));

    registerWheel(socket);
    registerBingo(socket);
    registerPicker(socket);

    // --- money ---
    on('host:setAll', ({ amount }) => {
      const a = toInt(amount);
      if (a === null || a < 0) return hostToast(socket, 'Enter a valid amount');
      for (const p of players.values()) p.money = a;
      hostToast(socket, `Everyone now has $${a}`);
      fx('money');
    });
    on('host:addAll', ({ amount }) => {
      const a = toInt(amount);
      if (a === null || a === 0) return hostToast(socket, 'Enter a valid amount');
      for (const p of players.values()) p.money = Math.max(0, p.money + a);
      hostToast(socket, `${a > 0 ? 'Gave' : 'Took'} $${Math.abs(a)} ${a > 0 ? 'to' : 'from'} everyone`);
      fx('money');
    });
    on('host:adjust', ({ id, amount }) => {
      const p = byPublicId.get(id);
      const a = toInt(amount);
      if (!p || a === null || a === 0) return;
      p.money = Math.max(0, p.money + a);
    });
    // Checked players: give, take or set the same amount for all of them at once
    on('host:moneyMany', ({ ids, amount, mode }) => {
      const a = toInt(amount);
      const list = (Array.isArray(ids) ? ids : []).map((id) => byPublicId.get(id)).filter(Boolean);
      if (!list.length) return hostToast(socket, 'Check at least one player first');
      if (a === null || a < 0 || (mode !== 'set' && a === 0)) return hostToast(socket, 'Enter a valid amount');
      for (const p of list) p.money = mode === 'set' ? a : Math.max(0, p.money + (mode === 'sub' ? -a : a));
      const who = `${list.length} player${list.length === 1 ? '' : 's'}`;
      hostToast(socket, mode === 'set' ? `Set ${who} to $${a}` : mode === 'sub' ? `Took $${a} from ${who}` : `Gave $${a} to ${who}`);
      fx('money');
    });
    on('host:setMoney', ({ id, amount }) => {
      const p = byPublicId.get(id);
      const a = toInt(amount);
      if (!p || a === null || a < 0) return;
      p.money = a;
    });
    // Add players by name (for people without a phone). The host bids for them.
    on('host:addPlayers', ({ names }) => {
      const list = (Array.isArray(names) ? names : [names]).map((n) => cleanName(n)).filter(Boolean);
      const taken = [];
      for (const n of list) {
        if (players.size >= MAX_PLAYERS) { hostToast(socket, 'The game is full (100 players)'); break; }
        if (nameTaken(n)) { taken.push(n); continue; }
        const t = 'manual-' + crypto.randomBytes(12).toString('hex');
        const p = { token: t, id: crypto.randomBytes(6).toString('hex'), name: n, money: 0, wins: 0, socketId: null, connected: true, manual: true, joinedAt: Date.now() };
        players.set(t, p); byPublicId.set(p.id, p);
        fx('join', { name: n });
      }
      if (taken.length) hostToast(socket, `Already playing: ${taken.join(', ')}`);
    });
    on('host:bidFor', ({ id }) => {
      const p = byPublicId.get(id);
      if (!p || !round) return;
      const res = tryBid(p, round.current);
      if (!res.ok) hostToast(socket, res.hostError || res.error);
    });
    on('host:kick', ({ id }) => {
      const p = byPublicId.get(id);
      if (!p) return;
      if (p.socketId) io.to(p.socketId).emit('kicked', 'You were removed by the host.');
      players.delete(p.token);
      byPublicId.delete(p.id);
      dropLeaderIfRemoved(p);
    });

    // Remove every player (same room and QR code; they can scan and join again)
    on('host:removeAll', () => {
      if (isLive()) return socket.emit('toast', 'End or cancel the round first');
      for (const p of players.values()) {
        if (p.socketId) io.to(p.socketId).emit('kicked', 'The host cleared the player list. Scan the QR code on the TV to join again.');
      }
      players.clear();
      byPublicId.clear();
    });

    // --- auction ---
    on('host:startRound', ({ amount, item, seconds }) => {
      const a = toInt(amount);
      const secs = toInt(seconds) || 0;
      if (game.status !== 'running') return hostToast(socket, 'Start the game first');
      if (a === null || a < 0) return hostToast(socket, 'Enter a starting bid');
      if (secs < 0 || secs > MAX_TIMER_SEC) return hostToast(socket, 'Timer must be under 60 minutes');
      roundCount += 1;
      round = {
        number: roundCount,
        item: String(item || '').trim().slice(0, 40),
        current: a,
        state: 'open',
        leader: null,
        endsAt: secs > 0 ? Date.now() + secs * 1000 : null,
        timerTotal: secs > 0 ? secs * 1000 : null,
        pausedMs: null,
        endReason: null,
      };
      scheduleTimer();
      fx('roundStart');
    });
    on('host:addTime', ({ seconds }) => {
      const s = toInt(seconds);
      if (!isLive()) return hostToast(socket, 'No auction running');
      if (!s || s <= 0 || s > MAX_TIMER_SEC) return hostToast(socket, 'Enter a valid time');
      if (round.pausedMs) { // timer is paused: add to the time that's waiting
        round.pausedMs = Math.min(round.pausedMs + s * 1000, MAX_TIMER_SEC * 1000);
        round.timerTotal = Math.max(round.timerTotal || 0, round.pausedMs);
        return fx('timeAdded');
      }
      const base = round.endsAt && round.endsAt > Date.now() ? round.endsAt : Date.now();
      round.endsAt = Math.min(base + s * 1000, Date.now() + MAX_TIMER_SEC * 1000);
      round.timerTotal = Math.max(round.timerTotal || 0, round.endsAt - Date.now());
      scheduleTimer();
      fx('timeAdded');
    });
    // Pause keeps the time that's left; Resume picks up from there
    const pauseTimer = () => {
      if (!isLive() || !round.endsAt) return;
      round.pausedMs = Math.max(1000, round.endsAt - Date.now());
      round.endsAt = null;
      clearTimer();
      fx('timerPause');
    };
    on('host:pauseTimer', pauseTimer);
    on('host:stopTimer', pauseTimer); // older host screens
    on('host:resumeTimer', () => {
      if (!isLive() || !round.pausedMs) return;
      round.endsAt = Date.now() + round.pausedMs;
      round.pausedMs = null;
      scheduleTimer();
      fx('timeAdded');
    });
    on('host:raise', ({ amount }) => {
      const a = toInt(amount);
      if (!isLive()) return;
      if (a === null || a <= 0) return hostToast(socket, 'Raise must be more than $0');
      round.current += a;
      round.state = 'open';
      fx('raise');
    });
    on('host:setBid', ({ amount }) => {
      const a = toInt(amount);
      if (!isLive() || a === null || a < 0) return;
      if (round.leader && a <= round.leader.amount) return hostToast(socket, `Must be above the locked bid of $${round.leader.amount}`);
      round.current = a;
      round.state = 'open';
      fx('raise');
    });
    on('host:sold', () => {
      if (!sell(false)) hostToast(socket, 'Nobody has locked a bid yet');
    });
    // End the round right now with no winner (nobody has bid)
    on('host:endNoWinner', () => {
      if (!isLive()) return;
      saveUndo();
      round.state = 'cancelled';
      round.endReason = 'host';
      clearTimer();
      fx('cancel');
    });
    // Oops: go back to the round as it was before SOLD / ending it
    on('host:undoEnd', () => {
      if (!round || !round.undo || !(round.state === 'sold' || round.state === 'cancelled')) return;
      const u = round.undo;
      if (round.state === 'sold' && round.leader) {
        const p = byPublicId.get(round.leader.id);
        if (p) { p.money += round.leader.amount; p.wins = Math.max(0, (p.wins || 0) - 1); }
        if (history.length > u.historyLen) history.length = u.historyLen;
      }
      round.state = u.state;
      round.leader = u.leader;
      round.endReason = null;
      round.endsAt = null;
      round.pausedMs = null;
      if (u.remainingMs > 0) {
        if (u.wasPaused) round.pausedMs = u.remainingMs;
        else { round.endsAt = Date.now() + Math.max(u.remainingMs, FREEZE_MS + 1000); scheduleTimer(); }
      }
      round.undo = null;
      fx('undoEnd');
      hostToast(socket, `Back to round ${round.number}. Keep going!`);
    });
    on('host:block', ({ id, on }) => {
      const p = byPublicId.get(id);
      if (!p) return;
      p.blockRound = on ? upcomingRound() : 0;
      if (on && round && isLive() && round.leader && round.leader.id === p.id && round.state === 'locked') {
        hostToast(socket, `${p.name} is winning right now: raise the bid or cancel the round so they don't win it`);
      }
    });
    on('host:fair', ({ lastWinner, limitOn, limit }) => {
      if (lastWinner !== undefined) fair.lastWinner = !!lastWinner;
      if (limitOn !== undefined) fair.limitOn = !!limitOn;
      if (limit !== undefined) { const n = toInt(limit); if (n >= 1 && n <= 20) fair.limit = n; }
    });
    on('host:setRebid', ({ allow }) => {
      leaderCanRebid = !!allow;
      hostToast(socket, leaderCanRebid ? 'Winners CAN now bid again after a raise' : 'Winners must now wait for someone else to bid');
    });
    on('host:cancelRound', () => {
      if (!isLive()) return;
      saveUndo();
      round.state = 'cancelled';
      round.endReason = 'host';
      clearTimer();
      fx('cancel');
    });
    return;
  }

  // ===== PLAYER =====
  let me = null;

  socket.on('join', ({ token, name, code } = {}, ack = () => {}) => {
    if (token && players.has(token)) {
      me = players.get(token);
      me.socketId = socket.id;
      me.connected = true;
      socket.join('players');
      ack({ ok: true, token: me.token });
      return broadcast();
    }
    if (String(code || '').trim().toUpperCase() !== gameCode) {
      return ack({ ok: false, expired: true, error: 'This QR code is from an old game. Scan the new code on the TV.' });
    }
    const n = cleanName(name);
    if (!n) return ack({ ok: false, error: 'Pick a nickname' });
    if (players.size >= MAX_PLAYERS) return ack({ ok: false, error: 'Game is full (100 players)' });
    if (nameTaken(n)) return ack({ ok: false, error: 'That nickname is taken' });

    const newToken = crypto.randomBytes(16).toString('hex');
    me = {
      token: newToken,
      id: crypto.randomBytes(6).toString('hex'),
      name: n,
      money: 0,
      wins: 0,
      socketId: socket.id,
      connected: true,
      joinedAt: Date.now(),
    };
    players.set(newToken, me);
    byPublicId.set(me.id, me);
    socket.join('players');
    ack({ ok: true, token: newToken });
    fx('join', { name: n });
    broadcast();
  });

  socket.on('bid', ({ amount } = {}, ack = () => {}) => {
    // Node runs this handler to completion before any other bid is handled,
    // so exactly one player can win the lock at each price.
    if (!me || !players.has(me.token)) return ack({ ok: false, error: 'Not in the game' });
    const res = tryBid(me, amount);
    ack(res);
    if (res.ok) broadcast();
  });

  socket.on('leave', () => {
    if (!me) return;
    players.delete(me.token);
    byPublicId.delete(me.id);
    dropLeaderIfRemoved(me);
    me = null;
    broadcast();
  });

  socket.on('disconnect', () => {
    if (me && players.has(me.token) && me.socketId === socket.id) {
      me.connected = false;
      me.socketId = null;
      broadcast();
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const line = '='.repeat(60);
  console.log(`\n${line}`);
  console.log('  FAMILY GAME NIGHT is running!');
  console.log(line);
  console.log(`  YOUR ONE LINK (TV screen + host controls):`);
  console.log(`     ${PUBLIC_URL}`);
  console.log(`  Players join by scanning the QR code on the TV screen.`);
  console.log(`${line}\n`);
});
