'use strict';
// Instant Gaming Price Tracker - plugin Stream Deck senza dipendenze esterne.
// Mostra su un tasto copertina, prezzo e sconto di un gioco scelto su Instant Gaming.
// Idea e aspetto del tasto ispirati a "Steam Price Tracker" di Lorena García (the_ca11), licenza MIT.
// Questo file riceve gli eventi di Stream Deck e aggiorna i tasti.

const MiniWS = require('./websocket');
const { parseGameId, productUrl, parseProductPage, fetchGame, fetchCover } = require('./instant-gaming');
const { keySvg, messageSvg, formatPrice, comingSoon, svgDataUri } = require('./key-image');

const ACTION_UUID = 'dev.lucytek.instantgaming-price-tracker.tracker';
const UPDATE_MS = 60 * 60 * 1000;   // aggiornamento automatico: ogni ora
const LONG_PRESS_MS = 500;          // pressione lunga: aggiorna tutto subito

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
