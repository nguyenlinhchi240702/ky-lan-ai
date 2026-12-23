// Ô ăn quan — luật chơi (thuần logic)
// Ô 0 = quan trái, 1..5 = dân người chơi 0 (hàng dưới, trái sang phải),
// ô 6 = quan phải, 7..11 = dân người chơi 1 (hàng trên, phải sang trái). Đi +1 là ngược chiều kim đồng hồ.
(function (root) {
  const N = 12, QUAN = 10;
  const isQuan = (i) => i === 0 || i === 6;
  const owner = (i) => (i >= 1 && i <= 5 ? 0 : i >= 7 && i <= 11 ? 1 : -1);
  const wrap = (i) => ((i % N) + N) % N;
  const sideCells = (p) => (p === 0 ? [1, 2, 3, 4, 5] : [7, 8, 9, 10, 11]);
  const clone = (s) => JSON.parse(JSON.stringify(s));
  const val = (c) => c.d + c.q * QUAN;

  function newGame() {
    const cells = [];
    for (let i = 0; i < N; i++) cells.push(isQuan(i) ? { d: 0, q: 1 } : { d: 5, q: 0 });
    return { cells, turn: 0, score: [{ d: 0, q: 0 }, { d: 0, q: 0 }], debt: [0, 0], over: false, winner: null, last: null, seq: 0, msg: '' };
  }
  const points = (sc) => sc.d + sc.q * QUAN;

  function legal(s, i) {
    return !s.over && owner(i) === s.turn && s.cells[i].d > 0;
  }
  // Đi một nước: trả về danh sách bước để vẽ hiệu ứng
  function move(s, i, dir) {
    if (!legal(s, i) || (dir !== 1 && dir !== -1)) return null;
    const steps = [], me = s.turn, sc = s.score[me];
    let pos = i, hand = s.cells[i].d;
    s.cells[i].d = 0; steps.push({ t: 'pick', i, n: hand });
    let ate = 0;
    for (let guard = 0; guard < 500; guard++) {
      while (hand > 0) { pos = wrap(pos + dir); s.cells[pos].d++; hand--; steps.push({ t: 'drop', i: pos }); }
      const nx = wrap(pos + dir);
      if (isQuan(nx)) { steps.push({ t: 'stop', i: nx }); break; }
      if (s.cells[nx].d > 0) { hand = s.cells[nx].d; s.cells[nx].d = 0; pos = nx; steps.push({ t: 'pick', i: nx, n: hand }); continue; }
      // ô kế trống: ăn ô sau nó, có thể ăn liên tiếp
      let empty = nx;
      for (;;) {
        const tgt = wrap(empty + dir);
        const c = s.cells[tgt];
        if (c.d === 0 && c.q === 0) break;
        sc.d += c.d; sc.q += c.q; ate += val(c);
        steps.push({ t: 'cap', i: tgt, d: c.d, q: c.q });
        c.d = 0; c.q = 0;
        const after = wrap(tgt + dir);
        if (s.cells[after].d === 0 && s.cells[after].q === 0 && !isQuan(after)) { empty = after; continue; }
        break;
      }
      break;
    }
    s.last = { i, dir, by: me, ate, steps };
    s.seq++;
    s.msg = ate ? 'ăn được ' + ate + ' điểm' : 'không ăn được gì';
    endOrNext(s);
    return steps;
  }

  function endOrNext(s) {
    const c = s.cells;
    if (c[0].d + c[0].q === 0 && c[6].d + c[6].q === 0) return finish(s, 'Hết quan, tàn dân, thu quân, kéo về!');
    s.turn = 1 - s.turn;
    // Hết dân bên mình thì lấy 5 viên trong túi rải lại, thiếu thì vay đối thủ
    const mine = sideCells(s.turn);
    if (mine.every((k) => c[k].d === 0)) {
      const sc = s.score[s.turn], op = s.score[1 - s.turn];
      let need = 5;
      const own = Math.min(sc.d, need); sc.d -= own; need -= own;
      if (need > 0) {
        const lend = Math.min(op.d, need); op.d -= lend; s.debt[s.turn] += lend; need -= lend;
      }
      if (need > 0) return finish(s, 'Không còn dân để rải, ván kết thúc.');
      for (const k of mine) c[k].d = 1;
      s.seeded = { p: s.turn, seq: s.seq };
    }
  }
  function finish(s, why) {
    const c = s.cells;
    for (const p of [0, 1]) for (const k of sideCells(p)) { s.score[p].d += c[k].d; c[k].d = 0; }
    // trả nợ: viên đã vay được trả lại
    for (const p of [0, 1]) if (s.debt[p]) { s.score[p].d -= s.debt[p]; s.score[1 - p].d += s.debt[p]; s.debt[p] = 0; }
    s.over = true; s.msg = why;
    const a = points(s.score[0]), b = points(s.score[1]);
    s.winner = a === b ? -1 : a > b ? 0 : 1;
  }

  // Máy: thử mọi nước, trừ đi nước đáp trả tốt nhất của đối thủ
  function bestMove(s, depth = 2) {
    let best = null;
    for (const i of sideCells(s.turn)) if (s.cells[i].d > 0) for (const dir of [1, -1]) {
      const t = clone(s), me = t.turn;
      const before = points(t.score[me]) - points(t.score[1 - me]);
      move(t, i, dir);
      let v = points(t.score[me]) - points(t.score[1 - me]) - before;
      if (depth > 1 && !t.over && t.turn !== me) {
        const r = bestMove(t, depth - 1);
        if (r) v -= r.v;
      }
      v += Math.random() * 0.3;
      if (!best || v > best.v) best = { i, dir, v };
    }
    return best;
  }

  root.OAQ = { N, QUAN, isQuan, owner, sideCells, newGame, legal, move, bestMove, points, clone };
  if (typeof module !== 'undefined') module.exports = root.OAQ;
})(typeof window !== 'undefined' ? window : globalThis);
