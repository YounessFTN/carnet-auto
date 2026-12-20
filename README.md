# Carnet Auto

Estensione per Chrome che salva gli annunci di [Subito.it](https://www.subito.it), a mano o in automatico, e li prepara per l'analisi con un'IA (ChatGPT, Claude, Gemini…).

È pensata per chi cerca un'auto usata: sfogli i risultati come sempre, l'estensione raccoglie prezzo, chilometri, anno e caratteristiche, e alla fine hai un elenco pulito da confrontare.

> Strumento personale, non affiliato a Subito. Interfaccia in italiano e in francese.

<p align="center"><img src="docs/pannello.png" width="380" alt="Pannello laterale di Carnet Auto con pagine lette, prezzo mediano e testo per l'IA"></p>
<p align="center"><sub>Annunci di esempio.</sub></p>

## Cosa fa

- **Salva gli annunci mentre navighi.** Ogni pagina di risultati che apri viene letta e aggiunta al taccuino.
- **Raccoglie tutto da sola, se vuoi.** Un pulsante apre una dopo l'altra le pagine della ricerca e le schede degli annunci. Puoi fermarla quando vuoi.
- **Completa le schede.** Aprendo un singolo annuncio si aggiungono la scheda tecnica, gli optional e la descrizione.
- **Tiene il conto delle pagine.** Vedi quali pagine della ricerca hai già letto e apri la successiva con un clic.
- **Riassume la ricerca.** Prezzo mediano, chilometraggio mediano e numero di schede complete.
- **Segnala i cambi di prezzo.** Se un annuncio già salvato cambia prezzo, quello precedente resta registrato nelle esportazioni.
- **Prepara il testo per l'IA.** Un clic copia la tua domanda insieme a tutti gli annunci, con una stima dei token.
- **Esporta i dati** in testo per IA (`.md`), CSV per Excel o JSON.

## Installazione

L'estensione si installa manualmente. Serve Chrome 116 o successivo.

1. Scarica il progetto: **Code → Download ZIP**, poi estrai l'archivio.
2. Apri `chrome://extensions`.
3. Attiva la **Modalità sviluppatore**, in alto a destra.
4. Clicca su **Carica estensione non pacchettizzata** e scegli la cartella che contiene `manifest.json`.
5. Fissa l'icona di Carnet Auto nella barra degli strumenti.

Non spostare né eliminare la cartella dopo l'installazione: Chrome carica l'estensione da lì.

## Come si usa

1. Clicca sull'icona per aprire il pannello laterale.
2. Fai una ricerca di auto su Subito.it. Gli annunci della pagina compaiono nel pannello.
3. Apri le altre pagine con **Apri la pagina…**, una alla volta.
4. Apri gli annunci più interessanti per completarne la scheda.
5. Scrivi la tua domanda, clicca su **Copia per l'IA** e incolla il testo nella tua IA, oppure esporta il file.

Se Subito.it era già aperto al momento dell'installazione, ricarica la pagina.

### Raccolta automatica

1. Apri una ricerca su Subito.it e restringila con i filtri: più è precisa, meno pagine ci sono da leggere.
2. Clicca su **Raccogli tutto (pagine + schede)**. La raccolta parte dalla pagina aperta e prosegue fino all'ultima.
3. Lascia aperta la scheda del browser in cui l'hai avviata. Puoi continuare a lavorare nelle altre.
4. Per interromperla clicca su **Ferma la raccolta**: i dati già salvati restano.

Le pagine si aprono una alla volta, con una pausa di 3 secondi dopo ogni lettura. Le schede già complete non vengono riaperte, quindi se riavvii la raccolta riprendi da dove eri rimasto. Se Subito.it smette di rispondere normalmente, la raccolta si ferma da sola.

> **Attenzione:** le condizioni d'uso di Subito.it possono vietare la raccolta automatica e il sito può limitare o bloccare l'accesso. Verificale prima di usarla: la responsabilità è tua.

### Lingua

Il pannello si apre in francese se il browser è in francese, altrimenti in italiano. Puoi cambiare lingua in qualsiasi momento con **IT / FR** in alto: la scelta viene ricordata e vale anche per i nomi delle colonne nelle esportazioni. I testi degli annunci restano in originale.

## Dati e privacy

- Gli annunci restano nel tuo browser (`chrome.storage.local`). Non c'è alcun server, account o sistema di statistiche.
- L'estensione legge le pagine aperte nel browser. Naviga da sola soltanto se avvii la raccolta automatica, e solo su Subito.it. Il pannello carica le miniature delle foto dal sito di immagini di Subito.
- I numeri di telefono e gli indirizzi e-mail riconosciuti nelle descrizioni vengono nascosti. Il riconoscimento è automatico e può non coprire ogni formato.
- Il nome dei venditori privati non viene salvato. Per i professionisti si conserva il nome del negozio.
- Il testo arriva a un'IA solo se sei tu a incollarlo.

Puoi cancellare tutto in qualsiasi momento con **Svuota**, in alto nel pannello.

### Permessi richiesti

| Permesso | Perché |
| --- | --- |
| `storage`, `unlimitedStorage` | Salvare gli annunci nel browser |
| `sidePanel` | Mostrare il pannello laterale |
| Accesso a `www.subito.it` | Leggere gli annunci delle pagine aperte |

## Struttura del codice

JavaScript puro, senza dipendenze né fase di compilazione.

| File | Ruolo |
| --- | --- |
| `page.js` | Legge l'elenco di annunci già mostrato dalla pagina |
| `content.js` | Salva gli annunci e gestisce la raccolta automatica |
| `parse.js` | Trasforma i dati in schede ordinate e nasconde i contatti |
| `export.js` | Genera testo per IA, CSV e JSON |
| `i18n.js`, `_locales/` | Testi in italiano e in francese |
| `panel.html`, `panel.css`, `panel.js` | Pannello laterale |
| `test/` | Test di prestazioni |

### Test di prestazioni

Servono solo Node e Chrome, nessuna dipendenza da installare:

```bash
node test/perf.js
```

Il test apre l'estensione in un Chrome temporaneo, la riempie con 1000 e poi 5000 annunci finti e misura apertura del pannello, lavoro per ogni scheda letta, blocchi, ricerca e memoria. Non contatta Subito e non tocca il tuo profilo. Se un limite è superato, termina con un errore. Con `--ext cartella` si misura un'altra versione, per confrontarle. Se Chrome non è nella posizione abituale, indica il percorso con la variabile `CHROME`.

## Limiti

L'estensione dipende dalla struttura delle pagine di Subito.it: se il sito cambia, la lettura può smettere di funzionare finché il codice non viene aggiornato. Usala nel rispetto delle condizioni d'uso del sito.

## Crediti

Il carattere [Fira Sans](fonts/LICENSE-FiraSans.txt) è distribuito con licenza SIL Open Font License 1.1.
