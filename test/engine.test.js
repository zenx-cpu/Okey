const E = require('../app/src/main/assets/www/js/engine.js');
const B = require('../app/src/main/assets/www/js/bot.js');
const assert = require('assert');
const T = (c, n, copy = 0) => copy * 52 + c * 13 + n - 1;
const okey = { c: 0, n: 5 };
assert(E.analyzeGroup([T(1, 12), T(1, 13), T(1, 1)], okey, false), '12-13-1 düz okeyde geçerli');
assert(!E.analyzeGroup([T(1, 12), T(1, 13), T(1, 1)], okey, true), '101 de 12-13-1 geçersiz');
assert(!E.analyzeGroup([T(1, 13), T(1, 1), T(1, 2)], okey, false));
assert.strictEqual(E.analyzeGroup([T(1, 7), T(2, 7), T(3, 7)], okey, true).value, 21);
assert.strictEqual(E.analyzeGroup([T(0, 5), T(2, 12), T(2, 13)], okey, true).value, 36);
assert.strictEqual(E.analyzeGroup([T(0, 5), T(2, 8), T(2, 9)], okey, true).value, 24, 'yazılış sırası korunur');
assert(!E.analyzeGroup([T(1, 7), T(1, 7, 1), T(3, 7)], okey, true));
// sahte okey okey taşının değerini alır
assert(E.analyzeGroup([104, T(0, 6), T(0, 7)], okey, true));
assert(!E.analyzeGroup([104, T(2, 8), T(2, 9)], okey, true), 'sahte okey joker değil');
assert.strictEqual(E.winType([T(1,1),T(1,2),T(1,3),T(2,4),T(2,5),T(2,6),T(2,7),T(0,9),T(1,9),T(2,9),T(3,11),T(3,12),T(3,13),T(3,1)], okey), 'seri');
assert.strictEqual(E.winType([T(1,1),T(1,1,1),T(2,3),T(2,3,1),T(3,5),T(3,5,1),T(0,7),T(0,7,1),T(1,9),T(1,9,1),T(2,11),T(2,11,1),T(3,13),T(0,5)], okey), 'cift');

// Botlarla tam maçlar: hiçbir hamle reddedilmemeli, taş sayısı korunmalı
let seed = 7;
const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const stats = {};
for (const opts of [{ mode: 'duz' }, { mode: 'duz', esli: true, renkli: true }, { mode: '101', hands: 5 }, { mode: '101', katlamali: true, esli: true, hands: 5 }]) {
  for (let lvl = 0; lvl < 3; lvl++) {
    let wins = 0, hands = 0, opens = 0; const t0 = Date.now();
    for (let game = 0; game < 2; game++) {
      const G = E.newGame(opts, ['a', 'b', 'c', 'd']);
      while (!G.matchOver && G.handNo < 8) {
        E.deal(G, rng);
        let steps = 0;
        while (!G.over) {
          assert(++steps < 3000, 'sonsuz döngü');
          const seat = G.turn, m = B.move(G, seat, lvl, rng);
          const r = E.act(G, seat, m);
          assert(r.ok, JSON.stringify(m) + ' ' + r.error);
          if (m.type === 'open') opens++;
          const n = G.hands.flat().length + G.deck.length + G.discards.flat().length + G.table.flatMap(x => x.tiles).length;
          assert.strictEqual(n, 105);
        }
        hands++; if (G.over.winner >= 0) wins++;
      }
    }
    console.log(JSON.stringify(opts), 'seviye', lvl, `biten ${wins}/${hands}`, 'açış', opens, (Date.now() - t0) + 'ms');
  }
}
console.log('MOTOR TESTLERİ GEÇTİ');
