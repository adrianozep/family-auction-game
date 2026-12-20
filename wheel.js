// Spin the Wheel: shared drawing + animation for the TV and host screens.
window.Wheel = (() => {
  const TAU = Math.PI * 2;
  const COLORS = ['#ff5c7a', '#ffc93c', '#2ee59d', '#4cc9f0', '#b388ff', '#ff8a3d', '#39d0b5', '#f472b6', '#7dd3fc', '#a3e635'];
  const TEXT_DARK = new Set(['#ffc93c', '#2ee59d', '#4cc9f0', '#39d0b5', '#7dd3fc', '#a3e635', '#ff8a3d', '#f472b6']);
  const SPECIAL = { skip: { bg: '#ff1a1a', fg: '#ffffff' }, steal: { bg: '#000000', fg: '#ffffff' } };
  const mod = (x) => ((x % TAU) + TAU) % TAU;
  const easeOut = (t) => 1 - Math.pow(1 - t, 4); // fast start, long slow finish

  // Colour themes for the host's prizes (special slices always keep their own colours)
  const THEMES = {
    green: ['#2ee59d', '#13a86e', '#8ff2c9'],
    blue: ['#4cc9f0', '#1f7fd1', '#a3e6fa'],
    purple: ['#b388ff', '#7443f0', '#dccaff'],
    pink: ['#f472b6', '#d01f75', '#fbbfdc'],
    orange: ['#ff8a3d', '#d9600f', '#ffc196'],
    yellow: ['#ffc93c', '#d99a00', '#ffe596'],
    teal: ['#39d0b5', '#0f8f80', '#95ecdc'],
  };
  let theme = 'rainbow';
  const RANDOM_POOL = ['#ffc93c', '#2ee59d', '#4cc9f0', '#b388ff', '#ff8a3d', '#39d0b5', '#f472b6', '#7dd3fc', '#a3e635', '#facc15', '#60a5fa', '#c084fc', '#34d399', '#fdba74'];
  const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  // One colour per prize (in wheel order), never the same as the slice next to it
  function prizeColors(prizes) {
    const n = prizes.length, out = [];
    for (let i = 0; i < n; i++) {
      let c;
      if (THEMES[theme]) {
        const p = THEMES[theme];
        c = p[i % 2];
        if (n > 1 && i === n - 1 && n % 2 === 1) c = p[2]; // odd count: last slice gets the third shade
      } else if (theme === 'random') {
        let k = hash(prizes[i].id || prizes[i].text) % RANDOM_POOL.length;
        while (RANDOM_POOL[k] === out[i - 1] || (i === n - 1 && n > 1 && RANDOM_POOL[k] === out[0])) k = (k + 1) % RANDOM_POOL.length;
        c = RANDOM_POOL[k];
      } else c = colorFor(i, n);
      out.push(c);
    }
    return out;
  }
  // light slices get dark text, dark slices get white text
  function textOn(hex) {
    const v = parseInt(hex.slice(1), 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#14112b' : '#ffffff';
  }
  function colorFor(i, n) {
    let c = COLORS[i % COLORS.length];
    // avoid two neighbours with the same colour where the wheel wraps around
    if (n > 1 && i === n - 1 && COLORS[i % COLORS.length] === COLORS[0]) c = COLORS[(i + 3) % COLORS.length];
    return c;
  }

  function fitText(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxW) chars.pop();
    return chars.join('') + '…';
  }

  // Draw the wheel. angle = rotation in radians (clockwise). highlight = index to glow, or -1.
  function draw(canvas, items, angle, highlight = -1) {
    const dpr = window.devicePixelRatio || 1;
    const size = Math.min(canvas.clientWidth, canvas.clientHeight);
    if (!size) return;
    if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2, cy = size / 2;
    const R = size / 2 - size * 0.035;

    // outer ring
    ctx.beginPath(); ctx.arc(cx, cy, R + size * 0.022, 0, TAU); ctx.fillStyle = '#2a2459'; ctx.fill();
    // light bulbs on the rim
    const bulbs = 24;
    for (let b = 0; b < bulbs; b++) {
      const a = (b / bulbs) * TAU;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (R + size * 0.011), cy + Math.sin(a) * (R + size * 0.011), size * 0.006, 0, TAU);
      ctx.fillStyle = b % 2 ? '#ffe9a8' : '#ffc93c'; ctx.fill();
    }

    const n = items.length;
    if (!n) {
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = '#221d45'; ctx.fill();
      ctx.fillStyle = '#a59fd6'; ctx.font = `700 ${size * 0.05}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Add prizes to spin!', cx, cy);
      return;
    }
    const seg = TAU / n;
    const realCols = prizeColors(items.filter((it) => !it.kind));
    let realIdx = 0;
    const fontPx = Math.max(9, Math.min(size * 0.05, (R * seg) * 0.3, size * 0.075 - n * size * 0.0012));
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + angle + i * seg;
      const a1 = a0 + seg;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath();
      const spc = SPECIAL[items[i].kind];
      // prizes keep the same colour as their swatch in the host list (counted without the special slices)
      const col = spc ? spc.bg : realCols[realIdx++];
      ctx.fillStyle = col; ctx.fill();
      if (i === highlight) {
        ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fill(); ctx.restore();
      }
      ctx.lineWidth = Math.max(1, size * 0.004); ctx.strokeStyle = 'rgba(15,12,36,.55)'; ctx.stroke();

      // label: shrink long names to fit before cutting them off
      ctx.save();
      const mid = a0 + seg / 2;
      ctx.translate(cx, cy); ctx.rotate(mid);
      ctx.fillStyle = spc ? spc.fg : textOn(col);
      const maxW = R * 0.8 - size * 0.075;
      let fp = fontPx;
      const setFont = () => { ctx.font = `800 ${fp}px system-ui, -apple-system, "Segoe UI", sans-serif`; };
      setFont();
      // special slices always show their full name with the emoji: the text shrinks until it fits
      const txt = (items[i].kind === 'skip' ? '⏭️ ' : items[i].kind === 'steal' ? '🦹 ' : '') + items[i].text;
      while (ctx.measureText(txt).width > maxW && fp > (spc ? 5 : fontPx * 0.6)) { fp -= spc ? 0.5 : 1; setFont(); }
      const label = fitText(ctx, txt, maxW);
      // Labels are fixed to their slice and turn with the wheel, so they never jump or flip mid-spin
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText(label, R - size * 0.03, 0);
      ctx.restore();
    }
    // hub
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.075, 0, TAU); ctx.fillStyle = '#14112b'; ctx.fill();
    ctx.lineWidth = size * 0.012; ctx.strokeStyle = '#ffc93c'; ctx.stroke();
    ctx.fillStyle = '#ffc93c'; ctx.font = `900 ${size * 0.05}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SPIN', cx, cy + size * 0.003);
  }

  // Which slice sits under the pointer (top) at this angle
  const indexAt = (angle, n) => (n ? Math.floor(mod(-angle) / (TAU / n)) % n : -1);

  // Runs the spin animation on a canvas. Calls onTick(index) when a new slice passes the pointer.
  function animate(canvas, spin, clockOffset, { onTick, onDone } = {}) {
    let raf = null, lastIdx = null, stopped = false;
    const n = spin.items.length;
    function frame() {
      if (stopped) return;
      const now = Date.now() + clockOffset;
      const t = Math.min(1, Math.max(0, (now - spin.startedAt) / spin.duration));
      const ang = spin.startAngle + (spin.endAngle - spin.startAngle) * easeOut(t);
      draw(canvas, spin.items, ang, t >= 1 ? spin.winnerIndex : -1);
      const idx = indexAt(ang, n);
      if (lastIdx !== null && idx !== lastIdx && t < 1 && onTick) onTick(idx);
      lastIdx = idx;
      if (t < 1) raf = requestAnimationFrame(frame);
      else if (onDone) onDone();
    }
    frame();
    return () => { stopped = true; if (raf) cancelAnimationFrame(raf); };
  }

  const setTheme = (t) => { theme = t || 'rainbow'; };
  return { draw, animate, indexAt, prizeColors, setTheme };
})();
