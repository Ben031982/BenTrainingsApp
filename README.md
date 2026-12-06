# Training

Eigene Trainings-App als PWA fürs iPhone: Pläne als JSON importieren, Sätze abhaken, Pausentimer, Verlauf je Übung, Export für die Auswertung mit Claude. Alle Daten bleiben auf dem Gerät.

- Konzept: [KONZEPT.md](KONZEPT.md)
- Datenformat (für das Claude-Projekt „Fitnesscoach“): [DATENFORMAT_FITNESSCOACH.md](DATENFORMAT_FITNESSCOACH.md)
- Bildschirmskizzen: [skizzen.html](skizzen.html)

## Aufbau

Reines HTML, CSS und JavaScript (ES-Module), kein Build-Schritt.

| Datei | Inhalt |
|---|---|
| `index.html`, `manifest.webmanifest`, `icons/` | App-Hülle und Home-Bildschirm-Symbol |
| `sw.js` | Service Worker für den Offline-Betrieb. Bei jeder neuen Version `CACHE` hochzählen |
| `js/model.js` | Datenlogik: Prüfen, Importieren, Vorschläge, Vorbelegung, Export (ohne DOM) |
| `js/db.js` | Speicher in IndexedDB |
| `js/timer.js` | Ton, Bildschirm anlassen, Übergabe an den iOS-Timer per Kurzbefehl |
| `js/log.js` | Lokales Protokoll (letzte 300 Einträge) |
| `js/app.js` | Oberfläche |
| `tests.html` | Tests der Datenlogik, im Browser öffnen |

## Lokal starten

```
python -m http.server 8765
```

Dann `http://localhost:8765/` öffnen (Tests: `http://localhost:8765/tests.html`). Der Service Worker wird nur unter HTTPS registriert, lokal lädt die App also immer den aktuellen Stand.

## Aufs iPhone

Über GitHub Pages veröffentlichen, die Adresse in Safari öffnen, dann Teilen → „Zum Home-Bildschirm“.
