# Bold Smart Lock

Entriegeln und verriegeln Sie Ihre Bold-Smart-Locks aus Gladys, behalten Sie Zustand und Batteriestand im Blick und nutzen Sie sie in Szenen und Dashboards.

## Voraussetzungen

- Ein Bold-Smart-Lock, eingerichtet und funktionsfähig in der Bold-App.
- Ein **Bold Connect** in der Nähe des Schlosses: Bold-Schlösser sprechen nur Bluetooth, Gladys erreicht sie daher über die Bold-Cloud und den Bold Connect. Ohne ihn erscheint das Schloss in Gladys (mit Batterie), lässt sich aber nicht aus der Ferne öffnen.
- Die Berechtigung zur **Fernöffnung** des Schlosses für Ihr Bold-Konto.
- Eine API-**Client-ID** und ein **Client-Secret** von Bold. Bold stellt sie auf Anfrage beim Support bereit (wie für Home Assistant): Fragen Sie nach einem „OAuth-API-Zugang“ für die private Nutzung.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Bold Smart Lock** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

1. Öffnen Sie den Reiter **Konfiguration** der Integration.
2. Klicken Sie einmal auf **Verbinden**, auch ohne Zugangsdaten: Der Verbindungsstatus zeigt dann die **Weiterleitungs-URI** Ihres Gladys. Geben Sie sie mit Ihrer Anfrage an den Bold-Support weiter: Bold registriert sie zu Ihrer Client-ID.
3. Geben Sie die von Bold erhaltene **Client-ID** und das **Client-Secret** ein und **speichern** Sie.
4. Klicken Sie auf **Verbinden**: Die Bold-Seite öffnet sich. Melden Sie sich mit Ihrem Bold-Konto an und erlauben Sie Gladys den Zugriff.
5. Zurück in Gladys zeigt der Status „verbunden“, und Ihre Schlösser erscheinen im Reiter **Erkennung**: Fügen Sie sie hinzu.

Weitere Einstellungen:

- **Aktualisierungsintervall**: wie oft Batterie und Bold Connect gelesen werden (standardmäßig 15 Minuten, mindestens 5 Minuten: Bold begrenzt die Anzahl der Anfragen).
- **Schwelle für schwache Batterie**: Wert, unter dem der Auslöser „Bold-Schloss: Batterie schwach“ startet (standardmäßig 20 %).

Die Schaltfläche **Bold-Verbindung testen** liest die Bold-Cloud sofort und zeigt, wie viele Schlösser gefunden wurden oder warum es fehlschlug.

## Verwendung

Jedes Schloss ist ein Gladys-Gerät mit zwei Funktionen:

- **Schloss**: Entriegeln (Gladys fordert bei Bold eine Fernöffnung an) öffnet die Tür für die in der Bold-App eingestellte Zeit, danach verriegelt sie sich selbst. Verriegeln beendet die Öffnung vorzeitig. Bold meldet die Riegelposition nicht: Wie in Home Assistant gilt der Zustand während der Öffnungszeit als „entriegelt“, sonst als „verriegelt“.
- **Batterie**: der vom Schloss gemessene Batteriestand in %.

Auf den Gerätekarten zeigt das Abzeichen **Cloud**, wenn ein Bold Connect das Schloss erreicht, **nicht erreichbar**, wenn keiner es erreicht, und einen orangefarbenen Punkt, wenn Ihr Konto das Schloss nicht aus der Ferne öffnen darf.

## Szenen und Dashboards

**Szenen-Auslöser**

- **Bold-Schloss: Batterie schwach**: Die Batterie eines Schlosses fällt unter die Schwelle der Konfiguration. Filter: das Schloss. Variable: `battery_level` (%).
- **Erreichbarkeit eines Bold-Schlosses geändert**: Ein Schloss wird über seinen Bold Connect erreichbar oder unerreichbar. Filter: das Schloss, der neue Status (erreichbar, nicht erreichbar). Variable: `status` (`online` oder `offline`).

Ein Neustart der Integration ist kein Ereignis: Die Auslöser starten bei einer Änderung zwischen zwei Lesungen der Bold-Cloud.

**Szenen-Aktionen**

- **Bold-Schloss entriegeln**: Ausgaben `unlocked` (ja/nein), `activation_seconds` und `error` (leer bei Erfolg). Eine Ablehnung durch Bold (kein Bold Connect, zu viele Anfragen…) stoppt die Szene nicht: Prüfen Sie `unlocked` in den nächsten Schritten.
- **Bold-Schloss verriegeln**: Ausgaben `locked` und `error`.
- **Bold-Schlösser aktualisieren**: liest die Cloud sofort; Ausgaben `lock_count` und `error`.

**Dashboard-Widget**

Das Widget **Bold-Schloss** zeigt das gewählte Schloss: Zustand und Batterie (live), ob sein Bold Connect online ist, die Berechtigung zur Fernöffnung, den Firmware-Status sowie die Tasten **Entriegeln** (mit Bestätigung) und **Verriegeln**.

## Datenschutz und Sicherheit

Das Client-Secret und die Bold-Tokens werden in der Gladys-Konfiguration der Integration gespeichert und nie in die Logs geschrieben. Die Integration spricht nur mit `api.boldsmartlock.com`, über HTTPS.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-bold-smart-lock/issues).
