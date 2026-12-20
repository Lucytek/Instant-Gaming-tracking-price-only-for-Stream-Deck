'use strict';
// Lettura di gioco, prezzo e copertina dalle pagine pubbliche di Instant Gaming

const SITE = 'https://www.instant-gaming.com';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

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

module.exports = { parseGameId, productUrl, parseProductPage, fetchGame, fetchCover };
