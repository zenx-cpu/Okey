/* Okey kural motoru: saf JS, tarayıcıda ve Node'da aynı çalışır. */
(function (root) {
'use strict';
const COLOR_NAMES = ['Kırmızı', 'Sarı', 'Mavi', 'Siyah'];
const COLOR_MULT = [3, 2, 4, 5]; // Renkli Okey: gösterge rengine göre çarpan

const isFake = id => id >= 104;
const rawColor = id => Math.floor((id % 52) / 13);
const rawNum = id => (id % 13) + 1;
/* Sahte okey, o elin okey taşının yerine geçer (joker değildir). */
const face = (id, okey) => isFake(id) ? { c: okey.c, n: okey.n } : { c: rawColor(id), n: rawNum(id) };
const isOkey = (id, okey) => !isFake(id) && rawColor(id) === okey.c && rawNum(id) === okey.n;

/* ---------- Per (grup) doğrulama ---------- */
function runAsWritten(ids, okey, max) {
  let c = null, start = null;
  for (let i = 0; i < ids.length; i++) {
    if (isOkey(ids[i], okey)) continue;
    const f = face(ids[i], okey);
    if (c === null) c = f.c; else if (f.c !== c) return null;
    let n = f.n;
    let s = n - i;
    if (start === null) {
      if (n === 1 && max === 14 && i > 0) s = 14 - i;
      start = s;
    } else if (s !== start && !(n === 1 && max === 14 && 14 - i === start)) return null;
  }
  if (c === null || start < 1 || start + ids.length - 1 > max || ids.length > 13) return null;
  return { type: 'run', c, start, order: ids.slice() };
}
function runBest(ids, okey, max) {
  const wild = ids.filter(i => isOkey(i, okey));
  const real = ids.filter(i => !isOkey(i, okey));
  const len = ids.length;
  if (!real.length || len > 13) return null;
  const c = face(real[0], okey).c;
  if (real.some(i => face(i, okey).c !== c)) return null;
  for (let start = max - len + 1; start >= 1; start--) {
    const slots = new Array(len).fill(null);
    let ok = true;
    for (const id of real) {
      const n = face(id, okey).n;
      let p = n - start;
      if ((p < 0 || p >= len || slots[p] !== null) && n === 1 && max === 14) p = 14 - start;
      if (p < 0 || p >= len || slots[p] !== null) { ok = false; break; }
      slots[p] = id;
    }
    if (!ok) continue;
    let w = 0;
    for (let i = 0; i < len; i++) if (slots[i] === null) slots[i] = wild[w++];
    return { type: 'run', c, start, order: slots };
  }
  return null;
}
function analyzeSet(ids, okey) {
  if (ids.length < 3 || ids.length > 4) return null;
  const real = ids.filter(i => !isOkey(i, okey));
  if (!real.length) return null;
  const n = face(real[0], okey).n, seen = new Set();
  for (const id of real) {
    const f = face(id, okey);
    if (f.n !== n || seen.has(f.c)) return null;
    seen.add(f.c);
  }
  return { type: 'set', n, order: ids.slice(), value: n * ids.length };
}
/* rule101: 13'ten sonra 1 gelmez */
function analyzeGroup(ids, okey, rule101) {
  if (!ids || ids.length < 3 || new Set(ids).size !== ids.length) return null;
  const max = rule101 ? 13 : 14;
  let r = runAsWritten(ids, okey, max) || runBest(ids, okey, max);
  const s = analyzeSet(ids, okey);
  if (r) {
    r.value = 0;
    for (let i = 0; i < r.order.length; i++) { const p = r.start + i; r.value += p === 14 ? 1 : p; }
  }
  if (r && s) return r.value >= s.value ? r : s;
  return r || s;
}
function isPair(ids, okey) {
  if (!ids || ids.length !== 2 || ids[0] === ids[1]) return false;
  if (isOkey(ids[0], okey) || isOkey(ids[1], okey)) return true;
  const a = face(ids[0], okey), b = face(ids[1], okey);
  return a.c === b.c && a.n === b.n;
}
function findPairs(ids, okey) {
  const wild = [], by = new Map(), pairs = [], singles = [];
  for (const id of ids) {
    if (isOkey(id, okey)) { wild.push(id); continue; }
    const f = face(id, okey), k = f.c * 13 + f.n;
    if (by.has(k)) { pairs.push([by.get(k), id]); by.delete(k); } else by.set(k, id);
  }
  for (const id of by.values()) singles.push(id);
  singles.sort((a, b) => face(b, okey).n - face(a, okey).n);
  while (wild.length && singles.length) pairs.push([singles.shift(), wild.shift()]);
  if (wild.length === 2) pairs.push([wild.shift(), wild.shift()]);
  return { pairs, rest: singles.concat(wild) };
}

/* ---------- En iyi dizilim arayıcı ---------- */
const meldCache = {};
function meldTable(max) {
  if (meldCache[max]) return meldCache[max];
  const by = Array.from({ length: 52 }, () => []);
  const add = slots => { for (const s of slots) by[s.i].push(slots); };
  for (let c = 0; c < 4; c++)
    for (let len = 3; len <= 5; len++)
      for (let s = 1; s + len - 1 <= max; s++) {
        const slots = [];
        for (let k = 0; k < len; k++) { const p = s + k, n = p === 14 ? 1 : p; slots.push({ i: c * 13 + n - 1, v: p === 14 ? 1 : p }); }
        add(slots);
      }
  const combos = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
  for (let n = 1; n <= 13; n++) for (const cs of combos) add(cs.map(c => ({ i: c * 13 + n - 1, v: n })));
  return (meldCache[max] = by);
}
/* objective: 'count' (en çok taş) veya 'value' (en yüksek sayı) */
function solve(ids, okey, rule101, objective) {
  const table = meldTable(rule101 ? 13 : 14);
  const cnt = new Array(52).fill(0), pool = Array.from({ length: 52 }, () => []), wild = [];
  for (const id of ids) {
    if (isOkey(id, okey)) { wild.push(id); continue; }
    const f = face(id, okey), i = f.c * 13 + f.n - 1;
    cnt[i]++; pool[i].push(id);
  }
  const memo = new Map();
  const weigh = (used, val) => objective === 'value' ? val * 100 + used : used * 1000 + val;
  function dfs(i, w) {
    while (i < 52 && !cnt[i]) i++;
    if (i >= 52) return { s: 0, m: null };
    const key = cnt.join('') + '|' + w + '|' + i;
    let best = memo.get(key);
    if (best) return best;
    cnt[i]--; const skip = dfs(i, w); cnt[i]++;
    best = { s: skip.s, m: null, next: skip, skip: true };
    for (const slots of table[i]) {
      let possible = 0;
      for (const sl of slots) if (cnt[sl.i]) possible++;
      if (slots.length - possible > w) continue;
      const pick = [];
      (function fill(k, wl, used, val, selfDone) {
        if (k === slots.length) {
          if (!selfDone) return;
          const sub = dfs(i, wl), s = sub.s + weigh(used, val);
          if (s > best.s) best = { s, m: pick.slice(), next: sub };
          return;
        }
        const sl = slots[k];
        if (sl.i === i && !selfDone) {
          cnt[i]--; pick.push(i); fill(k + 1, wl, used + 1, val + sl.v, true); pick.pop(); cnt[i]++;
          return;
        }
        if (cnt[sl.i]) { cnt[sl.i]--; pick.push(sl.i); fill(k + 1, wl, used + 1, val + sl.v, selfDone); pick.pop(); cnt[sl.i]++; }
        if (wl > 0) { pick.push(-1); fill(k + 1, wl - 1, used + 1, val + sl.v, selfDone); pick.pop(); }
      })(0, w, 0, 0, false);
    }
    memo.set(key, best);
    return best;
  }
  let node = dfs(0, wild.length);
  const taken = pool.map(a => a.slice()), wl = wild.slice(), melds = [];
  while (node && node.next) {
    if (!node.skip) melds.push(node.m.map(x => x < 0 ? wl.shift() : taken[x].shift()));
    node = node.next;
  }
  // skip düğümlerindeki taşlar kullanılmadı; artan okeyleri uygun perlere ekle
  for (let k = wl.length - 1; k >= 0; k--) {
    for (const m of melds) {
      const a = analyzeGroup(m.concat(wl[k]), okey, rule101);
      if (a) { m.splice(0, m.length, ...a.order); wl.splice(k, 1); break; }
    }
  }
  const out = melds.map(m => analyzeGroup(m, okey, rule101)).filter(Boolean);
  const usedSet = new Set(); out.forEach(a => a.order.forEach(x => usedSet.add(x)));
  return { melds: out.map(a => a.order), used: usedSet.size, value: out.reduce((s, a) => s + a.value, 0), rest: ids.filter(x => !usedSet.has(x)) };
}
/* Düz okey: 14 taş bitiyor mu? */
function winType(ids, okey) {
  if (ids.length !== 14) return null;
  if (findPairs(ids, okey).pairs.length === 7) return 'cift';
  return solve(ids, okey, false, 'count').used === 14 ? 'seri' : null;
}

/* ---------- Oyun ---------- */
function newGame(opts, names) {
  const o = Object.assign({ mode: 'duz', katlamali: false, esli: false, renkli: false, hands: 5, startPoints: 20, time: 0 }, opts);
  return {
    opts: o, names: names.slice(), handNo: 0, seq: 0, events: [],
    scores: [0, 1, 2, 3].map(() => o.mode === 'duz' ? o.startPoints : 0),
    history: [], over: null, matchOver: false
  };
}
function ev(G, t, seat, extra) {
  G.events.push(Object.assign({ id: ++G.seq, t, seat }, extra || {}));
  if (G.events.length > 12) G.events.shift();
}
function deal(G, rng) {
  rng = rng || Math.random;
  const deck = Array.from({ length: 106 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const k = deck.findIndex(id => !isFake(id));
  const indicator = deck.splice(k, 1)[0];
  const n101 = G.opts.mode === '101';
  const starter = G.handNo % 4;
  G.handNo++;
  G.indicator = indicator;
  G.okey = { c: rawColor(indicator), n: rawNum(indicator) % 13 + 1 };
  G.hands = [0, 1, 2, 3].map(s => deck.splice(0, (n101 ? 21 : 14) + (s === starter ? 1 : 0)));
  G.deck = deck;
  G.discards = [[], [], [], []];
  G.table = [];
  G.opened = [null, null, null, null];
  G.openSum = [0, 0, 0, 0];
  G.penalty = [0, 0, 0, 0];
  G.turns = [0, 0, 0, 0];
  G.shown = [false, false, false, false];
  G.turn = starter;
  G.phase = 'discard';
  G.mustUse = null; G.returned = false; G.openedThisTurn = false; G.layBackup = null;
  G.threshold = 101; G.pairThreshold = 5;
  G.over = null;
  ev(G, 'deal', starter);
}
const mult = G => G.opts.renkli ? COLOR_MULT[rawColor(G.indicator)] : 1;
const sameTeam = (G, a, b) => a === b || (G.opts.esli && (a + 2) % 4 === b);

/* Atılan taş yerdeki bir pere işlenebiliyor mu? */
function addOption(G, meld, id) {
  const ok = G.okey, w = isOkey(id, ok), f = face(id, ok);
  if (meld.type === 'run') {
    const end = meld.start + meld.tiles.length;
    if (end <= 13 && (w || (f.c === meld.c && f.n === end))) return 'end';
    if (meld.start > 1 && (w || (f.c === meld.c && f.n === meld.start - 1))) return 'front';
  } else if (meld.type === 'set' && meld.tiles.length < 4) {
    if (w || (f.n === meld.n && !meld.tiles.some(t => !isOkey(t, ok) && face(t, ok).c === f.c))) return 'end';
  }
  return null;
}
function swapIndex(G, meld, id) {
  const ok = G.okey;
  if (isOkey(id, ok)) return -1;
  const f = face(id, ok);
  if (meld.type === 'run') {
    if (f.c !== meld.c) return -1;
    const i = f.n - meld.start;
    return i >= 0 && i < meld.tiles.length && isOkey(meld.tiles[i], ok) ? i : -1;
  }
  if (meld.type === 'set' && meld.tiles.length === 4 && f.n === meld.n) {
    if (meld.tiles.some(t => !isOkey(t, ok) && face(t, ok).c === f.c)) return -1;
    return meld.tiles.findIndex(t => isOkey(t, ok));
  }
  return -1;
}
const playable = (G, id) => G.table.some(m => addOption(G, m, id));

function removeFrom(hand, ids) {
  for (const id of ids) { const i = hand.indexOf(id); if (i < 0) return false; hand.splice(i, 1); }
  return true;
}
function meldFrom(G, ids, seat, pair) {
  if (pair) return isPair(ids, G.okey) ? { type: 'pair', tiles: ids.slice(), owner: seat, value: 0 } : null;
  const a = analyzeGroup(ids, G.okey, true);
  return a ? { type: a.type, tiles: a.order, owner: seat, value: a.value, c: a.c, n: a.n, start: a.start } : null;
}
const nextTurn = G => {
  G.turns[G.turn]++;
  G.turn = (G.turn + 1) % 4;
  G.phase = 'draw';
  G.mustUse = null; G.returned = false; G.openedThisTurn = false;
};

/* Elin sonu. winner: -1 ise deste bitti */
function endHand(G, winner, info) {
  const delta = [0, 0, 0, 0], M = mult(G), seats = [0, 1, 2, 3];
  info = info || {};
  if (G.opts.mode === 'duz') {
    if (winner >= 0) {
      let p = 2;
      if (info.okeyDiscard) p *= 2;
      if (info.pairs) p *= 2;
      p *= M;
      for (const s of seats) if (!sameTeam(G, s, winner)) delta[s] = -p;
    }
  } else {
    let m = 1;
    if (winner >= 0) {
      if (info.okeyDiscard) m *= 2;
      if (info.elden) m *= 2;
      if (info.pairs) m *= 2;
    }
    for (const s of seats) {
      if (winner >= 0 && s === winner) delta[s] = -101 * m * M;
      else if (winner >= 0 && sameTeam(G, s, winner)) delta[s] = 0;
      else if (!G.opened[s]) delta[s] = 202 * m * M;
      else {
        let sum = G.hands[s].reduce((a, id) => a + (isOkey(id, G.okey) ? 101 : face(id, G.okey).n), 0);
        if (G.opened[s] === 'cift') sum *= 2;
        delta[s] = sum * m * M;
      }
      delta[s] += G.penalty[s] * M;
    }
  }
  for (const s of seats) G.scores[s] += delta[s];
  G.over = { winner, delta, info, handNo: G.handNo, hands: G.hands.map(h => h.slice()) };
  G.history.push(delta);
  G.phase = 'over';
  checkMatch(G);
  ev(G, winner >= 0 ? 'win' : 'draw_game', winner, info);
}
function checkMatch(G) {
  if (G.opts.mode === 'duz') G.matchOver = G.scores.some(s => s <= 0);
  else G.matchOver = G.handNo >= G.opts.hands;
}

function act(G, seat, a) {
  const fail = error => ({ ok: false, error });
  const good = () => ({ ok: true });
  if (!G.hands || G.over) return fail('El bitti');
  const hand = G.hands[seat], n101 = G.opts.mode === '101';

  if (a.type === 'show') {
    if (n101) return fail('Gösterge sadece düz okeyde');
    if (G.shown.some(Boolean) || G.turns[seat] > 0) return fail('Gösterge ilk elinde gösterilir');
    const want = face(G.indicator, G.okey);
    if (!hand.some(id => !isFake(id) && rawColor(id) === want.c && rawNum(id) === want.n)) return fail('Sende gösterge yok');
    G.shown[seat] = true;
    for (let s = 0; s < 4; s++) if (!sameTeam(G, s, seat)) G.scores[s] -= mult(G);
    ev(G, 'show', seat);
    return good();
  }
  if (seat !== G.turn) return fail('Sıra sende değil');

  const prev = (seat + 3) % 4;
  if (a.type === 'draw' || a.type === 'take') {
    if (G.phase !== 'draw') return fail('Zaten taş çektin, bir taş at');
    if (a.type === 'draw') {
      if (!G.deck.length) { endHand(G, -1); return good(); }
      const id = G.deck.pop(); hand.push(id); G.phase = 'discard';
      ev(G, 'draw', seat);
      return { ok: true, tile: id };
    }
    if (!G.discards[prev].length) return fail('Alınacak taş yok');
    if (G.returned) return fail('Bu taşı geri bıraktın, ortadan çek');
    const id = G.discards[prev].pop(); hand.push(id); G.phase = 'discard';
    if (n101) G.mustUse = id;
    ev(G, 'take', seat, { tile: id });
    return { ok: true, tile: id };
  }
  if (G.phase !== 'discard') return fail('Önce taş çek');

  if (a.type === 'return') {
    if (G.mustUse === null) return fail('Geri bırakılacak taş yok');
    removeFrom(hand, [G.mustUse]); G.discards[prev].push(G.mustUse);
    G.mustUse = null; G.returned = true; G.phase = 'draw';
    ev(G, 'discard', prev, { tile: G.discards[prev][G.discards[prev].length - 1], back: true });
    return good();
  }

  if (a.type === 'open' || a.type === 'lay') {
    if (!n101) return fail('Düz okeyde el açılmaz; bitince taşı BİTİR alanına sürükle');
    const groups = a.groups;
    if (!Array.isArray(groups) || !groups.length) return fail('Açılacak per yok');
    const all = [].concat(...groups);
    if (new Set(all).size !== all.length || all.some(id => !hand.includes(id))) return fail('Geçersiz taşlar');
    if (all.length >= hand.length) return fail('Atmak için elinde en az 1 taş kalmalı');
    const melds = groups.map(g => meldFrom(G, g, seat, g.length === 2));
    if (melds.some(m => !m)) return fail('Geçersiz per var');
    const pairs = melds.filter(m => m.type === 'pair').length;
    if (a.type === 'open') {
      if (G.opened[seat]) return fail('Elin zaten açık');
      if (G.mustUse !== null && !all.includes(G.mustUse)) return fail('Yerden aldığın taşı açarken kullanmalısın');
      if (pairs) {
        if (pairs !== melds.length) return fail('Çift açarken sadece çift olmalı');
        if (pairs < G.pairThreshold) return fail('En az ' + G.pairThreshold + ' çift gerekli');
        G.opened[seat] = 'cift'; G.openSum[seat] = pairs;
        if (G.opts.katlamali) G.pairThreshold = pairs + 1;
      } else {
        const sum = melds.reduce((s, m) => s + m.value, 0);
        if (sum < G.threshold) return fail('Perlerin ' + sum + ' ediyor, en az ' + G.threshold + ' gerekli');
        G.opened[seat] = 'seri'; G.openSum[seat] = sum;
        if (G.opts.katlamali) G.threshold = sum + 1;
      }
      G.openedThisTurn = true;
    } else {
      if (!G.opened[seat]) return fail('Önce el açmalısın');
      if (G.opened[seat] === 'cift' && pairs !== melds.length) return fail('Çift açan yeni seri açamaz, sadece işler');
      if (G.opened[seat] === 'seri' && pairs && !G.opened.includes('cift')) return fail('Masada çift açan yok');
    }
    removeFrom(hand, all);
    G.table.push(...melds);
    if (all.includes(G.mustUse)) G.mustUse = null;
    ev(G, a.type, seat, { sum: G.openSum[seat], kind: G.opened[seat] });
    return good();
  }

  if (a.type === 'add' || a.type === 'swap') {
    if (!n101 || !G.opened[seat]) return fail('Taş işlemek için önce el açmalısın');
    const meld = G.table[a.meld];
    if (!meld || !hand.includes(a.tile)) return fail('Geçersiz hamle');
    const si = swapIndex(G, meld, a.tile);
    if (a.type === 'swap' || si >= 0) {
      if (si < 0) return fail('Bu taş okeyin yerine geçmiyor');
      const okeyId = meld.tiles[si];
      removeFrom(hand, [a.tile]); meld.tiles[si] = a.tile; hand.push(okeyId);
      if (a.tile === G.mustUse) G.mustUse = null;
      ev(G, 'swap', seat);
      return { ok: true, tile: okeyId };
    }
    const where = addOption(G, meld, a.tile);
    if (!where) return fail('Bu taş buraya işlenmez');
    if (hand.length < 2) return fail('Son taşını atarak bitirmelisin');
    removeFrom(hand, [a.tile]);
    if (where === 'end') meld.tiles.push(a.tile); else { meld.tiles.unshift(a.tile); meld.start--; }
    if (a.tile === G.mustUse) G.mustUse = null;
    ev(G, 'add', seat);
    return good();
  }

  if (a.type === 'discard' || a.type === 'finish') {
    if (!hand.includes(a.tile)) return fail('Bu taş sende yok');
    const rest = hand.filter(x => x !== a.tile);
    const okeyDiscard = isOkey(a.tile, G.okey);
    if (n101) {
      if (G.mustUse !== null) return fail('Yerden aldığın taşı kullan ya da geri bırak');
      if (a.type === 'finish' && rest.length) return fail('Bitmek için elinde tek taş kalmalı');
      const win = !rest.length && !!G.opened[seat];
      if (!win) {
        let why = null;
        if (okeyDiscard) why = 'okey';
        else if (playable(G, a.tile)) why = 'islek';
        if (why) { G.penalty[seat] += 101; ev(G, 'penalty', seat, { why }); }
      }
      const elden = G.openedThisTurn;
      removeFrom(hand, [a.tile]); G.discards[seat].push(a.tile);
      ev(G, 'discard', seat, { tile: a.tile });
      if (win) { endHand(G, seat, { okeyDiscard, elden, pairs: G.opened[seat] === 'cift' }); return good(); }
    } else {
      let w = null;
      if (a.type === 'finish') {
        w = winType(rest, G.okey);
        if (!w) return fail('Elin henüz bitmiyor');
      }
      removeFrom(hand, [a.tile]); G.discards[seat].push(a.tile);
      ev(G, 'discard', seat, { tile: a.tile });
      if (w) { endHand(G, seat, { okeyDiscard, pairs: w === 'cift' }); return good(); }
    }
    nextTurn(G);
    if (!G.deck.length) endHand(G, -1);
    return good();
  }
  return fail('Bilinmeyen hamle');
}

/* Bir oyuncunun görebileceği bilgi */
function view(G, seat) {
  return {
    seat, opts: G.opts, names: G.names, handNo: G.handNo, scores: G.scores, history: G.history,
    events: G.events, matchOver: G.matchOver, over: G.over,
    indicator: G.indicator, okey: G.okey, hand: G.hands[seat], counts: G.hands.map(h => h.length),
    deck: G.deck.length, discards: G.discards.map(d => d.slice(-2)), table: G.table,
    opened: G.opened, openSum: G.openSum, penalty: G.penalty, turn: G.turn, phase: G.phase,
    mustUse: seat === G.turn ? G.mustUse : null, threshold: G.threshold, pairThreshold: G.pairThreshold,
    canShow: G.opts.mode === 'duz' && !G.over && G.turns[seat] === 0 && !G.shown.some(Boolean) &&
      G.hands[seat].some(id => !isFake(id) && id % 52 === G.indicator % 52)
  };
}

const E = { COLOR_NAMES, COLOR_MULT, isFake, rawColor, rawNum, face, isOkey, analyzeGroup, isPair, findPairs, solve, winType, newGame, deal, act, view, addOption, swapIndex, playable, sameTeam };
if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.Engine = E;
})(typeof window !== 'undefined' ? window : globalThis);
