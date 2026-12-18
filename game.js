// Kỳ Lân AI — luật chơi (thuần logic, không đụng giao diện hay mạng)
(function (root) {
  const START_MONEY = 1500, PASS_START = 200, JAIL_FEE = 50, TAX = 100;
  const MULT = [1, 4, 10, 20]; // hệ số thuê theo phiên bản v1..v3
  const GROUPS = [
    { name: 'Chatbot', color: '#ff7a59' },
    { name: 'Dịch máy', color: '#ffb400' },
    { name: 'Thị giác máy', color: '#35c46a' },
    { name: 'Giọng nói', color: '#14b8c4' },
    { name: 'Robot', color: '#3b82f6' },
    { name: 'Xe tự lái', color: '#8b5cf6' },
    { name: 'Điện toán đám mây', color: '#e11d74' },
    { name: 'Chip AI', color: '#b91c1c' },
  ];
  const P = (g, name, short, extra) => {
    const price = 60 + g * 40 + (extra ? 20 : 0);
    return { type: 'prop', g, name, short, price, rent: Math.round(price * 0.12), up: 50 + g * 20 };
  };
  const BOARD = [
    { type: 'start', name: 'Khởi nghiệp', short: 'Khởi nghiệp' },
    P(0, 'Trợ lý Mèo Mun', 'Mèo Mun'),
    P(0, 'ChatBot Phở', 'Phở Bot', 1),
    { type: 'chance', name: 'Cơ hội gọi vốn', short: 'Gọi vốn' },
    P(1, 'Dịch Nhanh', 'Dịch Nhanh'),
    P(1, 'Ba Miền Lingo', 'Lingo', 1),
    { type: 'jail', name: 'Kẹt bug', short: 'Kẹt bug' },
    P(2, 'Mắt Thần', 'Mắt Thần'),
    { type: 'tax', name: 'Hóa đơn GPU', short: 'Hóa đơn GPU' },
    P(2, 'Soi Lá Lúa', 'Soi Lúa', 1),
    P(3, 'Giọng Vàng', 'Giọng Vàng'),
    P(3, 'Nghe Hiểu Ba Miền', 'Nghe Hiểu', 1),
    { type: 'park', name: 'Hackathon', short: 'Hacka\u00adthon' },
    P(4, 'RoboBếp', 'Robo Bếp'),
    { type: 'risk', name: 'Sự cố hệ thống', short: 'Sự cố' },
    P(4, 'Robot Giao Hàng', 'Giao Hàng', 1),
    P(5, 'Xe Ôm Tự Lái', 'Xe Ôm AI'),
    P(5, 'Buýt Thông Minh', 'Buýt AI', 1),
    { type: 'gojail', name: 'Sập server', short: 'Sập server' },
    P(6, 'Mây Hạ Long', 'Mây HL'),
    P(6, 'Mây Sài Gòn', 'Mây SG', 1),
    { type: 'chance', name: 'Cơ hội gọi vốn', short: 'Gọi vốn' },
    P(7, 'Chip Lạc Hồng', 'Chip LH'),
    P(7, 'Siêu Chip Rồng', 'Chip Rồng', 1),
  ];
  const N = BOARD.length;
  const COLORS = ['#ff7a59', '#2f80ff', '#22b35e', '#c026d3'];

  const CHANCE = [
    { t: 'Quỹ đầu tư rót vốn vòng hạt giống: nhận 200.', money: 200 },
    { t: 'Video demo sản phẩm lên xu hướng: nhận 100.', money: 100 },
    { t: 'Thắng giải nhất cuộc thi AI: nhận 150.', money: 150 },
    { t: 'Doanh nghiệp lớn ký hợp đồng thử nghiệm: nhận 120.', money: 120 },
    { t: 'Mỗi người chơi trả bạn 30 phí tư vấn AI.', each: 30 },
    { t: 'Bay thẳng về Khởi nghiệp, nhận 200.', moveTo: 0 },
    { t: 'Đi tới Siêu Chip Rồng.', moveTo: 23 },
    { t: 'Đi tới Mắt Thần.', moveTo: 7 },
    { t: 'Tiến thêm 3 ô.', steps: 3 },
    { t: 'Thẻ miễn kẹt bug: lần sau vào Kẹt bug được ra ngay.', free: 1 },
  ];
  const RISK = [
    { t: 'Lộ dữ liệu khách hàng: nộp phạt 100 vào quỹ Hackathon.', money: -100 },
    { t: 'Mô hình bị ảo giác, phải bồi thường 60.', money: -60 },
    { t: 'Giá GPU tăng vọt: trả 25 cho mỗi bản nâng cấp bạn có.', perLvl: 25 },
    { t: 'Đẩy code lên lúc 5 giờ chiều thứ Sáu: vào thẳng Kẹt bug.', jail: 1 },
    { t: 'Lùi 3 ô để sửa lỗi.', steps: -3 },
    { t: 'Tuyển được kỹ sư giỏi giá hời: nhận 50.', money: 50 },
    { t: 'Mất điện trung tâm dữ liệu: trả mỗi người chơi 20.', each: -20 },
    { t: 'Hoàn thuế nghiên cứu khoa học: nhận 80.', money: 80 },
  ];

  const clone = (s) => JSON.parse(JSON.stringify(s));
  const fmt = (n) => (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('vi-VN');
  const cur = (s) => s.players[s.turn];
  const log = (s, msg) => { s.log.unshift(msg); if (s.log.length > 40) s.log.length = 40; };
  const alive = (s) => s.players.filter((p) => !p.out);
  const owned = (s, pid) => Object.keys(s.props).map(Number).filter((i) => s.props[i].owner === pid);
  const groupIdx = (g) => BOARD.map((b, i) => (b.g === g && b.type === 'prop' ? i : -1)).filter((i) => i >= 0);
  const fullGroup = (s, pid, g) => groupIdx(g).every((i) => s.props[i] && s.props[i].owner === pid);

  function rentOf(s, i) {
    const b = BOARD[i], pr = s.props[i];
    if (!pr) return 0;
    if (pr.lvl > 0) return b.rent * MULT[pr.lvl];
    return fullGroup(s, pr.owner, b.g) ? b.rent * 2 : b.rent;
  }
  function worth(s, p) {
    return p.money + owned(s, p.id).reduce((a, i) => a + BOARD[i].price + s.props[i].lvl * BOARD[i].up, 0);
  }

  function newRoom(code, hostId, hostName) {
    const s = { v: 1, code, host: hostId, status: 'lobby', maxRounds: 20, players: [], props: {}, turn: 0,
      phase: 'roll', round: 1, dice: [1, 1], pot: 0, log: [], card: null, winner: null, move: null };
    addPlayer(s, hostId, hostName);
    log(s, 'Phòng ' + code + ' đã mở.');
    return s;
  }
  function addPlayer(s, id, name) {
    if (s.status !== 'lobby' || s.players.length >= 4 || s.players.some((p) => p.id === id)) return false;
    const used = s.players.map((p) => p.color);
    s.players.push({ id, name: String(name || 'Người chơi').slice(0, 16), color: COLORS.find((c) => !used.includes(c)),
      money: START_MONEY, pos: 0, jail: 0, free: 0, out: false });
    return true;
  }
  function removePlayer(s, id) {
    if (s.status !== 'lobby' || id === s.host) return false;
    s.players = s.players.filter((p) => p.id !== id);
    return true;
  }
  function start(s) {
    if (s.status !== 'lobby' || s.players.length < 2) return false;
    s.status = 'play'; s.turn = 0; s.phase = 'roll';
    log(s, 'Bắt đầu! Mỗi người có ' + fmt(START_MONEY) + ' triệu vốn khởi nghiệp.');
    return true;
  }

  // Trả tiền; tự bán bớt tài sản nếu thiếu; phá sản nếu vẫn thiếu
  function pay(s, p, amount, to) {
    if (amount <= 0) return;
    if (p.money < amount) liquidate(s, p, amount);
    const paid = Math.min(amount, Math.max(p.money, 0));
    p.money -= amount;
    if (to === 'pot') s.pot += paid; else if (to) to.money += paid;
    if (p.money < 0) bankrupt(s, p);
  }
  function liquidate(s, p, need) {
    const mine = owned(s, p.id).sort((a, b) => BOARD[a].price - BOARD[b].price);
    for (const i of mine) while (p.money < need && s.props[i].lvl > 0) {
      s.props[i].lvl--; p.money += Math.floor(BOARD[i].up / 2);
      log(s, p.name + ' bán bớt 1 bản nâng cấp của ' + BOARD[i].name + '.');
    }
    for (const i of mine) if (p.money < need && s.props[i]) {
      delete s.props[i]; p.money += Math.floor(BOARD[i].price / 2);
      log(s, p.name + ' bán ' + BOARD[i].name + ' cho ngân hàng.');
    }
  }
  function bankrupt(s, p) {
    p.out = true; p.money = 0;
    for (const i of owned(s, p.id)) delete s.props[i];
    log(s, p.name + ' phá sản và rời cuộc chơi.');
    checkEnd(s);
  }
  function checkEnd(s) {
    const a = alive(s);
    if (a.length <= 1 || (s.maxRounds && s.round > s.maxRounds)) {
      const best = a.slice().sort((x, y) => worth(s, y) - worth(s, x))[0];
      s.status = 'over'; s.winner = best ? best.id : null;
      if (best) log(s, best.name + ' trở thành Kỳ Lân AI với tổng tài sản ' + fmt(worth(s, best)) + ' triệu!');
      return true;
    }
    return false;
  }

  function moveBy(s, p, steps, collect = true) {
    const from = p.pos;
    p.pos = ((p.pos + steps) % N + N) % N;
    if (collect && steps > 0 && p.pos < from) { p.money += PASS_START; log(s, p.name + ' đi qua Khởi nghiệp, nhận ' + PASS_START + '.'); }
    s.move = { id: p.id, from, to: p.pos, steps, seq: (s.move ? s.move.seq : 0) + 1 };
  }
  function moveTo(s, p, idx) {
    const steps = (idx - p.pos + N) % N;
    moveBy(s, p, steps);
  }
  function toJail(s, p) {
    if (p.free) { p.free = 0; log(s, p.name + ' dùng thẻ miễn kẹt bug, thoát nạn.'); return; }
    const from = p.pos;
    p.pos = 6; p.jail = 1;
    s.move = { id: p.id, from, to: 6, steps: 0, jump: true, seq: (s.move ? s.move.seq : 0) + 1 };
    log(s, p.name + ' bị kẹt bug!');
  }

  function land(s, rand, depth = 0) {
    const p = cur(s), b = BOARD[p.pos];
    s.phase = 'end';
    if (b.type === 'prop') {
      const pr = s.props[p.pos];
      if (!pr) { s.phase = 'buy'; return; }
      if (pr.owner !== p.id) {
        const owner = s.players.find((x) => x.id === pr.owner);
        const r = rentOf(s, p.pos);
        log(s, p.name + ' dùng dịch vụ ' + b.name + ', trả ' + owner.name + ' ' + fmt(r) + '.');
        pay(s, p, r, owner);
      }
    } else if (b.type === 'tax') {
      log(s, p.name + ' trả hóa đơn GPU ' + TAX + ' vào quỹ Hackathon.');
      pay(s, p, TAX, 'pot');
    } else if (b.type === 'park') {
      if (s.pot > 0) { log(s, p.name + ' thắng Hackathon, nhận quỹ ' + fmt(s.pot) + '!'); p.money += s.pot; s.pot = 0; }
      else log(s, p.name + ' dự Hackathon, quỹ đang trống.');
    } else if (b.type === 'gojail') {
      toJail(s, p);
    } else if ((b.type === 'chance' || b.type === 'risk') && depth < 3) {
      const deck = b.type === 'chance' ? CHANCE : RISK;
      const c = deck[Math.floor(rand() * deck.length)];
      s.card = { kind: b.type, t: c.t, seq: (s.card ? s.card.seq : 0) + 1 };
      log(s, p.name + ' rút thẻ: ' + c.t);
      if (c.money > 0) p.money += c.money;
      if (c.money < 0) pay(s, p, -c.money, 'pot');
      if (c.free) p.free = 1;
      if (c.each) for (const o of alive(s)) if (o !== p) {
        if (c.each > 0) pay(s, o, c.each, p); else pay(s, p, -c.each, o);
      }
      if (c.perLvl) { const n = owned(s, p.id).reduce((a, i) => a + s.props[i].lvl, 0); pay(s, p, n * c.perLvl, 'pot'); }
      if (c.jail) toJail(s, p);
      else if (c.moveTo !== undefined) { moveTo(s, p, c.moveTo); return land(s, rand, depth + 1); }
      else if (c.steps) { moveBy(s, p, c.steps, c.steps > 0); return land(s, rand, depth + 1); }
    }
  }

  function roll(s, rand = Math.random) {
    const p = cur(s);
    if (s.status !== 'play' || s.phase !== 'roll' || p.out) return false;
    const d = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)];
    s.dice = d; s.card = null; s.rollSeq = (s.rollSeq || 0) + 1;
    if (p.jail) {
      if (d[0] === d[1]) { p.jail = 0; log(s, p.name + ' đổ đôi ' + d[0] + ', sửa xong bug!'); }
      else if (p.jail >= 2) { p.jail = 0; log(s, p.name + ' trả ' + JAIL_FEE + ' thuê chuyên gia, thoát Kẹt bug.'); pay(s, p, JAIL_FEE, 'pot'); if (p.out) return endTurn(s, true); }
      else { p.jail++; log(s, p.name + ' đổ ' + d[0] + '+' + d[1] + ', vẫn kẹt bug.'); s.phase = 'end'; return true; }
    }
    log(s, p.name + ' đổ ' + d[0] + ' + ' + d[1] + ' = ' + (d[0] + d[1]) + '.');
    moveBy(s, p, d[0] + d[1]);
    land(s, rand);
    if (p.out) endTurn(s, true);
    return true;
  }
  function payJail(s) {
    const p = cur(s);
    if (s.phase !== 'roll' || !p.jail || p.money < JAIL_FEE) return false;
    pay(s, p, JAIL_FEE, 'pot'); p.jail = 0;
    log(s, p.name + ' trả ' + JAIL_FEE + ' thuê chuyên gia sửa bug.');
    return true;
  }
  function buy(s) {
    const p = cur(s), b = BOARD[p.pos];
    if (s.phase !== 'buy' || s.props[p.pos] || p.money < b.price) return false;
    p.money -= b.price; s.props[p.pos] = { owner: p.id, lvl: 0 };
    log(s, p.name + ' mua ' + b.name + ' giá ' + fmt(b.price) + '.');
    s.phase = 'end';
    return true;
  }
  function skipBuy(s) {
    if (s.phase !== 'buy') return false;
    log(s, cur(s).name + ' bỏ qua ' + BOARD[cur(s).pos].name + '.');
    s.phase = 'end';
    return true;
  }
  function canUpgrade(s, pid, i) {
    const b = BOARD[i], pr = s.props[i], p = s.players.find((x) => x.id === pid);
    return s.status === 'play' && cur(s).id === pid && s.phase !== 'buy' && pr && pr.owner === pid &&
      pr.lvl < 3 && fullGroup(s, pid, b.g) && p.money >= b.up;
  }
  function upgrade(s, pid, i) {
    if (!canUpgrade(s, pid, i)) return false;
    const p = cur(s), b = BOARD[i];
    p.money -= b.up; s.props[i].lvl++;
    log(s, p.name + ' nâng ' + b.name + ' lên phiên bản ' + (s.props[i].lvl + 1) + '.0.');
    return true;
  }
  function canSell(s, pid, i) {
    const pr = s.props[i];
    if (!(s.status === 'play' && cur(s).id === pid && s.phase !== 'buy' && pr && pr.owner === pid)) return false;
    return pr.lvl > 0 || groupIdx(BOARD[i].g).every((j) => !s.props[j] || s.props[j].lvl === 0);
  }
  function sell(s, pid, i) {
    if (!canSell(s, pid, i)) return false;
    const p = cur(s), b = BOARD[i], pr = s.props[i];
    if (pr.lvl > 0) { pr.lvl--; p.money += Math.floor(b.up / 2); log(s, p.name + ' hạ cấp ' + b.name + '.'); }
    else { delete s.props[i]; p.money += Math.floor(b.price / 2); log(s, p.name + ' bán ' + b.name + ' cho ngân hàng.'); }
    return true;
  }
  function endTurn(s, force) {
    if (s.status !== 'play' || (!force && s.phase !== 'end')) return false;
    if (checkEnd(s)) return true;
    let t = s.turn;
    for (let k = 0; k < s.players.length; k++) {
      t = (t + 1) % s.players.length;
      if (t === 0) s.round++;
      if (!s.players[t].out) break;
    }
    s.turn = t; s.phase = 'roll'; s.card = null;
    if (checkEnd(s)) return true;
    return true;
  }
  // Người khác chơi thay khi người đến lượt mất kết nối: đổ, không mua, kết thúc lượt
  function autoTurn(s, rand = Math.random) {
    if (s.status !== 'play') return false;
    const name = cur(s).name;
    if (s.phase === 'roll') roll(s, rand);
    if (s.status === 'play' && s.phase === 'buy') skipBuy(s);
    log(s, 'Lượt của ' + name + ' được chơi thay vì mất kết nối.');
    return endTurn(s, true);
  }

  root.KL = { BOARD, GROUPS, N, START_MONEY, JAIL_FEE, MULT, COLORS, clone, fmt, cur, owned, fullGroup, rentOf, worth,
    newRoom, addPlayer, removePlayer, start, roll, payJail, buy, skipBuy, upgrade, canUpgrade, sell, canSell, endTurn, autoTurn };
  if (typeof module !== 'undefined') module.exports = root.KL;
})(typeof window !== 'undefined' ? window : globalThis);
