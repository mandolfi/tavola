# Settimana, spesa e casa

## Perché
Il giro della famiglia è fisso, e l'app deve seguirlo:

| Quando | Cosa si fa | Dove |
|---|---|---|
| Giovedì | piano della prossima settimana, ordini online | Settimana → Prossima, Spesa |
| Venerdì | arriva la spesa online | A casa |
| Sabato mattina | spesa al supermercato | Spesa → checklist |
| Sabato pomeriggio | chiusura della settimana e controllo di casa | Settimana |

Una settimana va da **sabato a cena** a **sabato a pranzo**.

## 1. Famiglia
"Chi mangia quando" è solo il default. Le modifiche fatte nella settimana valgono
solo per quella settimana e non toccano la famiglia. "Le tue ricette" resta com'è.

## 2. Settimana
- Due viste: **Questa** (quella che si sta mangiando) e **Prossima** (quella in preparazione).
- Righe da sabato (cena) a sabato (colazione e pranzo), colonne colazione, pranzo, cena.
- In entrambe si aggiunge o toglie una persona da un pasto, anche da uno vuoto.
  Cambia solo quel pasto, non tutto il piano.
- In **Questa**, ogni pasto ha il pulsante **Mangiato** (annullabile). Segna il
  consumo degli ingredienti. Un avanzo non consuma niente: è già stato contato
  quando si è cucinato. Sale, olio e simili non si contano.
- **Chiudi la settimana** (sostituisce "Nuova settimana"):
  1. mostra i pasti non segnati, già spuntati come mangiati; si tolgono quelli saltati;
     le colazioni fisse si contano da sole;
  2. se c'è spesa fatta e non ancora caricata in casa, la propone;
  3. apre il **controllo di casa**;
  4. salva: la prossima diventa questa, la prossima resta vuota.
- Niente si cancella finché non si preme "Salva" al punto 4.

## 3. A casa
- **Controllo di casa:** la griglia di oggi con due quantità per riga:
  "Adesso" (stima, modificabile) e "Una settimana fa" (fissa; "—" la prima volta).
  Si apre alla chiusura e anche quando si vuole.
- Stima = quello che c'era + quello che è stato caricato − quello che è stato mangiato.
- **È arrivata la spesa online:** elenco di ciò che è stato ordinato, con quantità
  modificabili, e un pulsante per aggiungerlo. Ogni riga si carica una volta sola.

Il giovedì, per la spesa della prossima, "quello che ho a casa" è la scorta di
oggi **meno i pasti di questa settimana non ancora mangiati**.

## 4. Spesa: prima lista (decidere e ordinare)
Riguarda la prossima settimana. Una riga per ingrediente, con sotto in piccolo le ricette.

Colonne: Serve · Da casa · Picnic · Knuspr · Supermercato · Non compro.

- "Da casa" è attivo quando c'è scorta. Se basta, non si compra niente; se non basta,
  il resto va nel negozio scelto. Si può disattivare e comprare tutto.
- "Non compro": la ricetta si fa senza, e il pasto lo dice.
- Pulsanti "Il più conveniente", "Tutto da Picnic", "Tutto da Knuspr".
- Sotto i pulsanti, una griglia di totali che si aggiorna a ogni scelta:

| | Picnic | Knuspr | Totale |
|---|---|---|---|
| Proposta iniziale | | | |
| Adesso | | | |

  La "proposta iniziale" è quella calcolata al confronto prezzi (il più conveniente)
  e resta ferma. Consegna e minimi d'ordine non sono compresi.
- **Aggiungi al carrello Picnic**, **Aggiungi al carrello Knuspr**, **Rivedi lista spesa**.

### Prodotti giusti
- Un prodotto scelto (anche cercandolo a mano) viene ricordato per quell'ingrediente.
- Se l'app non è sicura (reparto sbagliato, formato non confrontabile, nome che non
  corrisponde), la riga dice **Da scegliere** e non entra nei totali.
- Peso medio per pezzo (es. 1 cetriolo ≈ 400 g) per convertire grammi e pezzi.

### Carrello Knuspr
Knuspr non accetta un collegamento diretto da Tavola. Il tentativo previsto:
collegamento in cui si copia e incolla un indirizzo nell'app. **Non è verificato**
che poi il carrello si riempia. Se non funziona resta la lista con i link e il
pulsante "Ho ordinato". È un passo a parte, alla fine.

## 5. Spesa: seconda lista (checklist al supermercato)
Stesse righe della prima, pensata per il telefono, per reparto.

| Scelta | Stato |
|---|---|
| nel carrello Picnic / Knuspr | spuntato, "comprato da Picnic/Knuspr" |
| non compro | spuntato, "non comprare" |
| abbastanza a casa | spuntato, "già a casa" |
| da comprare al supermercato | non spuntato |
| scelto per un negozio online ma non ordinato | non spuntato, "da ordinare" |

- Filtro **Da comprare**: solo le righe del supermercato, **comprese quelle già spuntate**.
- Filtro **Non spuntati**: quello che manca.
- Alla fine: **Aggiungo queste quantità a casa?** (precompilate, modificabili).

## Vincoli
- Anteprima e versione online usano gli stessi dati: i dati già salvati devono
  restare leggibili; il piano attuale diventa "Questa settimana".
- Italiano, inglese e tedesco, come oggi. Niente costi di AI.

## Fuori da questo lavoro
Qualità del menù (tempi di cucina, avanzi realistici, prima quello che c'è a casa).
È il passo successivo.

## Strade considerate
| Strada | Pro | Contro | Scelta |
|---|---|---|---|
| Correggere solo la ricerca prodotti | veloce | non risolve il giro settimanale né le scorte | no |
| Rifare l'app | pulito | già provato e scartato | no |
| Partire dalla versione attuale e cambiare Settimana, Spesa, A casa | tiene ciò che va bene | più passi | **sì** |

## Ordine dei passi
Ognuno si prova da solo prima del successivo.
1. Due settimane e presenze solo per la settimana.
2. Prodotti giusti e prima lista con i totali.
3. Checklist e carico in casa.
4. Mangiato, chiusura e controllo di casa.
5. Carrello Knuspr.

## Deciso da me (da controllare)
- Una riga per ingrediente, senza raggruppare per ricetta.
- Alla chiusura i pasti non segnati contano come mangiati.
- Al supermercato la quantità proposta per "A casa" è quella che serviva, arrotondata
  alla confezione.
