'use strict';
// Client WebSocket minimo, per non dipendere da pacchetti esterni

const http = require('http');
const crypto = require('crypto');
const { EventEmitter } = require('events');

class MiniWS extends EventEmitter {
  constructor(url) {
    super();
    this.buf = Buffer.alloc(0);
    this.frags = [];
    this.socket = null;
    const u = new URL(url);
    const req = http.request({
      host: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        'Sec-WebSocket-Version': '13',
      },
    });
    req.on('upgrade', (res, socket, head) => {
      this.socket = socket;
      socket.on('data', d => { this.buf = Buffer.concat([this.buf, d]); this._parse(); });
      socket.on('close', () => this.emit('close'));
      socket.on('error', e => this.emit('error', e));
      this.emit('open');
      if (head && head.length) { this.buf = Buffer.concat([this.buf, head]); this._parse(); }
    });
    req.on('response', res => this.emit('error', new Error('handshake rifiutato: ' + res.statusCode)));
    req.on('error', e => this.emit('error', e));
    req.end();
  }

  _parse() {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const op = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        len = Number(b.readBigUInt64BE(2)); off = 10;
      }
      let mask = null;
      if (masked) {
        if (b.length < off + 4) return;
        mask = b.subarray(off, off + 4); off += 4;
      }
      if (b.length < off + len) return;
      const payload = Buffer.from(b.subarray(off, off + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      this.buf = b.subarray(off + len);

      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this._send(0xA, payload); continue; }
      if (op === 0xA) continue;
      this.frags.push(payload);
      if (fin) {
        const msg = Buffer.concat(this.frags).toString('utf8');
        this.frags = [];
        this.emit('message', msg);
      }
    }
  }

  _send(op, payload) {
    if (!this.socket || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2); header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10); header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    header[0] = 0x80 | op;
    const mask = crypto.randomBytes(4);
    const body = Buffer.from(payload);
    for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, body]));
  }

  send(text) { this._send(0x1, Buffer.from(String(text), 'utf8')); }

  close() {
    try { this._send(0x8, Buffer.alloc(0)); } catch { /* ignore */ }
    try { if (this.socket) this.socket.end(); } catch { /* ignore */ }
  }
}

module.exports = MiniWS;
