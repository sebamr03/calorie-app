# Segmenti

Launcher Android minimal: sfondo nero, scritte a segmenti sottili (font disegnato nel codice, con diagonali).

- In alto a destra: suoneria (VIB / MUTO / DND), WIFI, rete (5G/4G/3G/2G o AEREO), segnale, batteria (+ = in carica).
- Ora grande (toccala per l'Orologio) e data.
- Sotto: app e cartelle, con i nomi che vuoi tu.

## Come si usa

- **Tocca** un'app per aprirla, una cartella (`NOME >`) per entrarci; `< NOME` o il tasto indietro per uscire.
- **Tieni premuta** un'app: rinomina, sposta, metti in cartella, rimuovi.
- **Tieni premuta** una cartella: apri, rinomina, sposta, elimina (le app tornano in home).
- **Tieni premuto lo sfondo**: aggiungi/togli app, nuova cartella, colore, sfondo nero, launcher predefinito. Dentro una cartella: aggiungi/togli app della cartella.
- **Scorri verso il basso** per le notifiche.

## Compilazione

Il workflow `build-launcher.yml` compila a ogni modifica in `launcher/` e pubblica `Segmenti.apk` nelle Releases (tag `launcher-N`).
