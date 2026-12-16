---
name: build-order
description: Show the build order of all features that are not finished yet (not Approved/Deployed and not done by the Software Factory), with open dependencies and the next step per feature. Reads features/INDEX.md, the specs and the factory issues on GitHub. Read-only. Use when planning what to spec or hand to the factory next.
argument-hint: "[Prio 0 | Prio 1 | … | alle]"
user-invocable: true
---

# Bau-Reihenfolge der offenen Features

Zeigt, in welcher Reihenfolge die noch nicht fertigen Features des Projekts gebaut werden sollten, was jedes davon noch blockiert und was der nächste Schritt ist.

**Nur lesen.** Dieser Befehl ändert keine Dateien, legt keine Issues an und committet nichts. Unstimmigkeiten werden gemeldet, nicht korrigiert.

Argument (optional): eine Prio-Stufe aus der Bau-Reihenfolge (z. B. `Prio 0`), um die Ausgabe darauf zu beschränken. Ohne Argument oder mit `alle`: alle offenen Features.

## Schritt 1: Feature-Karte lesen

**Immer den Stand von GitHub lesen, nicht die lokale Kopie.** Die Factory pflegt INDEX.md und Specs in ihren PRs, lokal ist das oft veraltet.
- `git fetch -q origin`, Standard-Branch: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`
- Dateien von dort lesen: `git show origin/<standard-branch>:features/INDEX.md` (Specs genauso, Ordnerliste mit `git ls-tree --name-only origin/<standard-branch> features/`)
- Ist der lokale Branch hinter GitHub (`git status -sb`), das am Ende in einem Satz erwähnen. Nicht selbst pullen.
- Klappt `git fetch` nicht: lokale Dateien lesen und sagen, dass der Stand veraltet sein kann.

Fehlt `features/INDEX.md`: abbrechen mit „Keine Feature-Karte gefunden. Erst `/init`.“

Daraus entnehmen:
- **Tabelle:** ID, Feature-Name (Kurzform: Text vor dem ersten Doppelpunkt), Status, Ordner.
- **Abschnitt „Bau-Reihenfolge“:** die Prio-Stufen in ihrer Reihenfolge, die Reihenfolge innerhalb jeder Stufe (Pfeilketten `P1 → P19 → …` und Aufzählungen) und alle Abhängigkeiten in der Form „(braucht P6 und P10)“ oder „P11 braucht P6 und P10“. Auch Bedingungen ohne Feature-ID notieren (z. B. „braucht eine Einwilligungsverwaltung“, „Quelle noch offen“).
- Features, die in keiner Prio-Stufe stehen, kommen ans Ende in eine Gruppe „Ohne Einordnung“.

## Schritt 2: Abhängigkeiten aus den Specs

Für jedes offene Feature mit Ordner: in `features/<ordner>/spec.md` den Abschnitt `## Abhängigkeiten` lesen. Als Abhängigkeit zählt eine Feature-ID nur, wenn ein Listenpunkt mit ihr beginnt (`- P6 (Wasserball-Regelwerk): …`; ältere Specs auch `PROJ-6`, das ist dasselbe wie `P6`). IDs, die nur im Fließtext vorkommen („Keine. Die Freigabe folgt in P2“), sind Ausblicke, keine Abhängigkeiten. Zeilen ohne Feature-ID (Regeln, Konventionen) ignorieren. Abhängigkeiten aus Spec und INDEX zusammenführen.

## Schritt 3: Tatsächlichen Stand von GitHub holen

Der Status in INDEX.md hinkt oft hinterher, die Labels der Factory sind aktueller.

```
gh issue list --label factory --state all --limit 200 --json number,title,state,labels,url
```

- Feature-ID aus dem Titel lesen (`P11: …`, ältere Issues `PROJ-6: …` = P6).
- Factory-Status = Label `factory:<status>` (new, checking, question, rejected, approved, working, accepting, review, done, failed).
- Gibt es mehrere Issues zu einer ID, zählt das neueste.
- Klappt `gh` nicht (nicht angemeldet, kein GitHub-Repo): mit dem Stand aus INDEX.md weitermachen und das in der Ausgabe sagen.

## Schritt 4: Fertige Features aussortieren

Ein Feature gilt als **fertig**, wenn der INDEX-Status `Approved` oder `Deployed` ist **oder** das Factory-Issue das Label `factory:done` hat. Fertige Features erscheinen nicht in der Liste, zählen aber als erfüllte Abhängigkeit.

Alle anderen sind **offen**. Einordnung des Stands (das Factory-Label hat Vorrang vor INDEX):

| Stand | Woran erkennbar | Nächster Schritt |
|---|---|---|
| Nur Idee | INDEX `Roadmap`, kein Ordner/keine Spec | `/write-spec <PX>` |
| Spec fertig | `spec.md` vorhanden, kein offenes Factory-Issue | `/to-factory <PX>` |
| Bei der Factory | offenes Issue mit `factory:new`, `checking`, `approved`, `working`, `accepting` | abwarten |
| Wartet auf dich | `factory:question`, `rejected`, `failed`, `review` | Issue bzw. PR ansehen (Link) |

Hat ein Feature offene Abhängigkeiten, bleibt der nächste Schritt trotzdem stehen, aber mit dem Zusatz „blockiert durch …“. Eine Spec darf schon geschrieben werden, wenn Abhängigkeiten noch offen sind, an die Factory übergeben werden sollte es erst, wenn sie fertig sind (oder zumindest bei der Factory in Arbeit, wenn sie in der Reihenfolge direkt davor stehen).

## Schritt 5: Reihenfolge bilden

1. Grundlage ist die Reihenfolge aus „Bau-Reihenfolge“: Prio-Stufen nacheinander, innerhalb einer Stufe in der dort genannten Reihenfolge.
2. Abhängigkeiten gehen vor: Steht ein Feature vor einer seiner offenen Abhängigkeiten, die Abhängigkeit davor ziehen (auch über Prio-Stufen hinweg) und das in der Spalte „Hinweis“ vermerken („vorgezogen, weil P15 es braucht“).
3. Zyklen oder Abhängigkeiten auf IDs, die es im INDEX nicht gibt, nicht auflösen, sondern unter „Unstimmigkeiten“ melden.

## Schritt 6: Ausgabe

Auf Deutsch, knapp, ohne Einleitung:

**1. Jetzt dran** – höchstens drei Features: die ersten in der Reihenfolge, die nicht blockiert sind, mit dem konkreten nächsten Schritt (Befehl bzw. Link). Läuft gerade etwas bei der Factory, das zuerst nennen.

**2. Reihenfolge** – eine Tabelle pro Prio-Stufe (bzw. nur die gewählte Stufe):

| # | ID | Feature | Stand | Offene Abhängigkeiten | Nächster Schritt | Hinweis |
|---|---|---|---|---|---|---|

- `#` läuft über alle Stufen durch.
- „Stand“ wie in der Tabelle aus Schritt 4, bei der Factory mit Label (z. B. „Bei der Factory (Abnahme)“).
- „Offene Abhängigkeiten“: nur die noch nicht fertigen, sonst „–“. Bedingungen ohne ID im Wortlaut kurz dazu.

**3. Unstimmigkeiten** (nur wenn es welche gibt), zum Beispiel:
- INDEX sagt `Planned`, das Issue ist aber `factory:done` → „INDEX.md bei P11 auf Approved setzen“
- Abhängigkeit auf eine unbekannte ID, Zyklus, Feature ohne Prio-Stufe
- INDEX-Ordner angegeben, aber keine `spec.md` darin

Zum Schluss ein Satz, wie viele Features fertig und wie viele offen sind (z. B. „11 fertig, 18 offen“). Dateien nicht ändern. Wenn INDEX.md korrigiert werden sollte, das anbieten, nicht selbst tun.
