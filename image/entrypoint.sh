#!/usr/bin/env bash
# Startet einen Factory-Job: Repo holen, Branch auschecken, Claude Code mit Playbook laufen lassen.
# Erwartet: REPO, ISSUE, BRANCH, MODEL (optional ADVISOR, SUBAGENT_MODEL), WORKFLOW, GH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN (oder ANTHROPIC_API_KEY)
# und /work/prompt.md (vom Runner geschrieben).
set -euo pipefail

log() { echo "[factory] $*"; }

: "${REPO:?}" "${ISSUE:?}" "${BRANCH:?}"
MODEL="${MODEL:-opus}"
export PHASE="${PHASE:-build}"   # check = prüfen, build = entwickeln, accept = unabhängige Abnahme
WORKFLOW="${WORKFLOW:-starter-kit}"

# Workflow-Skills als Nutzer-Skills bereitstellen (landen nicht im Ziel-Repo)
mkdir -p "$HOME/.claude/skills"
if [ -d "/factory/workflows/$WORKFLOW/skills" ]; then
  cp -r "/factory/workflows/$WORKFLOW/skills/." "$HOME/.claude/skills/"
fi

gh auth setup-git >/dev/null
GH_LOGIN=$(gh api user --jq .login)
GH_ID=$(gh api user --jq .id)
git config --global user.name "$GH_LOGIN (Software Factory)"
git config --global user.email "${GH_ID}+${GH_LOGIN}@users.noreply.github.com"
git config --global init.defaultBranch main

cd /work
if [ ! -d repo/.git ]; then
  log "Klone $REPO"
  gh repo clone "$REPO" repo -- --quiet
fi
cd repo
git fetch --quiet origin
DEFAULT_BRANCH=$(gh repo view "$REPO" --json defaultBranchRef --jq .defaultBranchRef.name)
if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  git checkout --quiet -B "$BRANCH" "origin/$BRANCH"
  # Die Abnahme startet immer mit genau dem gepushten Stand, ohne Reste früherer Läufe
  if [ "$PHASE" = "accept" ]; then git reset --quiet --hard "origin/$BRANCH" && git clean -ffdxq; fi
else
  git checkout --quiet -B "$BRANCH" "origin/$DEFAULT_BRANCH"
fi

# Abhängigkeiten installieren (zum Entwickeln und für die Abnahme nötig)
if [ "$PHASE" != "check" ] && [ -f .factory/setup.json ]; then
  INSTALL=$(jq -r '.install // empty' .factory/setup.json)
  if [ -n "$INSTALL" ]; then
    log "Setup: $INSTALL"
    bash -lc "$INSTALL" > /work/setup.log 2>&1 || log "Setup fehlgeschlagen (siehe /work/setup.log), der Agent kümmert sich"
  fi
fi

# Codegraph (Versuch, Config "graphify": true): nur Code, offline, ohne KI-Modell. Landet nie in einem Commit.
if [ "${GRAPHIFY:-}" = "1" ]; then
  export GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1
  grep -qx "graphify-out/" .git/info/exclude 2>/dev/null || echo "graphify-out/" >> .git/info/exclude
  if graphify extract . --code-only > /work/graphify.log 2>&1; then
    log "Codegraph gebaut: $(grep -o '[0-9]* nodes, [0-9]* edges' /work/graphify.log | tail -1)"
  else
    log "Codegraph fehlgeschlagen (siehe /work/graphify.log), Job läuft ohne"
    rm -rf graphify-out
  fi
fi

export FACTORY_DEFAULT_BRANCH="$DEFAULT_BRANCH"
source /usr/local/bin/factory-models
log "Starte Claude Code ($MODEL, Phase: $PHASE, Workflow: $WORKFLOW) für $REPO#$ISSUE auf $BRANCH"
set +e
claude -p "$(cat /work/prompt.md)" \
  --append-system-prompt-file /factory/playbook.md \
  --add-dir "/factory/workflows/$WORKFLOW" \
  --model "$MODEL" \
  --dangerously-skip-permissions \
  --output-format stream-json --verbose \
  > /work/claude.jsonl 2> /work/claude.err
CODE=$?
set -e
log "Claude Code beendet mit Exit-Code $CODE"
tail -n 1 /work/claude.jsonl | jq -r '"Ergebnis: " + ((.result // "-") | tostring | .[0:500])' 2>/dev/null || true
exit $CODE
