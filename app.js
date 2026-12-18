// Kỳ Lân AI — giao diện và kết nối nhiều máy qua MQTT công cộng
{
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { BOARD, GROUPS, N } = KL;
  const qs = new URLSearchParams(location.search);
  const BROKERS = qs.get('broker') ? [qs.get('broker')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const PREFIX = 'kylan-ai-v1/';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
  };
  let me = store.get('kl_id');
  if (!me) { me = Math.random().toString(36).slice(2, 10); store.set('kl_id', me); }

  let clients = [], room = null, state = null, seen = {}, joinTimer = null, findTimer = null;
  let shown = {}, animSeq = null, rollSeq = null, cardSeq = null, animating = false, lastMoney = null;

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
  const online = (id) => id === me || Date.now() - (seen[id] || 0) < 13000;

  // ---------- Màn hình ----------
  function show(id) { for (const s of ['home', 'lobby', 'game']) $(s).hidden = s !== id; }
  function toast(t) {
    const el = $('toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600);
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
    room = null; state = null; shown = {}; animSeq = rollSeq = cardSeq = null; lastMoney = null;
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
    const text = 'Vào chơi Kỳ Lân AI với mình! Mã phòng: ' + room;
    if (navigator.share) { try { await navigator.share({ title: 'Kỳ Lân AI', text, url: inviteLink() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copyLink();
  });
  async function copyLink() {
    try { await navigator.clipboard.writeText(inviteLink()); toast('Đã sao chép link mời'); } catch (e) { toast('Mã phòng: ' + room); }
  }
  $('copy').addEventListener('click', copyLink);
  $('rounds').addEventListener('change', () => act((s) => { s.maxRounds = Number($('rounds').value); }));
  $('startBtn').addEventListener('click', () => act((s) => KL.start(s)));

  // ---------- Bàn cờ ----------
  function cell(i) {
    if (i <= 6) return [7, 7 - i];
    if (i <= 12) return [7 - (i - 6), 1];
    if (i <= 18) return [1, 1 + (i - 12)];
    return [1 + (i - 18), 7];
  }
  const tiles = [];
  const tokLayer = document.createElement('div'); tokLayer.className = 'tokens';
  BOARD.forEach((b, i) => {
    const el = document.createElement('div');
    const [r, c] = cell(i);
    el.style.gridRow = r; el.style.gridColumn = c;
    const corner = ['start', 'jail', 'park', 'gojail'].includes(b.type);
    el.className = 'tile ' + (corner ? 'corner' : b.type);
    el.dataset.i = i;
    el.addEventListener('click', () => openTile(i));
    $('board').appendChild(el);
    tiles.push(el);
  });
  $('board').appendChild(tokLayer);
  function drawTiles() {
    BOARD.forEach((b, i) => {
      const el = tiles[i], pr = state && state.props[i];
      const owner = pr && state.players.find((p) => p.id === pr.owner);
      let html = '';
      if (b.type === 'prop') {
        html += '<span class="band" style="background:' + GROUPS[b.g].color + '"></span>';
        html += '<span class="nm">' + esc(b.short) + '</span>';
        html += owner ? '<span class="own"></span>' + (pr.lvl ? '<span class="lv">' + '<i></i>'.repeat(pr.lvl) + '</span>' : '') : '<span class="pr">' + b.price + '</span>';
      } else html = '<span class="nm">' + esc(b.short) + '</span>';
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      el.classList.toggle('owned', !!owner);
      if (owner) el.style.setProperty('--oc', owner.color);
    });
  }
  function placeTokens() {
    if (!state) return;
    const live = state.players.filter((p) => !p.out);
    tokLayer.innerHTML = '';
    live.forEach((p, k) => {
      const pos = shown[p.id] ?? p.pos;
      const t = tiles[pos];
      const d = document.createElement('div');
      d.className = 'ptok';
      d.style.background = p.color;
      d.textContent = (p.name.trim()[0] || '?').toUpperCase();
      const w = t.offsetWidth, h = t.offsetHeight, s = w * 0.36;
      d.style.width = s + 'px';
      d.style.left = t.offsetLeft + (k % 2) * (w - s - 2) + 1 + 'px';
      d.style.top = t.offsetTop + (k < 2 ? h - s - 1 : h * 0.2) + 'px';
      tokLayer.appendChild(d);
    });
  }
  window.addEventListener('resize', placeTokens);

  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  function drawDie(el, n) {
    el.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (PIPS[n].includes(k) ? '<i style="grid-area:' + (Math.ceil(k / 3)) + '/' + (((k - 1) % 3) + 1) + '"></i>' : '')).join('');
  }

  function animate() {
    // Xúc xắc lắc rồi quân cờ đi từng ô
    const s = state;
    const newRoll = rollSeq !== null && s.rollSeq !== rollSeq;
    const mv = s.move;
    const newMove = mv && animSeq !== null && mv.seq !== animSeq;
    rollSeq = s.rollSeq; animSeq = mv ? mv.seq : animSeq;
    if (newRoll) {
      for (const d of [$('d1'), $('d2')]) { d.classList.remove('roll'); void d.offsetWidth; d.classList.add('roll'); }
    }
    drawDie($('d1'), s.dice[0]); drawDie($('d2'), s.dice[1]);
    for (const p of s.players) if (shown[p.id] === undefined || !(newMove && p.id === mv.id)) shown[p.id] = p.pos;
    if (!newMove) { placeTokens(); return; }
    const p = s.players.find((x) => x.id === mv.id);
    let at = shown[p.id];
    const steps = (p.pos - at + N) % N;
    if (mv.jump || mv.steps < 0 || steps === 0) { shown[p.id] = p.pos; setTimeout(placeTokens, newRoll ? 500 : 0); return; }
    animating = true;
    let k = 0;
    const go = () => {
      if (!state || state !== s) { animating = false; return; }
      at = (at + 1) % N; shown[p.id] = at; placeTokens();
      if (++k < steps) setTimeout(go, 170); else { animating = false; render(false); }
    };
    setTimeout(go, newRoll ? 550 : 0);
  }

  function render(full) {
    if (!state) return;
    const s = state;
    if (s.status === 'lobby') return renderLobby();
    if (full) { drawTiles(); animate(); }
    const meP = s.players.find((p) => p.id === me);
    const c = KL.cur(s);
    const myTurn = s.status === 'play' && c.id === me;
    $('turnLine').innerHTML = s.status === 'over' ? 'Kết thúc' : (myTurn ? 'Lượt của bạn' : 'Lượt của ' + esc(c.name)) +
      '<br><span style="font-size:13px;font-weight:400;color:#c9c1ef">Vòng ' + s.round + '/' + s.maxRounds + '</span>';
    $('potLine').textContent = 'Quỹ Hackathon: ' + KL.fmt(s.pot);
    const cb = $('cardBox');
    if (s.card) { cb.hidden = false; cb.className = 'cardbox ' + s.card.kind; cb.innerHTML = '<b>' + (s.card.kind === 'chance' ? 'Gọi vốn' : 'Sự cố') + '</b>' + esc(s.card.t); }
    else cb.hidden = true;
    tiles.forEach((t, i) => t.classList.toggle('here', s.status === 'play' && i === c.pos && !animating));

    // Nút hành động
    let a = '';
    if (s.status === 'play' && myTurn && !animating) {
      const b = BOARD[c.pos];
      if (s.phase === 'roll') {
        a += '<button class="btn primary" data-a="roll">Đổ xúc xắc</button>';
        if (c.jail) a += '<button class="btn" data-a="jail"' + (c.money < KL.JAIL_FEE ? ' disabled' : '') + '>Trả ' + KL.JAIL_FEE + ' để thoát bug</button>';
      } else if (s.phase === 'buy') {
        a += '<button class="btn primary" data-a="buy"' + (c.money < b.price ? ' disabled' : '') + '>Mua ' + esc(b.name) + ' (' + b.price + ')</button>';
        a += '<button class="btn" data-a="skip">Bỏ qua</button>';
      } else {
        a += '<button class="btn primary" data-a="end">Kết thúc lượt</button>';
      }
      if (s.phase !== 'buy' && KL.owned(s, me).length) a += '<button class="btn ghost" data-a="assets">Nâng cấp / bán</button>';
    } else if (s.status === 'play') {
      if (!meP || meP.out) a = '<p class="wait">' + (meP ? 'Bạn đã phá sản, ngồi xem tiếp nhé.' : 'Bạn đang xem ván này.') + '</p>';
      else a = '<p class="wait">' + (animating ? '...' : 'Đang chờ ' + esc(c.name) + '...') + '</p>';
      // Chơi thay khi người đến lượt mất mạng: chỉ người kế tiếp đang online mới thấy nút
      if (!animating && meP && !meP.out && !online(c.id)) {
        const order = s.players.map((_, k) => s.players[(s.turn + 1 + k) % s.players.length]).filter((p) => !p.out && p.id !== c.id && online(p.id));
        if (order[0] && order[0].id === me) a += '<button class="btn" data-a="auto">' + esc(c.name) + ' mất kết nối: chơi thay lượt này</button>';
      }
    }
    if ($('actions')._h !== a) { $('actions').innerHTML = a; $('actions')._h = a; }

    $('players').innerHTML = s.players.map((p, k) =>
      '<li class="' + (k === s.turn && s.status === 'play' ? 'turn ' : '') + (p.out ? 'out' : '') + '">' +
      '<span class="tok" style="background:' + p.color + '">' + esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>' +
      '<span class="nm">' + esc(p.name) + (p.id === me ? ' (bạn)' : '') + '<span class="dot' + (online(p.id) ? '' : ' off') + '"></span></span>' +
      '<span class="mo">' + (p.out ? 'Phá sản' : KL.fmt(p.money) + ' tr') + '</span>' +
      '<span class="st">' + KL.owned(s, p.id).length + ' startup · tài sản ' + KL.fmt(KL.worth(s, p)) + (p.jail ? ' · kẹt bug' : '') + (p.free ? ' · có thẻ miễn bug' : '') + '</span></li>').join('');
    const lg = s.log.slice(0, 25).map((l) => '<li>' + esc(l) + '</li>').join('');
    if ($('log')._h !== lg) { $('log').innerHTML = lg; $('log')._h = lg; }

    if (meP && lastMoney !== null && full && meP.money !== lastMoney && !animating) {
      const d = meP.money - lastMoney; if (Math.abs(d) >= 1) toast((d > 0 ? '+' : '') + KL.fmt(d) + ' triệu');
    }
    if (meP && full) lastMoney = meP.money;
    if (s.status === 'over') showOver();
    if (!$('sheet').hidden && openTile.i !== undefined) openTile(openTile.i, true);
  }

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'assets') return openAssets();
    act((s) => {
      if (KL.cur(s).id !== me && a !== 'auto') return false;
      if (a === 'roll') return KL.roll(s);
      if (a === 'jail') return KL.payJail(s);
      if (a === 'buy') return KL.buy(s);
      if (a === 'skip') return KL.skipBuy(s);
      if (a === 'end') return KL.endTurn(s);
      if (a === 'auto') return KL.autoTurn(s);
      return false;
    });
  });

  function renderLobby() {
    const s = state;
    $('lobbyCode').textContent = s.code;
    $('lobbyPlayers').innerHTML = s.players.map((p) => '<li><span class="tok" style="background:' + p.color + '">' + esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>' +
      esc(p.name) + (p.id === s.host ? ' · chủ phòng' : '') + (p.id === me ? ' (bạn)' : '') + '<span class="dot' + (online(p.id) ? '' : ' off') + '"></span></li>').join('') +
      (s.players.length < 4 ? '<li style="color:#c9c1ef">Còn ' + (4 - s.players.length) + ' chỗ trống</li>' : '');
    const host = s.host === me;
    $('hostBox').hidden = !host;
    $('rounds').value = String(s.maxRounds);
    $('startBtn').disabled = s.players.length < 2;
    $('lobbyMsg').textContent = !s.players.some((p) => p.id === me) ? 'Đang xin vào phòng...' :
      host ? (s.players.length < 2 ? 'Gửi mã cho bạn bè, cần ít nhất 2 người.' : 'Đủ người rồi, bấm Bắt đầu nhé.') : 'Chờ chủ phòng bấm Bắt đầu...';
  }

  // ---------- Bảng chi tiết ô ----------
  function openTile(i, refresh) {
    openTile.i = i;
    const b = BOARD[i], s = state;
    let h = '<h2>' + esc(b.name) + '</h2>';
    if (b.type === 'prop') {
      const pr = s && s.props[i];
      const owner = pr && s.players.find((p) => p.id === pr.owner);
      h += '<span class="grp" style="background:' + GROUPS[b.g].color + '">' + GROUPS[b.g].name + '</span>';
      const rows = [['Phí dịch vụ', b.rent], ['Đủ bộ 2 màu', b.rent * 2], ['Phiên bản 2.0', b.rent * KL.MULT[1]], ['Phiên bản 3.0', b.rent * KL.MULT[2]], ['Phiên bản 4.0', b.rent * KL.MULT[3]]];
      const on = pr ? (pr.lvl ? 1 + pr.lvl : (KL.fullGroup(s, pr.owner, b.g) ? 1 : 0)) : -1;
      h += '<table>' + rows.map((r, k) => '<tr' + (k === on ? ' class="on"' : '') + '><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') +
        '<tr><td>Giá mua</td><td>' + b.price + '</td></tr><tr><td>Mỗi lần nâng cấp</td><td>' + b.up + '</td></tr></table>';
      h += '<p class="note">' + (owner ? 'Chủ sở hữu: ' + esc(owner.name) + (pr.lvl ? ', phiên bản ' + (pr.lvl + 1) + '.0' : '') : 'Chưa có chủ.') + '</p>';
      if (s && pr && pr.owner === me) {
        if (KL.canUpgrade(s, me, i)) h += '<button class="btn primary" data-t="up">Nâng cấp (' + b.up + ')</button>';
        else if (pr.lvl < 3) h += '<p class="note">Nâng cấp được khi bạn sở hữu đủ cả nhóm màu, đang trong lượt của mình và đủ tiền.</p>';
        if (KL.canSell(s, me, i)) h += '<button class="btn" data-t="sell">' + (pr.lvl ? 'Hạ cấp, nhận lại ' + Math.floor(b.up / 2) : 'Bán cho ngân hàng, nhận ' + Math.floor(b.price / 2)) + '</button>';
      }
    } else {
      const info = { start: 'Mỗi lần đi qua hoặc dừng ở đây nhận 200 triệu.', chance: 'Rút một thẻ Gọi vốn, thường là tin vui.', risk: 'Rút một thẻ Sự cố, cẩn thận!',
        tax: 'Trả 100 triệu tiền GPU vào quỹ Hackathon.', park: 'Dừng ở đây nhận toàn bộ quỹ Hackathon (hiện có ' + (s ? KL.fmt(s.pot) : 0) + ').',
        jail: 'Chỉ ghé thăm thì không sao. Bị kẹt bug thì trả 50 hoặc đổ đôi để ra.', gojail: 'Server sập! Vào thẳng ô Kẹt bug.' };
      h += '<p class="note">' + info[b.type] + '</p>';
    }
    h += '<button class="btn" data-t="close">Đóng</button>';
    $('sheetBox').innerHTML = h; $('sheet').hidden = false;
  }
  function openAssets() {
    const s = state, mine = KL.owned(s, me).sort((x, y) => x - y);
    openTile.i = undefined;
    $('sheetBox').innerHTML = '<h2>Startup của bạn</h2><p class="note">Chạm vào một startup để nâng cấp hoặc bán.</p>' +
      mine.map((i) => '<button class="btn" data-open="' + i + '" style="text-align:left;border-left:8px solid ' + GROUPS[BOARD[i].g].color + '">' + esc(BOARD[i].name) +
        (s.props[i].lvl ? ' · v' + (s.props[i].lvl + 1) + '.0' : '') + (KL.canUpgrade(s, me, i) ? ' · nâng cấp được' : '') + '</button>').join('') +
      '<button class="btn" data-t="close">Đóng</button>';
    $('sheet').hidden = false;
  }
  $('sheet').addEventListener('click', (e) => {
    if (e.target === $('sheet')) { $('sheet').hidden = true; openTile.i = undefined; return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) return openTile(Number(b.dataset.open));
    const i = openTile.i;
    if (b.dataset.t === 'close') { $('sheet').hidden = true; openTile.i = undefined; }
    if (b.dataset.t === 'up') act((s) => KL.upgrade(s, me, i));
    if (b.dataset.t === 'sell') act((s) => KL.sell(s, me, i));
  });

  function showOver() {
    const s = state;
    if (!$('over').hidden) return;
    const r = s.players.slice().sort((a, b) => (a.out - b.out) || KL.worth(s, b) - KL.worth(s, a));
    const w = s.players.find((p) => p.id === s.winner);
    $('overBox').innerHTML = '<h2>' + (w ? esc(w.name) + ' là Kỳ Lân AI!' : 'Kết thúc') + '</h2><p class="note">Xếp hạng theo tổng tài sản (tiền mặt, startup và nâng cấp).</p><ol class="rank">' +
      r.map((p, k) => '<li><span>' + (k + 1) + '.</span><span class="tok" style="background:' + p.color + '"></span><span>' + esc(p.name) + '</span><span>' + (p.out ? 'Phá sản' : KL.fmt(KL.worth(s, p))) + '</span></li>').join('') +
      '</ol><button class="btn primary" id="again">Về trang chủ</button><button class="btn" id="seeBoard">Xem lại bàn cờ</button>';
    $('over').hidden = false;
    $('again').onclick = () => leaveRoom();
    $('seeBoard').onclick = () => { $('over').hidden = true; showOver.dismissed = true; };
  }
  const _showOver = showOver;
  // không bật lại bảng kết quả sau khi người chơi đã đóng
  showOver = function () { if (!showOver.dismissed) _showOver(); };

  // ---------- Khởi động ----------
  setupHome(); show('home'); netBadge();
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
