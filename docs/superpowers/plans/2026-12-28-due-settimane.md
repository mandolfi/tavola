# Passo 1: due settimane e presenze per settimana

**Goal:** Settimana mostra "Questa" e "Prossima"; le presenze cambiate in una settimana non toccano la famiglia; la settimana va da sabato sera a sabato a pranzo.
**Architecture:** `state.slots` resta la settimana in corso (dati salvati leggibili). La prossima e le eccezioni di presenza sono campi nuovi. La griglia lavora su una "vista" di una settimana, così non cambia il modo in cui legge e scrive.
**Spec:** docs/superpowers/specs/2026-12-28-settimana-spesa-casa-design.md

## Review Focus
- Piano salvato prima della modifica: resta visibile come "Questa"; un avanzo diventato impossibile col nuovo ordine diventa piatto cucinato.
- Versione online (vecchia) che salva lo stesso stato: non perde la prossima settimana.
- Aggiungere una persona a un pasto vuoto non cambia nessun altro pasto.
- Persona tolta da un pasto: "Rigenera" non la rimette.
- Persona eliminata dalla famiglia: le sue eccezioni non rompono niente.

## Task 1: ordine sabato → sabato
Files: `src/lib/week-order.ts` (new), `src/lib/core.ts`, `src/lib/grocery.ts`, `tests/week-order.test.ts`.
Produces: `weekPos(day, meal): number` (Sab cena 0, Dom 1 … Ven 6, Sab colazione/pranzo/merenda 7); `WEEK_ROWS: {day, meals}[]`.
Generatore, avanzi e ordine della spesa usano `weekPos` al posto di `day`.

## Task 2: stato delle due settimane
Files: `src/lib/weeks.ts` (new), `src/lib/state.ts`, `tests/weeks.test.ts`.
Produces: `weekPersons(persons, overrides)`, `weekView(state, which)`, `mergeWeek(state, view, which)`, `planNextWeek(state, weather)`, `closeWeek(state)`, `addPersonToMeal(view, day, meal, personId)`.
`presenceKey = "day-meal-personId"`. `new-week.ts` e il suo test spariscono.

## Task 3: schermata
Files: `TavolaApp.tsx`, `WeekGrid.tsx`, `i18n.ts`.
Selettore Questa/Prossima, "Prepara la prossima settimana", "Chiudi la settimana" (per ora senza controllo di casa: passo 4), righe in ordine `WEEK_ROWS`, "+ chi mangia" anche sui pasti vuoti. La spesa usa la prossima se esiste, altrimenti questa.
Verifica: test, tsc, lint, build, prova nel browser (desktop e telefono).
