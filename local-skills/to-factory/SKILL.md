---
name: to-factory
description: Hand an approved feature spec to the Software Factory by creating a GitHub issue with the factory label that points to the spec. Commits and pushes the spec to the default branch first if needed. Use after /write-spec.
argument-hint: "PROJ-X"
user-invocable: true
disable-model-invocation: true
---

# An die Software Factory übergeben

Übergibt eine fertige, vom Menschen abgenommene Spec an die Software Factory.

## Schritte

1. **Spec finden:** `ls -d features/<PROJ-X>-*/` → darin muss `spec.md` liegen. Gibt es keine, abbrechen: „Für <PROJ-X> gibt es noch keine Spec. Erst `/write-spec`."

2. **Spec committen und pushen.** Die Factory liest sie vom Standard-Branch, nicht von deinem Rechner. Wer `/to-factory` aufruft, will die Spec übergeben. Commit und Push der Spec gehören deshalb zum Befehl und brauchen keine eigene Rückfrage.
   - Standard-Branch: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`. Steht das Projekt auf einem anderen Branch (`git branch --show-current`): abbrechen und Bescheid sagen. Nicht selbst den Branch wechseln.
   - `git fetch origin`. Ist der lokale Branch hinter `origin/<standard-branch>` oder davon abgewichen (`git status -sb`): abbrechen und Bescheid sagen. Nicht selbst mergen oder rebasen.
   - **Committen:** Ist `features/<ordner>/spec.md` oder `features/INDEX.md` geändert oder noch nicht versioniert (`git status --porcelain -- features/<ordner>/ features/INDEX.md`), nur diese beiden Pfade stagen und committen: `git add features/<ordner>/spec.md features/INDEX.md`, Nachricht `docs(<PROJ-X>): Spec für <Feature-Name>`. Andere geänderte Dateien nicht mitnehmen, sondern in der Rückmeldung erwähnen.
   - **Pushen:** Die Commits anzeigen, die noch nicht auf GitHub sind: `git log --oneline origin/<standard-branch>..HEAD`. Betreffen alle nur `features/` (prüfen mit `git diff --name-only origin/<standard-branch>..HEAD`), direkt `git push origin <standard-branch>`. Sind andere Dateien dabei, die Commits auflisten und fragen, ob sie mitgepusht werden sollen. Nie mit `--force`.
   - Schlägt der Push fehl (z. B. Branch-Schutz, keine Rechte): Fehlermeldung zeigen und abbrechen, kein Issue anlegen.
   - Zum Schluss prüfen, dass die Spec auf GitHub identisch ist: `git diff --quiet origin/<standard-branch> -- features/<ordner>/spec.md`. Sonst abbrechen.

3. **Doppelte Übergabe vermeiden:** `gh issue list --label factory --state open --search "<PROJ-X> in:title" --json number,title`. Gibt es schon ein offenes Issue, dessen Link zeigen und abbrechen.

4. **Issue anlegen:**
   - Titel: `<PROJ-X>: <Feature-Name aus der Spec>`
   - Label: `factory`
   - Text:
     ```
     Spec: features/<ordner>/spec.md

     <ein Satz, worum es geht, aus den User Stories>

     **Akzeptanzkriterien (Kurzfassung):**
     - AK-1: …
     - AK-2: …

     _Die Spec ist der Vertrag. Die Factory baut danach und meldet sich hier bei Fragen._
     ```
   - Befehl: `gh issue create --label factory --title "…" --body-file <datei>`
   - `features/INDEX.md` hier **nicht** ändern. Den Status pflegt ab jetzt die Factory in ihrem Branch.

5. **Rückmeldung an den Nutzer:** ob committet und gepusht wurde (mit Commit-Hash) oder die Spec schon auf GitHub lag, dazu der Issue-Link und der Hinweis, dass die Factory es innerhalb einer Minute übernimmt. Fortschritt über die Labels am Issue bzw. das Board.
