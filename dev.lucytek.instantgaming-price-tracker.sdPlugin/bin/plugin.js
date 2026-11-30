'use strict';
// Instant Gaming Price Tracker - plugin Stream Deck senza dipendenze esterne.
// Mostra su un tasto copertina, prezzo e sconto di un gioco scelto su Instant Gaming.
// Idea e aspetto del tasto ispirati a "Steam Price Tracker" di Lorena García (the_ca11), licenza MIT.

const http = require('http');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const ACTION_UUID = 'dev.lucytek.instantgaming-price-tracker.tracker';
const SITE = 'https://www.instant-gaming.com';
const UPDATE_MS = 60 * 60 * 1000;   // aggiornamento automatico: ogni ora
const LONG_PRESS_MS = 500;          // pressione lunga: aggiorna tutto subito
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// ------------------------------------------------- minimal WebSocket client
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

// ------------------------------------------------------- Instant Gaming side
// Accepts a product link (any language) or the bare numeric code, returns the code.
function parseGameId(input) {
  const s = String(input || '').trim();
  if (/^\d{1,7}$/.test(s)) return s;
  const m = s.match(/instant-gaming\.com\/[a-z]{2}\/(\d{1,7})-/i);
  return m ? m[1] : null;
}

const productUrl = id => `${SITE}/it/${id}-/`;

const decodeHtml = s => String(s)
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const toNumber = s => (s == null ? null : Number(String(s).replace(/\s/g, '').replace(',', '.')));

// Reads the product data the page publishes for search engines (schema.org) plus the price box.
function parseProductPage(html, finalUrl) {
  const from = Math.max(0, html.indexOf('itemprop="offers"'));
  const after = html.slice(from);
  const pick = (re, text = html) => { const m = text.match(re); return m ? decodeHtml(m[1]).trim() : null; };

  const name = pick(/itemprop="name"\s+content="([^"]+)"/);
  const price = toNumber(pick(/itemprop="price"\s+content="([\d.,]+)"/, after));
  const currency = pick(/itemprop="priceCurrency"\s+content="([A-Z]{3})"/, after) || 'EUR';
  const availability = pick(/itemprop="availability"\s+content="[^"]*\/(\w+)"/, after);
  const cover = pick(/property="og:image"\s+content="([^"]+)"/);
  const url = pick(/itemprop="url"\s+content="([^"]+)"/, after) || finalUrl;
  const retail = toNumber(pick(/class="retail">\s*([\d.,]+)/, after));
  let discount = toNumber(pick(/class="discounted">\s*-?(\d+)\s*%/, after));
  if (!discount && retail && price && retail > price) discount = Math.round((1 - price / retail) * 100);
  const released = pick(/itemprop="datePublished"\s+content="(\d{4}-\d{2}-\d{2})"/);

  if (!name) throw new Error('pagina del gioco non riconosciuta');
  return { name, price, currency, availability, cover, url, retail, discount: discount || 0, released };
}

async function fetchGame(id) {
  const res = await fetch(productUrl(id), {
    headers: { 'user-agent': USER_AGENT, 'accept-language': 'it-IT,it;q=0.9' },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) throw new Error('gioco non trovato');
  if (!res.ok) throw new Error('Instant Gaming ha risposto ' + res.status);
  return parseProductPage(await res.text(), res.url);
}

const coverCache = new Map(); // url -> data URI
async function fetchCover(url) {
  if (!url) return null;
  if (coverCache.has(url)) return coverCache.get(url);
  // The page links the 616x353 cover; the CDN also serves 380x218, plenty for a 144 px key and half the size.
  const u = new URL(url.replace(/\/616x353\//, '/380x218/'));
  if (u.protocol !== 'https:' || !/(^|\.)(gaming-cdn\.com|instant-gaming\.com)$/i.test(u.hostname)) return null;
  const res = await fetch(u, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 2 * 1024 * 1024) return null;
  const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
  if (coverCache.size > 50) coverCache.clear();
  const uri = `data:${type};base64,${buf.toString('base64')}`;
  coverCache.set(url, uri);
  return uri;
}

// ---------------------------------------------------------------- rendering
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

function formatPrice(game, hideCurrency) {
  if (game.price == null || game.availability === 'OutOfStock') return 'Esaurito';
  const n = game.price.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (hideCurrency) return n;
  const symbol = { EUR: '€', USD: '$', GBP: '£' }[game.currency] || game.currency;
  return `${n} ${symbol}`;
}

function comingSoon(game, now = new Date()) {
  if (!game.released) return null;
  const d = new Date(game.released + 'T00:00:00');
  if (!(d > now)) return null;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Same layout as Steam Price Tracker: cover in the middle, price below,
// discount badge top right, release date bar on top for games not out yet.
function keySvg(game, coverUri, hideCurrency) {
  const price = formatPrice(game, hideCurrency);
  const date = comingSoon(game);
  const sale = game.discount > 0 && !date;
  const coverH = 83;                    // 616x353 cover at 144 px wide
  const coverY = date ? 34 : 18;
  const priceSize = price.length > 9 ? 20 : 25;
  const font = 'font-family="Arial, Segoe UI, sans-serif" font-weight="bold"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs>
    <linearGradient id="bg" x1="100" y1="144" x2="0" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#16161c"/><stop offset="0.35" stop-color="#26262f"/><stop offset="1" stop-color="#4a4a58"/>
    </linearGradient>
  </defs>
  <rect width="144" height="144" fill="url(#bg)"/>
  ${coverUri
    ? `<rect x="0" y="${coverY - 1}" width="144" height="${coverH + 2}" fill="#000"/>
  <image x="0" y="${coverY}" width="144" height="${coverH}" preserveAspectRatio="xMidYMid slice" href="${coverUri}" xlink:href="${coverUri}" xmlns:xlink="http://www.w3.org/1999/xlink"/>`
    : `<text x="72" y="${coverY + 48}" ${font} font-size="15" fill="#ffffff" text-anchor="middle">${esc(game.name.slice(0, 16))}</text>`}
  ${date ? `<rect width="144" height="30" fill="#ff5400"/>
  <text x="72" y="21" ${font} font-style="italic" font-size="16" fill="#ffffff" text-anchor="middle">${esc(date)}</text>` : ''}
  ${sale ? `<rect x="88" y="0" width="56" height="27" fill="#4c6b22"/>
  <text x="116" y="20" ${font} font-style="italic" font-size="17" fill="#beee11" text-anchor="middle">-${game.discount}%</text>` : ''}
  <text x="72" y="133" ${font} font-size="${priceSize}" fill="${sale ? '#beee11' : '#ffffff'}" text-anchor="middle">${esc(price)}</text>
</svg>`;
}

function messageSvg(text) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" fill="#26262f"/>
  <text x="72" y="78" font-family="Arial, Segoe UI, sans-serif" font-weight="bold" font-size="18" fill="#ffffff" text-anchor="middle">${esc(text)}</text>
</svg>`;
}

const svgDataUri = svg => 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');

// --------------------------------------------------------- Stream Deck side
function main(argv) {
  const arg = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const port = arg('-port');
  const pluginUUID = arg('-pluginUUID');
  const registerEvent = arg('-registerEvent');

  const visible = new Map();  // context -> settings
  const updated = new Map();  // context -> time of last successful update
  const presses = new Map();  // context -> long press timer
  let hideCurrency = false;

  const sd = new MiniWS(`ws://127.0.0.1:${port}`);
  const send = obj => sd.send(JSON.stringify(obj));
  const log = message => send({ event: 'logMessage', payload: { message: String(message) } });
  const setImage = (context, image) => send({ event: 'setImage', context, payload: image ? { image, target: 0 } : { target: 0 } });
  const toPI = (context, payload) => send({ event: 'sendToPropertyInspector', context, action: ACTION_UUID, payload });

  async function update(context, force) {
    const settings = visible.get(context);
    if (!settings) return false;
    const id = settings.gameId;
    if (!id) { setImage(context, null); return false; }
    if (!force && updated.has(context) && Date.now() - updated.get(context) < UPDATE_MS) return false;
    try {
      const game = await fetchGame(id);
      const cover = await fetchCover(game.cover).catch(() => null);
      if (!visible.has(context)) return false;
      setImage(context, svgDataUri(keySvg(game, cover, hideCurrency)));
      updated.set(context, Date.now());
      if (game.name !== settings.name || game.url !== settings.url) {
        settings.name = game.name; settings.url = game.url;
        send({ event: 'setSettings', context, payload: settings });
      }
      return game;
    } catch (e) {
      log(`errore aggiornamento ${id}: ${e && e.message ? e.message : e}`);
      if (!updated.has(context)) setImage(context, svgDataUri(messageSvg('Non disponibile')));
      return false;
    }
  }

  const updateVisible = force => { for (const context of visible.keys()) update(context, force); };

  async function chooseGame(context, input) {
    const id = parseGameId(input);
    const settings = visible.get(context) || {};
    if (!id) { toPI(context, { error: 'Incolla il link di un gioco di Instant Gaming oppure il suo codice numerico.' }); return; }
    settings.gameId = id;
    settings.name = '';
    settings.url = productUrl(id);
    visible.set(context, settings);
    updated.delete(context);
    send({ event: 'setSettings', context, payload: settings });
    const game = await update(context, true);
    if (game) toPI(context, { ok: true, name: game.name, price: formatPrice(game, false), url: game.url });
    else toPI(context, { error: 'Gioco non trovato o pagina non leggibile.' });
  }

  sd.on('open', () => {
    send({ event: registerEvent, uuid: pluginUUID });
    send({ event: 'getGlobalSettings', context: pluginUUID });
    setInterval(() => updateVisible(false), 5 * 60 * 1000); // each key refreshes once its hour is up
  });

  sd.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.event === 'didReceiveGlobalSettings') {
      const s = (msg.payload && msg.payload.settings) || {};
      if (!!s.hideCurrency !== hideCurrency) { hideCurrency = !!s.hideCurrency; updateVisible(true); }
      return;
    }
    if (msg.action && msg.action !== ACTION_UUID) return;
    const { context } = msg;
    switch (msg.event) {
      case 'willAppear':
        visible.set(context, (msg.payload && msg.payload.settings) || {});
        update(context, false).then(done => { if (!done && !updated.has(context)) update(context, true); });
        break;
      case 'willDisappear':
        visible.delete(context);
        updated.delete(context);
        break;
      case 'didReceiveSettings':
        visible.set(context, (msg.payload && msg.payload.settings) || {});
        break;
      case 'keyDown':
        if (presses.has(context)) break;
        presses.set(context, setTimeout(() => {
          presses.delete(context);
          send({ event: 'showOk', context });
          updateVisible(true);
        }, LONG_PRESS_MS));
        break;
      case 'keyUp': {
        const timer = presses.get(context);
        if (!timer) break; // long press already handled
        clearTimeout(timer);
        presses.delete(context);
        const s = visible.get(context) || {};
        if (s.gameId) send({ event: 'openUrl', payload: { url: s.url || productUrl(s.gameId) } });
        break;
      }
      case 'sendToPlugin':
        if (msg.payload && msg.payload.chooseGame !== undefined) chooseGame(context, msg.payload.chooseGame);
        break;
      default:
        break;
    }
  });

  sd.on('error', e => console.error('errore Stream Deck', e));
  sd.on('close', () => process.exit(0));
}

if (process.argv.includes('-port')) main(process.argv);

module.exports = { parseGameId, productUrl, parseProductPage, fetchGame, fetchCover, keySvg, formatPrice, comingSoon, svgDataUri };
