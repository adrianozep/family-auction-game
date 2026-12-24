// Host login shared by the Spin the Wheel and Bingo host screens.
// Uses the same host key as Auction Night, remembered on this device after the first login.
window.HostAuth = (() => {
  const KEY_STORE = 'auctionHostKey';
  const store = {
    get: () => { try { return localStorage.getItem(KEY_STORE); } catch (e) { return null; } },
    set: (k) => { try { localStorage.setItem(KEY_STORE, k); } catch (e) {} },
    clear: () => { try { localStorage.removeItem(KEY_STORE); } catch (e) {} },
  };
  let opts = null, socket = null, key = null, authed = false;
  const $ = (id) => document.getElementById(id);

  const CSS = `
  #gate { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
  .gatecard { width: 100%; max-width: 440px; background: #221d45; border: 1px solid #3a3370; border-radius: 20px; padding: 26px;
    display: flex; flex-direction: column; gap: 14px; color: #f5f3ff; }
  .gatecard .gbrand { font-size: 24px; font-weight: 900; text-align: center; }
  .gatecard .gbrand span { color: #ffc93c; }
  .gatecard .gsub { text-align: center; font-weight: 800; }
  .gatecard h2 { margin: 6px 0 0; font-size: 22px; }
  .gnote { color: #a59fd6; margin: 0; font-size: 15px; line-height: 1.4; }
  .gnote.small { font-size: 13px; }
  .pw { display: flex; gap: 8px; }
  .pw input { flex: 1; font-size: 20px; padding: 14px; }
  .eye { white-space: nowrap; }
  .gbig { width: 100%; font-size: 18px; padding: 14px; background: #ffc93c; color: #1a1530; border-color: transparent; }
  #createBox, #loginBox { display: flex; flex-direction: column; gap: 12px; }
  #gateErr { color: #ff5c7a; font-weight: 700; min-height: 20px; }`;

  function injectGate() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const g = document.createElement('section');
    g.id = 'gate'; g.className = 'hidden';
    g.innerHTML = `
      <div class="gatecard">
        <div class="gbrand">Family Game <span>Night</span></div>
        <div class="gsub" style="color:${opts.color}">${opts.title}: host controls</div>
        <div id="createBox" class="hidden">
          <h2>Create your host key</h2>
          <p class="gnote">Pick a password only you will know. It opens the host controls for every game. At least 4 letters or numbers.</p>
          <div class="pw"><input id="newKey" type="password" placeholder="Type your new host key" autocomplete="off" />
            <button type="button" class="eye" data-for="newKey">👁 Show</button></div>
          <button class="gbig" id="createBtn">Create key &amp; open controls</button>
        </div>
        <div id="loginBox" class="hidden">
          <h2>Enter your host key</h2>
          <p class="gnote">The same host key opens all three games.</p>
          <div class="pw"><input id="keyInput" type="password" placeholder="Your host key" autocomplete="off" />
            <button type="button" class="eye" data-for="keyInput">👁 Show</button></div>
          <button class="gbig" id="keyBtn">Open host controls</button>
        </div>
        <div id="gateLoading" class="gnote">Loading…</div>
        <div id="gateErr"></div>
        <a href="/" class="gnote small" style="text-align:center">← Back to Family Game Night</a>
      </div>`;
    document.body.prepend(g);
    g.querySelectorAll('.eye').forEach((b) => b.onclick = () => {
      const inp = $(b.dataset.for), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password'; b.textContent = show ? '🙈 Hide' : '👁 Show'; inp.focus();
    });
    $('createBtn').onclick = () => { const k = $('newKey').value.trim(); if (k.length < 4) return ($('gateErr').textContent = 'Make it at least 4 characters'); connect(k, true); };
    $('newKey').onkeydown = (e) => { if (e.key === 'Enter') $('createBtn').click(); };
    $('keyBtn').onclick = () => { const k = $('keyInput').value.trim(); if (!k) return ($('gateErr').textContent = 'Type your host key'); connect(k, false); };
    $('keyInput').onkeydown = (e) => { if (e.key === 'Enter') $('keyBtn').click(); };
  }

  async function showGate(msg) {
    authed = false;
    $('app').classList.add('hidden'); $('gate').classList.remove('hidden');
    $('gateErr').textContent = msg || '';
    $('gateLoading').classList.remove('hidden');
    $('createBox').classList.add('hidden'); $('loginBox').classList.add('hidden');
    $('keyInput').value = ''; $('newKey').value = '';
    let hasKey = true;
    try { hasKey = (await (await fetch('/api/host-status', { cache: 'no-store' })).json()).hasKey; } catch (e) {}
    $('gateLoading').classList.add('hidden');
    $(hasKey ? 'loginBox' : 'createBox').classList.remove('hidden');
    setTimeout(() => $(hasKey ? 'keyInput' : 'newKey').focus(), 50);
  }

  function connect(k, create) {
    key = k;
    if (socket) { socket.removeAllListeners(); socket.disconnect(); }
    $('gateErr').textContent = '';
    socket = io({ auth: { role: 'host', key: k, create }, reconnection: true });
  { const __b = (b) => { if (window.__build && window.__build !== b) location.reload(); window.__build = b; }; socket.on('build', __b); } // auto-refresh after an update
    socket.on('hostDenied', (reason) => {
      socket.io.opts.reconnection = false; socket.disconnect();
      if (reason === 'wrong') store.clear();
      const msgs = { wrong: 'That host key is not right. Tap 👁 Show to check what you typed.', nokey: 'No host key yet. Create one below.', short: 'Make it at least 4 characters.' };
      showGate(msgs[reason] || 'Could not open the host controls. Try again.');
    });
    // Log out was pressed on any host screen: this one logs out too
    socket.on('hostLoggedOut', () => loggedOut(socket));
    socket.on('hostState', () => {
      store.set(key);
      if (!authed) {
        authed = true;
        if (location.search) history.replaceState(null, '', location.pathname);
        $('gate').classList.add('hidden'); $('app').classList.remove('hidden');
        if (opts.onAuthed) opts.onAuthed(socket);
      }
    });
    // the page attaches its own listeners before the connection opens
    opts.setup(socket);
  }

  function start(o) {
    opts = o;
    injectGate();
    $('app').classList.add('hidden');
    const urlKey = new URLSearchParams(location.search).get('key');
    if (urlKey) connect(urlKey, false);
    else if (store.get()) connect(store.get(), true);
    else showGate();
  }

  const LOGGED_OUT_MSG = 'Logged out. The game room is closed and the TV has a new QR code. Enter your host key to start again.';
  function loggedOut(sk) {
    store.clear(); try { localStorage.removeItem('fgnWheelSave'); localStorage.removeItem('wheelSavedPrizes'); } catch {}
    if (sk) { sk.removeAllListeners(); sk.io.opts.reconnection = false; sk.disconnect(); }
    if (socket === sk) socket = null;
    if (authed || !$('gate') || $('gate').classList.contains('hidden')) showGate(LOGGED_OUT_MSG);
  }
  // Logged out in another tab on this device: log out here too
  window.addEventListener('storage', (e) => { if (e.key === KEY_STORE && !e.newValue && authed) loggedOut(socket); });

  // Logging out closes the game room (new QR code next time) and locks this device
  function logout() {
    store.clear(); try { localStorage.removeItem('fgnWheelSave'); localStorage.removeItem('wheelSavedPrizes'); } catch {}
    const sk = socket; socket = null; authed = false;
    if (sk) {
      sk.removeAllListeners(); // stop listening right away, so nothing logs this screen back in
      sk.io.opts.reconnection = false;
      sk.emit('host:closeRoom');
      setTimeout(() => sk.disconnect(), 400);
    }
    showGate('Logged out. The game room is closed and the TV has a new QR code. Enter your host key to start again.');
  }

  return { start, logout, get socket() { return socket; } };
})();
