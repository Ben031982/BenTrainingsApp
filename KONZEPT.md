# Trainings-App – Konzept Version 1

Stand: 6.12.2026. Nur Konzept und Datenmodell, noch kein Code.
Die Bildschirmskizzen liegen in `skizzen.html` (im Browser öffnen). Das JSON-Format steht in `DATENFORMAT_FITNESSCOACH.md`.

## Kurzfassung

Eine Web-App (PWA), die vom Home-Bildschirm des iPhones startet wie eine normale App und auch ohne Netz funktioniert. **Pläne werden nie am Handy getippt.** Der Fitnesscoach schreibt sie als JSON, und du fügst sie mit einem Tipp ein. Im Studio hakst du Sätze ab: Gewicht und Wiederholungen sind vorausgefüllt, die Werte vom letzten Mal stehen daneben. Nach dem Training teilst du einen Export direkt an die Claude-App. Die Daten liegen nur auf dem iPhone, es gibt keinen Server, kein Konto und keine Fremd-API.

## Was Gainsfire schlecht macht und wie die App es löst

| Problem bei Gainsfire | Lösung |
|---|---|
| Pläne müssen am Handy eingetippt werden | Plan kommt als JSON vom Fitnesscoach: kopieren, in der App einfügen, fertig |
| Umständliches Handling im Training | Ein Bildschirm pro Übung. Ein Satz ist im Normalfall **ein Tipp** (Haken), weil alles vorausgefüllt ist |
| Unübersichtliche Oberfläche | Große Ziffern und Tasten für eine Hand, dunkles Design, nur das Nötige auf dem Schirm |

## Datenfluss

```
 Fitnesscoach (Claude-Projekt)                       iPhone: Trainings-App
 ─────────────────────────────                       ─────────────────────
 erzeugt Plan-JSON  ──── kopieren / Datei ────────▶  Plan importieren
                                                     Training tracken
 wertet aus  ◀──── Teilen-Menü / kopieren ─────────  Export (JSON)

 Gainsfire-PDFs ──▶ Fitnesscoach wandelt um ──▶ Import in die App (einmalig)
```

- **Plan rein:** In der Claude-App den JSON-Codeblock kopieren → in der Trainings-App „Plan einfügen“. Alternativ als Datei in „Dateien“ speichern und auswählen. Die App zeigt vor dem Übernehmen eine Vorschau (Name, Tage, Übungen, was sich ändert).
- **Daten raus:** „Export für Fitnesscoach“ mit Zeitraum (4 Wochen / 3 Monate / alles). Das Teilen-Menü von iOS schickt die Datei direkt an die Claude-App. Alternativ in die Zwischenablage kopieren.
- **Gainsfire:** Gainsfire liefert pro Training ein PDF. Die App liest keine PDFs. Stattdessen lädst du die PDFs in den Fitnesscoach, er wandelt sie nach Abschnitt 8.4 der Formatbeschreibung um, und du importierst die Datei einmalig. Die Gainsfire-Namen werden über `aliases` den neuen Übungen zugeordnet, damit z. B. „Latziehen zur Brust“ im Verlauf von „Latzug“ auftaucht.

## Begriffe

- **Plan:** ein Trainingstag, wie du ihn kennst, z. B. „Plan A“.
- **Planpaket:** das, was der Fitnesscoach auf einmal liefert, z. B. „Wiedereinstieg Dez 2026“ mit Plan A und Plan B. Im JSON heißt das Paket `plans`, die Pläne darin `days`.

## Funktionen in Version 1

1. **Planübersicht:** alle aktiven Pläne als Karten mit Name, Anzahl Übungen, den ersten Übungen und „zuletzt trainiert“. Du wählst jedes Mal selbst, welchen Plan du heute machst. Der Plan, der im Wechsel dran wäre, ist nur als „Vorschlag“ markiert. Pläne aus einem Import stehen als Gruppe zusammen (z. B. „Wiedereinstieg Dez 2026“ mit Plan A und B). Ältere Gruppen kommen ins Archiv, ihr Verlauf bleibt erhalten. So bleibt die Übersicht auch bei vielen gespeicherten Plänen kurz. Aus dem Archiv lässt sich ein Plan jederzeit zurückholen. Über „Werte ändern“ passt du Gewicht, Sätze und Wiederholungsbereich je Übung selbst an (ab Version 1.1), beim Laufband Dauer, Steigung und Tempo (ab Version 1.2). Die neuen Werte gelten ab dem nächsten Training. **Ab Version 1.8** ist die Seite nach Bereichen geordnet (z. B. Gym und Zuhause, Feld `area` im Plan, änderbar unter „Mehr“ → „Planpakete“). Die Reihenfolge der Bereiche legst du über „Bereiche ordnen“ fest, jeder Bereich lässt sich zuklappen. Ganz oben steht „Als Nächstes“ mit einem großen Start-Knopf: der Tag, der im Gym dran ist (bis 2.1 der im ersten Bereich mit offenem Wochenziel). Darunter je Trainingstag eine kompakte Zeile mit Start-Knopf. Ein Tipp auf die Zeile öffnet die Detailansicht mit allen Übungen samt Bildern, Zielwerten, Ersatzübungen, dem Hinweis vom Coach (aufklappbar), „Starten“, „Kurz · 4“ und „Werte ändern“. Auch „Werte ändern“ zeigt die Bilder.
2. **Training:**
   - eine Übung pro Bildschirm: Ziel (z. B. 3 × 8–12 · 31 kg) und „Letztes Mal“ mit Datum und allen Sätzen
   - Sätze vorausgefüllt (Regeln: Formatbeschreibung Abschnitt 6), Gewicht und Wiederholungen mit +/– oder per Ziffernfeld änderbar
   - Haken setzen → Satz gespeichert, Pausentimer startet. Nach dem letzten Satz einer Übung startet keine Pause (Gerätewechsel)
   - optional: „locker / passt / am Limit“ antippen, direkt oben im Pausenfenster, ohne die Pause zu unterbrechen
   - Doppelprogression-Hinweis „Ziel erreicht – heute +2,5 kg?“ mit Übernehmen-Taste
   - Satz hinzufügen, Übung überspringen, Reihenfolge frei (z. B. wenn ein Gerät belegt ist), Notiz zur Übung
   - Training übersteht App-Wechsel und Sperren: Jeder Haken wird sofort gespeichert
3. **Pausentimer:** große Restzeit, ±15 s, Überspringen, Vorschau auf den nächsten Satz. Für die Tasche gibt es eine Alarm-Taste (siehe unten).
4. **Abschluss:** Dauer, Sätze, Steigerungen, Notiz zum Training, „Für Fitnesscoach teilen“. Ab Version 1.9 heißt der Knopf „An Coach senden (3 neu)“: Er schickt alle Trainings, die noch nicht beim Coach sind, mit einem fertigen Anfragetext. Danach steht dort „Beim Coach ✓“. Unter „Daten“ gibt es dafür „Neue“ neben den Zeiträumen. Vor jedem Training fragt die App kurz Muskelkater (0–10) und Tagesform (1–5) ab, zwei Taps oder „Ohne Angabe starten“; beides geht als Zahl an den Coach (`soreness`, `energy`). Ein reines Ausdauertraining zeigt seine Werte statt „0 Sätze“. Ab Version 2.0 zeigt der Abschluss neue Bestwerte („Neuer Bestwert: Beinpresse 105 kg × 8, vorher 100 × 12“), gezählt nur seit Start des Planpakets; das erste Training im Paket setzt den Ausgangswert.
5. **Verlauf je Übung:** Ab Version 2.0 heißt die Kachel „Bestwert seit Planstart“, der Bestwert über alle Zeiten steht klein darunter, wenn er höher ist. Ausdauer-Übungen bekommen eine Kurve, umschaltbar zwischen den Werten, die der Plan nutzt (Dauer, Widerstand, Schlagzahl, Strecke, Steigung, Tempo); unter 6 Trainings steht dabei, dass sie noch wenig aussagt. Ab Version 1.9 ist die Liste „Übungen“ nach Plan gruppiert (z. B. „Gym · Plan A“ in der Reihenfolge des Plans, dann Ersatzübungen, dann „Nicht mehr im Plan“), jede Zeile mit kleinem Bild. Gewichtskurve über die Zeit (Gainsfire-Daten grau, dann der neue Plan), Liste aller Trainings mit Sätzen, Bestwert. Ab Version 1.8 steht „Trainings“ vorn, „Übungen“ dahinter, und jede Übung zeigt, zu welchem Plan sie gehört („Gym · Plan A“, „Ersatz für Beinpresse in Plan A“ oder „nicht mehr im Plan“).
6. **Ausdauer (ab Version 1.2):** Das Laufband hat statt Sätzen eine Karte mit Dauer, Steigung und Tempo, ohne Pausentimer. Die Bewertung bezieht sich auf die Atmung (locker = singen geht, passt = reden geht, singen nicht, am Limit = reden fällt schwer). Im Verlauf stehen die Gesamtminuten und die Liste der Trainings. Ab Version 1.7 kennt die App auch das Rudergerät mit Widerstandsstufe, Schlagzahl und Strecke. Sie zeigt nur die Werte, die der Plan vorgibt; Rudergerät und Crosstrainer haben also keine Felder für Steigung und Tempo mehr.
7. **Daten:** Plan einfügen, Export für Fitnesscoach, Komplettsicherung und Wiederherstellung, Erinnerung an die Sicherung.
8. **Dranbleiben (ab Version 1.4):** Oben auf „Pläne“ die Karte „Diese Woche“ mit den Tagen Mo–So, „1 von 2“ und der Serie („3 Wochen in Folge“). Die laufende Woche bricht die Serie nicht, solange sie nicht vorbei ist. Das Wochenziel kommt aus dem Plan (`perWeek`, Standard 2). Ab Version 1.8 hat jeder Bereich seine eigene Zeile; die Serie zählt nur Gym. Ab 2.1.1 hat auch nur Gym ein Wochenziel: Alles andere, z. B. Rudern zuhause, ist immer optional und wird nie vorgeschlagen (Bens Entscheidung, 11.12.2026). Die Kurzversion zählt voll für Wochenziel und Serie; ab 1.9 steht „Auch Kurz · 4 zählt fürs Wochenziel“ auf der Karte, solange das Gym-Ziel offen ist. Unter „Verlauf“ → „Trainings“ ein Kalender der letzten 8 Wochen. Neben „Plan A starten“ der Knopf „Kurz · 4“ für die Kurzversion mit den ersten 4 Übungen. Je Übung eine Geräte-Einstellung (Freitext), die bei jedem Training oben steht; die Notiz je Übung heißt „Notiz / Beschwerden“.
9. **Flexibel im Studio (ab Version 1.5):** Unter dem Übungsnamen „Gerät belegt? Ersatzübung“, solange noch kein Satz abgehakt ist. Die Ersatzübungen liefert der Fitnesscoach im Plan (`alternatives`, mit Startgewicht), jede hat ihren eigenen Verlauf; zurück zur Planübung geht es über „ändern“. Bei Übungen mit `"warmup": true` stehen vorn zwei Aufwärmsätze (A) mit 50 % × 8 und 75 % × 6 des Arbeitsgewichts, gerundet auf den Gewichtssprung, danach 60 Sekunden Pause, ohne Bewertung. Sie lassen sich weglassen und zählen nicht in Verlauf, Volumen und Steigerungsvorschlag.
10. **Übungsbilder (ab Version 1.6):** Neben der Übung im Training und im Übungsverlauf steht eine kleine Zeichnung, Tippen vergrößert sie mit dem Technik-Satz. Grau ist die Startstellung, orange die Endstellung. Die Bilder holt „Daten“ → „Bilder aktualisieren“ (bis 1.7 „Bilder laden“); ohne Bild gibt es „Bild suchen“.
11. **Kopfleiste (ab Version 1.3):** Auf den Hauptseiten steht oben das Logo (bis 3.3 eine Flamme, ab 3.4 „Stufen nach oben“) mit „Bens FitnessApp“, im Training nicht. Auf dem Home-Bildschirm heißt die App „Bens Fitness“.
12. **Protokoll:** Die App schreibt Fehler und wichtige Ereignisse (Import, Training gestartet/abgeschlossen, Wiederherstellung nach Neustart) in ein lokales Protokoll, begrenzt auf die letzten 300 Einträge. Unter „Mehr“ → „Protokoll“ lässt es sich ansehen, kopieren und teilen. Es wird nie automatisch verschickt und ist nicht Teil des Fitnesscoach-Exports.

**Bewusst nicht in Version 1:** Übungen im Plan hinzufügen, entfernen oder umsortieren (das macht der Fitnesscoach), Wochenzyklen, Supersätze, Körpergewicht, Apple Health, Watch, Konten oder Cloud-Sync. Das Datenformat lässt Platz für diese Erweiterungen.

**Neu in Version 2.1 (nach Bens Anmerkungen vom 11.12.2026):**
- Fehler behoben: Wer einen Wert eintippte und direkt „Erledigt“, „Abschließen“ oder „Speichern“ tippte, verlor den Tipp, weil die Seite sich beim Verlassen des Feldes neu aufbaute.
- Beim Abschließen zeigt die App „Noch offen: 2 Übungen“ mit Namen zum Hinspringen. „Trotzdem abschließen“ meldet sie dem Coach als nicht gemacht.
- „Weiter“ führt zur nächsten offenen Übung und danach zu den ausgelassenen; Ausdauer am Ende des Plans bleibt der Schluss.
- Jeder erledigte Satz lässt sich antippen und neu bewerten, „Fertig“ klappt ihn zu.
- Nach „locker“ bietet die App mehr Gewicht für die restlichen Sätze an. Der Knopf „Schritt 2,5 kg“ steht nur noch unter „Werte ändern“.
- Notizen des Coaches stehen hervorgehoben mit „Coach:“ in der Übung, zusätzlich zum Technik-Satz.
- Verlauf → Training → „Bearbeiten / nachtragen“: Werte, Bewertungen und Notizen ändern, Sätze und Übungen ergänzen. Das Training gilt danach wieder als nicht gesendet (`editedAt`).
- Zoomen ist gesperrt (Doppeltipp und zwei Finger).

**Neu in Version 2.3 (Idee des Coaches, 11.12.2026):** Nach einem Gym-Training fragt die App „Wann ist dein nächstes Training?“. Vorgeschlagen werden die nächsten Dienstag und Freitag, „Anderer Tag“ erlaubt jeden Tag, „Überspringen“ auch keinen. Die Uhrzeit ist vom letzten Training vorbelegt. Auf „Pläne“ steht der Termin unter „Diese Woche“, Antippen ändert ihn. Der Termin bleibt auf dem Gerät und steht nicht im Export. Den Kalendereintrag per Kurzbefehl gab es nur in 2.3: Das Einrichten war zu umständlich, und Ben reicht die Anzeige in der App (Entscheidung 16.12.2026). Version 2.2 (letzte Notiz, verständlicher Import) folgt später.

**Neu in Version 2.4 (Bens Wunsch, mit dem Coach abgestimmt, 16.12.2026):** Neuer Tab „Tagebuch“ mit zwei Teilen.
- **Essen:** Art, Freitext mit grober Menge, Uhrzeit. Ohne Wiegen, Kalorien und Datenbank. Die Art ist nach der Uhrzeit vorgewählt. Wer abends „Mittag“ antippt, bekommt die übliche Mittagszeit statt 21 Uhr (Hinweis des Coaches); die App lernt sie aus den letzten Einträgen. Häufige Einträge stehen zum Antippen darunter. Tagesansicht mit Bearbeiten und Löschen.
- **Körper:** Datum, Bauchumfang, Gewicht, Körperfett, Notiz (Wunsch des Coaches, für Ausreißer). Alle drei Werte in einer Grafik mit gemeinsamer Zeitachse, schon ab der ersten Messung (2.4.3, Bens Wunsch): Bauchumfang groß als Hauptkurve, darunter Gewicht als zweite Kurve und Körperfett als Punkte mit 4-Wochen-Schnitt. Darüber steht immer die aktuelle Messung mit den drei Werten nebeneinander; eine Liste der Einzelwerte gibt es nicht, nur einen Link zum Korrigieren älterer Messungen (2.4.4). Jeder Wert hat seine eigene Skala, weil cm, kg und % auf einer Achse schwer zu lesen sind.
- **Daten:** `foodLog` und `measurements` in Format-Version 1; gleiche `id` ersetzt beim Import. „An Coach senden“ und der Export nehmen beides mit, das Tagebuch immer in ganzen Tagen (2.5.1, Wunsch des Coaches: sonst schätzt er Kalorien und Eiweiß zu niedrig; ein früherer Tag lässt sich im Tagebuch nochmal senden), „Teilen“ eines einzelnen Trainings nicht. Das hebt die frühere Entscheidung „Körpergewicht gestrichen“ auf.

**Neu in Version 2.5 (Idee des Coaches, abgestimmt 16.12.2026):** Links und rechts getrennt für Übungen, die der Coach im Katalog mit `perSide` markiert.
- Ein Gewicht, zwei Felder für die Wiederholungen, einmal abhaken und eine Pause je Satz. Rechts zählt mit links mit, bis Ben rechts selbst ändert; so bleibt es ohne Unterschied bei gleich viel Tippen.
- Die schwächere Seite zählt für Bestwerte, Steigerungsvorschlag und Vorbelegung. Das passt zur Regel des Coaches, dass rechts nicht mehr macht als links.
- Ab Januar sind zwei Übungen vorgesehen: Bizepscurls KH (gleiche `id`, weil schon bisher Seite für Seite) und Seitheben Kabel (neu). Mehr nicht, weil einseitige Übungen fast doppelt so lange dauern.

**Neu in Version 2.6 (Reihenfolge vom Coach, 16.12.2026):**
- Die Erinnerung an die Sicherung zählt auch Tagebuch und Messungen und nennt, was seitdem dazukam. Sie kommt nach 7 Tagen oder 4 Trainings, aber nur, wenn es Neues gibt, und steht jetzt direkt unter „Diese Woche“.
- Ab 7 Tagen nach der letzten Messung steht in „Diese Woche“ die Zeile „Letzte Messung: vor 8 Tagen · Eintragen“. Wer nie gemessen hat, wird nicht gefragt.
- Danach geplant: Bilanz je Planpaket (Anfang Januar), Kurve links/rechts (nach einigen Wochen mit dem Januar-Paket).

**Neu in Version 2.7 (als 2.2 geplant, umgesetzt 16.12.2026):**
- Die eigene Notiz vom letzten Mal steht mit Datum über den Sätzen der Übung, auch wenn die Übung mit Grund ausgelassen wurde. Beim nächsten Mal ohne Notiz verschwindet sie; was dauerhaft gilt, gehört in die Geräte-Einstellung.
- Der Plan-Import zeigt vor dem Übernehmen jede Änderung als „100 → 105 kg“. Ein neues Paket wird mit dem aktiven desselben Bereichs verglichen, weil es dieses meist ablöst. „Zuletzt trainiert mit …“ steht dabei, wenn Ben im Training schon ein anderes Gewicht genommen hat.

**Neu in Version 2.8 (Wiedereinstiegs-Hilfe, umgesetzt 16.12.2026):**
- Nach mehr als 10 Tagen ohne Gym-Training fragt die App beim Start: „Sanft einsteigen“ (85 % Gewicht, 2 Sätze) oder „Normal“. Ohne Auswahl startet sie normal.
- Kein Angebot, wenn das Paket erst nach dem letzten Training beginnt oder die Zielwerte in der Pause geändert wurden: Diese Gewichte sind schon für danach gedacht.
- Gerechnet wird in ganzen Schritten vom letzten Gewicht aus (31 → 26 kg bei 5-kg-Schritten), damit es das Gewicht am Gerät gibt.
- Beim nächsten Training bietet die App das Gewicht von vor der Pause an. Das sanfte Training zählt fürs Wochenziel und trägt im Export `reentry`.

**Neu in Version 2.9 (nach Rückmeldung des Coachs, umgesetzt 16.12.2026):**
- **Bilanz je Paket**, beim laufenden Paket als Zwischenstand: Trainings, Wochen mit erreichtem Ziel, je Übung der beste Satz am Anfang und Ende mit Wiederholungen, Ausdauer, Messungen. Körperfett als 4-Wochen-Schnitt. Zu finden unter dem Trainingstag, unter „Mehr“ (auch archivierte Pakete) und in der Erinnerung ans nächste Paket. Nur in der App, nicht im Export.
- Sanfte Trainings zählen bei Anzahl und Wochenziel mit, bei den Gewichten nicht.
- Eine Woche gehört zu dem Paket, in dem ihr Donnerstag liegt. Die laufende Woche zählt erst, wenn ihr Ziel erreicht ist.
- **Sanfter Einstieg je Trainingstag:** Nach der Pause ist jeder Plan einmal sanft. Wer beim ersten Training „Normal“ wählt, wird nicht nochmal gefragt. Gerechnet wird immer vom Gewicht vor der Pause, damit Übungen in beiden Plänen nicht doppelt gekürzt werden.

**Neu in Version 3.0 (Unterwegs-Paket, nach Rückmeldung des Coachs, umgesetzt 16.12.2026):**
- Neue Übungsarten: ohne Gewicht (`bodyweight`), Widerstandsband mit Stufe als Text (`band`), auf Zeit (`timed`, Sekunden statt Wiederholungen). Sätze ohne Gewicht haben kein `weightKg`, statt einer 0, die wie ein Wert aussieht.
- Countdown für Übungen auf Zeit: 5 Sekunden Vorlauf, Piep am Anfang und Ende, bei 0 hakt die App den Satz ab, damit man nicht zum iPhone greifen muss. „Jetzt fertig“ notiert die gehaltene Zeit.
- Steigerung ohne Gewicht nur als Hinweis „Schwerere Variante?“. Die Variante legt der Coach fest.
- Bereich „Unterwegs“ zählt fürs Wochenziel von Gym mit, aber nicht als Kurzversion. Für den sanften Einstieg zählt nur Gym.
- Bestwerte mit Band gelten nur für dasselbe Band.
- Sieben Zeichnungen nach den Beschreibungen des Coachs: die sechs Übungen und Tischrudern als Ersatz ohne Band. Die Split-Kniebeuge ohne Gewicht hat eine eigene `id` (`split-kniebeuge-kg`), damit sich ihr Verlauf nicht mit dem der Kurzhantel-Variante mischt.

**Neu in Version 3.5.2 (19.12.2026):** Der Beispieltext im Essensfeld passt zur gewählten Mahlzeit (Frühstück: 2 Brötchen mit Käse, Mittag: Teller Nudeln mit Soße, Abend: Salat mit Hähnchen, Snack: halbe Tüte Chips, Getränk: Cappuccino).

**Neu in Version 3.5.1 (19.12.2026):** Ein Tipp auf „Tagebuch“ unten öffnet immer „Essen“ mit dem heutigen Tag, weil Ben dort täglich mehrmals einträgt. Der zuletzt gewählte Reiter wird nicht mehr gespeichert. „‹ Tagebuch“ aus einem Training oder aus „Alle Übungen“ führt zurück zu „Training“, „Messen“ und „Fotos“ auf Heute führen zu „Körper“.

**Neu in Version 3.5 (Feinschliff, umgesetzt 19.12.2026):**
- Kleine türkise Symbole in dunkel getönten Kacheln (`ic()` und `ICONS` in app.js, eigene Strichzeichnungen im 24er-Raster): bei „Fällig“ (Maßband, Wolke, Kamera), „An Coach senden“, „Plan einfügen“, „Als Nächstes“ (Hantel), „Letztes Mal“ (Uhr), im Tagebuch je Mahlzeit (Tasse, Besteck, Keks, Glas, Mond), je Training (Hantel) und je ältere Messung (Maßband).
- Essens-Einträge zeigen jetzt die Mahlzeit fett mit Uhrzeit und darunter, was gegessen wurde.
- Im Training stehen Gewicht und Wiederholungen in 44 Punkt (vorher 28), die Plus- und Minus-Knöpfe sind größer.
- Wochentage und Haken als runde Quadrate statt Kreise.

**Neu in Version 3.4 (neues Aussehen, Grundlage, umgesetzt 19.12.2026):** aus drei Entwürfen gemischt, die Ben ausgewählt hat.
- Akzent Türkis `#3dd6c6` statt Orange, Text darauf `#04241f`; auch „erledigt“ ist türkis statt grün. Fast schwarzer Grund `#050607`, Karten `#131518`, ohne Rahmen, stärker abgerundet.
- Überschriften und Übungsnamen in kräftigen Großbuchstaben, kleine Beschriftungen und Kartentitel gesperrt in Grau.
- Neues Logo „Stufen nach oben“: drei ansteigende türkise Balken, in der Kopfzeile mit weißem Pfeil. Die App-Symbole (`icons/`) sind mit System.Drawing aus derselben Geometrie gezeichnet (64er-Raster, Glyphe auf 68 % verkleinert, damit sie auch rund beschnitten passt).
- Übungsbilder in Türkis; ältere, schon gespeicherte Bilder färbt die App beim Anzeigen um.
- Die Farben der Körperkurven bleiben, wie Ben sie gewählt hat (Gewicht blau, Körperfett grün); Bauchumfang nimmt den Akzent.
- Danach geplant (3.5): kleine Symbole bei „Fällig“, im Tagebuch und bei „Letztes Mal“, große Zahlen beim Eintragen, Wochentage als runde Quadrate.

**Neu in Version 3.3 (Aufräumen nach Bens Wunsch, umgesetzt 19.12.2026):**
- Neuer erster Tab **„Heute“**, die App öffnet dort: „Als Nächstes“ mit dem geplanten Termin, „Diese Woche“ in einer Reihe (Tage fürs Wochenziel gefüllt, andere Trainings nur umrandet), „Fällig“ (Messen und Fotos, Sichern, Fotos sichern; nur wenn etwas ansteht), Paket-Erinnerungen, „An Coach senden“ und „Plan einfügen“.
- **„Pläne“** zeigt nur noch Bereiche, Pakete und Trainingstage. Ben fand Woche, Messen und Sichern dort fehl am Platz.
- Der Tab **„Verlauf“ ist im Tagebuch aufgegangen**: Schalter Training · Essen · Körper, Training vorne; die App merkte sich bis 3.5 den zuletzt gewählten Schalter (ab 3.5.1 öffnet die Tab-Leiste immer Essen). Training zeigt 4 Wochen (auf Wunsch 8) und die Trainings nach Monat, ohne Tagesansicht.
- Verlauf je Übung: im Training antippen oder über „Alle Übungen“ am Ende der Liste; zurück geht es dorthin, woher man kam.
- Leiste: Heute · Pläne · Tagebuch · Daten · Mehr. Danach geplant: die Optik über alle Seiten.

**Neu in Version 3.2 (Satzpause, Wunsch von Ben, umgesetzt 19.12.2026):**
- Der nächste Satz steht groß in der Mitte der Pause. Gewicht und Wiederholungen lassen sich dort schon ändern; spätere Sätze derselben Übung ziehen beim Gewicht mit wie im Training.
- Ring kleiner, +15 s und –15 s daneben. Der Alarm ist ein Glocken-Knopf neben „Weiter“; die Erklärung kommt einmal beim ersten Antippen.
- Weggefallen: der Alarm-Kasten mit Erklärung und die Zeile „Bildschirm bleibt an“ (die Einstellung bleibt unter „Mehr“).

**Neu in Version 3.1 (Fortschrittsfotos, nach Rückmeldung des Coachs, umgesetzt 16.12.2026):**
- Tagebuch → Körper: Karte „Fotos“ mit den Ansichten Vorne und Seitlich. Die Bilder sind verdeckt, bis man sie antippt, und werden beim Verlassen der Seite oder der App wieder verdeckt.
- Aufgenommen wird mit der Kamera-App, ausgewählt in der App. Das Original bleibt in der Fotos-App, die App speichert nur eine Kopie mit 1200 × 1600 Punkten (meist unter 200 KB).
- Beim Hinzufügen verschieben und zoomen, bis Schultern und Hosenbund auf zwei Linien liegen; das Startfoto lässt sich durchscheinend darüberlegen. Nur so sind Spiegelfotos mit wechselndem Abstand vergleichbar.
- Vergleich von zwei Terminen mit Bauchumfang und Gewicht. Körperfett fehlt bewusst, der Wert der Waage schwankt zu stark.
- Alle 4 Wochen an einem Montag, zusammen mit der Mess-Erinnerung in einer Zeile.
- Eigene Datei „Fotos sichern“, damit die normale Sicherung klein bleibt. Der Coach bekommt nur die Tage.
- Technik: `js/photos.js` (Bild öffnen, ausrichten, verkleinern), Bilder in einem eigenen Speicherbereich, der erst beim Anzeigen gelesen wird.

## Pausenalarm bei gesperrtem Bildschirm – Optionen

Das Grundproblem: iOS hält Web-Apps an, sobald der Bildschirm gesperrt ist oder du die App wechselst. Eine Web-App kann auch keine Mitteilung „in 90 Sekunden“ auf dem Gerät planen. Das geht nur über Web Push, also mit einem Server. Vibrieren können Web-Apps auf dem iPhone gar nicht. Damit der Timer trotzdem stimmt, rechnet die App immer mit der Uhrzeit des Satzendes. Wenn du zurückkommst, zeigt sie die richtige Restzeit oder „Pause seit 0:40 überzogen“.

| Option | Klingelt gesperrt? | Aufwand | Haken |
|---|---|---|---|
| **A. App-Timer, Bildschirm bleibt an** (Wake Lock) | nein, nur wenn die App offen ist | gering | Kein Vibrieren. Ton nur bei offener App. Kostet etwas Akku. Wake Lock funktioniert in Home-Bildschirm-Apps erst seit iOS 18.4 |
| **B. Kurzbefehl startet iOS-Timer:** Taste „Alarm aufs iPhone“ öffnet einen Kurzbefehl, der den normalen Timer der Uhr-App stellt | **ja**, mit Ton und Vibration | einmalig einen Kurzbefehl anlegen, danach ein Tipp | Kurzer Wechsel in die Kurzbefehle-App, zurück über „◀“ oben links. ±15 s in der App ändert den iOS-Timer nicht mehr |
| **C. Web Push über eigenen Mini-Server** (z. B. Cloudflare Worker, kostenlos) | **ja**, als Mitteilung mit Ton | hoch: Server, Schlüssel, Push-Erlaubnis | Braucht Netz im Studio, ein paar Sekunden Verzögerung. Weicht vom Prinzip „kein Server“ ab |
| **D. Audio-Trick:** App spielt eine Tonspur „Stille + Gong“, die beim Sperren weiterläuft | unzuverlässig | mittel | Unterbricht deine eigene Musik, in Home-Bildschirm-Apps wackelig, kann nach iOS-Updates brechen. Höchstens als Experiment |

**Empfehlung für Version 1: A + B.** Liegt das Handy neben dir, läuft der App-Timer bei angelassenem Bildschirm. Steckst du es ein, tippst du einmal „Alarm aufs iPhone“, und der iOS-Timer klingelt in der Tasche. Nervt der App-Wechsel bei B auf Dauer, ist C der Ausbau für Version 2. Ob B den App-Wechsel stört und wie laut A im Studio ist, testen wir früh am echten Gerät.

## Technik-Eckpunkte (ohne Code)

- **Statische Web-App:** HTML, CSS, JavaScript, Manifest und Service Worker für den Offline-Betrieb. Kein Server, kein Build-Zwang. Entwickeln auf Windows reicht, du brauchst keinen Mac und kein Apple Developer Program.
- **Speicher:** IndexedDB auf dem iPhone. Home-Bildschirm-Apps sind von der 7-Tage-Löschregel von Safari ausgenommen. Aber: **Löschst du das App-Symbol, sind die Daten weg.** Deshalb erinnert die App alle paar Trainings an eine Komplettsicherung.
- **Daten hängen an der Web-Adresse.** Ziehst du später auf eine andere Adresse um, nimmst du die Daten per Sicherung und Wiederherstellung mit.
- **Teilen:** Das iOS-Teilen-Menü für Exportdateien funktioniert in Web-Apps. Fallback ist Kopieren in die Zwischenablage.
- **Prüfung beim Import:** Die App prüft jede Datei gegen das Format und meldet Fehler verständlich, z. B. „Übung ‚latzug‘ fehlt im Katalog“, statt halb zu importieren.

## Hosting: GitHub Pages (kostenlos, HTTPS)

1. Öffentliches Repository anlegen, z. B. `trainings-app`. Öffentlich ist nur der Code, deine Trainingsdaten verlassen nie das iPhone.
2. Repository → Settings → Pages → „Deploy from a branch“, Branch `main`, Ordner `/` (root).
3. Nach ca. 1 Minute läuft die App unter `https://<dein-name>.github.io/trainings-app/`, HTTPS ist automatisch dabei.
4. Auf dem iPhone: Adresse in **Safari** öffnen → Teilen → „Zum Home-Bildschirm“. Ab dann startet sie als eigene App ohne Browserleiste.
5. Updates: Änderungen pushen, die App lädt sie im Hintergrund am Dateizwischenspeicher von iOS vorbei und zeigt dann „Neue Version bereit · Neu laden“ (ab Version 1.3). Unter „Mehr“ → „Nach Update suchen“ lässt sich ein Update sofort holen; Pläne und Trainings bleiben dabei erhalten. Ein neues App-Symbol übernimmt iOS nur bei Neuinstallation (vorher sichern, danach Sicherung einspielen).

Alternative, falls der Code doch privat sein soll: **Cloudflare Pages** (kostenlos, privates Repository möglich). Für Option C (Push) wäre Cloudflare ohnehin der passende Ort.

## Ideen für später (Stand 7.12.2026)

Gesammelt und vom Fitnesscoach bewertet (7.12.2026). Seine Reihenfolge: Wochenübersicht mit Serie, Ersatzübung, Aufwärmsätze, Übungsbilder, Geräte-Einstellungen, nur Neues teilen, Paket-Erinnerung, Bestwerte, Körpergewicht, Laufband-Kurve. Zusätzlich gewünscht: Kurzversion mit 4 Übungen, Feld für Beschwerden. Umgesetzt in 1.4: Wochenübersicht mit Serie, Kurzversion, Geräte-Einstellungen, „Notiz / Beschwerden“. Umgesetzt in 1.5: Ersatzübung und Aufwärmsätze. Umgesetzt in 1.6: Übungsbilder für die 17 Planübungen nach den Angaben des Coaches (Hyperextensions: Hammer-Strength-Sitzmaschine). Offen: Bilder für die Ersatzübungen, sobald das neue Coach-Paket mit `alternatives` da ist.

**Paket 3, Übungsbilder (beschlossen 7.12.2026, umgesetzt in 1.6):** Die Zeichnungen stecken in den Daten, nicht im App-Code, damit neue Übungen keine neue App-Version brauchen.
- Katalogfeld `image` (optional) mit der Zeichnung als SVG-Text, etwa 2 KB je Übung.
- **Claude Code zeichnet alle Bilder**, der Fitnesscoach beschreibt neue Übungen nur (Start, Ende, Technik, Gerät; Vorlage in DATENFORMAT Abschnitt 3a). So bleibt der Stil einheitlich und keine Zeichnung geht verloren, wenn der Coach ein Paket ohne Bilder schickt.
- Werkzeug: `grafiken/zeichnen.py` mit einem festen Baukasten (300 × 180, Startstellung grau, Endstellung türkis (bis 3.3 orange; die App färbt ältere gespeicherte Bilder beim Anzeigen um), gestrichelter Pfeil für die Bewegung). Es schreibt den Grafikkatalog `grafiken/uebungsbilder.json` (`"source": "grafikkatalog"`) und auf Wunsch einen Kontaktbogen zur Kontrolle (`python grafiken/zeichnen.py grafiken/kontaktbogen.html`).
- In der App: „Daten“ → „Bilder aktualisieren“ holt den Katalog von der App-Adresse. Neue Bilder brauchen also nur einen Push der JSON-Datei, keine neue App-Version. Der Katalog setzt bei vorhandenen Übungen nur Bild und leere Notiz.
- Die App zeigt das SVG nur als Bild (`<img>` mit Data-URL), dadurch kann darin nichts ausgeführt werden. Der Import lehnt zusätzlich Skripte und Dateien über 20 KB ab.
- In der Sicherung sind die Bilder enthalten, im Export für den Coach nicht. Fehlt `image` in einer importierten Übung, bleibt das vorhandene Bild erhalten.
- Bild klein neben der Übung im Training und im Übungsverlauf, Tippen vergrößert. Ohne Bild zeigt die App „Bild suchen“ (Bildersuche zum Übungsnamen im Browser).

**Im Studio**
1. **Ersatzübung bei belegtem Gerät:** Der Fitnesscoach liefert je Übung eine Alternative (z. B. Kurzhantel statt Maschine). In der App „Tauschen“ statt „Überspringen“, der Verlauf läuft unter der Ersatzübung weiter.
2. **Geräte-Einstellungen merken:** Sitzhöhe, Polster, Griff einmal eintragen, die App zeigt sie bei jedem Training über der Übung.
3. **Aufwärmsätze:** leichte Sätze vor der ersten schweren Übung, die mitlaufen, aber nicht in die Wertung zählen.
4. **Übungsbilder als eigene Zeichnungen:** je Übung eine schlichte Strichfigur in den App-Farben mit Start- (grau) und Endstellung (türkis, früher orange) und einem Satz zur Technik. Funktioniert offline, sieht einheitlich aus, zeigt aber ein allgemeines Gerät. Neue Übungen werden nachgezeichnet. Eine Probe für Hyperextensions gab es am 7.12.2026. Ergänzend denkbar: eigenes Foto vom Gerät aus der App heraus (bleibt auf dem iPhone, nicht im Coach-Export) und ein Knopf „Bild suchen“ für die Bildersuche zum Übungsnamen. Bilder aus der Websuche werden nicht in die App kopiert (Urheberrecht).

**Fortschritt und Motivation**
5. **Wochenübersicht:** Kalender mit Trainingstagen und Serie, z. B. „3 Wochen in Folge 2× pro Woche“.
6. **Bestwerte feiern:** Am Trainingsende „Neuer Bestwert: Beinpresse 115 kg × 10“.
7. **Körpergewicht und Maße:** gelegentlich eintragen, mit Kurve; geht auch an den Fitnesscoach.
8. **Laufband-Verlauf als Kurve:** Dauer und Steigung über die Wochen.

**Zusammenarbeit mit dem Fitnesscoach**
9. **Erinnerung ans nächste Planpaket:** Das Paket nennt, bis wann es gilt; an dem Tag zeigt die App „Neues Paket beim Coach anfordern“.
10. **„Neu seit dem letzten Teilen“:** Die App merkt sich, was schon geteilt wurde, und teilt nur neue Trainings.

**Zweite Bewertung des Coaches (7.12.2026, nach 1.8):** Umgesetzt in 1.9: „An Coach senden“ (nur Neues, mit Anfragetext), Kurzabfrage Muskelkater/Tagesform als Zahlenfelder, „Auch Kurz zählt“. Sein Rat: höchstens 1–2 Funktionen pro Version, nach 1.9 erst mal Pause und trainieren. Umgesetzt in 2.0: Erinnerung ans nächste Planpaket (Planfeld `endDate`, 3 Tage vorher, Knopf „Neues Paket anfordern“), Bestwerte ab Planstart, Ausdauer-Kurve. Nicht umgesetzt:
- Feste Trainingstage (Di/Fr): Push am Morgen geht ohne Server nicht; Ben nutzt dafür den Kalender, „Heute ist Trainingstag“ in der App braucht es nicht (Entscheidung 7.12.2026)
- Gestrichen: Körpergewicht (Waage und Wochenreview decken das ab); mit 2.4 doch umgesetzt

**Als Web-App nicht oder nur mit großem Aufwand:** Apple Watch, Apple Health, Mitteilungen auf dem Sperrbildschirm ohne Kurzbefehl (bräuchte einen Server), automatische Cloud-Sicherung.

## Offene Punkte

1. ~~Kurzhanteln in Gainsfire~~ – geklärt am 6.12.2026: Gainsfire zeigt das Gewicht **je Hand** (`perHand`), die Umwandlung übernimmt es unverändert.
2. **Rudern Seilzug eng:** Der Plan nennt 30 kg mit Start bei 20 kg, in Gainsfire waren es zuletzt 16,5 kg. Im Beispielplan steht 20 kg als Startgewicht mit Hinweis. Kurz mit dem Fitnesscoach klären.
3. **Gewichtsstufen der Geräte:** Gainsfire zeigt Werte wie 31, 34,5, 38 oder 56,5 kg, die Geräte haben also unterschiedliche Stufen. Vorschlag: Die App merkt sich je Übung den zuletzt verwendeten Sprung. Der Fitnesscoach muss `stepKg` nur angeben, wenn er ihn kennt.
4. **Weitere Gainsfire-PDFs:** Wie viele gibt es? Der Fitnesscoach kann sie in Stapeln umwandeln.
5. **Technik:** reines JavaScript oder ein kleines Framework. Das entscheiden wir in der Code-Sitzung.
