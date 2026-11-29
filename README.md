# Calorie – app Android per tracciare calorie e macro

- Diario giornaliero diviso per pasti (colazione, pranzo, spuntini, cena)
- Target giornalieri di kcal, proteine, grassi e carboidrati con barre di avanzamento
- Scansione del codice a barre → dati da Open Food Facts (salvati in locale dopo il primo uso)
- Ricerca per nome su ~130 alimenti generici con porzioni (cucchiaio, scatoletta, uovo, fetta…) e su Open Food Facts
- Spunta giornaliera della creatina con gli ultimi 7 giorni
- Peso giornaliero con BMI (scala colorata) e grafico con media mobile
- Pasti salvati: salva un pasto dal diario e riaggiungilo con un tocco
- Ricette / meal prep: ingredienti + numero di porzioni (+ peso cotto facoltativo), poi si registra "1 porzione"
- Alimenti personalizzati (kcal, proteine, grassi, carbo per 100 g + porzione)
- Grafico ultimi 7 giorni, backup/ripristino in JSON

## Ottenere l'APK (senza installare nulla sul PC)

1. Crea un account su github.com (gratis) e un nuovo repository **privato** (es. `calorie-app`).
2. Nel repository: **Add file → Upload files**, trascina **il contenuto** di questa cartella
   (inclusa la cartella nascosta `.github`; se il browser non la carica, crea a mano il file
   `.github/workflows/build-apk.yml` copiandone il contenuto) e premi **Commit**.
3. Vai nella scheda **Actions**: parte "Build APK" (~5 minuti).
4. Al termine, dalla pagina principale del repo apri **Releases** → scarica `Calorie.apk` dal telefono.
5. Apri il file sul telefono e consenti "Installa app sconosciute" per il browser/gestore file.

Ogni modifica caricata su GitHub genera una nuova release che si installa sopra la precedente
**senza perdere i dati** (la chiave di firma è fissa: `android/app/calorie.keystore`; tieni il repo privato).

## Sviluppo in locale (facoltativo)

```
npm install
npm run sync        # build + copia in android/
npx cap open android  # apre Android Studio per compilare/avviare
```

Per provare l'interfaccia nel browser: `npm run build` e servi la cartella `www/`
(la scansione nel browser chiede il codice a mano).
