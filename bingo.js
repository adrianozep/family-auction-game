// Bingo: shared pieces for the TV and the Bingo host screen.
window.Bingo = (() => {
  const LETTERS = ['B', 'I', 'N', 'G', 'O'];
  const COLORS = { B: '#4cc9f0', I: '#ff5c7a', N: '#f5f3ff', G: '#2ee59d', O: '#ffc93c' };
  const letterOf = (n) => (n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O');

  // Cells are numbered 0-24, left to right, top to bottom. 12 is the FREE space.
  const col = (c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c);
  const row = (r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c);
  const PATTERNS = {
    line: {
      name: '5 in a Row',
      how: 'Any row, column or diagonal',
      // shown one after another so everyone sees the options
      frames: [row(2), col(0), [0, 6, 12, 18, 24], row(0), col(3), [4, 8, 12, 16, 20]],
    },
    corners: { name: '4 Corners', how: 'Mark all four corners', frames: [[0, 4, 20, 24]] },
    full: { name: 'Full Card', how: 'Mark every square (blackout)', frames: [Array.from({ length: 25 }, (_, i) => i)] },
    h: { name: 'Letter H', how: 'Both outside columns plus the middle row', frames: [[...col(0), ...col(4), ...row(2)]] },
    custom: { name: 'Custom', how: 'Mark the squares shown', frames: [[]] },
  };
  const ORDER = ['line', 'corners', 'full', 'h', 'custom'];
  // Name / description / squares for a pattern, including the host's custom one
  function info(key, customCells, customName) {
    if (key !== 'custom') return PATTERNS[key] || PATTERNS.line;
    const n = (customCells || []).length;
    return { name: customName || 'Custom Pattern', how: n ? `Mark all ${n} highlighted squares` : 'The host is drawing the pattern…', frames: [customCells || []] };
  }

  // Build a 5x5 example card into `el`. Returns a function to stop the animation.
  function patternCard(el, key, { animate = true, cells = null, name = '' } = {}) {
    const p = info(key, cells, name);
    el.innerHTML =
      LETTERS.map((L) => `<div class="bh" style="color:${COLORS[L]}">${L}</div>`).join('') +
      Array.from({ length: 25 }, (_, i) => `<div class="bc${i === 12 ? ' free' : ''}" data-i="${i}">${i === 12 ? 'FREE' : ''}</div>`).join('');
    let f = 0, timer = null;
    const paint = () => {
      const on = new Set(p.frames[f % p.frames.length]);
      el.querySelectorAll('.bc').forEach((c) => c.classList.toggle('on', on.has(Number(c.dataset.i))));
    };
    paint();
    if (animate && p.frames.length > 1) timer = setInterval(() => { f++; paint(); }, 1500);
    return () => clearInterval(timer);
  }

  // 75-number board: 5 rows (B I N G O) x 15
  function board(el, called) {
    const set = new Set(called);
    const last = called[called.length - 1];
    el.innerHTML = LETTERS.map((L, r) => {
      const nums = Array.from({ length: 15 }, (_, i) => r * 15 + i + 1);
      return `<div class="brow"><div class="bl" style="background:${COLORS[L]}">${L}</div>${nums
        .map((n) => `<div class="bn${set.has(n) ? ' hit' : ''}${n === last ? ' last' : ''}">${n}</div>`).join('')}</div>`;
    }).join('');
  }

  // A round ball like "B 7"
  const ball = (n, cls = '') => {
    const L = letterOf(n);
    return `<div class="ball ${cls}" style="--bc:${COLORS[L]}"><span class="bL">${L}</span><span class="bN">${n}</span></div>`;
  };

  // ---- Voice: says "B... 7" (and "be... siete" in Spanish) ----
  let voiceEn = null, voiceEs = null;
  function pickVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    voiceEn =
      vs.find((v) => /en[-_]US/i.test(v.lang) && /Google|Samantha|Aria|Jenny|Natural/i.test(v.name)) ||
      vs.find((v) => /en[-_]US/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
    voiceEs =
      vs.find((v) => /es[-_](US|MX)/i.test(v.lang) && /Google|Paulina|Natural|Dalia|Jorge/i.test(v.name)) ||
      vs.find((v) => /es[-_](US|MX|419)/i.test(v.lang)) || vs.find((v) => /^es/i.test(v.lang)) || null;
  }
  if (window.speechSynthesis) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }
  const hasSpanishVoice = () => { pickVoice(); return !!voiceEs; };
  const SPOKEN = { B: 'B', I: 'I', N: 'N', G: 'G', O: 'O' };
  const SPOKEN_ES = { B: 'be', I: 'i', N: 'ene', G: 'ge', O: 'o' };
  const NUM_ES = ['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince',
    'dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis',
    'veintisiete','veintiocho','veintinueve'];
  function numEs(n) {
    if (n < 30) return NUM_ES[n];
    const tens = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta' }[Math.floor(n / 10)];
    const u = n % 10;
    return u ? `${tens} y ${NUM_ES[u]}` : tens;
  }
  // The order of reads, e.g. 2 times + Spanish "grouped": en, en, es, es  /  "alternate": en, es, en, es
  function readPlan(times, spanish, order) {
    const plan = [];
    if (!spanish) for (let i = 0; i < times; i++) plan.push('en');
    else if (order === 'alternate') for (let i = 0; i < times; i++) plan.push('en', 'es');
    else { for (let i = 0; i < times; i++) plan.push('en'); for (let i = 0; i < times; i++) plan.push('es'); }
    return plan;
  }
  // Text for a preview like "B 7, B 7 → be siete, be siete"
  function planPreview(times, spanish, order) {
    const plan = readPlan(times, spanish, order);
    return plan.map((l) => (l === 'en' ? 'B 7' : 'be siete')).join(' → ');
  }

  // Reads the number following the plan with a pause between reads, then calls onDone
  let sayToken = 0;
  const keep = [];
  function say(n, opts, onDone) {
    if (typeof opts === 'number') opts = { times: opts };
    const { times = 1, gapMs = 1000, spanish = false, order = 'grouped', speed = 1 } = opts || {};
    const done = () => { if (onDone) { const f = onDone; onDone = null; f(); } };
    if (!window.speechSynthesis || !times) return done();
    pickVoice();
    const token = ++sayToken;
    speechSynthesis.cancel(); // a new call replaces anything still being said
    const L = letterOf(n);
    // no Spanish voice on this device: an English voice reading Spanish sounds wrong, so skip those reads
    const plan = readPlan(times, spanish, order).filter((l) => l !== 'es' || voiceEs);
    if (!plan.length) return done();
    let i = 0;
    const speakOne = () => {
      if (token !== sayToken) return; // a newer number took over
      const lang = plan[i];
      const u = new SpeechSynthesisUtterance(lang === 'es' ? `${SPOKEN_ES[L]}... ${numEs(n)}` : `${SPOKEN[L]}... ${n}`);
      if (lang === 'es') { u.lang = (voiceEs && voiceEs.lang) || 'es-MX'; if (voiceEs) u.voice = voiceEs; }
      else { u.lang = (voiceEn && voiceEn.lang) || 'en-US'; if (voiceEn) u.voice = voiceEn; }
      // Spanish numbers have more syllables, so read a little faster to keep the same pace as English
      // a calm, clear pace in both languages; 1.5x is a little faster
      u.rate = (lang === 'es' ? 0.95 : 0.85) * (speed === 1.5 ? 1.5 : 1); u.pitch = 1; u.volume = 1;
      keep.push(u); if (keep.length > 8) keep.shift(); // Chrome forgets to say "finished" if it throws the utterance away
      let finished = false;
      const next = () => {
        if (finished || token !== sayToken) return;
        finished = true; clearTimeout(safety); clearInterval(poll);
        i++;
        if (i < plan.length) setTimeout(speakOne, gapMs);
        else done();
      };
      u.onend = next; u.onerror = next;
      // Don't rely only on "finished" events (Chrome sometimes never sends them): also check whether it's still talking
      const t0 = Date.now(); let heard = false;
      const poll = setInterval(() => {
        if (speechSynthesis.speaking || speechSynthesis.pending) { heard = true; return; }
        if (heard || Date.now() - t0 > 3000) next();
      }, 120);
      const safety = setTimeout(next, 8000); // last resort
      if (speechSynthesis.paused) speechSynthesis.resume();
      speechSynthesis.speak(u);
    };
    speakOne();
  }
  // Stop talking right now (used when the host pauses automatic calling)
  function stopVoice() {
    sayToken++;
    if (window.speechSynthesis) speechSynthesis.cancel();
  }

  // Browsers only allow speech after a click; call this from a click handler
  function unlockVoice() {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  return { LETTERS, COLORS, PATTERNS, ORDER, info, letterOf, patternCard, board, ball, say, stopVoice, unlockVoice, readPlan, planPreview, hasSpanishVoice };
})();
