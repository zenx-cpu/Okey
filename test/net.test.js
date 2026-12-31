/* Bir kurucu + 2 misafir + 1 bot ile uçtan uca oyun.  node net.test.js [local|public] */
const R = require('../app/src/main/assets/www/js/room.js');
const N = require('../app/src/main/assets/www/js/mqtt.js');
const B = require('../app/src/main/assets/www/js/bot.js');
const broker = require('./broker.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, label) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('zaman aşımı: ' + label); await wait(50); } return Date.now() - t; };

async function scenario(brokers, label, mode) {
  let hv = null, lobby = null; const views = [null, null], errors = [];
  const host = new R.Host({ opts: { mode, hands: 1, startPoints: 2 }, cid: 'host' + Math.random().toString(36).slice(2), name: 'Kurucu', brokers, speed: 0.02 },
    { onLobby: l => lobby = l, onState: v => hv = v, onError: e => errors.push(e) });
  await until(() => host.link.count() > 0, 15000, label + ' kurucu bağlantısı');
  const guests = [0, 1].map(i => new R.Guest({ code: host.code, cid: 'g' + i + Math.random().toString(36).slice(2), name: 'Arkadaş' + (i + 1), brokers },
    { onLobby: () => {}, onState: v => views[i] = v, onError: e => errors.push(e), onFail: m => errors.push(m) }));
  const joinMs = await until(() => host.seats.filter(s => s.type === 'human').length === 2, 20000, label + ' katılma');
  host.start();
  await until(() => views[0] && views[1], 15000, label + ' dağıtım');
  let moves = 0, last = ['', '', ''];
  const play = (view, i, send) => {
    if (!view || view.over || view.turn !== view.seat) return;
    const key = view.phase + view.hand.join() + view.turn + view.canShow;
    if (last[i] === key) return;
    last[i] = key;
    const G = host.G; const m = B.move(G, view.seat, 1); send(m); moves++;
  };
  const t0 = Date.now();
  while (!(views[0].over && views[1].over)) {
    if (Date.now() - t0 > 90000) throw new Error(label + ' oyun bitmedi, hamle ' + moves + ' ' + errors.join());
    play(hv, 0, m => host.act(m));
    guests.forEach((g, i) => { if (!g.pending) play(views[i], i + 1, m => g.act(m)); });
    await wait(40);
  }
  if (views[0].hand.join() !== host.G.hands[views[0].seat].join()) throw new Error('el uyuşmuyor');
  guests.forEach(g => g.close()); 
  await until(() => host.seats.every(s => s.type !== 'human'), 15000, label + ' ayrılınca bot devralmalı');
  host.close();
  console.log(`✔ ${label} [${mode}]: katılma ${joinMs}ms, ${moves} insan hamlesi, hatalar: ${errors.length}`);
}
(async () => {
  if (process.argv[2] === 'public') {
    let ok = 0; const report = [];
    for (const url of N.Link.brokers) {
      try { await scenario([url], url, 'duz'); ok++; report.push('OK    ' + url); }
      catch (e) { console.log('✘', e.message); report.push('HATA  ' + url + ' ' + e.message); }
    }
    await scenario(N.Link.brokers, 'üç sunucu birlikte', '101');
    console.log(report.join('\n'));
    if (ok < 2) throw new Error('en az 2 genel sunucu çalışmalı');
  } else {
    const s = await broker(18830);
    await scenario(['ws://127.0.0.1:18830'], 'yerel', 'duz');
    await scenario(['ws://127.0.0.1:18830', 'ws://127.0.0.1:1'], 'yerel+çökük sunucu', '101');
    s.close();
  }
  console.log('AĞ TESTLERİ GEÇTİ');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
