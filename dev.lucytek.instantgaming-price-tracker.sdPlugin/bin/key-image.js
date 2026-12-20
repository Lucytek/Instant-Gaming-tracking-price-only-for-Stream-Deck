'use strict';
// Immagine del tasto: copertina, prezzo, sconto e data di uscita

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

module.exports = { keySvg, messageSvg, formatPrice, comingSoon, svgDataUri };
