#!/bin/bash
# Runs setup/bootstrap.sh against stub commands in a throwaway home. Linux only: on a Mac the script
# would find the real Homebrew. Usage: bash setup/test-bootstrap.sh
SRC="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$(uname -s)" = "Darwin" ] || [ -e /opt/homebrew ] || [ -e /usr/local/bin/brew ]; then
  echo "Not run: this test needs a machine without Homebrew (Linux)."; exit 2
fi
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
PASS=0; BAD=0
expect() { if eval "$2"; then echo "ok   $1"; PASS=$((PASS+1)); else echo "FAIL $1"; BAD=$((BAD+1)); fi; }
new_case() {
  CASE="$WORK/$1"; mkdir -p "$CASE/home" "$CASE/bin" "$CASE/repo/setup" "$CASE/repo/skills/alpha" "$CASE/repo/skills/beta"
  cp "$SRC/setup/bootstrap.sh" "$SRC/setup/env.example" "$CASE/repo/setup/"
  echo a > "$CASE/repo/skills/alpha/SKILL.md"; echo b > "$CASE/repo/skills/beta/SKILL.md"
  for c in xcode-select brew mise jq fzf bat rg fd tree direnv http pandoc pdftotext magick ffmpeg tesseract yt-dlp node npm claude vercel stripe supabase wrangler netlify agent-browser python3 gh zsh; do
    printf '#!/bin/bash\necho "%s $*" >> "%s/calls"\nexit 0\n' "$c" "$CASE" > "$CASE/bin/$c"
  done
  printf '#!/bin/bash\necho Darwin\n' > "$CASE/bin/uname"
  chmod +x "$CASE/bin/"*
}
run() { HOME="$CASE/home" PATH="$CASE/bin:/usr/bin:/bin" bash "$CASE/repo/setup/bootstrap.sh" "$@" > "$CASE/out" 2>&1; CODE=$?; }
last_call() { tail -n 1 "$CASE/calls"; }

# ── Profile setup is offered only when there is no profile ──
new_case fresh
run --yes --no-launch </dev/null
expect "fresh: exits 0" '[ "$CODE" -eq 0 ]'
expect "fresh: alpha is linked" '[ -L "$CASE/home/.claude/skills/alpha" ]'
expect "fresh: .zshrc has the managed block" 'grep -q AIGTM_BOOTSTRAP_START "$CASE/home/.zshrc"'

new_case launch
run --yes </dev/null
expect "launch: claude starts" '[[ "$(last_call)" == "zsh "* ]]'
expect "launch: no profile, so it asks to set one up" '[[ "$(last_call)" == *"Set up my GTM profile" ]]'

new_case launch-again
mkdir -p "$CASE/home/.claude"; echo me > "$CASE/home/.claude/CLAUDE.md"
run --yes </dev/null
expect "launch-again: claude starts" '[[ "$(last_call)" == "zsh "* ]]'
expect "launch-again: with a profile, no prompt" '[[ "$(last_call)" != *"GTM profile"* ]]'
expect "launch-again: output does not mention profile setup" '! grep -q "profile setup" "$CASE/out"'

echo "$PASS ok, $BAD failed"; [ "$BAD" -eq 0 ]
