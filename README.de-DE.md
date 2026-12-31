# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Aktuelle Codeversion: [V2.0.46](docs/releases/v2.0.46.md)

> Eine eigenentwickelte, plattformübergreifende Desktop-KI-Werkbank: eigene Modelle und API-Schlüssel mitbringen und Gespräche, Dateiverständnis, Wissensreferenzen, Fragen per Screenshot und Workspace-Aufgaben in einem Local-first-Client erledigen.

[Client herunterladen](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Warum dieser Client

- **Konsistent auf allen drei Plattformen, vollständig eigenentwickelt**: ein einheitliches Erlebnis unter Windows / macOS / Linux, mit Tray und schwebendem Schnellchat unter Windows; macOS-Builds sind mit Developer ID signiert und von Apple notarisiert — kein umgestylter Upstream-Client.
- **Deine Modelle, deine Daten**: eigener API-Schlüssel; unterstützt das G-LLM-Gateway, OpenAI-kompatible Anbieter sowie die nativen Protokolle von Anthropic / Gemini. Unterhaltungen, Assistenten, Wissensbasen und Gedächtnis bleiben zuerst auf dem eigenen Rechner; Chats, API-Schlüssel, Dateien, Screenshots und Wissensbasen-Inhalte werden nie erfasst.
- **Assistent zuerst, mehr als Chat**: Assistenten pro Szenario erstellen oder wählen; der Orchestrierungs-Assistent „Weiwo“ verteilt komplexe Aufgaben parallel an mehrere Fachassistenten.
- **Ein Workspace-Agent, der anpackt**: liest und ändert Dateien, führt Skripte aus und übernimmt einen kontrollierten Browser in autorisierten Verzeichnissen; Windows bietet eine Sandbox mit Schreibisolation auf OS-Ebene, jede Aktion wird einzeln freigegeben, gespeicherte Berechtigungsregeln sind einsehbar und widerrufbar.

## Für wen geeignet / nicht geeignet

- **Geeignet für**: Einzelpersonen und Teams, die eigene Modelle mitbringen, lokale Daten und Privatsphäre schätzen und ein einheitliches Desktop-Erlebnis auf allen drei Plattformen wollen; sowie Unternehmen mit White-Label-, OEM- oder privatem Deployment-Bedarf (siehe [kommerzielle Lizenz](./COMMERCIAL_LICENSE.md)).
- **Nicht geeignet für**: Nutzer, die null Konfiguration und einen gehosteten Chat-Dienst eines einzelnen Anbieters erwarten — dieses Projekt verlangt einen eigenen Modellanbieter und API-Schlüssel.

## Lizenz und Versionen

Seit V1.1.0 gilt [BUSL-1.1](./LICENSE): persönliche Nutzung und interne geschäftliche Nutzung sind kostenlos; White-Label, OEM, Weiterverkauf, Vertrieb durch Wettbewerber und das Anbieten von Hosting- oder Verwaltungsdiensten an Dritte erfordern eine [kommerzielle Lizenz](./COMMERCIAL_LICENSE.md). Der Umstellungstermin jeder Version ergibt sich aus der mitgelieferten `LICENSE`. Die aktuelle öffentliche Microsoft-Store-Version ist V2.0.45 (V2.0.46 ist in Zertifizierung), maßgeblich ist die [Store-Seite](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Hauptfunktionen

- Rollenbasierte Assistenten mit konfigurierbaren Modellen, Skills, Werkzeugen und zusammenarbeitenden Assistenten.
- Dateien in freigegebenen Ordnern lesen, bearbeiten und erstellen; Arbeitsschritte bleiben sichtbar.
- Autonomer Zielmodus zum Planen, Ausführen von Werkzeugen, kontinuierlichen Arbeiten und Prüfen der Ergebnisse.
- Unterstützung für OpenAI-compatible APIs in der Cloud, lokal und im LAN.
- Websuche, Bildgenerierungsmodelle, Wissensdatenbank, Schnellchat und lokale Nutzungsstatistiken.
- Gespräche, Einstellungen und Arbeitsdaten werden standardmäßig lokal gespeichert.

## Installation

Laden Sie die passende Version von der [Download-Seite](https://llm.gprophet.com/download) oder aus den [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases) herunter.

## Dokumentation und Lizenz

Die vollständige und laufend aktualisierte Dokumentation finden Sie im [chinesischen README](./README.md) oder im [englischen README](./README.en-US.md). Seit V1.1.0 gilt BUSL-1.1; das jeweilige Umstellungsdatum steht in der `LICENSE` der Version. V1.0.10 und ältere Versionen bleiben gemäß ihren Tags unter AGPL-3.0-only.
