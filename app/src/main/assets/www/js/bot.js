/* Bot oyuncu. Sadece kendi eli ve masada görünen taşları kullanır. level: 0 kolay, 1 orta, 2 zor */
(function (root) {
'use strict';
const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.Engine;

function visibleCounts(G, seat) {
  const seen = {};
  const add = id => { const f = E.face(id, G.okey), k = f.c * 13 + f.n; seen[k] = (seen[k] || 0) + 1; };
  G.hands[seat].forEach(add);
  G.discards.forEach(d => d.forEach(add));
  G.table.forEach(m => m.tiles.forEach(add));
  add(G.indicator);
  return seen;
}
/* Kullanılmayan taşların gelecekte per olma ihtimali */
function potential(rest, G, seen) {
  const fs = rest.filter(id => !E.isOkey(id, G.okey)).map(id => E.face(id, G.okey));
  const live = (c, n) => (n < 1 || n > 13) ? 0 : seen ? Math.max(0, 2 - (seen[c * 13 + n] || 0)) / 2 : 1;
  let p = 0;
  fs.forEach((a, i) => {
    let best = 0;
    fs.forEach((b, j) => {
      if (i === j) return;
      let v = 0;
      const d = Math.abs(a.n - b.n);
      if (a.c === b.c && d === 1) v = 6 * (live(a.c, Math.min(a.n, b.n) - 1) + live(a.c, Math.max(a.n, b.n) + 1));
      else if (a.c === b.c && d === 2) v = 7 * live(a.c, (a.n + b.n) / 2);
      else if (a.n === b.n && a.c !== b.c) { for (let c = 0; c < 4; c++) if (c !== a.c && c !== b.c) v += 4 * live(c, a.n); }
      else if (a.n === b.n && a.c === b.c) v = 3;
      if (v > best) best = v;
    });
    p += best;
  });
  return p;
}
function evaluate(ids, G, level, seen) {
  const n101 = G.opts.mode === '101';
  const s = E.solve(ids, G.okey, n101, 'count');
  let score = s.used * 100 + (n101 ? s.value : 0) + (level > 0 ? potential(s.rest, G, level > 1 ? seen : null) : 0);
  const pairs = E.findPairs(ids, G.okey).pairs.length;
  if (level > 0 && pairs >= (n101 ? 4 : 5)) score = Math.max(score, pairs * (n101 ? 260 : 210) + (n101 ? 0 : 20));
  score += ids.filter(id => E.isOkey(id, G.okey)).length * 150;
  return score;
}
function chooseDiscard(G, seat, level, rng) {
  const hand = G.hands[seat], seen = visibleCounts(G, seat), n101 = G.opts.mode === '101';
  const nextTook = (G.botMemo && G.botMemo[(seat + 1) % 4]) || [];
  let best = null, bestScore = -1e9;
  const done = new Set();
  for (const id of hand) {
    const f = E.face(id, G.okey), key = f.c * 13 + f.n + (E.isOkey(id, G.okey) ? 100 : 0);
    if (done.has(key)) continue;
    done.add(key);
    const rest = hand.slice(); rest.splice(rest.indexOf(id), 1);
    let s = evaluate(rest, G, level, seen);
    if (E.isOkey(id, G.okey)) s -= 5000;
    if (n101) {
      if (E.playable(G, id) && (level > 0 || rng() < 0.7)) s -= 1500;
      if (G.opened[seat]) s += f.n * 8;
    }
    if (level > 1) for (const t of nextTook) if (t.c === f.c && Math.abs(t.n - f.n) <= 1) s -= 25;
    s += rng() * (level === 0 ? 220 : level === 1 ? 14 : 2);
    if (s > bestScore) { bestScore = s; best = id; }
  }
  return best;
}
/* Açış planı: {kind, groups} veya null. En az 1 taş elde bırakır. */
function openPlan(G, seat) {
  const hand = G.hands[seat];
  const s = E.solve(hand, G.okey, true, 'value');
  let groups = s.melds.map(m => m.slice());
  const sum = gs => gs.reduce((a, g) => { const x = E.analyzeGroup(g, G.okey, true); return a + (x ? x.value : 0); }, 0);
  if (groups.length && groups.reduce((a, g) => a + g.length, 0) >= hand.length) {
    let cut = false;
    for (const g of groups) {
      if (g.length > 3 && !cut) {
        for (const part of [g.slice(1), g.slice(0, -1)]) if (E.analyzeGroup(part, G.okey, true)) { g.splice(0, g.length, ...part); cut = true; break; }
      }
    }
    if (!cut) { groups.sort((a, b) => sum([b]) - sum([a])); groups.pop(); }
  }
  if (groups.length && sum(groups) >= G.threshold) return { kind: 'seri', groups };
  const p = E.findPairs(hand, G.okey).pairs;
  if (p.length >= G.pairThreshold) {
    const use = p.slice(0, Math.floor((hand.length - 1) / 2));
    if (use.length >= G.pairThreshold) return { kind: 'cift', groups: use };
  }
  return null;
}
function tableMove(G, seat) {
  const hand = G.hands[seat];
  if (!G.opened[seat]) return null;
  // okeyi geri al
  for (let m = 0; m < G.table.length; m++) for (const t of hand) if (E.swapIndex(G, G.table[m], t) >= 0) return { type: 'swap', meld: m, tile: t };
  // yeni per indir
  if (G.opened[seat] === 'seri') {
    const s = E.solve(hand, G.okey, true, 'count');
    for (const g of s.melds) if (g.length < hand.length) return { type: 'lay', groups: [g] };
  }
  if (G.opened.includes('cift')) {
    const p = E.findPairs(hand, G.okey).pairs.filter(x => !x.some(id => E.isOkey(id, G.okey)));
    if (p.length && hand.length > 2) return { type: 'lay', groups: [p[0]] };
  }
  if (hand.length > 1) {
    for (const t of hand) {
      if (E.isOkey(t, G.okey)) continue;
      for (let m = 0; m < G.table.length; m++) if (E.addOption(G, G.table[m], t)) return { type: 'add', meld: m, tile: t };
    }
    if (hand.length === 2) {
      const w = hand.find(t => E.isOkey(t, G.okey));
      if (w !== undefined) for (let m = 0; m < G.table.length; m++) if (E.addOption(G, G.table[m], w)) return { type: 'add', meld: m, tile: w };
    }
  }
  return null;
}
/* Sıradaki tek hamle */
function move(G, seat, level, rng) {
  rng = rng || Math.random;
  const hand = G.hands[seat], n101 = G.opts.mode === '101';
  if (!n101 && E.view(G, seat).canShow && (level > 0 || rng() < 0.6)) return { type: 'show' };
  if (G.turn !== seat) return null;
  if (G.phase === 'draw') {
    const prev = (seat + 3) % 4, pile = G.discards[prev];
    if (pile.length && !G.returned) {
      const t = pile[pile.length - 1];
      let take = false;
      const withT = hand.concat(t);
      if (n101) {
        if (G.opened[seat]) {
          take = (hand.length > 1 && E.playable(G, t)) || G.table.some(m => E.swapIndex(G, m, t) >= 0) ||
            (G.opened[seat] === 'seri' && E.solve(withT, G.okey, true, 'count').melds.some(m => m.includes(t) && m.length < withT.length));
        } else if (level > 0) {
          const fake = Object.assign({}, G, { hands: G.hands.map((h, i) => i === seat ? withT : h) });
          const p = openPlan(fake, seat);
          take = !!p && [].concat(...p.groups).includes(t);
        }
      } else {
        const a = E.solve(hand, G.okey, false, 'count').used, b = E.solve(withT, G.okey, false, 'count').used;
        take = b > a && (level > 0 || rng() < 0.5);
        if (!take && level > 0) take = E.findPairs(hand, G.okey).pairs.length >= 5 && E.findPairs(withT, G.okey).pairs.length > E.findPairs(hand, G.okey).pairs.length;
        if (!take && level > 1) { const s = visibleCounts(G, seat); take = evaluate(withT, G, 2, s) - evaluate(hand, G, 2, s) > 135; }
      }
      if (take) {
        G.botMemo = G.botMemo || [[], [], [], []];
        G.botMemo[seat].push(E.face(t, G.okey));
        if (G.botMemo[seat].length > 4) G.botMemo[seat].shift();
        return { type: 'take' };
      }
    }
    return { type: 'draw' };
  }
  if (n101) {
    if (!G.opened[seat]) {
      const p = openPlan(G, seat);
      if (p && (G.mustUse === null || [].concat(...p.groups).includes(G.mustUse))) return { type: 'open', groups: p.groups };
    } else {
      const m = tableMove(G, seat);
      if (m && (level > 0 || rng() < 0.75 || G.mustUse !== null)) return m;
    }
    if (G.mustUse !== null) return { type: 'return' };
  } else {
    for (const t of hand) {
      const rest = hand.slice(); rest.splice(rest.indexOf(t), 1);
      if (E.winType(rest, G.okey)) {
        // zor bot fırsat varsa okey atarak biter
        if (level > 1) for (const w of hand.filter(x => E.isOkey(x, G.okey))) {
          const r2 = hand.slice(); r2.splice(r2.indexOf(w), 1);
          if (E.winType(r2, G.okey)) return { type: 'finish', tile: w };
        }
        return { type: 'finish', tile: t };
      }
    }
  }
  return { type: 'discard', tile: chooseDiscard(G, seat, level, rng) };
}
const B = { move, openPlan, chooseDiscard };
if (typeof module !== 'undefined' && module.exports) module.exports = B; else root.Bot = B;
})(typeof window !== 'undefined' ? window : globalThis);
