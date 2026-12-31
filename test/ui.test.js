/* Arayüzü telefon boyutunda açıp tam akışları dener; ekran görüntüsü alır. */
const { chromium } = require('playwright');
const path = require('path');
const broker = require('./broker.js');
const out = process.env.SHOTS || '/tmp/shots';
const url = 'file://' + path.resolve(__dirname, '../app/src/main/assets/www/index.html');
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const srv = await broker(18831);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const errors = [];
  const phone = async name => {
    const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, hasTouch: true });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(name + ': ' + e.stack));
    p.on('console', m => { if (m.type() === 'error' && !/WebSocket/.test(m.text())) errors.push(name + ': ' + m.text()); });
    await p.addInitScript(n => { localStorage.setItem('okey.settings', JSON.stringify({ name: n, sound: true, vibration: true, felt: 'green' })); }, name);
    await p.goto(url);
    await p.evaluate(() => Net.Link.brokers = ['ws://127.0.0.1:18831']);
    return p;
  };
  const host = await phone('Kurucu'), guest = await phone('Misafir');
  const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
  const click = (p, a, extra = '') => p.click(`[data-a="${a}"]${extra}`);
  await shot(host, '01-menu');
  await click(host, 'create'); await shot(host, '02-kurulum');
  await click(host, 'open'); await host.waitForSelector('.code'); 
  const code = await host.textContent('.code');
  await click(guest, 'join'); await guest.fill('#code', code); await click(guest, 'dojoin');
  await guest.waitForSelector('.seats', { timeout: 15000 });
  await host.waitForFunction(() => document.body.innerText.includes('Misafir'));
  await shot(host, '03-lobi');
  await click(host, 'start');
  await guest.waitForSelector('.rack', { timeout: 10000 });
  await click(host, 'arr'); await host.waitForTimeout(400);
  await shot(host, '04-101');
  // kurucunun turu: başlayan o; bir taşı sürükleyip at
  const drag = async (p, from, to) => {
    const a = await p.locator(from).first().boundingBox(), b = await p.locator(to).first().boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await p.mouse.up();
  };
  const before = await host.evaluate(() => __okey.view.hand.length);
  await drag(host, '[data-tile]', '[data-drop="discard"]');
  await host.waitForFunction(n => __okey.view.hand.length === n - 1, before, { timeout: 5000 });
  // misafirin turu: ortadan çek, at
  await guest.waitForFunction(() => __okey.view.turn === __okey.view.seat, null, { timeout: 10000 });
  await guest.click('[data-drag="draw"]');
  await guest.waitForFunction(() => __okey.view.phase === 'discard', null, { timeout: 5000 });
  const tile = await guest.getAttribute('[data-tile]', 'data-tile');
  await guest.click(`[data-tile="${tile}"]`); await click(guest, 'throw');
  await guest.waitForFunction(() => __okey.view.turn !== __okey.view.seat, null, { timeout: 5000 });
  // açılış: eli 101 edecek şekilde kur
  await host.waitForFunction(() => __okey.view.turn === 0, null, { timeout: 30000 });
  await host.evaluate(() => {
    const G = __okey.session.G; const ok = G.okey, c = [0, 1, 2, 3].filter(x => x !== ok.c);
    const t = (col, n) => col * 13 + n - 1;
    const want = [t(c[0], 11), t(c[0], 12), t(c[0], 13), t(c[1], 11), t(c[1], 12), t(c[1], 13), t(c[2], 9), t(c[2], 10), t(c[2], 11), t(c[2], 12)];
    const all = G.deck.concat(...G.hands, ...G.discards).filter(x => !want.includes(x));
    G.hands[0] = want.concat(all.slice(0, 11)); G.deck = all.slice(11, 40); G.hands[1] = all.slice(40, 61); G.hands[2] = all.slice(61, 82); G.hands[3] = all.slice(82, 103); G.discards = [[], [], [], [all[103]]];
    G.phase = 'draw'; __okey.session.after();
  });
  await host.click('[data-drag="draw"]'); await host.waitForTimeout(300);
  await click(host, 'arr'); await click(host, 'openS');
  await host.waitForFunction(() => __okey.view.opened[0] === 'seri', null, { timeout: 5000 });
  await host.waitForTimeout(600); await shot(host, '05-101-acik'); await shot(guest, '06-misafir');
  await click(host, 'menu'); await shot(host, '07-oyun-menu'); await click(host, 'settings'); await shot(host, '08-ayarlar'); await click(host, 'saveSettings');
  await click(host, 'menu'); await click(host, 'leave'); await click(host, 'leaveYes');
  await guest.waitForFunction(() => document.body.innerText.includes('kapattı'), null, { timeout: 8000 });
  // düz okey, botlara karşı bitirme
  await click(host, 'solo'); await click(host, 'mode', '[data-v="duz"]'); await click(host, 'open');
  await click(host, 'start'); await host.waitForSelector('.rack');
  await host.evaluate(() => {
    const G = __okey.session.G; G.okey = { c: 0, n: 5 }; G.indicator = 3;
    const t = (col, n) => col * 13 + n - 1;
    G.hands[0] = [t(1,1),t(1,2),t(1,3),t(2,4),t(2,5),t(2,6),t(2,7),t(0,9),t(1,9),t(2,9),t(3,11),t(3,12),t(3,13),t(3,1), t(1,7)];
    G.hands[0].sort(() => 0.5 - Math.random()); G.turn = 0; G.phase = 'discard'; __okey.session.after();
  });
  await click(host, 'arr'); await host.waitForTimeout(700); await shot(host, '09-duz');
  await drag(host, `[data-tile="${13 + 6}"]`, '[data-drop="finish"]');
  await host.waitForSelector('text=Sen bitirdin', { timeout: 5000 });
  await shot(host, '10-sonuc');
  await click(host, 'next'); await host.waitForFunction(() => __okey.view.handNo === 2);
  await host.waitForTimeout(6000); await shot(host, '11-duz-2');
  // küçük / dar ekran
  await host.setViewportSize({ width: 740, height: 360 }); await host.waitForTimeout(300); await shot(host, '12-kucuk');
  await browser.close(); srv.close();
  if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
  console.log('ARAYÜZ TESTLERİ GEÇTİ');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
