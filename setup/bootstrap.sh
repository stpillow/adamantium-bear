#!/bin/bash
# bootstrap.sh — Claude Code + AI GTM Skills setup for a Mac
#
# Usage:
#   git clone https://github.com/stpillow/adamantium-bear.git ~/claude/adamantium-bear
#   ~/claude/adamantium-bear/setup/bootstrap.sh
#
#   Flags:
#     --check      Read-only health report (no changes)
#     --yes        Skip confirmation prompts (never starts a login)
#     --no-launch  Don't auto-launch claude at the end (for CI / scripted runs)
#     --help       Show this help
#
# What this installs, in order:
#   Phase 1: Xcode Command Line Tools + Git
#   Phase 2: Homebrew (macOS package manager)
#   Phase 3: Developer tools (mise, jq, gh, fzf, bat, ripgrep, fd, tree, direnv,
#            httpie, pandoc, poppler, imagemagick, ffmpeg, tesseract, yt-dlp)
#   Phase 4: Node.js 24 + Python 3.13 (via mise)
#   Phase 5: Claude Code CLI
#   Phase 6: Shell configuration
#   Phase 7: AI GTM Skills (linked to ~/.claude/skills/)
#   Phase 8: Public CLIs, optional (vercel, stripe, supabase, wrangler, netlify, agent-browser)
#   Phase 9: Bring Your Own Keys, optional (.env setup)
#   Phase 10: GitHub, optional
#
# After setup, run 'claude' to start. If you have no GTM profile yet, the script
# offers to set one up at the end (2 minutes, and optional).

# ── No set -e — we handle errors explicitly ───────────────────

# ── Configuration ─────────────────────────────────────────────
MISE_NODE_VERSION="24"
MISE_PYTHON_VERSION="3.13"
CLAUDE_DIR="$HOME/.claude"
TOTAL_PHASES=10
FAILED=0

# ── Colors ─────────────────────────────────────────────────────
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

ok()     { echo -e "  ${GREEN}✓${NC} $1"; }
warn()   { echo -e "  ${YELLOW}!${NC} $1"; }
fail()   { echo -e "  ${RED}✗${NC} $1"; FAILED=$((FAILED + 1)); }
info()   { echo -e "  ${BLUE}→${NC} $1"; }
phase()  { CURRENT_STEP="$1 of $TOTAL_PHASES ($2)"; echo -e "\n${BOLD}[$1/$TOTAL_PHASES]${NC} ${BOLD}$2${NC}"; }

# ── Detect environment ─────────────────────────────────────────
# The script installs the skills that sit next to it, so it runs from a clone only.
SCRIPT_SOURCE="${BASH_SOURCE[0]:-}"
REPO_DIR=""
if [ -n "$SCRIPT_SOURCE" ] && [ -f "$SCRIPT_SOURCE" ]; then
  REPO_DIR="$(dirname "$(cd "$(dirname "$SCRIPT_SOURCE")" && pwd)")"
fi
if [ -z "$REPO_DIR" ] || [ ! -d "$REPO_DIR/skills" ]; then
  echo "This script has to run from a copy of the repository. Run:"
  echo "  git clone https://github.com/stpillow/adamantium-bear.git ~/claude/adamantium-bear"
  echo "  ~/claude/adamantium-bear/setup/bootstrap.sh"
  exit 1
fi
SCRIPT_PATH="$REPO_DIR/setup/bootstrap.sh"
LOG_FILE="$CLAUDE_DIR/bootstrap.log"
CURRENT_STEP=""

# ── PATH management ───────────────────────────────────────────
# Build PATH progressively as we install tools. Never rely on
# the user's existing PATH or mise activate (which only works
# in interactive shells).
add_to_path() {
  case ":$PATH:" in
    *":$1:"*) ;;  # already there
    *) export PATH="$1:$PATH" ;;
  esac
}

# Pre-seed with known locations in case they exist
[ -d "/opt/homebrew/bin" ] && add_to_path "/opt/homebrew/bin"
[ -d "$HOME/.local/share/mise/shims" ] && add_to_path "$HOME/.local/share/mise/shims"

# ── Detection helpers ──────────────────────────────────────────
has_cmd() { command -v "$1" &>/dev/null; }

# Run a command quietly, keeping what it said for show_why.
run_logged() {
  echo "\$ $*" >> "$LOG_FILE"
  "$@" >> "$LOG_FILE" 2>&1
}
show_why() {
  echo "    Last lines from the installer:"
  tail -n 3 "$LOG_FILE" | sed 's/^/      /'
  echo "    Full log: $LOG_FILE"
}
on_interrupt() {
  echo
  echo "  Stopped during step $CURRENT_STEP. The steps before it have run."
  echo "  To carry on, run: $SCRIPT_PATH"
  exit 130
}

# ── Argument parsing ───────────────────────────────────────────
MODE="install"
AUTO_YES=false
NO_LAUNCH=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check)      MODE="check"; shift ;;
    --yes|-y)     AUTO_YES=true; shift ;;
    --no-launch)  NO_LAUNCH=true; shift ;;
    --help|-h)
      sed -n '2,/^$/p' "$SCRIPT_PATH" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try --help)"
      exit 1
      ;;
  esac
done

# ══════════════════════════════════════════════════════════════
#  CHECK MODE
# ══════════════════════════════════════════════════════════════

run_check() {
  local issues=0

  check() {
    local name="$1" cmd="$2"
    if eval "$cmd" 2>/dev/null; then
      ok "$name"
    else
      fail "$name — not installed"
      issues=$((issues + 1))
    fi
  }

  check_optional() {
    if has_cmd "$2"; then ok "$1"; else warn "$1: not installed (optional)"; fi
  }

  phase 1 "Xcode CLT + Git"
  check "Xcode CLT"   "xcode-select -p &>/dev/null"
  check "git"          "has_cmd git"

  phase 2 "Homebrew"
  check "Homebrew"     "has_cmd brew"

  phase 3 "Developer tools"
  check "mise"         "has_cmd mise"
  check "jq"           "has_cmd jq"
  check "gh"           "has_cmd gh"
  check "fzf"          "has_cmd fzf"
  check "bat"          "has_cmd bat"
  check "ripgrep"      "has_cmd rg"
  check "fd"           "has_cmd fd"
  check "tree"         "has_cmd tree"

  phase 4 "Runtimes"
  check "Node.js"      "has_cmd node"
  check "Python"       "has_cmd python3"

  phase 5 "Claude Code"
  check "Claude Code"  "has_cmd claude"

  phase 6 "Shell + profile"
  if [ -f "$HOME/.zshrc" ] && grep -q "AIGTM_BOOTSTRAP_START" "$HOME/.zshrc"; then
    ok "Shell configured"
  else
    warn "Shell not configured — run bootstrap to fix"
    issues=$((issues + 1))
  fi
  if [ -f "$CLAUDE_DIR/CLAUDE.md" ]; then
    ok "Personal profile (~/.claude/CLAUDE.md)"
  else
    warn "Profile not created yet. In this repo, run: claude \"Set up my GTM profile\""
  fi

  phase 7 "Skills"
  local total=0 missing="" missing_count=0 skill_dir skill_name
  for skill_dir in "$REPO_DIR/skills"/*/; do
    [ -d "$skill_dir" ] || continue
    total=$((total + 1))
    skill_name=$(basename "$skill_dir")
    if [ ! -f "$CLAUDE_DIR/skills/$skill_name/SKILL.md" ]; then
      missing="${missing:+$missing, }$skill_name"
      missing_count=$((missing_count + 1))
    fi
  done
  if [ "$total" -gt 0 ] && [ "$missing_count" -eq 0 ]; then
    ok "All skills from this repo are installed"
  elif [ "$missing_count" -eq "$total" ]; then
    fail "No skills installed"
    issues=$((issues + 1))
  else
    warn "Missing skills: $missing"
    issues=$((issues + 1))
  fi

  phase 8 "Public CLIs (optional)"
  check_optional "vercel"        vercel
  check_optional "stripe"        stripe
  check_optional "supabase"      supabase
  check_optional "wrangler"      wrangler
  check_optional "agent-browser" agent-browser

  phase 9 ".env file"
  if [ -f "$CLAUDE_DIR/.env" ]; then
    ok ".env present at ~/.claude/.env"
  else
    warn "No ~/.claude/.env yet — most skills work without it"
  fi

  phase 10 "GitHub, optional"
  if gh auth status &>/dev/null; then
    local gh_user
    gh_user=$(gh auth status 2>&1 | grep -oE 'Logged in to github.com as [^ ]+' | awk '{print $NF}')
    ok "Authenticated as ${gh_user:-unknown}"
  else
    warn "GitHub not connected (optional). To connect, run: gh auth login"
  fi

  echo
  if [ "$issues" -gt 0 ]; then
    echo -e "${YELLOW}$issues issue(s) found.${NC} Run ${BOLD}$SCRIPT_PATH${NC} to fix."
    exit 1
  else
    echo -e "${GREEN}All checks passed. Run 'claude' to start.${NC}"
    exit 0
  fi
}

if [ "$MODE" = "check" ]; then
  echo "═══════════════════════════════════════════════════"
  echo "  AI GTM Health Check — $(date '+%Y-%m-%d')"
  echo "═══════════════════════════════════════════════════"
  run_check
fi

if [ "$(uname -s)" != "Darwin" ]; then
  echo 'This script sets up a Mac. On Windows, run setup\bootstrap.ps1 in PowerShell.'
  exit 1
fi

trap on_interrupt INT
mkdir -p "$CLAUDE_DIR"
: > "$LOG_FILE"

# ══════════════════════════════════════════════════════════════
#  INSTALL MODE
# ══════════════════════════════════════════════════════════════

echo "═══════════════════════════════════════════════════"
echo "  AI GTM Bootstrap"
echo "═══════════════════════════════════════════════════"
echo
echo "  This script will install everything you need to"
echo "  run AI-powered GTM skills in Claude Code."
echo
echo "  What gets installed:"
echo "    - Developer tools (Homebrew, Node.js, Python)"
echo "    - Public CLIs (vercel, stripe, supabase, wrangler, agent-browser)"
echo "    - Claude Code CLI"
echo "    - AI GTM skills for sales, marketing, and operations"
echo "    - Optional .env scaffold for Bring Your Own Keys (BYOK)"
echo

if ! $AUTO_YES; then
  echo -en "  ${BOLD}Ready to start?${NC} [Y/n] "
  read -r answer
  if [[ "$answer" =~ ^[Nn] ]]; then
    echo "  Cancelled."
    exit 0
  fi
fi

# ── Phase 1: Xcode CLT + Git ──────────────────────────────────
phase 1 "Xcode Command Line Tools + Git"

if xcode-select -p &>/dev/null; then
  ok "Xcode CLT already installed"
else
  info "Installing Xcode Command Line Tools..."
  info "A dialog box will appear — click 'Install' and wait for it to finish."
  xcode-select --install 2>/dev/null || true

  # Poll until the install completes (up to 10 minutes)
  local_timeout=600
  elapsed=0
  while ! xcode-select -p &>/dev/null; do
    sleep 5
    elapsed=$((elapsed + 5))
    if [ $elapsed -ge $local_timeout ]; then
      fail "Xcode CLT install timed out. Install it manually, then re-run this script."
      exit 1
    fi
  done
  ok "Xcode CLT installed"
fi

if has_cmd git; then
  ok "git available"
else
  fail "git not found after Xcode CLT install"
  echo "    Try: xcode-select --install"
  exit 1
fi

# ── Phase 2: Homebrew ──────────────────────────────────────────
phase 2 "Homebrew"

if has_cmd brew; then
  ok "Homebrew already installed"
else
  info "Installing Homebrew (this may take a few minutes)..."
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || {
    fail "Homebrew installation failed"
    echo "    Visit https://brew.sh for manual install instructions"
    exit 1
  }
  ok "Homebrew installed"
fi

# Ensure brew is on PATH for the rest of this script
if [ -f /opt/homebrew/bin/brew ]; then
  eval "$(/opt/homebrew/bin/brew shellenv)"
  add_to_path "/opt/homebrew/bin"
elif [ -f /usr/local/bin/brew ]; then
  eval "$(/usr/local/bin/brew shellenv)"
  add_to_path "/usr/local/bin"
fi

if ! has_cmd brew; then
  fail "brew command not found after install"
  exit 1
fi

# ── Phase 3: Developer tools ──────────────────────────────────
phase 3 "Developer tools"

brew_install() {
  local pkg="$1" cmd="${2:-$1}"
  if has_cmd "$cmd"; then
    ok "$pkg already installed"
  else
    info "Installing $pkg..."
    if run_logged brew install "$pkg"; then
      ok "$pkg installed"
    else
      fail "$pkg installation failed"
      show_why
      echo "    Try: brew install $pkg"
    fi
  fi
}

brew_install mise
brew_install jq
brew_install gh
brew_install fzf
brew_install bat
brew_install ripgrep rg
brew_install fd
brew_install tree
brew_install direnv
brew_install httpie http

# Content / file-processing tools (used by docx, pdf, xlsx, pptx, one-pager,
# proposal, post-call-summary, contract-review skills)
brew_install pandoc
brew_install poppler pdftotext
brew_install imagemagick magick
brew_install ffmpeg
brew_install tesseract
brew_install yt-dlp

# ── Phase 4: Runtimes (Node + Python via mise) ─────────────────
phase 4 "Node.js $MISE_NODE_VERSION + Python $MISE_PYTHON_VERSION"

if ! has_cmd mise; then
  fail "mise not available — cannot install runtimes"
  echo "    Try: brew install mise"
else
  # Install Node
  if mise which node &>/dev/null 2>&1; then
    ok "Node.js already installed via mise"
  else
    info "Installing Node.js $MISE_NODE_VERSION (this may take a minute)..."
    if run_logged mise install "node@$MISE_NODE_VERSION" && run_logged mise use --global "node@$MISE_NODE_VERSION"; then
      ok "Node.js $MISE_NODE_VERSION installed"
    else
      fail "Node.js installation failed"
      show_why
      echo "    Try: mise install node@$MISE_NODE_VERSION && mise use --global node@$MISE_NODE_VERSION"
    fi
  fi

  # Install Python
  if mise which python &>/dev/null 2>&1; then
    ok "Python already installed via mise"
  else
    info "Installing Python $MISE_PYTHON_VERSION (this may take a minute)..."
    if run_logged mise install "python@$MISE_PYTHON_VERSION" && run_logged mise use --global "python@$MISE_PYTHON_VERSION"; then
      ok "Python $MISE_PYTHON_VERSION installed"
    else
      fail "Python installation failed"
      show_why
      echo "    Try: mise install python@$MISE_PYTHON_VERSION && mise use --global python@$MISE_PYTHON_VERSION"
    fi
  fi

  # Add mise shims to PATH so node/npm/python are available NOW
  add_to_path "$HOME/.local/share/mise/shims"

  # Verify
  if has_cmd node; then
    ok "node $(node --version) on PATH"
  else
    fail "node not found on PATH after install"
    echo "    The mise shims directory may not exist yet."
    echo "    Try: export PATH=\"\$HOME/.local/share/mise/shims:\$PATH\" && node --version"
  fi
fi

# ── Phase 5: Claude Code ──────────────────────────────────────
phase 5 "Claude Code"

if has_cmd claude; then
  ok "Claude Code already installed"
else
  if ! has_cmd npm; then
    fail "npm not found — cannot install Claude Code"
    echo "    Ensure Node.js installed successfully in Phase 4"
  else
    info "Installing Claude Code..."
    if run_logged npm install -g @anthropic-ai/claude-code; then
      # Verify it actually worked
      # npm global bin might not be on PATH yet
      npm_prefix=$(npm config get prefix 2>/dev/null)
      [ -n "$npm_prefix" ] && [ -d "$npm_prefix/bin" ] && add_to_path "$npm_prefix/bin"

      if has_cmd claude; then
        ok "Claude Code installed"
      else
        fail "Claude Code installed but 'claude' command not found on PATH"
        echo "    Try: export PATH=\"$(npm config get prefix)/bin:\$PATH\""
      fi
    else
      fail "Claude Code installation failed"
      show_why
      echo "    Try: npm install -g @anthropic-ai/claude-code"
    fi
  fi
fi

# ── Phase 6: Shell configuration ─────────────────────────────
phase 6 "Shell configuration"

zshrc="$HOME/.zshrc"
managed_block=$(cat << 'SHELL_BLOCK'
# === AIGTM_BOOTSTRAP_START ===
# Managed by aigtm/setup/bootstrap.sh — do not edit this block manually.
# To update: re-run bootstrap.sh

# ── Homebrew ──
if [ -f /opt/homebrew/bin/brew ]; then
  eval "$(/opt/homebrew/bin/brew shellenv)"
fi

# ── mise runtimes (Node, Python) ──
export PATH="$HOME/.local/share/mise/shims:$PATH"
if command -v mise &>/dev/null; then
  eval "$(mise activate zsh)"
fi

# ── fzf keybindings (Ctrl+R history, Ctrl+T files) ──
if command -v fzf &>/dev/null; then
  source <(fzf --zsh) 2>/dev/null
fi

# ── npm global bin ──
if command -v npm &>/dev/null; then
  _npm_prefix=$(npm config get prefix 2>/dev/null)
  [ -n "$_npm_prefix" ] && [ -d "$_npm_prefix/bin" ] && export PATH="$_npm_prefix/bin:$PATH"
  unset _npm_prefix
fi

# ── PATH extras ──
export PATH="$HOME/.local/bin:$HOME/bin:$PATH"

# ── Aliases ──
alias gs="git status"
alias gl="git log --oneline -20"
alias gd="git diff"

# ── BYOK env vars from ~/.claude/.env ──
if [ -f "$HOME/.claude/.env" ]; then
  set -a
  . "$HOME/.claude/.env"
  set +a
fi

# === AIGTM_BOOTSTRAP_END ===
SHELL_BLOCK
)

if [ ! -f "$zshrc" ]; then
  echo "$managed_block" > "$zshrc"
  ok "Created ~/.zshrc"
elif grep -q "AIGTM_BOOTSTRAP_START" "$zshrc"; then
  # Replace existing managed block
  tmp=$(mktemp)
  awk '
    /AIGTM_BOOTSTRAP_START/ { skip=1; next }
    /AIGTM_BOOTSTRAP_END/   { skip=0; next }
    !skip { print }
  ' "$zshrc" > "$tmp"
  echo "" >> "$tmp"
  echo "$managed_block" >> "$tmp"
  mv "$tmp" "$zshrc"
  ok "Updated ~/.zshrc"
elif grep -q "CLAUDE_BOOTSTRAP_START" "$zshrc"; then
  ok "Full bootstrap already in ~/.zshrc (keeping existing)"
else
  echo "" >> "$zshrc"
  echo "$managed_block" >> "$zshrc"
  ok "Updated ~/.zshrc"
fi

# ── Phase 7: Skills ────────────────────────────────────
phase 7 "AI GTM Skills"

# Link skills
mkdir -p "$CLAUDE_DIR/skills"
local_skills_dir="$REPO_DIR/skills"

if [ -d "$local_skills_dir" ]; then
  ready=0; found=0; kept_names=""
  for skill_dir in "$local_skills_dir"/*/; do
    [ -d "$skill_dir" ] || continue
    found=$((found + 1))
    skill_dir="${skill_dir%/}"
    skill_name=$(basename "$skill_dir")
    target="$CLAUDE_DIR/skills/$skill_name"
    if [ -L "$target" ]; then
      # A link holds no work of the user's, so pointing it here loses nothing.
      old_target=$(readlink "$target")
      [ "${old_target%/}" = "$skill_dir" ] || info "Relinked $skill_name (it pointed to $old_target)"
      ln -sfn "$skill_dir" "$target"
    elif [ -e "$target" ]; then
      # A real folder is the user's. Never replace it.
      if ! diff -rq -x .DS_Store "$skill_dir" "$target" &>/dev/null; then
        kept_names="${kept_names:+$kept_names, }$skill_name"
        continue
      fi
    else
      ln -s "$skill_dir" "$target"
    fi
    ready=$((ready + 1))
  done
  if [ "$found" -eq 0 ]; then
    fail "No skills found in $local_skills_dir"
  else
    ok "Skills ready in ~/.claude/skills: $ready"
  fi
  if [ -n "$kept_names" ]; then
    warn "Kept your own copy (not updated): $kept_names"
    echo "    To get this repo's version of one, rename or delete that folder in ~/.claude/skills,"
    echo "    then run this script again."
  fi
else
  fail "Skills directory not found at $local_skills_dir"
fi

# ── Phase 8: Public CLIs (optional) ───────────────────────────────────────
phase 8 "Public CLIs, optional (vercel, stripe, supabase, wrangler, netlify, agent-browser)"

npm_install_global() {
  local pkg="$1" cmd="${2:-$1}"
  if has_cmd "$cmd"; then
    ok "$cmd already installed"
  else
    info "Installing $pkg via npm..."
    if run_logged npm install -g "$pkg"; then
      if has_cmd "$cmd"; then
        ok "$cmd installed"
      else
        warn "$pkg installed but '$cmd' not on PATH yet"
      fi
    else
      warn "$pkg install failed — skip (optional)"
      show_why
    fi
  fi
}

if has_cmd npm; then
  npm_install_global vercel
  npm_install_global stripe
  npm_install_global supabase
  npm_install_global wrangler
  npm_install_global netlify-cli netlify
  npm_install_global agent-browser
else
  warn "npm not available — skipping public CLI installs"
fi

# ── Phase 9: Interactive .env setup (BYOK) ─────────────────────
phase 9 "Bring Your Own Keys, optional (.env setup)"

ENV_FILE="$CLAUDE_DIR/.env"
ENV_EXAMPLE="$REPO_DIR/setup/env.example"

mkdir -p "$CLAUDE_DIR"

if [ -f "$ENV_FILE" ]; then
  ok ".env already exists at $ENV_FILE (skipping interactive setup)"
elif $AUTO_YES; then
  if [ -f "$ENV_EXAMPLE" ]; then
    cp "$ENV_EXAMPLE" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    ok "Copied env.example to $ENV_FILE (auto-yes mode — edit manually to fill keys)"
  else
    warn "env.example not found in repo — skipping .env scaffold"
  fi
else
  echo
  echo "  Most skills work without any API keys — Claude's built-in WebSearch"
  echo "  handles research. But some skills can be supercharged with your own"
  echo "  keys (Apollo, Hunter, Firecrawl, Vercel, Stripe, etc.)."
  echo
  echo -en "  ${BOLD}Set up .env with your API keys now?${NC} [y/N] "
  read -r env_answer

  case "$env_answer" in
    [Yy]*)
      if [ -f "$ENV_EXAMPLE" ]; then
        cp "$ENV_EXAMPLE" "$ENV_FILE"
        chmod 600 "$ENV_FILE"
        ok "Copied template to $ENV_FILE"

        echo
        echo "  I'll prompt you for the most common keys. Press Enter to skip any."
        echo "  All values are stored locally in $ENV_FILE (chmod 600)."
        echo "  Keys stay hidden as you type or paste."
        echo

        prompt_key() {
          local var="$1" desc="$2"
          echo -en "    ${BLUE}$var${NC} ($desc): "
          read -rs value
          echo
          if [ -n "$value" ]; then
            awk -v k="$var" -v v="$value" '
              $0 ~ "^"k"=" { print k"="v; next }
              { print }
            ' "$ENV_FILE" > "${ENV_FILE}.tmp" && mv "${ENV_FILE}.tmp" "$ENV_FILE"
            ok "Set $var"
          fi
        }

        prompt_key "FIRECRAWL_API_KEY" "Firecrawl (web scraping)"
        prompt_key "SERPER_API_KEY" "Serper (Google search)"
        prompt_key "APOLLO_API_KEY" "Apollo (B2B contacts)"
        prompt_key "HUNTER_API_KEY" "Hunter (email finder)"
        prompt_key "HUBSPOT_API_KEY" "HubSpot CRM"
        prompt_key "VERCEL_TOKEN" "Vercel (deploys)"
        prompt_key "STRIPE_SECRET_KEY" "Stripe"

        chmod 600 "$ENV_FILE"
        ok ".env saved (chmod 600)"
        echo
        echo "  ${DIM}Edit $ENV_FILE anytime to add more keys.${NC}"
      else
        fail "env.example not found at $ENV_EXAMPLE"
      fi
      ;;
    *)
      info "Skipped .env setup — you can copy setup/env.example to ~/.claude/.env later"
      ;;
  esac
fi

# ── Phase 10: GitHub (optional) ───────────────────────────────
phase 10 "GitHub, optional"

if ! has_cmd gh; then
  warn "gh CLI not installed — skipping GitHub auth"
elif gh auth status &>/dev/null; then
  local_gh_user=$(gh auth status 2>&1 | grep -oE 'Logged in to github.com as [^ ]+' | awk '{print $NF}')
  ok "Authenticated as ${local_gh_user:-unknown}"
elif $AUTO_YES; then
  info "Skipped GitHub. To do it later, run: gh auth login"
else
  echo "  Optional. The skills work without it."
  echo -en "  ${BOLD}Connect your GitHub account now?${NC} [y/N] "
  read -r gh_answer
  case "$gh_answer" in
    [Yy]*)
      info "A browser window will open — log in and authorize the CLI."
      echo
      if gh auth login --web --git-protocol https 2>&1; then
        ok "GitHub connected"
      else
        warn "GitHub not connected. To do it later, run: gh auth login"
      fi
      ;;
    *)
      info "Skipped GitHub. To do it later, run: gh auth login"
      ;;
  esac
fi

# ══════════════════════════════════════════════════════════════
#  SUMMARY
# ══════════════════════════════════════════════════════════════

echo
echo "═══════════════════════════════════════════════════"
if [ "$FAILED" -eq 0 ]; then
  echo -e "  ${GREEN}Setup complete.${NC} All $TOTAL_PHASES phases passed."
else
  echo -e "  ${YELLOW}Setup finished with $FAILED issue(s).${NC}"
  echo -e "  Run ${BOLD}$SCRIPT_PATH --check${NC} to see what needs fixing."
fi
echo "═══════════════════════════════════════════════════"
echo
if [ ! -f "$CLAUDE_DIR/CLAUDE.md" ] && has_cmd claude; then
  echo -e "  ${BOLD}Next:${NC} Claude Code opens and asks a few questions"
  echo "  to set up your profile (2 minutes, and you can skip it)."
  echo
fi
echo "  Your AI GTM skills are ready to use — just ask:"
echo -e "    ${DIM}\"Prep me for my call with Acme Corp\"${NC}"
echo -e "    ${DIM}\"Audit my pipeline\"${NC}"
echo -e "    ${DIM}\"Draft outreach for these 5 accounts\"${NC}"
echo

# Skip auto-launch in --no-launch mode (CI / scripted runs)
if $NO_LAUNCH; then
  echo -e "  ${DIM}--no-launch set; skipping claude auto-launch.${NC}"
  exit 0
fi

if ! has_cmd claude; then
  echo "  Claude Code is not installed yet, so there is nothing to launch."
  echo "  Fix the step above marked ✗, then run: $SCRIPT_PATH"
  exit 1
fi

# Launch claude from the repo. With no profile yet, ask to set one up.
echo -e "  Launching Claude Code..."
echo
cd "$REPO_DIR"
if [ -f "$CLAUDE_DIR/CLAUDE.md" ]; then
  exec zsh -l -c 'cd "$1" && exec claude' zsh "$REPO_DIR"
else
  exec zsh -l -c 'cd "$1" && exec claude "$2"' zsh "$REPO_DIR" "Set up my GTM profile"
fi
