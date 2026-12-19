# Datenformat der Trainings-App, Version 1

**Stand: App 3.3, 19.12.2026.** Ersetzt jede ältere Fassung dieser Datei. „Version 1“ ist die Version des Datenformats (Abschnitt 9), nicht die der App.

Diese Datei beschreibt, wie die Trainings-App Pläne, Trainings, Ernährungstagebuch und Körpermessungen als JSON speichert, importiert und exportiert. Sie ist für das Claude-Projekt **Fitnesscoach** geschrieben: Lade sie dort als Projektwissen hoch. Dann kann der Fitnesscoach

1. **neue Trainingspläne** im App-Format erzeugen,
2. **Exporte aus der App lesen** und auswerten,
3. **alte Gainsfire-Trainings** (PDF-Berichte) in das App-Format umwandeln.

Beispieldateien liegen im Ordner `beispiele/`:

- `plan-wiedereinstieg-2026-12.json` – Plan A und Plan B ab 6.12.2026
- `plan-unterwegs-beispiel.json` – Training ohne Geräte: ohne Gewicht, mit Band und auf Zeit
- `gainsfire-import-beispiel.json` – zwei Gainsfire-Trainings, umgewandelt

---

## 1. Grundregeln (für Claude verbindlich)

- Eine Datei ist **ein JSON-Objekt**, UTF-8, ohne Kommentare und ohne Komma nach dem letzten Element.
- Gib die Datei als **genau einen Codeblock** mit der Kennung `json` aus. Im Codeblock steht nichts außer dem JSON, damit Ben ihn mit einem Tipp kopieren und in die App einfügen kann.
- Feldnamen sind englisch, Anzeigetexte (`name`, `note`) deutsch.
- **Gewichte** sind Zahlen in kg mit Punkt als Dezimaltrenner: `12.5`, nicht `"12,5"` und nicht `"12,5 kg"`.
- **Wiederholungen** sind ganze Zahlen.
- **Ausdauer** (z. B. Laufband, Rudergerät): Dauer in Minuten (`minutes`), Steigung in Prozent (`inclinePct`), Tempo in km/h (`speedKmh`), Widerstandsstufe (`damper`), Schlagzahl (`strokesPerMin`), Strecke in Metern (`distanceM`), alles als Zahlen mit Punkt: `9.5`, nicht `"9,5 %"`. Siehe Abschnitt 4a.
- **Datum** ohne Uhrzeit: `"2026-12-06"`. **Zeitpunkt**: ISO 8601 mit Zeitzone Europe/Berlin, also `"2026-12-08T17:32:00+01:00"` im Winter, `+02:00` im Sommer.
- **IDs** sind kleingeschrieben, nur `a-z`, `0-9` und `-`. Umlaute werden umschrieben (`ä→ae`, `ö→oe`, `ü→ue`, `ß→ss`). Beispiel: `schraegbank-kh`.
- **IDs bleiben für immer gleich.** Die App ordnet den Verlauf einer Übung über ihre `id` zu. Wer eine bestehende Übung mit neuer ID anlegt, zerreißt ihren Verlauf. Verwende deshalb immer die IDs aus dem letzten Export.
- Unbekannte Felder ignoriert die App. Fehlende optionale Felder sind erlaubt.

---

## 2. Aufbau einer Datei

Alle Dateien haben denselben Rahmen. Je nach Zweck sind nur einige Abschnitte gefüllt:

```json
{
  "format": "trainingsapp",
  "version": 1,
  "exportedAt": "2026-12-06T10:00:00+01:00",
  "source": "fitnesscoach",
  "range": { "from": "2026-11-08", "to": "2026-12-06" },
  "exercises": [],
  "plans": [],
  "sessions": [],
  "foodLog": [],
  "measurements": []
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `format` | ja | immer `"trainingsapp"` |
| `version` | ja | immer `1` |
| `exportedAt` | ja | Zeitpunkt, an dem die Datei erzeugt wurde |
| `source` | ja | Wer die Datei erzeugt hat: `"app"`, `"fitnesscoach"` oder `"gainsfire"` |
| `range` | nein | Zeitraum der enthaltenen Trainings, Tagebucheinträge und Messungen (nur in App-Exporten) |
| `exercises` | nein | Übungskatalog, siehe Abschnitt 3 |
| `plans` | nein | Trainingspläne, siehe Abschnitt 4 |
| `sessions` | nein | Absolvierte Trainings, siehe Abschnitt 5 |
| `foodLog` | nein | Ernährungstagebuch, siehe Abschnitt 5a |
| `measurements` | nein | Körpermessungen, siehe Abschnitt 5b |
| `photos` | nein | Tage mit Fortschrittsfotos, ohne Bilder, siehe Abschnitt 5c (nur in App-Exporten) |

Wofür welche Abschnitte gebraucht werden:

| Zweck | `exercises` | `plans` | `sessions` | `foodLog`, `measurements` |
|---|---|---|---|---|
| Neuer Plan vom Fitnesscoach | alle Übungen des Plans | der neue Plan | – | – |
| Export für die Auswertung | alle vorkommenden Übungen | alle aktiven Pläne | Trainings im Zeitraum | Einträge im Zeitraum |
| Gainsfire-Umwandlung | alle vorkommenden Übungen | – | die alten Trainings | – |
| Komplettsicherung | alle | alle | alle | alle |

---

## 3. `exercises` – Übungskatalog

Jede Übung steht genau einmal im Katalog. Pläne und Trainings verweisen nur über `exerciseId` darauf.

```json
{
  "id": "schraegbank-kh",
  "name": "Schrägbank KH",
  "load": "perHand",
  "stepKg": 2.5,
  "aliases": ["Schrägbankdrücken mit Kurzhanteln"],
  "note": ""
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Dauerhafte ID (Regeln siehe oben) |
| `name` | ja | Kurzer Anzeigename in der App |
| `kind` | nein | `"strength"` (Kraftübung, Standard) oder `"cardio"` (Ausdauer, z. B. Laufband, siehe Abschnitt 4a) |
| `load` | ja, außer bei `cardio` | Wie das Gewicht gemeint ist, siehe unten. Bei Ausdauer-Übungen weglassen |
| `perSide` | nein | `true` = die Übung wird Seite für Seite gemacht, links und rechts werden getrennt erfasst (ab App 2.5, siehe unten). Nur bei Kraftübungen. Lässt du das Feld später weg, bleibt die Markierung erhalten; abschalten mit `false` |
| `timed` | nein | `true` = Übung auf Zeit, z. B. Unterarmstütz (ab App 3.0, Abschnitt 4b). Nicht zusammen mit `perSide`. Lässt du das Feld später weg, bleibt die Markierung erhalten |
| `stepKg` | nein | Kleinster Gewichtssprung am Gerät für die +/–-Tasten. Standard: `2.5` |
| `aliases` | nein | Andere Namen derselben Übung, z. B. aus Gainsfire. Nur für die Zuordnung beim Import |
| `setup` | nein | Setzt **nur Ben in der App**: seine Geräte-Einstellung als Freitext, z. B. „Sitz 4, Rückenpolster 2“. Steht bei jedem Training über der Übung. Der Fitnesscoach übernimmt das Feld aus dem letzten Export unverändert oder lässt es weg (dann bleibt der Wert in der App erhalten) |
| `note` | nein | Dauerhafter Hinweis zur Übung, z. B. Technik. Steht im Training bei der Übung, seit App 2.1 auch dann, wenn die Übung im Plan eine eigene `note` hat |
| `image` | nein | **Nicht vom Fitnesscoach.** Zeichnung der Übung als SVG-Text, gepflegt von Claude Code im Grafikkatalog (Abschnitt 3a). Lass das Feld weg; die App behält das vorhandene Bild |

### 3a. Übungsbilder

Zu jeder Übung kann die App eine Zeichnung zeigen: eine Strichfigur mit Startstellung (grau) und Endstellung (orange). Tippen vergrößert sie, darunter steht der Technik-Satz (`note`). Die Zeichnungen erstellt **Claude Code**, nicht der Fitnesscoach, damit alle gleich aussehen. Sie liegen im Grafikkatalog `grafiken/uebungsbilder.json` neben der App; Ben holt sie in der App unter „Daten“ → „Bilder aktualisieren“.

**Neue Übung im Plan:** Schreib unter den Codeblock je neuer Übung (auch neue Ersatzübungen) eine kurze Bildbeschreibung. Ben gibt sie an Claude Code weiter, der die Zeichnung ergänzt. Bis dahin zeigt die App „Bild suchen“.

```
Bild: kh-bankdruecken-flach (Kurzhantel-Bankdrücken flach)
Start: liegt auf der Flachbank, Hanteln seitlich auf Brusthöhe
Ende: Arme über der Brust gestreckt
Technik: Schulterblätter zusammen, Ellbogen etwa 45° zum Körper
Gerät: Flachbank, Kurzhanteln
```

Bei ungewöhnlichen Geräten das Modell nennen (z. B. „Hammer-Strength-Sitzmaschine, Rolle hinter dem oberen Rücken“).

**`load`** – was die eingetragene Zahl bedeutet:

| Wert | Bedeutung | Beispiel |
|---|---|---|
| `"total"` | Gewicht, das am Gerät oder an der Stange eingestellt ist | Beinpresse 100 kg |
| `"perHand"` | Gewicht **einer** Kurzhantel | Bizepscurls 10 kg je Hand → `10` |
| `"bodyweight"` | Nur Körpergewicht, kein `weightKg` (ab App 3.0, Abschnitt 4b) | Liegestütze |
| `"band"` | Widerstandsband, kein `weightKg`, Stufe in `band` (ab App 3.0, Abschnitt 4b) | Rudern mit Band |
| `"bodyweightPlus"` | Zusatzgewicht zum Körpergewicht, `0` = ohne | Klimmzüge +5 kg (für später vorgesehen) |

Für Volumenberechnungen gilt: Bei `perHand` zählt das Gewicht doppelt (zwei Hanteln). Ausnahme sind Sätze mit `repsLeft` und `repsRight`, siehe unten.

**Einseitige Übungen** (`"perSide": true`, ab App 2.5): für Übungen, die Ben mit einem Arm oder Bein nach dem anderen macht.

```json
{ "id": "seitheben-kabel", "name": "Seitheben Kabel", "load": "total", "perSide": true }
```

- **Im Plan** gelten `repsMin` und `repsMax` **je Seite**. `sets` zählt beide Seiten zusammen als einen Satz: `"sets": 3` heißt dreimal links und dreimal rechts.
- **Im Training** gibt es ein gemeinsames Gewicht und zwei Felder für die Wiederholungen. Ben hakt einmal ab, wenn beide Seiten fertig sind; danach läuft eine Pause. `effort` gilt für den ganzen Satz.
- **Es zählt die schwächere Seite:** für Bestwerte, Doppelprogression und die Vorbelegung beim nächsten Training. Beide Seiten starten also mit dem Wert der schwächeren.
- **`id` behalten oder neu?** Behalten, wenn die Gewichte vergleichbar bleiben, z. B. Bizepscurls, die Ben schon bisher Seite für Seite gemacht hat. Wird eine beidseitige Übung auf einseitig umgestellt, bekommt sie eine neue `id` (z. B. `beinstrecken-einbeinig`).
- **Volumen eines Satzes:** Gewicht × (`repsLeft` + `repsRight`), auch bei `perHand`. Nicht zusätzlich verdoppeln.
- Auch Ersatzübungen (`alternatives`) können `perSide` haben. Es zählt immer der Katalogeintrag der Übung, die Ben wirklich macht.

---

## 4. `plans` – Trainingspläne

**Begriffe:** Ein Eintrag in `plans` ist ein **Planpaket**, also das, was der Fitnesscoach auf einmal liefert, z. B. „Wiedereinstieg Dez 2026“. Es enthält mehrere **Trainingstage** (`days`), die Ben in der App als einzelne Pläne sieht: „Plan A“, „Plan B“. In der App gibt es eine Übersicht aller Trainingstage aus allen aktiven Planpaketen, und Ben wählt jedes Mal selbst, welchen er macht. Das Paket bleibt Woche für Woche gleich, bis es archiviert oder ersetzt wird.

```json
{
  "id": "plan-2026-12-wiedereinstieg",
  "name": "Wiedereinstieg Dez 2026",
  "createdAt": "2026-12-06T10:00:00+01:00",
  "startDate": "2026-12-06",
  "progression": "double",
  "defaultRestSec": 90,
  "note": "Wiedereinstieg nach 4 Wochen Pause.",
  "days": [
    {
      "id": "A",
      "name": "Plan A",
      "exercises": [
        { "exerciseId": "bankdruecken-geraet", "sets": 3, "repsMin": 8, "repsMax": 12, "weightKg": 31 }
      ]
    }
  ]
}
```

**Plan**

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Eindeutige ID. **Jeder neue Plan bekommt eine neue ID**, z. B. `plan-2027-01-aufbau`. Alte Pläne bleiben im Verlauf erhalten |
| `name` | ja | Anzeigename |
| `createdAt` | ja | Zeitpunkt der Erstellung |
| `startDate` | ja | Ab wann der Plan gilt |
| `status` | nein | `"active"` (Standard) oder `"archived"`. Archivierte Planpakete erscheinen nicht mehr in der Übersicht, ihr Verlauf bleibt erhalten. Der Fitnesscoach lässt das Feld weg; die App setzt es |
| `progression` | ja | `"double"` = Doppelprogression (siehe Abschnitt 6), `"none"` = keine Hinweise |
| `defaultRestSec` | ja | Standard-Satzpause in Sekunden |
| `endDate` | nein | Letzter Tag, an dem das Paket gilt (JJJJ-MM-TT, nicht vor `startDate`). Ab 3 Tagen vorher zeigt die App „läuft am … aus“ mit dem Knopf „Neues Paket anfordern“. Ben kann das Datum in der App setzen; eine neue Version desselben Pakets ohne `endDate` behält es |
| `area` | nein | Bereich, in dem das Paket auf der Pläne-Seite steht, z. B. `"Gym"` oder `"Zuhause"`, höchstens 30 Zeichen. Fehlt das Feld, nimmt die App `"Gym"` bei Paketen mit Kraftübungen, sonst `"Ausdauer"`. Ben kann den Bereich in der App ändern; eine neue Version desselben Pakets (gleiche `id`) ohne `area` behält ihn |
| `perWeek` | nein | Wochenziel: Trainings pro Woche, 1 bis 7. Standard: `2`. Wirkt nur im Bereich „Gym“; ganze Trainings im Bereich „Unterwegs“ zählen mit, siehe Abschnitt 4b (bei mehreren Paketen dort der höchste Wert): Die App zeigt damit „Diese Woche: 1 von 2“ und die Serie (Wochen in Folge mit erreichtem Ziel). **Alle anderen Bereiche, z. B. Rudern zuhause, sind immer optional**: ohne Wochenziel und ohne Vorschlag. Dort nicht als Versäumnis werten |
| `note` | nein | Hinweis zum ganzen Plan, wird beim Import angezeigt |
| `days` | ja | Trainingstage in der Reihenfolge, in der sie wechseln |

**Trainingstag** (`days[]`)

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Kurze ID innerhalb des Plans, z. B. `"A"`, `"B"` |
| `name` | ja | Anzeigename, z. B. `"Plan A"` oder `"Oberkörper"` |
| `exercises` | ja | Übungen in Trainingsreihenfolge |

**Übung im Plan** (`days[].exercises[]`)

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `exerciseId` | ja | Verweis auf den Übungskatalog |
| `sets` | ja | Anzahl Arbeitssätze |
| `repsMin` | ja, außer bei `timed` | Unteres Ende des Wiederholungsbereichs, bei `perSide` je Seite |
| `repsMax` | ja, außer bei `timed` | Oberes Ende. Feste Wiederholungszahl: `repsMin` = `repsMax` |
| `secMin`, `secMax` | nur bei `timed` | Haltezeit in ganzen Sekunden statt `repsMin` und `repsMax` (Abschnitt 4b) |
| `weightKg` | ja, außer bei `bodyweight` und `band` | Zielgewicht (Bedeutung nach `load` der Übung) |
| `band` | nein | Nur bei `"load": "band"`: Stufe oder Farbe als Text (Abschnitt 4b) |
| `restSec` | nein | Abweichende Satzpause für diese Übung |
| `note` | nein | Deine Notiz an Ben zu dieser Übung. Steht seit App 2.1 im Training hervorgehoben über den Sätzen, beschriftet mit „Coach:“. Nimmt Ben eine Ersatzübung, steht sie dort als „Coach zu …“ mit dem Namen der Planübung |
| `warmup` | nein | `true` = vor dieser Übung 2 Aufwärmsätze (siehe unten). Nur bei der ersten Übung je großer Muskelgruppe |
| `alternatives` | nein | Ersatzübungen, falls das Gerät belegt ist (siehe unten) |
| `changedAt` | nein | Setzt **nur die App**: Zeitpunkt, an dem Ben oder ein neu eingespielter Plan die Zielwerte dieser Übung geändert hat (`weightKg`, `repsMin`, `repsMax`, `secMin`, `secMax`, `band`, bei Ausdauer `minutes` und die Gerätewerte aus Abschnitt 4a). Der Fitnesscoach schreibt das Feld nicht selbst, darf es aus einem Export aber unverändert übernehmen |

**Aufwärmsätze** (`"warmup": true`, ab App-Version 1.5): Die App rechnet vor dem ersten Arbeitssatz zwei Aufwärmsätze aus, **50 % × 8** und **75 % × 6** des Arbeitsgewichts, gerundet auf den Gewichtssprung der Übung. Danach startet eine Pause von 60 Sekunden. Ben kann Aufwärmsätze weglassen. Sie werden getrennt gespeichert (`warmupSets`) und zählen nicht in Verlauf, Volumen und Steigerungsvorschlag. Allgemeines Aufwärmen auf Laufband oder Rad steht nicht im Plan.

**Ersatzübungen** (`alternatives`, ab App-Version 1.5): eine Liste von Übungen, die Ben im Training per „Gerät belegt? Ersatzübung“ statt der Planübung wählen kann, solange er noch keinen Satz abgehakt hat. Jede Ersatzübung steht wie jede andere Übung im Katalog (`exercises`, mit eigener `id` und eigenem `load`) und hat ihren eigenen Verlauf.

```json
{ "exerciseId": "bankdruecken-geraet", "sets": 2, "repsMin": 8, "repsMax": 12, "weightKg": 35, "warmup": true,
  "alternatives": [ { "exerciseId": "kh-bankdruecken-flach", "weightKg": 12.5 } ] }
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `exerciseId` | ja | Verweis auf den Übungskatalog |
| `weightKg` | ja bei Kraftübungen mit Gewicht | Startgewicht der Ersatzübung (Bedeutung nach ihrem `load`, Kurzhanteln also je Hand) |
| `sets`, `repsMin`, `repsMax`, `secMin`, `secMax`, `band` | nein | `band` gilt nur, wenn es beim Ersatz steht. Den Rest nur angeben, wenn sie von der Planübung abweichen; sonst übernimmt die App die Werte der Planübung |
| `minutes` und Gerätewerte (Abschnitt 4a) | nein | Bei Ausdauer-Ersatz (z. B. Laufband → Crosstrainer). Ohne `minutes` gilt die Dauer der Planübung; Gerätewerte gelten nur, wenn sie beim Ersatz stehen |
| `note` | nein | Notiz an Ben nur für die Ersatzübung, wird wie bei der Planübung als „Coach:“ angezeigt (ab App 2.1) |

Gibt es seit dem Planstart schon ein Training der Ersatzübung, füllt die App deren letzte Werte vor, sonst das Startgewicht.

---

## 4a. Ausdauer-Übungen (Laufband, Rudergerät, Crosstrainer)

Ausdauer-Übungen haben keine Sätze, Wiederholungen und Gewichte, sondern eine Dauer und je nach Gerät weitere Werte: Steigung und Tempo am Laufband (ab App-Version 1.2), Widerstand, Schlagzahl und Strecke am Rudergerät (ab 1.7). So sehen sie aus:

**Im Katalog** mit `"kind": "cardio"` und ohne `load`:

```json
{ "id": "laufband-steigung", "name": "Laufband Steigung", "kind": "cardio", "aliases": [], "note": "Aufrecht gehen, nicht am Geländer festhalten." }
```

**Im Plan** statt `sets`, `repsMin`, `repsMax` und `weightKg`:

```json
{ "exerciseId": "laufband-steigung", "minutes": 10, "inclinePct": 9, "speedKmh": 5 }
{ "exerciseId": "rudergeraet", "minutes": 15, "damper": 5, "strokesPerMin": 22 }
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `exerciseId` | ja | Verweis auf den Übungskatalog |
| `minutes` | ja | Dauer in Minuten, z. B. `10` oder `12.5` |
| `inclinePct` | nein | Steigung in Prozent, z. B. `9` |
| `speedKmh` | nein | Tempo in km/h, z. B. `5.0` |
| `damper` | nein | Rudergerät: Widerstandsstufe am Lüfterrad, ganze Zahl 1–10, z. B. `5` |
| `strokesPerMin` | nein | Rudergerät: Schlagzahl (Ruderschläge pro Minute), ganze Zahl, z. B. `22` |
| `distanceM` | nein | Rudergerät: Strecke in Metern, z. B. `3000` |
| `note` | nein | Hinweis, der beim Training über der Übung steht |
| `changedAt` | nein | wie bei Kraftübungen, setzt nur die App |

- **Die App zeigt nur die Werte, die du im Plan setzt.** Nur was dort steht, kann Ben im Training eintragen und ändern; die Dauer immer. Steigung und Tempo gehören zusammen: Steht einer der beiden im Plan, zeigt die App beide. Fürs Rudergerät also `damper` und `strokesPerMin` setzen, `distanceM` nur, wenn Ben die Strecke vom Monitor festhalten soll (als Startwert die erwartete Strecke).
- Werte für Geräte gehören in diese Zahlenfelder, nicht in `note` (z. B. nicht „Widerstand Stufe 5“ als Text).
- Ist eine Übung im Katalog `cardio`, lehnt die App einen Plan ab, der sie mit `sets`/`repsMin`/`repsMax`/`weightKg` einträgt.
- Bereiche wie „8–10 % Steigung“ oder „20–24 Schläge pro Minute“ gehen nicht in die Zahlenfelder: Trag einen Zielwert ein (z. B. `9` oder `22`) und erklär den Bereich in `note`.
- Das alte Behelfsformat (Laufband als 1 Satz, „Wiederholungen = Minuten“) nicht mehr verwenden.

---

## 4b. Training ohne Geräte (Bereich „Unterwegs“, ab App 3.0)

Für Training ohne Studio, z. B. im Urlaub. Vorlage: `beispiele/plan-unterwegs-beispiel.json`. Die Übungsarten gehen auch in jedem anderen Paket, z. B. Unterarmstütz im Gym-Plan.

| Art | Im Katalog | Im Plan |
|---|---|---|
| ohne Gewicht | `"load": "bodyweight"` | `sets`, `repsMin`, `repsMax` |
| mit Band | `"load": "band"` | `sets`, `repsMin`, `repsMax`, `band` |
| auf Zeit | `"load": "bodyweight", "timed": true` | `sets`, `secMin`, `secMax` |

```json
{ "id": "liegestuetze", "name": "Liegestütze", "load": "bodyweight" }
{ "id": "rudern-band", "name": "Rudern mit Band", "load": "band" }
{ "id": "unterarmstuetz", "name": "Unterarmstütz", "load": "bodyweight", "timed": true }

{ "exerciseId": "liegestuetze", "sets": 3, "repsMin": 8, "repsMax": 15 }
{ "exerciseId": "rudern-band", "sets": 3, "repsMin": 10, "repsMax": 15, "band": "mittel" }
{ "exerciseId": "unterarmstuetz", "sets": 3, "secMin": 30, "secMax": 45 }
```

- **`weightKg` weglassen**, auch nicht `0` schreiben. Sonst lehnt die App den Plan ab.
- **`band`:** kurzer Text, höchstens 20 Zeichen. Üblich sind „leicht“, „mittel“, „schwer“, eine Farbe geht auch. Ben kann im Training ein anderes Band antippen; die App merkt es sich fürs nächste Mal.
- **Auf Zeit:** Ben startet einen Countdown mit 5 Sekunden Vorlauf. Bei 0 piept die App, hakt den Satz ab und startet die Pause. Vorbelegt ist die Zeit vom letzten Mal, beim ersten Mal `secMin`.
- **Seitlicher Stütz** und Ähnliches auf Zeit: je Seite einen eigenen Satz planen und in `note` erklären, weil `timed` und `perSide` nicht zusammen gehen. `perSide` ohne Zeit geht normal.
- **Steigerung:** Hat Ben in allen Zielsätzen `repsMax` oder `secMax` erreicht, zeigt die App „Ziel erreicht: Schwerere Variante? Frag den Coach.“ Die Variante legst du im nächsten Plan als eigene Übung mit eigener `id` fest.
- **Bereich:** `"area": "Unterwegs"` setzen, genau so geschrieben. Ohne das Feld landet das Paket bei „Gym“ und will den Gym-Plan ersetzen.
- **Wochenziel:** Ein ganzes Unterwegs-Training zählt fürs Wochenziel von „Gym“ mit, eine Kurzversion (`short`) nicht. Im Gym zählt auch die Kurzversion.
- **Sanfter Einstieg:** Für die 10 Tage zählt nur Gym. Nach dem Urlaub bietet die App ihn also trotz Unterwegs-Trainings an.

---

## 5. `sessions` – absolvierte Trainings

Ein Training ist ein abgeschlossener Besuch im Studio. Die App schreibt nur **tatsächlich gemachte Sätze** hinein. Sätze, die im Plan standen, aber nicht gemacht wurden, fehlen einfach; der Vergleich mit `target.sets` zeigt das. Übungen des Tages, von denen kein Satz gemacht wurde, stehen ab App 2.1 mit `"skipped": true` und leeren `sets` drin. In älteren Trainings (bis 11.12.2026) fehlen sie teils ganz, auch wenn Ben sie gemacht, aber das Abhaken nicht geklappt hat, vor allem das Laufband am Schluss.

```json
{
  "id": "s-2026-12-08-1732",
  "source": "app",
  "planId": "plan-2026-12-wiedereinstieg",
  "dayId": "B",
  "dayName": "Plan B",
  "startedAt": "2026-12-08T17:32:00+01:00",
  "endedAt": "2026-12-08T18:21:40+01:00",
  "note": "Schulter rechts leicht gezwickt",
  "soreness": 3,
  "energy": 4,
  "exercises": [
    {
      "exerciseId": "schraegbank-kh",
      "name": "Schrägbank KH",
      "target": { "sets": 3, "repsMin": 8, "repsMax": 12, "weightKg": 12.5 },
      "sets": [
        { "weightKg": 12.5, "reps": 12, "effort": "ok",   "at": "2026-12-08T17:36:10+01:00" },
        { "weightKg": 12.5, "reps": 11, "effort": "ok",   "at": "2026-12-08T17:38:05+01:00" },
        { "weightKg": 12.5, "reps": 9,  "effort": "hard", "at": "2026-12-08T17:40:12+01:00" }
      ],
      "note": ""
    }
  ]
}
```

**Training**

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Eindeutig. App: `s-JJJJ-MM-TT-hhmm`. Gainsfire-Import: `gf-JJJJ-MM-TT-hhmm` |
| `source` | ja | `"app"` oder `"gainsfire"` |
| `planId` | nein | Plan, nach dem trainiert wurde. `null` bei Gainsfire |
| `dayId` | nein | Trainingstag im Plan. `null` bei Gainsfire |
| `dayName` | ja | Anzeigename, bei Gainsfire der dortige Planname |
| `startedAt` | ja | Beginn |
| `endedAt` | nein | Ende. Bei Gainsfire: Beginn + Dauer |
| `note` | nein | Notiz zum ganzen Training |
| `soreness` | nein | Muskelkater vor dem Training, ganze Zahl 0 bis 10 (0 = keiner, 10 = stark). Ben tippt ihn beim Start an; fehlt, wenn er die Abfrage übersprungen hat |
| `energy` | nein | Tagesform vor dem Training, ganze Zahl 1 bis 5 (1 = schlapp, 5 = top). Wie `soreness` |
| `editedAt` | nein | Zeitpunkt, zu dem Ben das Training nachträglich geändert oder ergänzt hat (ab App 2.1). **Hast du ein Training mit dieser `id` schon, ersetze es durch die neue Fassung und zähle es nicht doppelt** |
| `short` | nein | `true`, wenn Ben die Kurzversion gewählt hat: nur die ersten 4 Übungen des Tages (für Tage mit wenig Energie). Fehlende Übungen sind dann kein Auslassen |
| `reentry` | nein | `true`, wenn Ben nach mehr als 10 Tagen ohne Gym-Training den sanften Einstieg gewählt hat (ab App 2.8): rund 85 % des letzten Gewichts und höchstens 2 Sätze je Kraftübung. Das ist Absicht und kein Leistungsabfall. Jeder Trainingstag ist nach der Pause einmal sanft, also Plan A und Plan B je beim ersten Mal (ab App 2.9). Beim nächsten Training bietet die App das Gewicht von vor der Pause wieder an |
| `exercises` | ja | Übungen in tatsächlicher Reihenfolge |

**Übung im Training** (`exercises[]`)

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `exerciseId` | ja | Verweis auf den Übungskatalog |
| `name` | ja | Name zum Zeitpunkt des Trainings (bleibt lesbar, auch wenn die Übung später umbenannt wird) |
| `target` | nein | Kopie der Planvorgabe an diesem Tag: `sets`, `repsMin`, `repsMax`, `weightKg`, bei Ausdauer `minutes` und die Gerätewerte aus Abschnitt 4a. `null`, wenn die Übung spontan dazukam oder aus Gainsfire stammt |
| `sets` | ja | Gemachte Sätze. Leer, wenn die Übung übersprungen wurde |
| `skipped` | nein | `true`, wenn von der Übung kein Satz gemacht wurde: übersprungen oder beim Abschließen noch offen |
| `replaces` | nein | Bei einer Ersatzübung: `exerciseId` der Planübung, die sie ersetzt hat (Gerät war belegt) |
| `warmupSets` | nein | Gemachte Aufwärmsätze (`weightKg`, `reps`, `at`). **Nicht** in Volumen, Bestwerte oder Steigerungen einrechnen |
| `note` | nein | Notiz zur Übung, auch Beschwerden (in der App beschriftet mit „Notiz / Beschwerden“, z. B. „zieht im Ellbogen“) |

**Satz** (`sets[]`)

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `weightKg` | ja, außer bei `bodyweight` und `band` | Tatsächliches Gewicht (Bedeutung nach `load`) |
| `reps` | ja, außer bei `timed` | Tatsächliche Wiederholungen. Bei einseitigen Übungen die **schwächere** Seite |
| `repsLeft`, `repsRight` | nein | Nur bei einseitigen Übungen (`perSide`): Wiederholungen links und rechts. Immer beide zusammen, und `reps` ist der kleinere Wert, z. B. `{ "weightKg": 5, "reps": 8, "repsLeft": 10, "repsRight": 8 }`. Trainings von vor der Markierung haben nur `reps` |
| `seconds` | nur bei `timed` | Gehaltene Zeit in Sekunden, steht anstelle von `reps` |
| `band` | nein | Benutztes Widerstandsband, z. B. „mittel“ |
| `effort` | nein | Wie schwer es sich angefühlt hat, siehe unten. Fehlt, wenn nicht angetippt |
| `at` | nein | Zeitpunkt, an dem der Satz abgehakt wurde. Daraus ergeben sich die echten Pausen. Fehlt bei nachgetragenen Sätzen |

**Ausdauer-Eintrag** (`sets[]` einer Ausdauer-Übung): genau ein Eintrag mit den tatsächlichen Werten statt `weightKg` und `reps`:

```json
{ "minutes": 12, "inclinePct": 8.5, "speedKmh": 5.2, "effort": "ok", "at": "2026-12-08T18:40:00+01:00" }
{ "minutes": 15, "damper": 5, "strokesPerMin": 23, "effort": "easy", "at": "2026-12-13T10:20:00+01:00" }
```

Ausdauer-Einträge zählen in der App nicht als Sätze und fließen nicht in Volumen oder Steigerungen ein.

**`effort`** – Bens Einschätzung nach dem Satz:

| Wert | Anzeige in der App | Bedeutung bei Kraftübungen | Bedeutung bei Ausdauer (Atmung) |
|---|---|---|---|
| `"easy"` | locker | Deutlich mehr Wiederholungen wären möglich gewesen (etwa 4 oder mehr) | Singen ginge noch |
| `"ok"` | passt | Fordernd, noch 1 bis 3 Wiederholungen Luft | Reden geht, singen nicht |
| `"hard"` | am Limit | Keine weitere saubere Wiederholung möglich | Reden fällt schwer |

---

## 5a. `foodLog` – Ernährungstagebuch

Mehrere Einträge pro Tag, in Alltagssprache mit ungefährer Menge. Die App speichert absichtlich keine Kalorien, keine Gewichte und hat keine Lebensmittel-Datenbank. Kalorien und Eiweiß schätzt der Fitnesscoach aus dem Freitext (Abschnitt 8.3).

```json
{
  "id": "f-2026-12-16-1245",
  "at": "2026-12-16T12:45:00+01:00",
  "type": "lunch",
  "text": "Teller Nudeln, kleiner Salat"
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | `f-JJJJ-MM-TT-hhmm`, bei mehreren in derselben Minute mit `-2`, `-3`. Bleibt gleich, auch wenn Datum oder Uhrzeit später geändert werden; maßgeblich ist immer `at`. |
| `at` | ja | Zeitpunkt des Essens oder Trinkens, ISO 8601 mit Zeitzone Europe/Berlin |
| `type` | ja | `breakfast` (Frühstück), `lunch` (Mittag), `dinner` (Abend), `snack` (Snack), `drink` (Getränk) |
| `text` | ja | Freitext mit grober Menge, z. B. „halbe Tüte Chips“ |
| `editedAt` | nein | Zeitpunkt der letzten nachträglichen Änderung |

**Uhrzeit:** Beim Nachtragen schlägt die App die übliche Zeit der Mahlzeit vor. Die Uhrzeit ist deshalb ein guter Anhaltspunkt, aber nicht immer auf die Minute genau. Fehlt eine Mahlzeit, kann sie ausgefallen oder nicht eingetragen sein.

---

## 5b. `measurements` – Körpermessungen

Etwa einmal pro Woche, höchstens eine Messung pro Tag. Einzelne Werte dürfen fehlen, mindestens einer ist angegeben.

```json
{
  "id": "m-2026-12-13",
  "date": "2026-12-13",
  "weightKg": 84.6,
  "bodyFatPct": 23.1,
  "waistCm": 95,
  "note": "nach Feier"
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | `m-JJJJ-MM-TT`. Bleibt gleich, auch wenn das Datum später geändert wird; maßgeblich ist immer `date`. |
| `date` | ja | Tag der Messung, `JJJJ-MM-TT` |
| `weightKg` | nein | Körpergewicht in kg |
| `bodyFatPct` | nein | Körperfett in Prozent |
| `waistCm` | nein | Bauchumfang in cm |
| `note` | nein | Besonderheiten, z. B. „nach Feier“ oder „Uhrzeit abweichend“. Hilft, Ausreißer einzuordnen. |
| `editedAt` | nein | Zeitpunkt der letzten nachträglichen Änderung |

Die App zeigt Bauchumfang und Gewicht als Kurven, Körperfett als Punkte mit dem Schnitt der letzten 4 Wochen als Linie. Der Schnitt steht nicht im Export.

## 5c. `photos` – Tage mit Fortschrittsfotos (ab App 3.1)

```json
"photos": [
  { "date": "2027-01-11", "views": ["front", "side"] }
]
```

| Feld | Bedeutung |
|---|---|
| `date` | Tag der Aufnahme, `JJJJ-MM-TT` |
| `views` | Welche Ansichten es gibt: `"front"` (vorne), `"side"` (seitlich) |

- **Nur die Tage, nie die Bilder.** Die Fotos bleiben auf Bens iPhone. Frag nicht nach ihnen; ob Ben dir eins zeigt, entscheidet er selbst.
- Die Liste ist bei jedem Senden vollständig, es gibt also keine `id` und kein `sharedAt`. Wählt Ben einen Zeitraum, stehen nur dessen Tage darin. Fehlt `photos`, gibt es keine Fotos.
- **Abstand:** Die App erinnert alle 4 Wochen, immer an einem Montag, zusammen mit der Erinnerung ans Messen. Liegt der Termin nicht auf einem Montag, nimmt sie den nächstgelegenen.
- **Vergleich in der App:** Startfoto und neuestes Foto nebeneinander, darunter Bauchumfang und Gewicht aus der Messung, die am nächsten am Foto liegt (höchstens 7 Tage davor oder danach). Am besten misst Ben also am Fototag.
- Beim Import beachtet die App `photos` nicht. Lass den Abschnitt in deinen Dateien weg.

---

## 6. Wie die App die Daten nutzt

Diese Regeln helfen dem Fitnesscoach, Pläne so zu schreiben, dass sie in der App richtig ankommen.

**Planübersicht und Vorschlag.** Die App zeigt alle Trainingstage aller aktiven Planpakete, gruppiert nach Bereich (`area`, z. B. Gym und Zuhause) und darin in der Reihenfolge von `days`. Die Reihenfolge der Bereiche legt Ben fest. Ben wählt frei. Als „dran“ markiert ist je Paket der Tag, der nach dem zuletzt trainierten Tag dieses Pakets kommt. Auf der Startseite „Heute“ steht oben „Als Nächstes“: der dran-Tag des Bereichs „Gym“, nach erreichtem Wochenziel als „Wochenziel erreicht“. Die Seite „Pläne“ zeigt nur die Pakete und Trainingstage, die Trainings selbst stehen im Tagebuch unter „Training“. Andere Bereiche schlägt die App nie vor. Gib Trainingstagen deshalb klare, unterscheidbare Namen. Der `note` des Pakets steht in der Detailansicht jedes Tages als „Hinweis vom Coach“.

**Vorbelegung der Sätze.** Gewicht und Wiederholungen sind vorausgefüllt, Ben muss sie meist nur abhaken:
- Gibt es seit `startDate` des Planpakets, zu dem der gewählte Tag gehört, schon ein Training dieser Übung, nimmt die App die Werte vom letzten Mal, Satz für Satz.
- Sonst nimmt sie das Zielgewicht aus dem Plan und `repsMin`.
- Ein neuer Plan mit niedrigeren Gewichten (z. B. nach einer Pause) gewinnt also gegen alte, höhere Werte.
- Bei Ausdauer-Übungen gilt dasselbe für Dauer, Steigung und Tempo.
- **Geänderte Zielwerte gewinnen einmal.** Wurden `weightKg`, `repsMin` oder `repsMax` einer Übung nach ihrem letzten Training geändert (`changedAt`), nimmt die App beim nächsten Training die neuen Planwerte. Danach füllt sie wieder die Werte vom letzten Mal vor. Eine Änderung nur an `sets` zählt nicht als Zieländerung.

**Bestwerte.** Am Trainingsende zeigt die App „Neuer Bestwert“, wenn eine Übung mehr Gewicht als bisher hatte oder bei gleichem Gewicht mehr Wiederholungen. Gezählt wird nur seit `startDate` des Planpakets; das erste Training einer Übung im Paket setzt den Ausgangswert. So gelten nach einer Pause alte, höhere Werte nicht als Maßstab, und Steigerungen im neuen Paket werden sichtbar. Für Ausdauer-Übungen gibt es keine Bestwerte, dafür eine Kurve je Wert (Dauer, Widerstand, Schlagzahl …).

**Doppelprogression** (`"progression": "double"`). Ziel: erst die Wiederholungen steigern, dann das Gewicht.
- Hat Ben beim letzten Mal **in allen Zielsätzen `repsMax` erreicht** (bei `perSide` auf beiden Seiten), zeigt die App: „Ziel erreicht – heute +2,5 kg?“ (Sprung = `stepKg` der Übung). Ben übernimmt den Vorschlag mit einem Tipp oder ignoriert ihn.
- Ohne Gewicht zeigt die App nur „Ziel erreicht: Schwerere Variante? Frag den Coach.“ (Abschnitt 4b).
- Für Ausdauer-Übungen gibt es keinen Steigerungshinweis. Dauer, Steigung oder Tempo erhöht der Fitnesscoach im Plan.
- Bewertet Ben einen Satz mit „locker“, bietet die App ab 2.1 an, die restlichen Sätze der Übung um einen Sprung (`stepKg`) zu erhöhen. Unterschiedliche Gewichte innerhalb einer Übung sind also normal.
- Die App ändert den Plan dabei **nicht**. Das Zielgewicht im Plan bleibt, bis der Fitnesscoach oder Ben es ändert. Für die Auswertung zählen die Sätze in `sessions`.

**Plan in der App ändern.** Ben kann je Trainingstag Gewicht, Sätze und Wiederholungsbereich jeder Übung selbst ändern, bei Ausdauer-Übungen Dauer, Steigung und Tempo. Der geänderte Plan steht im nächsten Export unter `plans`, geänderte Übungen mit `changedAt`. Prüfe beim Auswerten also immer die Planwerte im Export, nicht nur den zuletzt von dir erzeugten Plan.

**Pausen.** Nach jedem abgehakten Satz startet der Pausentimer mit `restSec` der Übung, sonst `defaultRestSec` des Plans. Nach dem letzten Satz einer Übung startet keine Pause, weil der Gerätewechsel ohnehin Zeit braucht. Nach einer Ausdauer-Übung startet ebenfalls keine Pause. Die echten Pausen stehen weiter in den `at`-Zeitpunkten.

---

## 7. Import-Regeln der App

- **Übungen** werden über `id` zusammengeführt. Eine neue `id` legt eine neue Übung an. Eine vorhandene `id` aktualisiert `name`, `load`, `perSide`, `stepKg`, `aliases` und `note`. Fehlen `perSide`, `setup` oder `image`, bleiben die Werte in der App erhalten.
- **Grafikkatalog** (`"source": "grafikkatalog"`): setzt bei vorhandenen Übungen nur das Bild und füllt eine leere `note`. Name, Gewichtsart, Einstellung und eigene Notizen bleiben. Fehlende Übungen legt er komplett an.
- **Bilder im Export:** Der Export für den Fitnesscoach enthält keine `image`-Felder, nur die Sicherung.
- **Gesendet-Vermerk:** Die App merkt sich je Training, Tagebucheintrag und Messung, wann sie an den Coach gingen (`sharedAt`). Das Feld steht nur in der Sicherung, nicht im Export für den Fitnesscoach.
- **Planpakete** mit neuer `id` werden hinzugefügt und erscheinen sofort in der Übersicht. Die App fragt, ob die bisherigen Pakete **desselben Bereichs** ins Archiv sollen; ein neues Gym-Paket lässt also z. B. „Ausdauer zuhause“ aktiv. Gibt es die `id` schon, ersetzt die App das Paket (kein Duplikat). Vor dem Übernehmen zeigt die App je Trainingstag, was sich ändert (alt → neu), neue und entfallene Übungen, geänderte Coach-Notizen und das `endDate`. Ein neues Paket vergleicht sie mit dem aktiven Paket desselben Bereichs; weicht das zuletzt trainierte Gewicht ab, steht es dabei. Felder, die die App nicht kennt, nennt sie Ben und lässt sie unbeachtet. Übungen mit neuen Zielwerten in einem vorhandenen Paket bekommen `changedAt`.
- **Trainings** mit einer `id`, die es schon gibt, werden übersprungen. So schadet doppeltes Importieren nicht.
- **Tagebucheinträge und Messungen** (`foodLog`, `measurements`) mit einer `id`, die es schon gibt, **ersetzen** den vorhandenen Eintrag vollständig: Felder, die in der neuen Fassung fehlen, sind danach weg. Gib also immer den ganzen Eintrag aus. Die Vorschau zeigt, wie viele neu sind und wie viele ersetzt werden. Einträge löschen kann nur Ben in der App.
- Eine Datei darf auch nur `foodLog` oder `measurements` enthalten.
- **Fotosicherung:** Die App legt Fotos in einer eigenen Datei mit `photoFiles` ab. Sie ist nur für Ben zum Wiederherstellen gedacht und kommt nie zum Fitnesscoach.
- Ordnet die App eine `exerciseId` keinem Katalogeintrag zu, lehnt sie die Datei mit einer Meldung ab. Deshalb muss jede verwendete Übung im Abschnitt `exercises` stehen.

---

## 8. Aufgaben für den Fitnesscoach

### 8.1 Neuen Plan erzeugen

1. Nimm die Übungs-IDs aus dem letzten App-Export. Nur wirklich neue Übungen bekommen neue IDs.
2. Neue Plan-`id` vergeben, `startDate` setzen, `progression` und `defaultRestSec` festlegen.
3. In `exercises` **alle** Übungen aufführen, die der Plan verwendet, mit korrektem `load` (Kurzhanteln: `perHand`), **auch alle Ersatzübungen** aus `alternatives`. Ausdauer-Übungen mit `"kind": "cardio"` nach Abschnitt 4a. Übungen ohne Gewicht, mit Band oder auf Zeit nach Abschnitt 4b. Einseitige Übungen mit `"perSide": true` nach Abschnitt 3, aber sparsam: Sie dauern fast doppelt so lange.
4. Ausgabe als ein einziger `json`-Codeblock nach Abschnitt 2, mit `"source": "fitnesscoach"`, ohne `sessions`.
5. Kurz unter dem Codeblock erklären, was sich gegenüber dem alten Plan geändert hat. Für jede neue Übung die Bildbeschreibung nach Abschnitt 3a anhängen.
6. **Vorgaben gehören in die Zahlenfelder, nicht in `note`.** Die App liest `note` nur als Anzeigetext. Eine Notiz wie „Woche 1–2 nur 2 Sätze“ bei `"sets": 3` führt dazu, dass die App 3 Sätze als Ziel zeigt.
7. **Wochenphasen als eigene Planpakete.** Ändern sich Vorgaben nach einigen Wochen (z. B. erst 2 Sätze, ab Woche 3 dann 3 Sätze), bekommt **jede Phase ein eigenes Planpaket** mit eigener `id`, eigenem `name` und passendem `startDate`, z. B. `plan-2026-12-wiedereinstieg-w1` („Wiedereinstieg Woche 1–2“, `"sets": 2`) und später `plan-2026-12-wiedereinstieg-w3` („Wiedereinstieg ab Woche 3“, `"sets": 3`).
   - Gib **nur das Paket der aktuellen Phase** aus. Sonst erscheinen beide Phasen gleichzeitig in Bens Planübersicht.
   - Setz `endDate` auf den letzten Tag der Phase. Die App erinnert Ben dann rechtzeitig und schickt mit „Neues Paket anfordern“ die neuen Trainings und die Bitte ums nächste Paket in einer Nachricht.
   - Die Übungs-IDs bleiben über alle Phasen gleich, damit der Verlauf durchläuft. Beim Import des nächsten Pakets schiebt Ben das alte ins Archiv.

### 8.2 Bestehenden Plan anpassen (z. B. Gewichte nach einem Training)

1. Nimm das Planpaket aus dem **letzten App-Export** als Grundlage, nicht deinen alten Plan. Ben kann Werte in der App geändert haben.
2. **Gleiche Plan-`id`, gleiche `days[].id`, gleiches `startDate`.** Dann ersetzt die App das Paket, statt ein zweites anzulegen, und der Verlauf läuft weiter. Eine neue `id` nur für eine neue Phase (siehe 8.1, Punkt 7).
3. Nur die Zahlenfelder ändern, die sich ändern sollen. Die App erkennt selbst, welche Übungen neue Zielwerte haben, und füllt beim nächsten Training genau diese neu vor.
4. Ausgabe wie in 8.1, Punkt 4. Unter dem Codeblock die Änderungen als kurze Liste nennen („Beinpresse 100 → 105 kg“).

### 8.3 Export auswerten

Ein App-Export enthält Katalog, alle aktiven Planpakete und die Trainings im gewählten Zeitraum. Meist kommt er über „An Coach senden“: Dann enthält er nur die Trainings und Messungen, die du noch nicht bekommen hast, und vom Ernährungstagebuch **ganze Tage**: Ist an einem Tag etwas neu, sind alle bisherigen Einträge dieses Tages dabei, auch schon gesendete. Doppelte erkennst du an der `id`. Der letzte Tag kann noch unvollständig sein, wenn Ben vor dem Abend sendet. Ben schickt einen Anfragetext mit (welche Trainings, Bitte um Auswertung). Wählt Ben unter „Daten“ einen Zeitraum, ist alles daraus enthalten. Im Tagebuch kann er auch einen einzelnen früheren Tag nochmal senden. Was nachträglich geändert wurde (`editedAt`), kommt dabei ein zweites Mal mit derselben `id`: Die neue Fassung ersetzt die alte. Sinnvolle Auswertungen:
- je Übung: Gewicht und Wiederholungen über die Zeit, erreicht Ben den Zielbereich, wo stagniert er
- Volumen je Training (Gewicht × Wiederholungen, bei `perHand` × 2, bei `perSide` nach Abschnitt 3) und je Woche
- einseitige Übungen (`repsLeft`, `repsRight`): Hängt eine Seite über mehrere Trainings zurück, oder war es nur ein einzelner Satz?
- `effort`: Häufen sich „am Limit“ oder „locker“? Daraus Empfehlungen für Gewicht oder Wiederholungsbereich ableiten
- Trainingshäufigkeit (Abstand zwischen `startedAt`, Wochenziel `perWeek`, nur für Gym), Kurzversionen (`short`), sanfte Einstiege nach Pausen (`reentry`, nicht als Rückschritt werten), ausgelassene Übungen (`skipped`), Notizen und Beschwerden
- Muskelkater (`soreness`) und Tagesform (`energy`): Hängen schwache Trainings mit hohem Muskelkater oder schlechter Tagesform zusammen? Fehlen die Felder, hat Ben die Abfrage übersprungen; nicht nachfragen
- echte Pausen aus den `at`-Zeitpunkten
- Ernährungstagebuch (`foodLog`): Muster auswerten, z. B. Regelmäßigkeit, Snacks am Abend, Eiweißquellen, Getränke. Zusätzlich Kalorien und Eiweiß pro Tag grob schätzen, immer als Spanne und klar als Schätzung gekennzeichnet (Zielrahmen laut Projektwissen). Bei unklaren Mengen eher nachfragen als raten.
- Messungen (`measurements`): Bauchumfang ist der wichtigste Wert, Gewicht der zweite. Körperfett von der Waage schwankt stark, deshalb den Schnitt über 4 Wochen betrachten. `note` vor der Bewertung lesen
- Fototage (`photos`): Gibt es zwei Termine, schlag Ben vor, den Vergleich in der App anzusehen und dir in Worten zu sagen, was ihm auffällt
- Übungen ohne Gewicht: Wiederholungen oder Sekunden über die Zeit, nur beim gleichen `band` vergleichen. Nicht ins Volumen einrechnen
- Ersatzübungen (`replaces`): Wie oft war welches Gerät belegt? Aufwärmsätze (`warmupSets`) nicht mitzählen
- Ausdauer: Dauer, Steigung und Tempo über die Zeit, dazu die Atmung (`effort`)

### 8.4 Gainsfire-PDF umwandeln

Gainsfire exportiert pro Training einen PDF-Bericht („Dein Training am …“). So wird daraus eine Importdatei:

1. **Kopf:** Datum und Uhrzeit → `startedAt` (Zeitzone Europe/Berlin, Sommerzeit beachten). „Dauer“ → `endedAt` = Beginn + Dauer. „Plan“ → `dayName`. `source` = `"gainsfire"`, `planId` und `dayId` = `null`, `id` = `gf-JJJJ-MM-TT-hhmm`.
2. **Übungen:** Jede Zeile „125 kg 10 WDH“ wird ein Satz `{ "weightKg": 125, "reps": 10 }`. Kein `effort`, kein `at`, `target` = `null`.
3. **Zuordnung:** Den Gainsfire-Namen über `aliases` einer vorhandenen Übung zuordnen, z. B. „Latziehen zur Brust“ → `latzug`. Bei Übungen ohne Gegenstück eine neue Übung anlegen (z. B. `beinbeugen-liegend`). Bei Unsicherheit nachfragen statt raten.
4. **Kurzhanteln:** Gainsfire zeigt bei Kurzhantelübungen das Gewicht einer Hantel. Es wird unverändert übernommen (`load` = `perHand`).
5. **Ignorieren:** „Workload“, „Leistungsindex“, Prozentwerte und die Diagramme. Die App berechnet so etwas selbst.
6. Mehrere PDFs in **eine** Datei mit mehreren `sessions` packen, dazu alle vorkommenden Übungen in `exercises`.

---

## 9. Versionierung

Diese Beschreibung gilt für `"version": 1`. Neue optionale Felder können dazukommen, ohne die Version zu erhöhen. Eine neue Version gibt es nur, wenn sich die Bedeutung vorhandener Felder ändert.
