/* Küçük MQTT 3.1.1 istemcisi (WebSocket üzerinden, QoS 0) + birden fazla sunucuya yedekli bağlantı */
(function (root) {
'use strict';
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, body) {
  const head = [type]; let len = body.length;
  do { let d = len % 128; len = Math.floor(len / 128); if (len) d |= 128; head.push(d); } while (len);
  const out = new Uint8Array(head.length + body.length);
  out.set(head); out.set(body, head.length);
  return out;
}
class Mqtt {
  constructor(url, onMessage, onState) {
    this.url = url; this.onMessage = onMessage; this.onState = onState;
    this.subs = new Set(); this.up = false; this.closed = false; this.retry = 500; this.pid = 1;
    this.open();
  }
  open() {
    if (this.closed) return;
    let ws;
    try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.later(); }
    this.ws = ws; ws.binaryType = 'arraybuffer';
    let buf = new Uint8Array(0);
    const guard = setTimeout(() => { if (!this.up) ws.close(); }, 9000);
    ws.onopen = () => {
      const cid = 'okey' + Math.random().toString(36).slice(2, 12);
      ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str(cid)]));
    };
    ws.onmessage = e => {
      this.last = Date.now();
      const chunk = new Uint8Array(e.data), n = new Uint8Array(buf.length + chunk.length);
      n.set(buf); n.set(chunk, buf.length); buf = n;
      for (;;) {
        if (buf.length < 2) return;
        let len = 0, m = 1, i = 1, d;
        do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * m; m *= 128; } while (d & 128);
        if (buf.length < i + len) return;
        const type = buf[0] >> 4, flags = buf[0] & 15, body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        if (type === 2) {
          if (body[1] !== 0) { ws.close(); return; }
          clearTimeout(guard); this.up = true; this.retry = 500;
          this.subs.forEach(t => this.sendSub(t));
          clearInterval(this.ping);
          this.ping = setInterval(() => {
            if (Date.now() - this.last > 45000) return ws.close();
            if (ws.readyState === 1) ws.send(packet(0xC0, []));
          }, 15000);
        } else if (type === 9) {
          if (this.onState) this.onState(true);
        } else if (type === 3) {
          const tl = (body[0] << 8) | body[1];
          let off = 2 + tl; if ((flags >> 1) & 3) off += 2;
          try { this.onMessage(dec.decode(body.slice(2, 2 + tl)), dec.decode(body.slice(off))); } catch (err) { console.error(err); }
        }
      }
    };
    ws.onclose = () => {
      clearTimeout(guard); clearInterval(this.ping);
      const was = this.up; this.up = false;
      if (was && this.onState) this.onState(false);
      this.later();
    };
    ws.onerror = () => {};
  }
  later() {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), this.retry);
    this.retry = Math.min(this.retry * 2, 6000);
  }
  sendSub(t) {
    this.pid = (this.pid % 65000) + 1;
    this.ws.send(packet(0x82, [this.pid >> 8, this.pid & 255, ...str(t), 0]));
  }
  subscribe(t) { this.subs.add(t); if (this.up) this.sendSub(t); }
  publish(t, msg) {
    if (!this.up || this.ws.readyState !== 1) return false;
    const a = str(t), b = enc.encode(msg), body = new Uint8Array(a.length + b.length);
    body.set(a); body.set(b, a.length);
    this.ws.send(packet(0x30, body));
    return true;
  }
  close() {
    this.closed = true; clearTimeout(this.timer); clearInterval(this.ping);
    if (this.ws) try { if (this.up) this.ws.send(packet(0xE0, [])); this.ws.close(); } catch (e) {}
    this.up = false;
  }
  /* Uygulama öne gelince beklemeden yeniden bağlan */
  kick() { if (!this.up && !this.closed && (!this.ws || this.ws.readyState === 3)) { clearTimeout(this.timer); this.retry = 500; this.open(); } }
}
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
/* Her mesaj bağlı tüm sunuculara gönderilir; kopyalar kimlikle elenir. Biri çökse de oyun sürer. */
class Link {
  constructor(onMessage, onState, brokers) {
    this.seen = new Set(); this.order = []; this.n = 0;
    this.tag = Math.random().toString(36).slice(2, 8);
    this.clients = (brokers || Link.brokers).map(url => new Mqtt(url, (topic, raw) => {
      const m = JSON.parse(raw);
      if (!m || !m.i || this.seen.has(m.i)) return;
      this.seen.add(m.i); this.order.push(m.i);
      if (this.order.length > 600) this.seen.delete(this.order.shift());
      onMessage(topic, m.d);
    }, () => onState && onState(this.count())));
  }
  count() { return this.clients.filter(c => c.up).length; }
  subscribe(t) { this.clients.forEach(c => c.subscribe(t)); }
  publish(t, data) {
    const raw = JSON.stringify({ i: this.tag + (++this.n), d: data });
    let sent = 0; this.clients.forEach(c => { if (c.publish(t, raw)) sent++; });
    return sent;
  }
  kick() { this.clients.forEach(c => c.kick()); }
  close() { this.clients.forEach(c => c.close()); }
}
Link.brokers = BROKERS;
const N = { Mqtt, Link };
if (typeof module !== 'undefined' && module.exports) module.exports = N; else root.Net = N;
})(typeof window !== 'undefined' ? window : globalThis);
