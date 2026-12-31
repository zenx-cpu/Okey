/* Oda mantığı. Odayı kuran telefon oyunu yönetir (hakem), diğerleri hamle gönderir. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const E = node ? require('./engine.js') : root.Engine;
const B = node ? require('./bot.js') : root.Bot;
const N = node ? require('./mqtt.js') : root.Net;

const PREFIX = 'zxokey/v1/';
const ALPHABET = 'ABCDEFGHJKMNPRSTUVYZ23456789';
const BOT_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Emre', 'Elif', 'Burak', 'Selin', 'Kerem', 'Derya', 'Can'];
const LEVELS = ['Kolay', 'Orta', 'Zor'];
const makeCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const cleanName = s => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 14) || 'Oyuncu';

/* handlers: onLobby(lobby), onState(view), onError(msg), onNet(bağlantı sayısı) */
class Host {
  constructor(cfg, h) {
    this.h = h; this.opts = cfg.opts; this.cid = cfg.cid; this.offline = !!cfg.offline;
    this.code = cfg.code || (this.offline ? '' : makeCode());
    this.speed = cfg.speed === undefined ? 1 : cfg.speed;
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this.botNames = names;
    this.seats = [0, 1, 2, 3].map(i => i === 0
      ? { type: 'host', name: cleanName(cfg.name), cid: cfg.cid }
      : { type: 'bot', name: names[i] + ' (Bot)', level: cfg.level === undefined ? 1 : cfg.level });
    this.G = null; this.v = 0; this.peers = {};
    const r = cfg.restore;
    if (r) {
      this.seats = r.seats; this.G = r.G; this.opts = r.opts; this.v = r.v + 1;
      for (const k in r.peers) this.peers[k] = { seen: Date.now(), seq: r.peers[k].seq };
    }
    if (!this.offline) {
      this.base = PREFIX + this.code + '/';
      this.link = new N.Link((t, m) => this.receive(m), n => h.onNet && h.onNet(n), cfg.brokers);
      this.link.subscribe(this.base + 'h');
      this.beat = setInterval(() => this.heartbeat(), 3000);
    }
  }
  snapshot() { return { code: this.code, offline: this.offline, opts: this.opts, seats: this.seats, G: this.G, v: this.v, peers: this.peers }; }
  send(cid, msg) { if (this.link) this.link.publish(this.base + 'g/' + cid, msg); }
  seatOf(cid) { return this.seats.findIndex(s => s.cid === cid); }
  lobby(seat) {
    return { code: this.code, you: seat, opts: this.opts, offline: this.offline,
      seats: this.seats.map(s => ({ type: s.type, name: s.name, level: s.level, away: !!s.away })) };
  }
  pack(seat) {
    const view = E.view(this.G, seat);
    view.names = this.seats.map(s => s.name);
    view.seats = this.seats.map(s => ({ type: s.type, level: s.level, away: !!s.away }));
    view.left = this.deadline ? Math.max(0, this.deadline - Date.now()) : 0;
    view.code = this.code;
    const p = this.seats[seat].cid && this.peers[this.seats[seat].cid];
    view.ack = p ? p.seq : 0;
    return view;
  }
  sendTo(cid) {
    const seat = this.seatOf(cid);
    if (seat < 0) return;
    if (this.G) this.send(cid, { t: 'state', v: this.v, view: this.pack(seat) });
    else this.send(cid, { t: 'lobby', v: this.v, lobby: this.lobby(seat) });
  }
  broadcast() {
    this.v++;
    for (const s of this.seats) if (s.type === 'human') this.sendTo(s.cid);
    if (this.G) this.h.onState(this.pack(0)); else this.h.onLobby(this.lobby(0));
    if (this.h.onSave) this.h.onSave(this.snapshot());
  }
  heartbeat() {
    const now = Date.now(); let changed = false;
    for (const s of this.seats) {
      if (s.type !== 'human') continue;
      const p = this.peers[s.cid];
      if (!s.away && now - p.seen > 14000) { s.away = true; changed = true; }
      this.send(s.cid, { t: 'hb', v: this.v });
    }
    if (changed) { this.broadcast(); this.schedule(); }
  }
  receive(m) {
    if (!m || typeof m.cid !== 'string') return;
    let seat = this.seatOf(m.cid);
    if (seat === 0) return;
    if (m.t === 'join') {
      if (seat < 0) {
        seat = this.seats.findIndex(s => s.type === 'bot' && !s.locked);
        if (seat < 0) return this.send(m.cid, { t: 'no', msg: 'Oda dolu' });
        const bot = this.seats[seat];
        this.seats[seat] = { type: 'human', cid: m.cid, name: this.unique(cleanName(m.name)), level: bot.level, botName: bot.name };
        this.peers[m.cid] = { seen: Date.now(), seq: 0 };
        if (this.G) this.G.names[seat] = this.seats[seat].name;
        this.broadcast();
      } else {
        this.peers[m.cid].seen = Date.now();
        if (this.seats[seat].away) { this.seats[seat].away = false; this.broadcast(); this.schedule(); }
        else this.sendTo(m.cid);
      }
      return;
    }
    if (seat < 0) return this.send(m.cid, { t: 'no', msg: 'Bu odada değilsin' });
    const p = this.peers[m.cid];
    p.seen = Date.now();
    if (this.seats[seat].away) { this.seats[seat].away = false; this.broadcast(); this.schedule(); }
    if (m.t === 'ping') { if (m.v !== this.v) this.sendTo(m.cid); }
    else if (m.t === 'leave') { this.free(seat); }
    else if (m.t === 'act') {
      if (m.seq <= p.seq) return this.sendTo(m.cid);
      p.seq = m.seq;
      if (!this.G) return;
      const r = E.act(this.G, seat, m.a);
      if (r.ok) this.after(); else { this.send(m.cid, { t: 'err', msg: r.error, seq: m.seq }); this.sendTo(m.cid); }
    }
  }
  unique(name) {
    let n = name, i = 2;
    while (this.seats.some(s => s.name === n)) n = name + ' ' + i++;
    return n;
  }
  free(seat) {
    const s = this.seats[seat];
    if (s.type !== 'human') return;
    delete this.peers[s.cid];
    this.seats[seat] = { type: 'bot', name: s.botName || this.botNames[seat] + ' (Bot)', level: s.level };
    if (this.G) this.G.names[seat] = this.seats[seat].name;
    this.broadcast(); this.schedule();
  }
  /* Lobi ayarları */
  setLevel(seat, level) { this.seats[seat].level = level; this.broadcast(); }
  swapSeats(a, b) {
    if (this.G || !a || !b) return;
    [this.seats[a], this.seats[b]] = [this.seats[b], this.seats[a]];
    this.broadcast();
  }
  kickSeat(seat) {
    const s = this.seats[seat];
    if (s.type === 'human') { this.send(s.cid, { t: 'no', msg: 'Odadan çıkarıldın' }); this.free(seat); }
  }
  start() {
    this.G = E.newGame(this.opts, this.seats.map(s => s.name));
    this.nextHand();
  }
  nextHand() {
    if (!this.G || (this.G.hands && !this.G.over)) return;
    if (this.G.matchOver) return this.start();
    E.deal(this.G);
    this.turnKey = null;
    this.after();
  }
  act(a) {
    if (!this.G) return;
    const r = E.act(this.G, 0, a);
    if (r.ok) this.after(); else this.h.onError(r.error);
  }
  after() {
    const G = this.G, key = G.handNo + ':' + G.turn + ':' + G.turns.join('.');
    if (G.over) this.deadline = 0;
    else if (key !== this.turnKey) this.deadline = G.opts.time ? Date.now() + G.opts.time * 1000 : 0;
    this.turnKey = key;
    this.broadcast();
    this.schedule();
  }
  auto(seat) { const s = this.seats[seat]; return s.type === 'bot' || s.away; }
  schedule() {
    clearTimeout(this.timer); clearTimeout(this.expire);
    const G = this.G;
    if (!G || G.over || this.paused) return;
    const seat = G.turn;
    if (this.auto(seat)) {
      const fresh = G.phase === 'draw';
      const ms = (fresh ? 700 + Math.random() * 900 : 600 + Math.random() * 1100) * this.speed;
      this.timer = setTimeout(() => this.botStep(seat, this.seats[seat].level), ms);
    } else if (this.deadline) {
      this.expire = setTimeout(() => this.timeout(seat), Math.max(0, this.deadline - Date.now()) + 300);
    }
  }
  botStep(seat, level) {
    const G = this.G;
    if (!G || G.over || G.turn !== seat) return;
    // ilk turdaki botlar göstergelerini gösterir
    let m = B.move(G, seat, level === undefined ? 1 : level);
    let r = m && E.act(G, seat, m);
    if (!r || !r.ok) this.fallback(seat);
    this.after();
  }
  fallback(seat) {
    const G = this.G;
    if (G.phase === 'draw') return E.act(G, seat, { type: 'draw' });
    if (G.mustUse !== null) return E.act(G, seat, { type: 'return' });
    return E.act(G, seat, { type: 'discard', tile: B.chooseDiscard(G, seat, 1, Math.random) });
  }
  timeout(seat) {
    const G = this.G;
    if (!G || G.over || G.turn !== seat) return;
    let guard = 0;
    while (!G.over && G.turn === seat && guard++ < 5) this.fallback(seat);
    this.after();
  }
  resume() { if (this.link) this.link.kick(); this.schedule(); }
  close() {
    clearTimeout(this.timer); clearTimeout(this.expire); clearInterval(this.beat);
    if (this.link) {
      for (const s of this.seats) if (s.type === 'human') this.send(s.cid, { t: 'no', msg: 'Kurucu odayı kapattı' });
      const l = this.link; setTimeout(() => l.close(), 250);
    }
    this.G = null;
  }
}

class Guest {
  constructor(cfg, h) {
    this.h = h; this.cid = cfg.cid; this.name = cleanName(cfg.name);
    this.code = cfg.code.toUpperCase(); this.base = PREFIX + this.code + '/';
    this.v = -1; this.seq = Date.now() % 1e9; this.joined = false; this.lastHost = Date.now(); this.pending = null;
    this.link = new N.Link((t, m) => this.receive(m), n => { if (n) this.hello(); h.onNet && h.onNet(n); }, cfg.brokers);
    this.link.subscribe(this.base + 'g/' + this.cid);
    this.started = Date.now();
    this.tick = setInterval(() => this.loop(), 1000);
    this.count = 0;
  }
  out(msg) { msg.cid = this.cid; this.link.publish(this.base + 'h', msg); }
  hello() { this.out({ t: 'join', name: this.name }); }
  loop() {
    this.count++;
    if (!this.joined) {
      if (this.count % 2 === 0) this.hello();
      if (Date.now() - this.started > 25000) {
        this.h.onFail(this.link.count() ? 'Oda bulunamadı. Kodu kontrol et; odayı kuran uygulamayı açık tutmalı.' : 'Sunucuya bağlanılamadı. İnternetini kontrol et.');
        this.close(true);
      }
      return;
    }
    if (this.count % 3 === 0) this.out({ t: 'ping', v: this.v });
    if (this.pending && Date.now() - this.pending.at > 2000) { this.pending.at = Date.now(); this.out(this.pending.msg); }
    const lost = Date.now() - this.lastHost > 11000;
    if (lost !== this.lost) { this.lost = lost; this.h.onLost && this.h.onLost(lost); }
  }
  receive(m) {
    this.lastHost = Date.now();
    if (m.t === 'no') { this.h.onFail(m.msg); this.close(true); return; }
    if (m.t === 'err') { if (this.pending && this.pending.msg.seq === m.seq) this.pending = null; this.h.onError(m.msg); return; }
    if (m.t === 'hb') { if (this.joined && m.v !== this.v) this.out({ t: 'ping', v: this.v }); return; }
    // eski paket geldiyse yok say (kurucu yeniden başlarsa sürüm küçülür)
    if (m.v < this.v && this.v - m.v < 50) return;
    this.v = m.v; this.joined = true;
    if (m.t === 'lobby') this.h.onLobby(m.lobby);
    else if (m.t === 'state') {
      if (this.pending && m.view.ack >= this.pending.msg.seq) this.pending = null;
      this.h.onState(m.view);
    }
  }
  act(a) {
    if (this.pending) return;
    const msg = { t: 'act', seq: ++this.seq, a };
    this.pending = { msg, at: Date.now() };
    this.out(msg);
  }
  resume() { this.link.kick(); this.v = -1; this.hello(); this.lastHost = Date.now(); }
  close(silent) {
    clearInterval(this.tick);
    if (!silent) this.out({ t: 'leave' });
    const l = this.link; setTimeout(() => l.close(), 250);
  }
}
const R = { Host, Guest, LEVELS, makeCode, cleanName };
if (node) module.exports = R; else root.Room = R;
})(typeof window !== 'undefined' ? window : globalThis);
