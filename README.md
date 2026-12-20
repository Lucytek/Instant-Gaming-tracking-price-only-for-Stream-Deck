<p align="center">
  <img src="assets/logo-512.png" alt="Logo Instant Gaming Price Tracker" width="160">
</p>

# Instant Gaming tracking price (only for Stream Deck)

Plugin per Elgato Stream Deck che mostra su un tasto il prezzo attuale di un gioco su
Instant Gaming: copertina, prezzo e percentuale di sconto. Tieni d'occhio gli sconti e non
perdere un affare!

## Funzionalità

- Scegli tu il gioco per ogni tasto (link della pagina o codice numerico)
- Copertina del gioco, prezzo (in verde quando è scontato) e badge con lo sconto
- Data di uscita per i giochi non ancora usciti
- Aggiornamento automatico ogni ora
- **Pressione:** apre la pagina del gioco su Instant Gaming
- **Pressione lunga:** aggiorna subito tutti i prezzi visibili
- Opzione per nascondere il simbolo della valuta
- Nessuna dipendenza esterna: solo il Node.js incluso in Stream Deck

## Installazione

Scarica `instantgaming-price-tracker.streamDeckPlugin` dalla pagina
[Releases](https://github.com/Lucytek/Instant-Gaming-tracking-price-only-for-Stream-Deck/releases/latest) e aprilo con un doppio
clic: Stream Deck lo installa da solo.

## Uso

1. Trascina l'azione **Instant Gaming Price Tracker → Prezzo gioco** su un tasto.
2. Cerca il gioco su Instant Gaming (c'è il link *Cerca su Instant Gaming* nelle impostazioni del tasto).
3. Copia il link della pagina del gioco e incollalo nel campo **Gioco**.

## Creare il pacchetto

Il pacchetto `.streamDeckPlugin` è un archivio zip della cartella `.sdPlugin`. Per crearlo:

```powershell
.\build.ps1
```

## Struttura

I file del plugin sono in `dev.lucytek.instantgaming-price-tracker.sdPlugin/`:

| File | Ruolo |
|---|---|
| `manifest.json` | Definizione del plugin |
| `bin/plugin.js` | Eventi di Stream Deck e aggiornamento dei tasti |
| `bin/instant-gaming.js` | Lettura di prezzo e copertina da Instant Gaming |
| `bin/key-image.js` | Disegno del tasto |
| `bin/websocket.js` | Client WebSocket minimo |
| `pi/pi.html` | Impostazioni del tasto |

## Crediti

Idea e aspetto del tasto ispirati a
[Steam Price Tracker](https://github.com/theca11/steam-price-tracker) di Lorena García (the_ca11),
rilasciato con licenza MIT.

## Disclaimer

Progetto personale e non ufficiale, non affiliato a Instant Gaming né a Elgato.
Il plugin legge le pagine pubbliche dei giochi, una volta all'ora per ogni tasto.
Sviluppato da [Lucytek](https://github.com/Lucytek).
