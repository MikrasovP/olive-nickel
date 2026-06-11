#!/bin/bash
# Commit gate (PreToolUse hook, Bash matcher): blocks `git commit` unless the
# lightweight checks pass — unit tests, typecheck, and lint in both packages.
# Exit 2 blocks the tool call and feeds stderr back to the model as feedback.
# Deliberately excluded (need services/tokens): test:integration, e2e, evals.

input=$(cat)
command=$(printf '%s' "$input" | python3 -c "import json,sys; print(json.load(sys.stdin).get('tool_input',{}).get('command',''))" 2>/dev/null)

case "$command" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

run() {
  local label="$1"
  shift
  local out
  if ! out=$("$@" 2>&1); then
    echo "COMMIT BLOCKED — ${label} failed. Fix it, then retry the commit:" >&2
    printf '%s\n' "$out" | tail -25 >&2
    exit 2
  fi
}

run "server unit tests" npm test --prefix server
run "web unit tests" npm test --prefix web
run "server typecheck" npm run typecheck --prefix server
run "web typecheck" npm run typecheck --prefix web
run "server lint" npm run lint --prefix server
run "web lint" npm run lint --prefix web

exit 0
