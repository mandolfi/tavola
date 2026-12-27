# Tavola

Il menu della settimana per la famiglia, dalla dispensa alla spesa.

1. **A casa** (giovedì): si corregge cosa c'è e si preme "Fai il menu".
2. **Menu**: sette cene da sabato a venerdì; si cambia ciò che non va e si approva.
3. **Spesa**: carrello Picnic (consegna venerdì), poi lista per il supermercato (sabato).

Il menu è calcolato a regole, senza AI e senza costi. "Chiedi idee" prepara un testo da incollare in Claude; l'app non chiama nessun servizio AI.

## Avvio

    npm install
    npm run dev

Senza variabili d'ambiente è la modalità prova: i dati restano nel browser.

## Online (Vercel + Neon)

Variabili come in `.env.example`. Si accede con email o Google; l'altro genitore entra nella stessa famiglia con il codice (Altro, Regole e dati). Le tabelle si creano da sole.

I dati salvati dalla versione precedente vengono convertiti al primo accesso; l'originale resta nella colonna `legacy` di `household_state`.

## Regole del codice

- `src/lib/planner.ts`: allergie e "non piace" non si violano mai; il resto è in ordine di priorità.
- Un salvataggio non sovrascrive quello di un altro dispositivo; un errore di caricamento non salva nulla.
- Nel codice e nei test solo dati inventati.

## Controlli

    npm test && npm run typecheck && npm run build

## Non ancora provato dal vivo

Picnic con un account vero (accesso non ufficiale: può smettere di funzionare).
