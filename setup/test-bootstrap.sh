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

# ── A real folder in ~/.claude/skills is the user's ──
quiet() { run --yes --no-launch </dev/null; }
new_case kept
mkdir -p "$CASE/home/.claude/skills/alpha"; echo mine > "$CASE/home/.claude/skills/alpha/SKILL.md"
quiet
expect "kept: exits 0" '[ "$CODE" -eq 0 ]'
expect "kept: the changed folder is untouched" '[ "$(cat "$CASE/home/.claude/skills/alpha/SKILL.md")" = mine ]'
expect "kept: it is named" 'grep -q "Kept your own copy (not updated): alpha" "$CASE/out"'
expect "kept: beta is linked" '[ -L "$CASE/home/.claude/skills/beta" ]'

new_case same
mkdir -p "$CASE/home/.claude/skills"; cp -r "$CASE/repo/skills/alpha" "$CASE/home/.claude/skills/"
quiet
expect "same: an identical copy is not reported" '! grep -q "Kept your own copy" "$CASE/out"'
expect "same: it stays a real folder" '[ -d "$CASE/home/.claude/skills/alpha" ] && [ ! -L "$CASE/home/.claude/skills/alpha" ]'

new_case dead-link
mkdir -p "$CASE/home/.claude/skills"; ln -s /nowhere "$CASE/home/.claude/skills/beta"
quiet
expect "dead-link: beta points at the repo" '[ "$(cd "$CASE/home/.claude/skills/beta" 2>/dev/null && pwd -P)" = "$(cd "$CASE/repo/skills/beta" && pwd -P)" ]'
expect "dead-link: says so" 'grep -qF "Relinked beta (it pointed to /nowhere)" "$CASE/out"'

new_case all-kept
for n in alpha beta; do mkdir -p "$CASE/home/.claude/skills/$n"; echo mine > "$CASE/home/.claude/skills/$n/SKILL.md"; done
quiet
expect "all-kept: exits 0" '[ "$CODE" -eq 0 ]'
expect "all-kept: does not claim there are no skills" '! grep -q "No skills found" "$CASE/out"'

new_case rerun
quiet; quiet
expect "rerun: exits 0" '[ "$CODE" -eq 0 ]'
expect "rerun: both are links" '[ -L "$CASE/home/.claude/skills/alpha" ] && [ -L "$CASE/home/.claude/skills/beta" ]'
expect "rerun: one zshrc block" '[ "$(grep -c AIGTM_BOOTSTRAP_START "$CASE/home/.zshrc")" -eq 1 ]'

new_case check-missing
quiet; rm "$CASE/home/.claude/skills/beta"
run --check </dev/null
expect "check-missing: names the missing skill" 'grep -q "Missing skills: beta" "$CASE/out"'

# ── Interrupted or partly failed installs ──
no_gh() { printf '#!/bin/bash\necho "gh $*" >> "%s/calls"\n[ "$2" = status ] && exit 1\nexit 0\n' "$CASE" > "$CASE/bin/gh"; }
installed() { [ -f "$CASE/home/.zshrc" ] && [ -L "$CASE/home/.claude/skills/alpha" ]; }

new_case interrupt
printf '#!/bin/bash\n[ "$2" = status ] && exit 1\nkill -INT $PPID; sleep 0.2; exit 1\n' > "$CASE/bin/gh"
run --no-launch < <(printf 'y\nn\ny\n')
expect "interrupt: exits 130" '[ "$CODE" -eq 130 ]'
expect "interrupt: says where it stopped" 'grep -qF "Stopped during step 10 of 10 (GitHub, optional)" "$CASE/out"'
expect "interrupt: PATH and skills are already in place" 'installed'

broken_npm() { rm "$CASE/bin/claude"; printf '#!/bin/bash\necho "npm ERR! EACCES"\nexit 1\n' > "$CASE/bin/npm"; }
new_case why
broken_npm
run --yes --no-launch </dev/null
expect "why: names the failure" 'grep -q "Claude Code installation failed" "$CASE/out"'
expect "why: shows npm's reason" 'grep -qF "npm ERR! EACCES" "$CASE/out"'
expect "why: points at the log" 'grep -qF "bootstrap.log" "$CASE/out"'
expect "why: the rest is still installed" 'installed'

new_case no-claude
broken_npm
run --yes </dev/null
expect "no-claude: exits 1" '[ "$CODE" -eq 1 ]'
expect "no-claude: says so" 'grep -q "Claude Code is not installed yet" "$CASE/out"'
expect "no-claude: nothing is launched" '! grep -q "^zsh " "$CASE/calls"'

# ── Keys, GitHub and .env ──
new_case keys
no_gh
run --no-launch < <(printf 'y\ny\nfc-hushhush\n\n\n\n\n\n\nn\n')
expect "keys: saved" 'grep -qx "FIRECRAWL_API_KEY=fc-hushhush" "$CASE/home/.claude/.env"'
expect "keys: mode 600" '[ "$(stat -c %a "$CASE/home/.claude/.env")" = 600 ]'
expect "keys: never printed" '! grep -q hushhush "$CASE/out"'
expect "keys: no Anthropic prompt" '! grep -q ANTHROPIC_API_KEY "$CASE/out"'
expect "keys: no login after n" '! grep -q "gh auth login" "$CASE/calls"'

new_case yes-no-login
no_gh
run --yes --no-launch </dev/null
expect "yes-no-login: --yes never logs in" '! grep -q "gh auth login" "$CASE/calls"'

new_case existing-env
mkdir -p "$CASE/home/.claude"; echo X=1 > "$CASE/home/.claude/.env"
run --yes --no-launch </dev/null
expect "existing-env: unchanged" '[ "$(cat "$CASE/home/.claude/.env")" = X=1 ]'

# ── Where and how it runs ──
new_case not-a-mac
printf '#!/bin/bash\necho Linux\n' > "$CASE/bin/uname"
run --yes --no-launch </dev/null
expect "not-a-mac: exits 1" '[ "$CODE" -eq 1 ]'
expect "not-a-mac: says so" 'grep -qF "This script sets up a Mac" "$CASE/out"'
expect "not-a-mac: runs nothing" '[ ! -e "$CASE/calls" ]'

new_case piped
HOME="$CASE/home" PATH="$CASE/bin:/usr/bin:/bin" bash -c "$(cat "$SRC/setup/bootstrap.sh")" > "$CASE/out" 2>&1 </dev/null; CODE=$?
expect "piped: exits 1" '[ "$CODE" -eq 1 ]'
expect "piped: says to clone" 'grep -q "git clone" "$CASE/out"'

new_case check-gh
no_gh
run --yes --no-launch </dev/null
run --check </dev/null
expect "check-gh: mentions GitHub" 'grep -q "GitHub not connected" "$CASE/out"'
expect "check-gh: it is not an issue" '[ "$CODE" -eq 0 ]'

new_case help
run --help </dev/null
expect "help: exits 0" '[ "$CODE" -eq 0 ]'
expect "help: lists --no-launch" 'grep -qF -- "--no-launch" "$CASE/out"'
expect "help: no comment marks" '! grep -q "^#" "$CASE/out"'

# ── Windows script: read, not run (no PowerShell here) ──
PS1="$SRC/setup/bootstrap.ps1"
installs() { grep -E '^[[:space:]]*([^#"]*= *)?(winget install|npm install|fnm (install|default)) ' "$PS1"; }
expect "ps1: the install lines are found" '[ "$(installs | wc -l)" -ge 5 ]'
expect "ps1: every install keeps its error output" '! installs | grep -qvE "^[[:space:]]*\\\$out \+?= .*2>&1"'
expect "ps1: every captured install can show why it failed" '[ "$(grep -c "Write-Why \$out" "$PS1")" -ge 6 ]'
expect "ps1: Write-Why is defined before the first phase that installs" '[ "$(grep -n "^function Write-Why" "$PS1" | cut -d: -f1)" -lt "$(grep -n "^Write-Phase 2 " "$PS1" | cut -d: -f1)" ]'

echo "$PASS ok, $BAD failed"; [ "$BAD" -eq 0 ]
