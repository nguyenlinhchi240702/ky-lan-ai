// Kỳ Lân AI — luật chơi (thuần logic, không đụng giao diện hay mạng)
(function (root) {
  const START_MONEY = 2000, PASS_START = 200, JAIL_FEE = 50, TAX = 100;
  const MULT = [1, 4, 12, 30]; // hệ số tiền thuê: đất trống, 1 nhà, 2 nhà, khách sạn
  const GROUPS = [
    { name: 'Miền núi phía Bắc', color: '#8d6e63' },
    { name: 'Bắc Trung Bộ', color: '#7cb342' },
    { name: 'Duyên hải miền Trung', color: '#00acc1' },
    { name: 'Tây Nguyên', color: '#f4511e' },
    { name: 'Đồng bằng sông Cửu Long', color: '#43a047' },
    { name: 'Thành phố biển', color: '#1e88e5' },
    { name: 'Đô thị lớn', color: '#8e24aa' },
    { name: 'Hai thành phố lớn nhất', color: '#e53935' },
  ];
  const P = (g, name, short, extra) => {
    const price = 60 + g * 40 + (extra ? 20 : 0);
    return { type: 'prop', g, name, short: short || name, price, rent: Math.round(price * 0.15), up: 50 + g * 20 };
  };
  const BOARD = [
    { type: 'start', name: 'Xuất phát', short: 'Xuất phát' },
    P(0, 'Cao Bằng'),
    P(0, 'Lào Cai', 0, 1),
    { type: 'chance', name: 'Cơ hội', short: 'Cơ hội' },
    P(1, 'Thanh Hóa'),
    P(1, 'Nghệ An', 0, 1),
    { type: 'jail', name: 'Kẹt xe', short: 'Kẹt xe' },
    P(2, 'Quảng Trị'),
    { type: 'tax', name: 'Đóng thuế', short: 'Thuế' },
    P(2, 'Huế', 0, 1),
    P(3, 'Gia Lai'),
    P(3, 'Lâm Đồng', 0, 1),
    { type: 'park', name: 'Lễ hội', short: 'Lễ hội' },
    P(4, 'Cà Mau'),
    { type: 'risk', name: 'Bất ngờ', short: 'Bất ngờ' },
    P(4, 'Cần Thơ', 0, 1),
    P(5, 'Khánh Hòa'),
    P(5, 'Quảng Ninh', 0, 1),
    { type: 'air', name: 'Sân bay', short: 'Sân bay' },
    P(6, 'Hải Phòng'),
    P(6, 'Đà Nẵng', 0, 1),
    { type: 'chance', name: 'Cơ hội', short: 'Cơ hội' },
    P(7, 'Hà Nội'),
    P(7, 'TP. Hồ Chí Minh', 'TP.HCM', 1),
  ];
  const N = BOARD.length;
  const COLORS = ['#ff6d3a', '#2f7bff', '#1fae5b', '#c12fd6'];
  const LEVELS = ['Đất trống', '1 nhà', '2 nhà', 'Khách sạn'];

  const CHANCE = [
    { t: 'Trúng vé số: nhận 200.', money: 200 },
    { t: 'Được thưởng Tết: nhận 100.', money: 100 },
    { t: 'Bán đặc sản online đắt hàng: nhận 150.', money: 150 },
    { t: 'Cho thuê homestay kín phòng: nhận 120.', money: 120 },
    { t: 'Mỗi người lì xì cho bạn 30.', each: 30 },
    { t: 'Về thẳng Xuất phát, nhận 200.', moveTo: 0 },
    { t: 'Đi chơi Hà Nội.', moveTo: 22 },
    { t: 'Đi tắm biển Đà Nẵng.', moveTo: 20 },
    { t: 'Đi tiếp 3 ô.', steps: 3 },
    { t: 'Thẻ thông đường: lần sau vào Kẹt xe được đi ngay.', free: 1 },
  ];
  const RISK = [
    { t: 'Vượt đèn đỏ: nộp phạt 100 vào quỹ Lễ hội.', money: -100 },
    { t: 'Tiền điện tháng này tăng vọt: trả 60.', money: -60 },
    { t: 'Bão về, sửa nhà: trả 25 cho mỗi căn nhà bạn có.', perLvl: 25 },
    { t: 'Đi ngược chiều bị giữ xe: vào thẳng Kẹt xe.', jail: 1 },
    { t: 'Quên ví ở quán, quay lại 3 ô.', steps: -3 },
    { t: 'Nhặt được ví trả lại người mất, được thưởng 50.', money: 50 },
    { t: 'Mời cả nhóm ăn phở: trả mỗi người 20.', each: -20 },
    { t: 'Được hoàn thuế: nhận 80.', money: 80 },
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
    const r = b.rent * MULT[pr.lvl];
    return fullGroup(s, pr.owner, b.g) ? r * 2 : r;
  }
  function worth(s, p) {
    return p.money + owned(s, p.id).reduce((a, i) => a + BOARD[i].price + s.props[i].lvl * BOARD[i].up, 0);
  }

  function newRoom(code, hostId, hostName) {
    const s = { v: 1, code, host: hostId, status: 'lobby', maxRounds: 20, players: [], props: {}, turn: 0,
      phase: 'roll', round: 1, dice: [1, 1], pot: 0, log: [], card: null, winner: null, move: null, ev: null };
    addPlayer(s, hostId, hostName);
    log(s, 'Phòng ' + code + ' đã mở.');
    return s;
  }
  function addPlayer(s, id, name, bot) {
    if (s.status !== 'lobby' || s.players.length >= 4 || s.players.some((p) => p.id === id)) return false;
    const used = s.players.map((p) => p.ch);
    const ch = [0, 1, 2, 3].find((c) => !used.includes(c));
    s.players.push({ id, name: String(name || 'Người chơi').slice(0, 16), ch, color: COLORS[ch],
      money: START_MONEY, pos: 0, jail: 0, free: 0, out: false, bot: !!bot });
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
    log(s, 'Bắt đầu! Mỗi người có ' + fmt(START_MONEY) + ' triệu.');
    return true;
  }
  // Sự kiện mới nhất để mọi máy hiện thông báo lớn
  function event(s, kind, text, who, amount) {
    s.ev = { kind, text, who, amount: amount || 0, seq: (s.ev ? s.ev.seq : 0) + 1 };
  }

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
      log(s, p.name + ' bán bớt 1 căn nhà ở ' + BOARD[i].name + '.');
    }
    for (const i of mine) if (p.money < need && s.props[i]) {
      delete s.props[i]; p.money += Math.floor(BOARD[i].price / 2);
      log(s, p.name + ' bán đất ' + BOARD[i].name + ' cho ngân hàng.');
    }
  }
  function bankrupt(s, p) {
    p.out = true; p.money = 0;
    for (const i of owned(s, p.id)) delete s.props[i];
    log(s, p.name + ' phá sản và rời cuộc chơi.');
    event(s, 'bad', p.name + ' phá sản!', p.id);
    checkEnd(s);
  }
  function checkEnd(s) {
    const a = alive(s);
    if (a.length <= 1 || (s.maxRounds && s.round > s.maxRounds)) {
      const best = a.slice().sort((x, y) => worth(s, y) - worth(s, x))[0];
      s.status = 'over'; s.winner = best ? best.id : null;
      if (best) log(s, best.name + ' trở thành tỷ phú với tổng tài sản ' + fmt(worth(s, best)) + ' triệu!');
      return true;
    }
    return false;
  }

  function moveBy(s, p, steps, collect = true) {
    const from = p.pos;
    p.pos = ((p.pos + steps) % N + N) % N;
    if (collect && steps > 0 && p.pos < from) { p.money += PASS_START; log(s, p.name + ' đi qua Xuất phát, nhận ' + PASS_START + '.'); }
    s.move = { id: p.id, from, to: p.pos, steps, seq: (s.move ? s.move.seq : 0) + 1 };
  }
  function moveTo(s, p, idx, fly) {
    const steps = (idx - p.pos + N) % N;
    moveBy(s, p, steps);
    if (fly) s.move.jump = true;
  }
  function toJail(s, p) {
    if (p.free) { p.free = 0; log(s, p.name + ' dùng thẻ thông đường, không bị kẹt.'); return; }
    const from = p.pos;
    p.pos = 6; p.jail = 1;
    s.move = { id: p.id, from, to: 6, steps: 0, jump: true, seq: (s.move ? s.move.seq : 0) + 1 };
    log(s, p.name + ' bị kẹt xe!');
    event(s, 'bad', p.name + ' bị kẹt xe!', p.id);
  }

  function land(s, rand, depth = 0) {
    const p = cur(s), b = BOARD[p.pos];
    s.phase = 'end';
    if (b.type === 'prop') {
      const pr = s.props[p.pos];
      if (!pr) { s.phase = 'buy'; return; }
      if (pr.owner === p.id) { if (pr.lvl < 3) s.phase = 'build'; return; }
      const owner = s.players.find((x) => x.id === pr.owner);
      const r = rentOf(s, p.pos);
      log(s, p.name + ' trả ' + owner.name + ' ' + fmt(r) + ' tiền thuê ở ' + b.name + '.');
      event(s, 'rent', p.name + ' trả ' + fmt(r) + ' tiền thuê cho ' + owner.name, p.id, r);
      pay(s, p, r, owner);
      if (!p.out && pr.lvl < 3 && s.props[p.pos] && p.money >= takeCost(s, p.pos)) s.phase = 'take';
    } else if (b.type === 'tax') {
      log(s, p.name + ' đóng thuế ' + TAX + ' vào quỹ Lễ hội.');
      event(s, 'bad', p.name + ' đóng thuế ' + TAX, p.id, TAX);
      pay(s, p, TAX, 'pot');
    } else if (b.type === 'park') {
      if (s.pot > 0) {
        log(s, p.name + ' đi Lễ hội, nhận cả quỹ ' + fmt(s.pot) + '!');
        event(s, 'good', p.name + ' nhận quỹ Lễ hội ' + fmt(s.pot) + '!', p.id, s.pot);
        p.money += s.pot; s.pot = 0;
      } else log(s, p.name + ' đi Lễ hội, quỹ đang trống.');
    } else if (b.type === 'air') {
      s.phase = 'fly';
    } else if ((b.type === 'chance' || b.type === 'risk') && depth < 3) {
      const deck = b.type === 'chance' ? CHANCE : RISK;
      const c = deck[Math.floor(rand() * deck.length)];
      s.card = { kind: b.type, t: c.t, who: p.id, seq: (s.card ? s.card.seq : 0) + 1 };
      log(s, p.name + ' rút thẻ ' + b.name + ': ' + c.t);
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
      if (d[0] === d[1]) { p.jail = 0; log(s, p.name + ' đổ đôi ' + d[0] + ', thoát kẹt xe!'); }
      else if (p.jail >= 2) { p.jail = 0; log(s, p.name + ' trả ' + JAIL_FEE + ' để thoát kẹt xe.'); pay(s, p, JAIL_FEE, 'pot'); if (p.out) return endTurn(s, true); }
      else { p.jail++; log(s, p.name + ' đổ ' + d[0] + ' + ' + d[1] + ', vẫn kẹt xe.'); s.phase = 'end'; return true; }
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
    log(s, p.name + ' trả ' + JAIL_FEE + ' để thoát kẹt xe.');
    return true;
  }
  function buy(s) {
    const p = cur(s), b = BOARD[p.pos];
    if (s.phase !== 'buy' || s.props[p.pos] || p.money < b.price) return false;
    p.money -= b.price; s.props[p.pos] = { owner: p.id, lvl: 0 };
    log(s, p.name + ' mua đất ' + b.name + ' giá ' + fmt(b.price) + '.');
    event(s, 'buy', p.name + ' mua ' + b.name, p.id, b.price);
    s.phase = p.money >= b.up ? 'build' : 'end';
    return true;
  }
  function skipBuy(s) {
    if (s.phase !== 'buy' && s.phase !== 'build' && s.phase !== 'take') return false;
    s.phase = 'end';
    return true;
  }
  function canUpgrade(s, pid) {
    const p = cur(s), pr = s.props[p.pos];
    return s.status === 'play' && p.id === pid && s.phase === 'build' && pr && pr.owner === pid && pr.lvl < 3 && p.money >= BOARD[p.pos].up;
  }
  function upgrade(s, pid) {
    if (!canUpgrade(s, pid)) return false;
    const p = cur(s), b = BOARD[p.pos];
    p.money -= b.up; s.props[p.pos].lvl++;
    log(s, p.name + ' xây ' + LEVELS[s.props[p.pos].lvl].toLowerCase() + ' ở ' + b.name + '.');
    event(s, 'build', p.name + ' xây ' + LEVELS[s.props[p.pos].lvl].toLowerCase() + ' ở ' + b.name, p.id, b.up);
    s.phase = s.props[p.pos].lvl < 3 && p.money >= b.up ? 'build' : 'end';
    return true;
  }
  // Mua lại đất của đối thủ: 1,5 lần giá đất và nhà, tiền vào túi chủ cũ
  function takeCost(s, i) {
    const pr = s.props[i], b = BOARD[i];
    return pr ? Math.round((b.price + pr.lvl * b.up) * 1.5) : 0;
  }
  function takeover(s) {
    const p = cur(s), i = p.pos, pr = s.props[i], b = BOARD[i];
    if (s.phase !== 'take' || !pr || pr.owner === p.id) return false;
    const cost = takeCost(s, i);
    if (p.money < cost) return false;
    const owner = s.players.find((x) => x.id === pr.owner);
    p.money -= cost; owner.money += cost; pr.owner = p.id;
    log(s, p.name + ' mua lại ' + b.name + ' của ' + owner.name + ' giá ' + fmt(cost) + '!');
    event(s, 'take', p.name + ' mua lại ' + b.name + ' của ' + owner.name + '!', p.id, cost);
    s.phase = pr.lvl < 3 && p.money >= b.up ? 'build' : 'end';
    return true;
  }
  function fly(s, idx) {
    const p = cur(s);
    if (s.phase !== 'fly' || idx === 18 || idx < 0 || idx >= N) return false;
    log(s, p.name + ' bay tới ' + BOARD[idx].name + '.');
    moveTo(s, p, idx, true);
    land(s, Math.random);
    if (p.out) endTurn(s, true);
    return true;
  }
  function canSell(s, pid, i) {
    const pr = s.props[i];
    return s.status === 'play' && cur(s).id === pid && s.phase !== 'buy' && !!pr && pr.owner === pid;
  }
  function sell(s, pid, i) {
    if (!canSell(s, pid, i)) return false;
    const p = cur(s), b = BOARD[i], pr = s.props[i];
    if (pr.lvl > 0) { pr.lvl--; p.money += Math.floor(b.up / 2); log(s, p.name + ' bán bớt 1 căn nhà ở ' + b.name + '.'); }
    else { delete s.props[i]; p.money += Math.floor(b.price / 2); log(s, p.name + ' bán đất ' + b.name + ' cho ngân hàng.'); }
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
    checkEnd(s);
    return true;
  }
  function autoTurn(s, rand = Math.random) {
    if (s.status !== 'play') return false;
    const name = cur(s).name;
    if (s.phase === 'roll') roll(s, rand);
    if (s.status === 'play' && s.phase === 'fly') fly(s, 0);
    if (s.status === 'play' && (s.phase === 'buy' || s.phase === 'build' || s.phase === 'take')) skipBuy(s);
    log(s, 'Lượt của ' + name + ' được chơi thay vì mất kết nối.');
    return endTurn(s, true);
  }

  // Người máy: quyết định một bước cho người đang tới lượt
  function botStep(s, rand = Math.random) {
    const p = cur(s), b = BOARD[p.pos];
    if (s.status !== 'play') return false;
    if (s.phase === 'roll') { if (p.jail && p.money > 600) payJail(s); return roll(s, rand); }
    if (s.phase === 'buy') return p.money - b.price >= 120 ? buy(s) : skipBuy(s);
    if (s.phase === 'build') return p.money - b.up >= 250 ? upgrade(s, p.id) : skipBuy(s);
    if (s.phase === 'take') return p.money - takeCost(s, p.pos) >= 500 && rand() < 0.7 ? takeover(s) : skipBuy(s);
    if (s.phase === 'fly') {
      const opts = BOARD.map((x, i) => i).filter((i) => i !== 18 && BOARD[i].type === 'prop' && (!s.props[i] || s.props[i].owner === p.id));
      const pick = opts.sort((x, y) => BOARD[y].price - BOARD[x].price)[0];
      return fly(s, pick ?? 0);
    }
    if (s.phase === 'end') return endTurn(s);
    return false;
  }
  const BOT_NAMES = ['Máy Tèo', 'Máy Tí', 'Máy Sửu', 'Máy Dần'];
  function addBot(s) {
    const n = BOT_NAMES.find((x) => !s.players.some((p) => p.name === x)) || 'Máy';
    return addPlayer(s, 'bot-' + Math.random().toString(36).slice(2, 8), n, true);
  }

  root.KL = { takeCost, takeover, botStep, addBot, BOARD, GROUPS, N, LEVELS, fly, START_MONEY, JAIL_FEE, MULT, COLORS, clone, fmt, cur, owned, fullGroup, rentOf, worth,
    newRoom, addPlayer, removePlayer, start, roll, payJail, buy, skipBuy, upgrade, canUpgrade, sell, canSell, endTurn, autoTurn };
  if (typeof module !== 'undefined') module.exports = root.KL;
})(typeof window !== 'undefined' ? window : globalThis);
