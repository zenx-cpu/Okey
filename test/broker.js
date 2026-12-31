/* Testler için küçük yerel MQTT-over-WebSocket sunucusu */
const http = require('http'), crypto = require('crypto');
module.exports = function (port) {
  const clients = new Set();
  const frame = data => {
    const n = data.length;
    const h = n < 126 ? Buffer.from([0x82, n]) : n < 65536 ? Buffer.from([0x82, 126, n >> 8, n & 255]) : Buffer.from([0x82, 127, 0, 0, 0, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
    return Buffer.concat([h, data]);
  };
  const server = http.createServer();
  server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\nSec-WebSocket-Protocol: mqtt\r\n\r\n');
    const c = { sock, subs: new Set() }; clients.add(c);
    let buf = Buffer.alloc(0), stream = Buffer.alloc(0);
    sock.on('error', () => {}); sock.on('close', () => clients.delete(c));
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) break;
        const op = buf[0] & 15; let len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) break; len = buf.readUInt32BE(6); off = 10; }
        if (buf.length < off + 4 + len) break;
        const mask = buf.slice(off, off + 4), body = Buffer.from(buf.slice(off + 4, off + 4 + len));
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
        buf = buf.slice(off + 4 + len);
        if (op === 8) { sock.end(); return; }
        stream = Buffer.concat([stream, body]);
      }
      for (;;) {
        if (stream.length < 2) return;
        let len = 0, m = 1, i = 1, b;
        do { if (i >= stream.length) return; b = stream[i++]; len += (b & 127) * m; m *= 128; } while (b & 128);
        if (stream.length < i + len) return;
        const whole = stream.slice(0, i + len), body = stream.slice(i, i + len), type = stream[0] >> 4;
        stream = stream.slice(i + len);
        if (type === 1) sock.write(frame(Buffer.from([0x20, 2, 0, 0])));
        if (type === 8) { c.subs.add(body.slice(4, 4 + body.readUInt16BE(2)).toString()); sock.write(frame(Buffer.from([0x90, 3, body[0], body[1], 0]))); }
        if (type === 12) sock.write(frame(Buffer.from([0xd0, 0])));
        if (type === 3) { const t = body.slice(2, 2 + body.readUInt16BE(0)).toString(); for (const o of clients) if (o.subs.has(t)) o.sock.write(frame(whole)); }
      }
    });
  });
  return new Promise(res => server.listen(port, '127.0.0.1', () => res({ close: () => { clients.forEach(c => c.sock.destroy()); server.close(); } })));
};
