# Raindrop.io

Verbinde Gladys mit [Raindrop.io](https://raindrop.io), dem
Lesezeichen-Manager: Verfolge deine Zähler und Sammlungen, reagiere auf neue
Lesezeichen und speichere Links aus deinen Szenen oder vom Dashboard. Gladys
spricht über das Internet mit der Cloud-API von Raindrop.io.

Ohne Raindrop.io-Konto entwickelt: getestet gegen einen nachgebauten Server,
der der offiziellen API-Dokumentation folgt. Rückmeldungen sind im
Gladys-Forum willkommen.

## Voraussetzungen

- Gladys Assistant 5.2 oder neuer, mit Internetzugang.
- Ein Raindrop.io-Konto (kostenlos oder Pro).
- Ein Test-Token: Öffne in Raindrop.io **Settings → Integrations**, klicke auf
  **Create new app** (beliebiger Name, zum Beispiel `Gladys`), öffne die App
  und klicke auf **Create test token**. Das Token gibt nur Zugriff auf dein
  eigenes Konto.

## Konfiguration

1. Öffne den Tab **Konfiguration** der Integration.
2. Füge das **Test-Token** ein.
3. **Verfolgte Sammlungen** (optional): die Namen der Sammlungen, die zu
   Geräten werden, durch Kommas getrennt (`Unsortiert, Rezepte`), Groß- und
   Kleinschreibung egal. Leer: **Unsortiert** und deine ersten 30 Sammlungen.
4. **Raindrop.io lesen alle**: 15 (Standard), 30 oder 60 Minuten. Neue
   Lesezeichen werden beim nächsten Lesen gemeldet.
5. **Sprache der Namen und Meldungen** legt die Namen der Funktionen (beim
   Hinzufügen eines Geräts festgelegt) und die Texte der Integration fest.
   Standardmäßig Französisch.
6. Speichere und nutze dann **Verbindung testen**: Es zeigt deinen Namen, die
   Anzahl der Lesezeichen und Sammlungen und die verfolgten Sammlungen, die
   nicht gefunden wurden.
7. Füge im Tab **Erkennung** die gewünschten Geräte hinzu.

## Geräte

**Raindrop.io** (dein Konto):

| Funktion                | Wert                                            |
| ----------------------- | ----------------------------------------------- |
| Lesezeichen             | Anzahl der Lesezeichen, ohne Papierkorb         |
| Unsortierte Lesezeichen | Lesezeichen in **Unsortiert**, noch einzuordnen |
| Neuestes Lesezeichen    | Titel des neuesten Lesezeichens oder „Keines“   |

**Raindrop.io · _Sammlung_** (eines pro verfolgter Sammlung, **Unsortiert**
eingeschlossen):

| Funktion             | Wert                                                       |
| -------------------- | ---------------------------------------------------------- |
| Lesezeichen          | Anzahl der Lesezeichen der Sammlung                        |
| Neuestes Lesezeichen | Titel des neuesten Lesezeichens der Sammlung oder „Keines“ |

Die Zähler behalten ihren Verlauf: Ein Diagramm zeigt, wie deine Leseliste
wächst.

## Dashboard-Widget

**Raindrop.io**: die Zähler, die sechs neuesten Lesezeichen und ein Knopf
**Link speichern**. In den Widget-Einstellungen zeigt **Sammlung** nur eine
Sammlung (ihren Namen in Gladys, ihren Zähler und ihre neuesten Lesezeichen);
**Zähler anzeigen** und **Speichern-Knopf anzeigen** blenden diese Blöcke aus.
Tippe auf ein Lesezeichen, um seine Beschreibung zu lesen und den Link zu
öffnen. **Link speichern** öffnet ein Formular: ein Link und Tags (durch Kommas
getrennt); der Link wird in der Sammlung des Widgets gespeichert, sonst in
**Unsortiert**.

## Szenen-Auslöser

- **Neues Raindrop.io-Lesezeichen**: Ein Lesezeichen wird zu Raindrop.io
  hinzugefügt, über die Browser-Erweiterung, die Mobil-App oder die Web-App.
  Der Filter **Sammlung** behält nur eine Sammlung (angeboten werden die als
  Geräte hinzugefügten Sammlungen); leer: jede Sammlung. Die von dieser
  Integration gespeicherten Lesezeichen werden nicht gemeldet.

Variablen: **Titel**, **Link**, **Website**, **Beschreibung**, **Tags** (durch
Kommas getrennt), **Sammlung** (ihr Name) und **Lesezeichen-ID**.

Das erste Lesen nach der Installation ist still: Schon vorhandene Lesezeichen
werden nicht gemeldet. Höchstens zehn Ereignisse werden pro Lesen gesendet;
der Rest gilt als gesehen.

## Szenen-Aktionen

- **Link in Raindrop.io speichern**: **Link** (Pflicht), und optional **Titel**
  (leer: Raindrop.io liest den Titel der Seite), **Sammlung** (der Name einer
  vorhandenen Sammlung; leer: **Unsortiert**) und **Tags** (durch Kommas
  getrennt). Liefert **Lesezeichen-ID**, **Titel** und **Schon gespeichert**:
  Ein schon in Raindrop.io vorhandener Link bleibt, wie er ist, ohne Duplikat.
- **Neueste Raindrop.io-Lesezeichen lesen**: **Sammlung** (leer: alle
  Sammlungen) und **Anzahl der Lesezeichen** (1, 3, 5 oder 10). Liefert die
  **Anzahl gelesener Lesezeichen**, die **Lesezeichen, eines pro Zeile** (Titel
  und Link) sowie **Titel** und **Adresse des neuesten Lesezeichens**, für eine
  Nachricht.

Ein Fehler (kein Link, unbekannte Sammlung, nichts zu lesen, abgelehntes Token)
erscheint rot in den Logs der Szene. Ohne Anzahl werden 5 Lesezeichen gelesen.

## Szenen-Beispiele

- **Kamera-Clips**: Eine Kamera-Integration, die den Link ihrer Clips liefert
  (Frigate, Shinobi…), löst aus → **Link in Raindrop.io speichern** mit diesem
  Link, Sammlung `Kamera`, Tag `Klingel`.
- **Morgenübersicht**: jeden Tag um 8:00 → **Neueste Raindrop.io-Lesezeichen
  lesen** aus `Lesen`, 3 Lesezeichen → eine Nachricht mit **Lesezeichen, eines
  pro Zeile** senden.
- **Eingang sortieren**: jeden Sonntag um 10:00 → nur weiter, wenn
  **Unsortierte Lesezeichen** über 20 liegt → eine Nachricht „Zeit, Raindrop.io
  aufzuräumen“ senden.
- **Neues Rezept**: Auslöser **Neues Raindrop.io-Lesezeichen**, Sammlung
  `Rezepte` → eine Nachricht „Neues Rezept: {{triggerEvent.data.title}}
  {{triggerEvent.data.url}}“ senden.

## Fehlerbehebung

- **„Raindrop.io hat das Token abgelehnt“**: Das Token wurde gelöscht oder
  falsch kopiert. Öffne in Raindrop.io → Settings → Integrations deine App und
  erstelle ein neues Test-Token.
- **„Raindrop.io begrenzt die Anfragen“**: Die API erlaubt 120 Anfragen pro
  Minute und Benutzer, geteilt mit deinen anderen Raindrop.io-Apps. Die
  Integration wartet die von Raindrop.io genannte Zeit ab und liest dann von
  selbst wieder.
- **„Raindrop.io antwortet nicht“**: Prüfe, ob Gladys das Internet erreicht.
- **„Keine Sammlung … in Raindrop.io“**: Der Sammlungsname der Szenen-Aktion
  muss einer vorhandenen Sammlung entsprechen. Lege sie zuerst in Raindrop.io
  an.
- Für mehr Details in den Logs der Integration setze `LOG_LEVEL=debug`.

## Grenzen

- Ein Raindrop.io-Konto: das des Tokens.
- Der Auslöser kommt beim nächsten Lesen (standardmäßig 15 Minuten), nicht
  sofort: Die API von Raindrop.io schickt nichts von sich aus.
- Ein Lesen kostet fünf Anfragen, plus eine pro hinzugefügtem Sammlungsgerät,
  dessen Zähler sich geändert hat und dessen neuestes Lesezeichen nicht unter
  den 50 neuesten des Kontos ist: weit unter den 120 Anfragen pro Minute der
  API.
- Die Integration löscht, verschiebt oder ändert nie ein Lesezeichen.
- Nicht mit Raindrop.io verbunden.
