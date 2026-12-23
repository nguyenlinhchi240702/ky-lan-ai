// Tỷ Phú Ba Miền — giao diện và kết nối nhiều máy qua MQTT công cộng
{
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { BOARD, GROUPS, N } = KL;
  const qs = new URLSearchParams(location.search);
  const BROKERS = qs.get('broker') ? [qs.get('broker')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const PREFIX = 'typhu-3mien-v1/';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
  };
  let me = store.get('kl_id');
  if (!me) { me = Math.random().toString(36).slice(2, 10); store.set('kl_id', me); }

  let clients = [], room = null, state = null, seen = {}, joinTimer = null, findTimer = null;
  let shown = {}, animSeq = null, rollSeq = null, cardSeq = null, evSeq = null, animating = false, popFor = null, endFor = null, spin = 0, iso = store.get('kl_view') !== 'flat';

  // ---------- Mạng ----------
  function connect() {
    clients = BROKERS.map((url) => {
      const c = mqtt.connect(url, { clientId: 'kl_' + me + '_' + Math.random().toString(36).slice(2, 6), reconnectPeriod: 2000, connectTimeout: 8000, clean: true, keepalive: 30 });
      c.on('connect', () => { if (room) c.subscribe(PREFIX + room + '/#', { qos: 1 }); netBadge(); if (room) hello(); });
      c.on('close', netBadge); c.on('offline', netBadge); c.on('error', () => {});
      c.on('message', onMsg);
      return c;
    });
  }
  const live = () => clients.filter((c) => c.connected);
  function netBadge() {
    const ok = live().length > 0;
    $('net').className = 'net ' + (ok ? 'ok' : 'bad');
    $('net').textContent = ok ? 'Đã kết nối' : 'Đang kết nối...';
  }
  function pub(topic, obj, retain) {
    const msg = obj == null ? '' : JSON.stringify(obj);
    for (const c of live()) c.publish(PREFIX + room + '/' + topic, msg, { qos: 1, retain: !!retain });
  }
  function enterRoom(code) {
    if (room && room !== code) for (const c of clients) c.unsubscribe(PREFIX + room + '/#');
    room = code; store.set('kl_room', code);
    for (const c of live()) c.subscribe(PREFIX + room + '/#', { qos: 1 });
    hello();
  }
  function hello() { pub('hello', { id: me }); pub('ping', { id: me }); }
  function onMsg(topic, buf) {
    if (!room || !topic.startsWith(PREFIX + room + '/')) return;
    const t = topic.slice((PREFIX + room + '/').length);
    let m; try { m = buf.length ? JSON.parse(buf.toString()) : null; } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.id) seen[m.id] = Date.now();
    if (t === 'state') {
      if (m.code !== room || !Array.isArray(m.players)) return;
      if (!state || m.v > state.v) { state = m; afterState(); }
    } else if (t === 'join' && state && state.host === me && state.status === 'lobby') {
      const s = KL.clone(state);
      if (KL.addPlayer(s, String(m.id), String(m.name || ''))) commit(s);
    } else if (t === 'leave' && state && state.host === me) {
      const s = KL.clone(state);
      if (KL.removePlayer(s, String(m.id))) commit(s);
    } else if (t === 'hello' && state && (state.host === me || (state.status === 'play' && KL.cur(state).id === me))) {
      pub('state', state, true);
    } else if (t === 'ping') render(false);
    else if (t === 'react' && state && typeof m.k === 'number') bubble(String(m.id), m.k);
  }
  function commit(s) {
    s.v = (state ? state.v : 0) + 1;
    state = s;
    pub('state', s, true);
    afterState();
  }
  function act(fn) {
    if (!state) return;
    const s = KL.clone(state);
    if (fn(s) !== false) commit(s);
  }
  setInterval(() => { if (room) pub('ping', { id: me }); render(false); }, 4000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { for (const c of clients) if (!c.connected) c.reconnect(); if (room) hello(); }
  });
  const online = (id) => id === me || String(id).startsWith('bot-') || Date.now() - (seen[id] || 0) < 13000;

  // ---------- Màn hình ----------
  function show(id) { for (const s of ['menu', 'home', 'lobby', 'game']) $(s).hidden = s !== id; }
  function toast(t, kind) {
    const el = $('toast'); el.textContent = t; el.className = 'toast ' + (kind || ''); el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2800);
  }
  function homeMsg(t) { $('homeMsg').textContent = t || ''; }

  function afterState() {
    const inGame = state.players.some((p) => p.id === me);
    clearTimeout(findTimer);
    if (state.status === 'lobby') {
      if (!inGame) {
        if (state.players.length >= 4) { homeMsg('Phòng ' + room + ' đã đủ 4 người.'); return leaveRoom(true); }
        sendJoin();
      } else { clearInterval(joinTimer); joinTimer = null; }
      show('lobby');
    } else {
      clearInterval(joinTimer); joinTimer = null;
      show('game');
    }
    render(true);
  }
  function sendJoin() {
    const name = $('name').value.trim() || 'Người chơi';
    pub('join', { id: me, name });
    if (!joinTimer) joinTimer = setInterval(() => { if (state && state.status === 'lobby' && !state.players.some((p) => p.id === me)) pub('join', { id: me, name }); }, 2500);
  }
  function leaveRoom(keepMsg) {
    if (room && state && state.status === 'lobby') pub('leave', { id: me });
    clearInterval(joinTimer); joinTimer = null;
    if (room) for (const c of clients) c.unsubscribe(PREFIX + room + '/#');
    room = null; state = null; shown = {}; animSeq = rollSeq = cardSeq = evSeq = null; popFor = endFor = null; $('pop').hidden = true;
    store.set('kl_room', null);
    if (!keepMsg) homeMsg('');
    $('over').hidden = true; $('sheet').hidden = true;
    show('home'); setupHome();
    history.replaceState(null, '', location.pathname + (qs.get('broker') ? '?broker=' + encodeURIComponent(qs.get('broker')) : ''));
  }

  function setupHome() {
    const r = store.get('kl_room');
    $('rejoin').hidden = !r;
    if (r) $('rejoin').textContent = 'Quay lại phòng ' + r;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    $('installTip').hidden = !(ios && !navigator.standalone);
  }
  $('name').value = store.get('kl_name') || '';
  $('name').addEventListener('input', () => store.set('kl_name', $('name').value.trim()));
  const needName = () => { if ($('name').value.trim()) return false; homeMsg('Nhập tên của bạn trước nhé.'); $('name').focus(); return true; };
  $('create').addEventListener('click', () => {
    if (needName()) return;
    if (!live().length) return homeMsg('Chưa kết nối được mạng, thử lại sau vài giây.');
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let code = ''; for (let i = 0; i < 4; i++) code += A[Math.floor(Math.random() * A.length)];
    enterRoom(code);
    state = null;
    commit(KL.newRoom(code, me, $('name').value.trim()));
  });
  function joinCode(code) {
    code = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return homeMsg('Mã phòng gồm 4 ký tự.');
    if (needName()) return;
    homeMsg('Đang tìm phòng ' + code + '...');
    state = null; enterRoom(code);
    findTimer = setTimeout(() => { if (!state) homeMsg('Chưa thấy phòng ' + code + '. Kiểm tra lại mã, hoặc nhờ chủ phòng mở game lên.'); }, 8000);
  }
  $('join').addEventListener('click', () => joinCode($('code').value));
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinCode($('code').value); });
  $('rejoin').addEventListener('click', () => { const r = store.get('kl_room'); if (r) { $('code').value = r; joinCode(r); } });
  $('leave').addEventListener('click', () => leaveRoom());
  $('leaveGame').addEventListener('click', () => leaveRoom());

  const inviteLink = () => location.origin + location.pathname + '?p=' + room + (qs.get('broker') ? '&broker=' + encodeURIComponent(qs.get('broker')) : '');
  $('share').addEventListener('click', async () => {
    const text = 'Vào chơi Tỷ Phú Ba Miền với mình! Mã phòng: ' + room;
    if (navigator.share) { try { await navigator.share({ title: 'Tỷ Phú Ba Miền', text, url: inviteLink() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copyLink();
  });
  async function copyLink() {
    try { await navigator.clipboard.writeText(inviteLink()); toast('Đã sao chép link mời'); } catch (e) { toast('Mã phòng: ' + room); }
  }
  $('copy').addEventListener('click', copyLink);
  $('rounds').addEventListener('change', () => act((s) => { s.maxRounds = Number($('rounds').value); }));
  $('startBtn').addEventListener('click', () => act((s) => KL.start(s)));
  $('addBot').addEventListener('click', () => act((s) => KL.addBot(s)));
  $('lobbyPlayers').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kick]'); if (!b || !state || state.host !== me) return;
    const id = b.dataset.kick; act((s) => KL.removePlayer(s, id));
  });
  // ---------- Nhân vật, nhà, xúc xắc (vẽ bằng SVG) ----------
  const SKIN = '#ffd6b0', HAIR = '#2b2118';
  function charSVG(ch, color, crop) {
    const hats = [
      '<polygon points="7,13 33,13 20,1" fill="#f3d27a" stroke="#b8902e" stroke-width="1"/><line x1="11" y1="13" x2="20" y2="2" stroke="#d9b354"/>',
      '<path d="M12 12 Q20 3 28 12 Z" fill="#14213d"/><rect x="24" y="10" width="9" height="3" rx="1.5" fill="#14213d"/>',
      '<path d="M11 15 Q11 5 20 5 Q29 5 29 15 L30 27 L10 27 Z" fill="' + HAIR + '"/><circle cx="20" cy="4" r="3.5" fill="' + HAIR + '"/>',
      '<path d="M12 13 Q13 5 20 6 Q27 5 28 13 Q24 9 20 10 Q15 9 12 13 Z" fill="' + HAIR + '"/><circle cx="16.5" cy="16" r="2.8" fill="none" stroke="#14213d" stroke-width="1.2"/><circle cx="23.5" cy="16" r="2.8" fill="none" stroke="#14213d" stroke-width="1.2"/><line x1="19.3" y1="16" x2="20.7" y2="16" stroke="#14213d" stroke-width="1.2"/>',
    ];
    const back = ch === 2 ? hats[2] : '';
    const front = ch === 2 ? '' : hats[ch];
    return '<svg viewBox="' + (crop ? '7 0 26 26' : '0 0 40 50') + '" xmlns="http://www.w3.org/2000/svg">' +
      '<ellipse cx="20" cy="47" rx="9" ry="2.5" fill="#0003"/>' +
      '<rect class="lg1" x="15" y="35" width="4.5" height="11" rx="2" fill="#2d3a55"/><rect class="lg2" x="20.5" y="35" width="4.5" height="11" rx="2" fill="#2d3a55"/>' +
      '<g class="am"><rect x="9" y="23" width="4" height="11" rx="2" fill="' + color + '"/><rect x="27" y="23" width="4" height="11" rx="2" fill="' + color + '"/></g>' +
      '<rect x="12" y="21" width="16" height="16" rx="5" fill="' + color + '"/>' + back +
      '<circle cx="20" cy="15" r="8" fill="' + SKIN + '"/>' +
      '<circle cx="17" cy="15.5" r="1.2" fill="#14213d"/><circle cx="23" cy="15.5" r="1.2" fill="#14213d"/>' +
      '<path d="M17 19 Q20 21.5 23 19" stroke="#c0392b" stroke-width="1.2" fill="none" stroke-linecap="round"/>' +
      '<circle cx="15" cy="18" r="1.3" fill="#ff9e9e88"/><circle cx="25" cy="18" r="1.3" fill="#ff9e9e88"/>' + front + '</svg>';
  }
  const ava = (p) => '<span class="ava" style="--pc:' + p.color + '">' + charSVG(p.ch ?? 0, p.color, true) + '</span>';
  function houseSVG(lvl, color) {
    if (lvl >= 3) return '<svg class="house lv3" viewBox="0 0 22 30"><rect x="3" y="6" width="16" height="23" fill="#fff" stroke="#14213d" stroke-width="1"/><polygon points="1,7 21,7 11,0" fill="' + color + '" stroke="#14213d" stroke-width="1"/>' +
      [10, 15, 20].map((y) => '<rect x="6" y="' + y + '" width="3" height="3" fill="#7ec8ff"/><rect x="13" y="' + y + '" width="3" height="3" fill="#7ec8ff"/>').join('') + '<rect x="9" y="25" width="4" height="4" fill="' + color + '"/></svg>';
    return '<svg class="house" viewBox="0 0 18 18"><rect x="3" y="8" width="12" height="9" fill="#fff" stroke="#14213d" stroke-width="1"/><polygon points="1,9 17,9 9,1" fill="' + color + '" stroke="#14213d" stroke-width="1"/><rect x="7.5" y="12" width="3" height="5" fill="' + color + '"/></svg>';
  }
  const flagSVG = (color) => '<svg class="flag" viewBox="0 0 12 18"><rect x="1" y="1" width="1.5" height="17" fill="#14213d"/><path d="M2.5 1 L11 4 L2.5 7 Z" fill="' + color + '" stroke="#14213d" stroke-width=".6"/></svg>';
  const ICON = { start: 'Xuất phát', jail: 'Kẹt xe', park: 'Lễ hội', air: 'Sân bay', chance: 'Cơ hội', risk: 'Bất ngờ', tax: 'Thuế' };
  $('heroChars').innerHTML = [0, 1, 2, 3].map((c) => charSVG(c, KL.COLORS[c])).join('');
  $('gcChars').innerHTML = [0, 1, 2, 3].map((c) => charSVG(c, KL.COLORS[c])).join('');
  $('goTyphu').addEventListener('click', () => show('home'));
  $('backMenu').addEventListener('click', () => show('menu'));

  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const FACE = { 1: 'translateZ(20px)', 2: 'rotateY(90deg) translateZ(20px)', 3: 'rotateX(90deg) translateZ(20px)', 4: 'rotateX(-90deg) translateZ(20px)', 5: 'rotateY(-90deg) translateZ(20px)', 6: 'rotateY(180deg) translateZ(20px)' };
  const SHOW = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
  for (const id of ['c1', 'c2']) $(id).innerHTML = [1, 2, 3, 4, 5, 6].map((n) => '<div class="f" style="transform:' + FACE[n] + '">' +
    PIPS[n].map((k) => '<i style="grid-area:' + Math.ceil(k / 3) + '/' + (((k - 1) % 3) + 1) + '"></i>').join('') + '</div>').join('');
  function setDice(d, spinIt) {
    if (spinIt) spin++;
    [$('c1'), $('c2')].forEach((c, k) => {
      const [x, y] = SHOW[d[k]], t = spin * 720 * (k ? -1 : 1);
      c.style.transform = 'rotateX(-20deg) rotateY(25deg) rotateX(' + (x + t) + 'deg) rotateY(' + (y + t / 2) + 'deg)';
    });
  }

  // ---------- Bàn cờ ----------
  function cell(i) {
    if (i <= 6) return [7, 7 - i];
    if (i <= 12) return [7 - (i - 6), 1];
    if (i <= 18) return [1, 1 + (i - 12)];
    return [1 + (i - 18), 7];
  }
  const tiles = [];
  BOARD.forEach((b, i) => {
    const el = document.createElement('div');
    const [r, c] = cell(i);
    el.style.gridRow = r; el.style.gridColumn = c;
    el.className = 'tile ' + (['start', 'jail', 'park', 'air'].includes(b.type) ? 'corner ' : '') + b.type;
    el.dataset.i = i;
    el.addEventListener('click', () => tileTap(i));
    $('board').appendChild(el);
    tiles.push(el);
  });
  function layout() {
    const st = $('stage'), sw = st.clientWidth || 360;
    const W = iso ? Math.min(sw * 0.69, 430) : Math.min(sw - 20, 540);
    const H = Math.round(iso ? W * 0.84 + 44 : W + 20);
    st.style.height = H + 'px';
    $('board').style.width = $('board').style.height = W + 'px';
    $('board').className = 'board ' + (iso ? 'iso' : 'flat');
    const cy = iso ? H / 2 + 14 : H / 2;
    $('board').style.top = cy + 'px';
    st.style.setProperty('--cy', cy + 'px');
    $('view').textContent = iso ? 'Góc nhìn phẳng' : 'Góc nhìn 3D';
  }
  $('view').addEventListener('click', () => { iso = !iso; store.set('kl_view', iso ? '3d' : 'flat'); layout(); setTimeout(placeSprites, 520); placeSprites(); });
  window.addEventListener('resize', () => { layout(); placeSprites(); });

  function drawTiles() {
    BOARD.forEach((b, i) => {
      const el = tiles[i], pr = state && state.props[i];
      const owner = pr && state.players.find((p) => p.id === pr.owner);
      let html;
      if (b.type === 'prop') {
        html = '<span class="band" style="background:' + GROUPS[b.g].color + '"></span><span class="nm">' + esc(b.short) + '</span>' +
          '<span class="pr">' + (owner ? 'Thuê ' + KL.rentOf(state, i) : b.price) + '</span>';
      } else html = '<span class="nm">' + ICON[b.type] + '</span>';
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      el.classList.toggle('owned', !!owner);
      if (owner) el.style.setProperty('--oc', owner.color);
    });
  }
  function center(i) {
    const s = $('stage').getBoundingClientRect(), r = tiles[i].getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top, r.width];
  }
  const charEls = {};
  function placeSprites() {
    if (!state || $('game').hidden) return;
    const box = $('sprites');
    // nhà và cờ
    let h = '';
    for (const k of Object.keys(state.props)) {
      const i = Number(k), pr = state.props[i], o = state.players.find((p) => p.id === pr.owner);
      if (!o) continue;
      const [x, y0, tw] = center(i);
      const y = iso ? y0 : y0 - tw * 0.18;
      const items = pr.lvl === 0 ? [flagSVG(o.color)] : pr.lvl === 3 ? [houseSVG(3, o.color)] : Array(pr.lvl).fill(houseSVG(1, o.color));
      items.forEach((svg, n) => { h += '<div class="sp" style="left:' + (x + (n - (items.length - 1) / 2) * 13) + 'px;top:' + (y + 2) + 'px;z-index:' + Math.round(y) + '">' + svg + '</div>'; });
    }
    if (box._h !== h) { box.querySelectorAll('.bld').forEach((e) => e.remove()); box.insertAdjacentHTML('afterbegin', h.replace(/class="sp"/g, 'class="sp bld"')); box._h = h; }
    // nhân vật
    const alive = state.players.filter((p) => !p.out);
    for (const id of Object.keys(charEls)) if (!alive.some((p) => p.id === id)) { charEls[id].remove(); delete charEls[id]; }
    alive.forEach((p) => {
      let el = charEls[p.id];
      if (!el) { el = charEls[p.id] = document.createElement('div'); el.className = 'sp char'; box.appendChild(el); }
      const k = state.players.indexOf(p);
      const want = charSVG(p.ch ?? k, p.color) + (p.id === me ? '' : '');
      if (el._h !== want) { el.innerHTML = want; el._h = want; }
      const [x, y, w] = center(shown[p.id] ?? p.pos);
      const ox = [-0.22, 0.22, -0.22, 0.22][k] * w, oy = (iso ? [0.05, 0.05, 0.3, 0.3] : [0.5, 0.5, 0.5, 0.5])[k] * w;
      el.style.left = x + ox + 'px'; el.style.top = y + oy + 'px'; el.style.zIndex = Math.round(y + oy) + 1;
    });
  }

  // ---------- Âm thanh (tự tổng hợp, không cần file) ----------
  let actx = null, soundOn = store.get('kl_sound') !== 'off';
  const unlock = () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {} };
  addEventListener('touchend', unlock, { passive: true }); addEventListener('click', unlock);
  function tone(f, t0, dur, type = 'sine', vol = 0.18, f2) {
    if (!actx || !soundOn) return;
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const SFX = {
    dice: () => { for (let k = 0; k < 7; k++) tone(180 + Math.random() * 260, k * 0.11, 0.05, 'square', 0.07); },
    step: () => tone(660, 0, 0.06, 'triangle', 0.12, 880),
    coin: () => { tone(988, 0, 0.09, 'square', 0.08); tone(1319, 0.08, 0.25, 'square', 0.08); },
    pay: () => { tone(330, 0, 0.18, 'sawtooth', 0.08, 180); },
    build: () => { tone(523, 0, 0.1, 'triangle'); tone(659, 0.1, 0.1, 'triangle'); tone(784, 0.2, 0.2, 'triangle'); },
    bad: () => { tone(220, 0, 0.35, 'sawtooth', 0.09, 110); },
    card: () => { tone(784, 0, 0.12, 'sine'); tone(1047, 0.12, 0.2, 'sine'); },
    turn: () => { tone(880, 0, 0.12, 'sine', 0.15); tone(1175, 0.13, 0.18, 'sine', 0.15); },
    pop: () => tone(1200, 0, 0.08, 'sine', 0.12, 600),
    win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, k) => tone(f, k * 0.14, 0.22, 'triangle', 0.16)),
  };
  function soundBtn() { $('sound').textContent = soundOn ? 'Âm thanh: bật' : 'Âm thanh: tắt'; }
  $('sound').addEventListener('click', () => { soundOn = !soundOn; store.set('kl_sound', soundOn ? 'on' : 'off'); soundBtn(); unlock(); SFX.pop(); });
  soundBtn();

  // ---------- Tiền bay, bong bóng biểu cảm, pháo giấy ----------
  let prevMoney = null;
  function floatText(id, text, cls) {
    const el = charEls[id]; if (!el) return;
    const f = document.createElement('div');
    f.className = 'floaty ' + cls; f.textContent = text;
    f.style.left = el.style.left; f.style.top = el.style.top;
    $('sprites').appendChild(f); setTimeout(() => f.remove(), 1700);
  }
  function moneyFx() {
    const s = state, now = {};
    for (const p of s.players) now[p.id] = p.money;
    if (prevMoney) {
      let gain = false, loss = false;
      for (const p of s.players) {
        const d = now[p.id] - (prevMoney[p.id] ?? now[p.id]);
        if (d && !p.out) { floatText(p.id, (d > 0 ? '+' : '') + KL.fmt(d), d > 0 ? 'up' : 'down'); if (p.id === me) (d > 0 ? (gain = true) : (loss = true)); }
      }
      if (gain) SFX.coin(); else if (loss) SFX.pay();
    }
    prevMoney = now;
  }
  const REACTS = ['Hay quá!', 'Hú hồn', 'Ha ha', 'Nhanh lên', 'Xin vía', 'Đau ví quá'];
  $('reacts').innerHTML = REACTS.map((r, k) => '<button class="rx" data-k="' + k + '">' + r + '</button>').join('');
  let lastReact = 0;
  $('reacts').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || Date.now() - lastReact < 1500) return;
    lastReact = Date.now(); const k = Number(b.dataset.k);
    pub('react', { id: me, k }); bubble(me, k);
  });
  function bubble(id, k) {
    if (!REACTS[k] || !state || !state.players.some((p) => p.id === id)) return;
    if (bubble.last && bubble.last[id] && Date.now() - bubble.last[id] < 800) return;
    (bubble.last = bubble.last || {})[id] = Date.now();
    const el = charEls[id]; if (!el) return;
    const f = document.createElement('div');
    f.className = 'bubble'; f.textContent = REACTS[k];
    f.style.left = el.style.left; f.style.top = el.style.top;
    $('sprites').appendChild(f); setTimeout(() => f.remove(), 2600); SFX.pop();
  }
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#ff7a1a', '#2f7bff', '#22b35e', '#c12fd6', '#ffd23f', '#e53935'];
    box.innerHTML = Array.from({ length: 90 }, (_, k) => '<i style="left:' + Math.random() * 100 + '%;background:' + cols[k % 6] +
      ';animation-delay:' + (Math.random() * 1.2).toFixed(2) + 's;animation-duration:' + (2.2 + Math.random() * 1.6).toFixed(2) + 's;transform:rotate(' + Math.floor(Math.random() * 360) + 'deg)"></i>').join('');
    document.body.appendChild(box); setTimeout(() => box.remove(), 5000);
  }

  // ---------- Đồng hồ lượt và người máy ----------
  const TURN_SEC = 45;
  let vAt = { v: 0, t: 0 };
  function secsLeft() { return Math.max(0, TURN_SEC - Math.floor((Date.now() - vAt.t) / 1000)); }
  function controller() {
    // máy của chủ phòng điều khiển người máy; chủ phòng mất mạng thì người online đầu tiên
    const s = state;
    if (online(s.host) && s.players.some((p) => p.id === s.host && !p.bot)) return s.host;
    const h = s.players.find((p) => !p.bot && !p.out && online(p.id));
    return h ? h.id : null;
  }
  setInterval(() => {
    if (!state || state.status !== 'play' || animating) return;
    const c = KL.cur(state);
    if (c.bot && controller() === me && Date.now() - vAt.t > 900) return act((s) => KL.botStep(s));
    if (c.id === me) {
      const left = secsLeft();
      $('bRound').textContent = left <= 15 && state.phase !== 'end' ? left + ' giây' : 'Vòng ' + Math.min(state.round, state.maxRounds) + '/' + state.maxRounds;
      $('bRound').classList.toggle('hurry', left <= 15 && state.phase !== 'end');
      if (left === 0 && state.phase !== 'end') {
        $('pop').hidden = true; popKind = null;
        act((s) => s.phase === 'fly' ? KL.fly(s, 0) : s.phase === 'roll' ? KL.roll(s) : KL.skipBuy(s));
      }
    }
  }, 500);

  // ---------- Hiệu ứng khi có trạng thái mới ----------
  function animate() {
    const s = state;
    const newRoll = rollSeq !== null && s.rollSeq !== rollSeq;
    const mv = s.move;
    const newMove = mv && animSeq !== null && mv.seq !== animSeq;
    const first = rollSeq === null;
    rollSeq = s.rollSeq; animSeq = mv ? mv.seq : (animSeq ?? 0);
    if (first) { setDice(s.dice, false); if (s.rollSeq) showSum(s.dice); }
    if (s.v !== vAt.v) vAt = { v: s.v, t: Date.now() };
    if (newRoll) { $('sum').hidden = true; setDice(s.dice, true); SFX.dice(); }
    for (const p of s.players) if (shown[p.id] === undefined || !(newMove && p.id === mv.id)) shown[p.id] = p.pos;
    const done = () => { animating = false; placeSprites(); render(false); afterFx(); };
    if (!newMove && !newRoll) { placeSprites(); afterFx(); return; }
    animating = true;
    const startWalk = () => {
      if (newRoll) showSum(s.dice);
      if (!newMove) return done();
      const p = s.players.find((x) => x.id === mv.id);
      let at = shown[p.id];
      const steps = (p.pos - at + N) % N;
      if (mv.jump || mv.steps < 0 || steps === 0) { shown[p.id] = p.pos; placeSprites(); return setTimeout(done, 300); }
      const el = charEls[p.id]; if (el) el.classList.add('walk');
      let k = 0;
      const go = () => {
        if (state !== s) { if (el) el.classList.remove('walk'); animating = false; return; }
        at = (at + 1) % N; shown[p.id] = at; placeSprites(); SFX.step();
        if (++k < steps) setTimeout(go, 200); else setTimeout(() => { if (el) el.classList.remove('walk'); done(); }, 200);
      };
      go();
    };
    setTimeout(startWalk, newRoll ? 1150 : 0);
  }
  function showSum(d) { $('sum').textContent = d[0] + d[1]; $('sum').hidden = false; }
  // Sau khi đi xong: hiện thẻ, thông báo, bảng hỏi
  function afterFx() {
    const s = state;
    if (s.card && s.card.seq !== cardSeq && cardSeq !== null) showCard(s.card);
    cardSeq = s.card ? s.card.seq : (cardSeq ?? 0);
    if (s.ev && evSeq !== null && s.ev.seq !== evSeq) {
      toast(s.ev.text, s.ev.kind);
      if (s.ev.kind === 'build' || s.ev.kind === 'buy' || s.ev.kind === 'take') SFX.build();
      if (s.ev.kind === 'bad') SFX.bad();
    }
    evSeq = s.ev ? s.ev.seq : (evSeq ?? 0);
    moneyFx();
    const turnKey = s.status === 'play' ? s.turn + ':' + s.round : '';
    if (turnKey !== afterFx.turn) { if (afterFx.turn !== undefined && KL.cur(s).id === me) SFX.turn(); afterFx.turn = turnKey; }
    render(false);
  }
  function showCard(c) {
    SFX.card();
    const who = state.players.find((p) => p.id === c.who);
    openPop('<div class="hd" style="background:' + (c.kind === 'chance' ? '#22b35e' : '#ff8f00') + '"><small>' + (who ? esc(who.name) + ' rút thẻ' : 'Thẻ') + '</small><b>' + (c.kind === 'chance' ? 'Cơ hội' : 'Bất ngờ') + '</b></div>' +
      '<div class="bd"><p style="font-size:18px;font-weight:600">' + esc(c.t) + '</p><button class="btn primary" data-p="close">OK</button></div>', 'card');
    clearTimeout(showCard.t); showCard.t = setTimeout(() => { if (popKind === 'card') closePop(); }, 4000);
  }
  let popKind = null;
  function openPop(html, kind) { $('popBox').innerHTML = html; $('pop').hidden = false; popKind = kind; }
  function closePop() { $('pop').hidden = true; popKind = null; render(false); }

  // ---------- Vẽ màn chơi ----------
  function render(full) {
    if (!state) return;
    const s = state;
    if (s.status === 'lobby') return renderLobby();
    if (full) { layout(); drawTiles(); animate(); }
    const meP = s.players.find((p) => p.id === me);
    const c = KL.cur(s);
    const myTurn = s.status === 'play' && c.id === me;
    const b = BOARD[c.pos];
    $('bAva').outerHTML = '<span id="bAva" class="ava" style="--pc:' + c.color + '">' + charSVG(c.ch ?? 0, c.color, true) + '</span>';
    $('bRound').textContent = 'Vòng ' + Math.min(s.round, s.maxRounds) + '/' + s.maxRounds;
    let title, hint;
    if (s.status === 'over') { title = 'Ván đã kết thúc'; hint = ''; }
    else if (animating) { title = (myTurn ? 'Bạn' : c.name) + ' đang đi...'; hint = 'Đổ được ' + (s.dice[0] + s.dice[1]); }
    else if (myTurn) {
      title = 'Lượt của bạn';
      hint = { roll: c.jail ? 'Bạn đang kẹt xe: đổ đôi để thoát, hoặc trả 50 đi ngay' : 'Bấm Đổ xúc xắc để đi', buy: 'Có muốn mua đất ' + b.name + ' không?',
        build: 'Đất của bạn: xây thêm nhà để tăng tiền thuê?', take: 'Mua lại đất này từ chủ cũ không?', fly: 'Chạm vào ô bất kỳ trên bàn cờ để bay tới', end: 'Đang chuyển lượt...' }[s.phase];
    } else {
      title = 'Lượt của ' + c.name;
      hint = { roll: 'Đang chờ ' + c.name + ' đổ xúc xắc', buy: c.name + ' đang cân nhắc mua ' + b.name, build: c.name + ' đang tính xây nhà', take: c.name + ' đang tính mua lại ' + b.name,
        fly: c.name + ' đang chọn nơi bay tới', end: 'Đang chuyển lượt...' }[s.phase];
    }
    $('bTitle').textContent = title; $('bHint').textContent = hint || '';
    $('pot').textContent = 'Quỹ Lễ hội: ' + KL.fmt(s.pot);
    tiles.forEach((t, i) => t.classList.toggle('pick', myTurn && s.phase === 'fly' && !animating && i !== 18));

    // Nút
    let a = '';
    if (s.status === 'play' && myTurn && !animating) {
      if (s.phase === 'roll') {
        a += '<button class="btn primary big" data-a="roll">Đổ xúc xắc</button>';
        if (c.jail) a += '<button class="btn big" data-a="jail"' + (c.money < KL.JAIL_FEE ? ' disabled' : '') + '>Trả 50 đi ngay</button>';
      } else if (s.phase === 'buy' || s.phase === 'build' || s.phase === 'take') a += '<button class="btn primary big" data-a="ask">Xem lựa chọn</button>';
      else if (s.phase === 'fly') a += '<p class="wait">Chạm vào một ô trên bàn cờ để bay tới đó.</p>';
      else a += '<p class="wait">Đang chuyển lượt...</p>';
    } else if (s.status === 'play') {
      a = '<p class="wait">' + (!meP ? 'Bạn đang xem ván này.' : meP.out ? 'Bạn đã phá sản, ngồi xem tiếp nhé.' : esc(hint || '')) + '</p>';
      if (!animating && meP && !meP.out && !online(c.id)) {
        const order = s.players.map((_, k) => s.players[(s.turn + 1 + k) % s.players.length]).filter((p) => !p.out && p.id !== c.id && online(p.id));
        if (order[0] && order[0].id === me) a += '<button class="btn" data-a="auto">' + esc(c.name) + ' mất kết nối: chơi thay lượt này</button>';
      }
    }
    if ($('actions')._h !== a) { $('actions').innerHTML = a; $('actions')._h = a; }

    $('players').innerHTML = s.players.map((p, k) =>
      '<li class="' + (k === s.turn && s.status === 'play' ? 'turn ' : '') + (p.out ? 'out' : '') + '">' + ava(p) +
      '<span class="nm">' + esc(p.name) + (p.id === me ? ' (bạn)' : '') + (p.bot ? '' : '<span class="dot' + (online(p.id) ? '' : ' off') + '"></span>') + '</span>' +
      '<span class="mo">' + (p.out ? 'Phá sản' : KL.fmt(p.money) + ' tr') + '</span>' +
      '<span class="st">' + KL.owned(s, p.id).length + ' tỉnh · tài sản ' + KL.fmt(KL.worth(s, p)) + (p.jail ? ' · kẹt xe' : '') + (p.free ? ' · có thẻ thông đường' : '') + '</span></li>').join('');
    const lg = s.log.slice(0, 30).map((l) => '<li>' + esc(l) + '</li>').join('');
    if ($('log')._h !== lg) { $('log').innerHTML = lg; $('log')._h = lg; }

    // Bảng hỏi Mua / Xây
    if (myTurn && !animating && (s.phase === 'buy' || s.phase === 'build' || s.phase === 'take') && popFor !== s.v && popKind !== 'card') { popFor = s.v; askPop(); }
    if (!(myTurn && (s.phase === 'buy' || s.phase === 'build' || s.phase === 'take')) && (popKind === 'buy' || popKind === 'build' || popKind === 'take')) { $('pop').hidden = true; popKind = null; }
    // Tự chuyển lượt
    if (myTurn && !animating && s.phase === 'end' && endFor !== s.v) {
      endFor = s.v; const v = s.v;
      setTimeout(() => { if (state && state.v === v && KL.cur(state).id === me && state.phase === 'end') act((x) => KL.endTurn(x)); }, popKind === 'card' ? 2600 : 1200);
    }
    if (s.status === 'over') showOver();
    if (!$('sheet').hidden && tileTap.i !== undefined) openTile(tileTap.i);
  }

  function askPop() {
    const s = state, c = KL.cur(s), i = c.pos, b = BOARD[i], g = GROUPS[b.g], pr = s.props[i];
    const hd = '<div class="hd" style="background:' + g.color + '"><small>' + g.name + '</small><b>' + esc(b.name) + '</b></div>';
    if (s.phase === 'take') {
      const owner = s.players.find((p) => p.id === pr.owner), cost = KL.takeCost(s, i);
      openPop(hd + '<div class="bd"><p>Đất của <b>' + esc(owner ? owner.name : '') + '</b> (' + KL.LEVELS[pr.lvl].toLowerCase() + ')</p><p>Mua lại giá <b>' + KL.fmt(cost) + ' tr</b></p>' +
        '<p class="note">Tiền trả cho chủ cũ, đất và nhà về tay bạn. Bạn có ' + KL.fmt(c.money) + ' tr.</p>' +
        '<div class="row"><button class="btn" data-p="skip">Thôi</button><button class="btn primary" data-p="take"' + (c.money < cost ? ' disabled' : '') + '>Mua lại</button></div></div>', 'take');
    } else if (s.phase === 'buy') {
      openPop(hd + '<div class="bd"><p>Giá đất <b>' + b.price + ' tr</b> · Tiền thuê ' + b.rent + ' tr</p><p class="note">Bạn đang có ' + KL.fmt(c.money) + ' tr. Mua xong có thể xây nhà luôn.</p>' +
        '<div class="row"><button class="btn" data-p="skip">Bỏ qua</button><button class="btn primary" data-p="buy"' + (c.money < b.price ? ' disabled' : '') + '>Mua ' + b.price + '</button></div></div>', 'buy');
    } else {
      const lv = pr.lvl, rentNow = KL.rentOf(s, i), full = KL.fullGroup(s, me, b.g);
      const rentNext = b.rent * KL.MULT[lv + 1] * (full ? 2 : 1);
      openPop(hd + '<div class="bd"><div class="lvls">' + KL.LEVELS.map((n, k) => '<span class="' + (k === lv ? 'on' : k === lv + 1 ? 'nx' : '') + '">' + n + '</span>').join('') + '</div>' +
        '<p>Xây <b>' + KL.LEVELS[lv + 1].toLowerCase() + '</b> giá <b>' + b.up + ' tr</b></p><p class="note">Tiền thuê tăng từ ' + rentNow + ' lên ' + rentNext + ' tr. Bạn có ' + KL.fmt(c.money) + ' tr.</p>' +
        '<div class="row"><button class="btn" data-p="skip">Để sau</button><button class="btn primary" data-p="build"' + (c.money < b.up ? ' disabled' : '') + '>Xây ' + b.up + '</button></div></div>', 'build');
    }
  }
  $('pop').addEventListener('click', (e) => {
    const bt = e.target.closest('button');
    if (!bt) { if (e.target === $('pop') && popKind === 'card') closePop(); return; }
    const p = bt.dataset.p;
    if (p === 'close') return closePop();
    $('pop').hidden = true; popKind = null;
    act((s) => {
      if (KL.cur(s).id !== me) return false;
      if (p === 'buy') return KL.buy(s);
      if (p === 'build') return KL.upgrade(s, me);
      if (p === 'take') return KL.takeover(s);
      if (p === 'skip') return KL.skipBuy(s);
      return false;
    });
  });
  $('actions').addEventListener('click', (e) => {
    const bt = e.target.closest('button'); if (!bt || bt.disabled) return;
    const a = bt.dataset.a;
    if (a === 'ask') { popFor = null; return askPop(); }
    act((s) => {
      if (KL.cur(s).id !== me && a !== 'auto') return false;
      if (a === 'roll') return KL.roll(s);
      if (a === 'jail') return KL.payJail(s);
      if (a === 'auto') return KL.autoTurn(s);
      return false;
    });
  });

  function renderLobby() {
    const s = state;
    $('lobbyCode').textContent = s.code;
    $('lobbyPlayers').innerHTML = s.players.map((p) => '<li>' + ava(p) + '<span>' + esc(p.name) + (p.id === s.host ? ' · chủ phòng' : '') + (p.id === me ? ' (bạn)' : '') + (p.bot ? ' · người máy' : '') +
      (p.bot ? '' : '<span class="dot' + (online(p.id) ? '' : ' off') + '"></span>') + '</span>' +
      (s.host === me && p.id !== me ? '<button class="kick" data-kick="' + esc(p.id) + '" aria-label="Mời ra">Bỏ</button>' : '') + '</li>').join('') +
      (s.players.length < 4 ? '<li style="color:#4b5a7a">Còn ' + (4 - s.players.length) + ' chỗ trống</li>' : '');
    const host = s.host === me;
    $('hostBox').hidden = !host;
    $('rounds').value = String(s.maxRounds);
    $('startBtn').disabled = s.players.length < 2;
    $('addBot').disabled = s.players.length >= 4;
    $('lobbyMsg').textContent = !s.players.some((p) => p.id === me) ? 'Đang xin vào phòng...' :
      host ? (s.players.length < 2 ? 'Gửi mã cho bạn bè, cần ít nhất 2 người.' : 'Đủ người rồi, bấm Bắt đầu nhé.') : 'Chờ chủ phòng bấm Bắt đầu...';
  }

  // ---------- Chạm vào ô ----------
  function tileTap(i) {
    const s = state;
    if (s && s.status === 'play' && KL.cur(s).id === me && s.phase === 'fly' && !animating) {
      if (i === 18) return toast('Chọn một ô khác Sân bay nhé');
      return act((x) => KL.fly(x, i));
    }
    openTile(i);
  }
  function openTile(i) {
    tileTap.i = i;
    const b = BOARD[i], s = state;
    let h = '<h2>' + esc(b.name) + '</h2>';
    if (b.type === 'prop') {
      const pr = s && s.props[i];
      const owner = pr && s.players.find((p) => p.id === pr.owner);
      h += '<span class="grp" style="background:' + GROUPS[b.g].color + '">' + GROUPS[b.g].name + '</span>';
      const rows = KL.LEVELS.map((n, k) => [n, b.rent * KL.MULT[k]]);
      h += '<table>' + rows.map((r, k) => '<tr' + (pr && pr.lvl === k ? ' class="on"' : '') + '><td>Tiền thuê: ' + r[0].toLowerCase() + '</td><td>' + r[1] + '</td></tr>').join('') +
        '<tr><td>Giá đất</td><td>' + b.price + '</td></tr><tr><td>Mỗi lần xây</td><td>' + b.up + '</td></tr></table>';
      h += '<p class="note">' + (owner ? 'Chủ đất: ' + esc(owner.name) + '. ' : 'Chưa có chủ. ') + 'Có đủ 2 tỉnh cùng màu thì tiền thuê nhân đôi.</p>';
      if (s && pr && KL.canSell(s, me, i) && s.phase === 'roll') h += '<button class="btn" data-t="sell">' + (pr.lvl ? 'Bán bớt 1 nhà, nhận ' + Math.floor(b.up / 2) : 'Bán đất cho ngân hàng, nhận ' + Math.floor(b.price / 2)) + '</button>';
    } else {
      const info = { start: 'Mỗi lần đi qua hoặc dừng ở đây nhận 200 triệu.', chance: 'Rút một thẻ Cơ hội, thường là tin vui.', risk: 'Rút một thẻ Bất ngờ, có thể vui hoặc buồn.',
        tax: 'Đóng 100 triệu tiền thuế vào quỹ Lễ hội.', park: 'Dừng ở đây nhận toàn bộ quỹ Lễ hội (hiện có ' + (s ? KL.fmt(s.pot) : 0) + ').',
        jail: 'Chỉ ghé qua thì không sao. Bị kẹt xe thì trả 50 hoặc đổ đôi để đi tiếp.', air: 'Dừng ở đây được chọn bay tới bất kỳ ô nào trên bàn cờ.' };
      h += '<p class="note" style="font-size:16px">' + info[b.type] + '</p>';
    }
    h += '<button class="btn primary" data-t="close">Đóng</button>';
    $('sheetBox').innerHTML = h; $('sheet').hidden = false;
  }
  $('sheet').addEventListener('click', (e) => {
    if (e.target === $('sheet')) { $('sheet').hidden = true; tileTap.i = undefined; return; }
    const bt = e.target.closest('button'); if (!bt) return;
    const i = tileTap.i;
    if (bt.dataset.t === 'close') { $('sheet').hidden = true; tileTap.i = undefined; }
    if (bt.dataset.t === 'sell') act((s) => KL.sell(s, me, i));
  });

  let overShown = false;
  function showOver() {
    const s = state;
    if (overShown || !$('over').hidden) return;
    overShown = true; confetti(); SFX.win();
    const r = s.players.slice().sort((a, b) => (a.out - b.out) || KL.worth(s, b) - KL.worth(s, a));
    const w = s.players.find((p) => p.id === s.winner);
    $('overBox').innerHTML = '<h2>' + (w ? esc(w.name) + ' là Tỷ Phú Ba Miền!' : 'Kết thúc') + '</h2><p class="note">Xếp hạng theo tổng tài sản (tiền mặt, đất và nhà).</p><ol class="rank">' +
      r.map((p, k) => '<li><span>' + (k + 1) + '.</span>' + ava(p) + '<span>' + esc(p.name) + '</span><span>' + (p.out ? 'Phá sản' : KL.fmt(KL.worth(s, p))) + '</span></li>').join('') +
      '</ol><button class="btn primary" id="again">Về trang chủ</button><button class="btn" id="seeBoard">Xem lại bàn cờ</button>';
    $('over').hidden = false;
    $('again').onclick = () => { overShown = false; leaveRoom(); };
    $('seeBoard').onclick = () => { $('over').hidden = true; };
  }

  // ---------- Khởi động ----------
  setupHome(); show(qs.get('p') || store.get('kl_room') ? 'home' : 'menu'); netBadge();
  connect();
  const invite = (qs.get('p') || '').toUpperCase();
  if (invite) {
    $('code').value = invite;
    if ($('name').value.trim()) { const t = setInterval(() => { if (live().length) { clearInterval(t); joinCode(invite); } }, 300); }
    else homeMsg('Bạn được mời vào phòng ' + invite + '. Nhập tên rồi bấm Vào phòng.');
  } else if (store.get('kl_room')) {
    const r = store.get('kl_room');
    const t = setInterval(() => { if (live().length) { clearInterval(t); if (!room) { $('code').value = r; joinCode(r); } } }, 300);
  }
}
