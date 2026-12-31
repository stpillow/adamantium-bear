# bootstrap.ps1 — One-command Claude Code + AI GTM Skills setup (Windows)
#
# Usage:
#   From PowerShell:
#     .\setup\bootstrap.ps1
#
#   Flags:
#     -Check       Read-only health report (no changes)
#     -Yes         Skip confirmation prompts (never starts a login)
#     -Help        Show this help
#
# What this installs, in order:
#   Phase 1: winget (package manager)
#   Phase 2: Git
#   Phase 3: Developer tools (fnm, jq, gh, ripgrep, fd, bat, fzf, direnv, httpie,
#            pandoc, poppler, imagemagick, ffmpeg, tesseract, yt-dlp)
#   Phase 4: Node.js 24 + Python 3.13
#   Phase 5: Claude Code CLI
#   Phase 6: PowerShell profile configuration
#   Phase 7: AI GTM Skills (linked to ~/.claude/skills/)
#   Phase 8: Public CLIs, optional (vercel, stripe, supabase, wrangler, netlify, agent-browser)
#   Phase 9: Bring Your Own Keys, optional (.env setup)
#   Phase 10: GitHub, optional
#
# After setup, run 'claude' to start. If you have no GTM profile yet, the script
# offers to set one up at the end (2 minutes, and optional).

param(
    [switch]$Check,
    [switch]$Yes,
    [switch]$Help
)

# ── Configuration ─────────────────────────────────────────────
$FNM_NODE_VERSION = "24"
$PYTHON_VERSION = "3.13"
$CLAUDE_DIR = "$env:USERPROFILE\.claude"
$WORKSPACE = "$env:USERPROFILE\claude"
$TOTAL_PHASES = 10
$script:Failed = 0

# ── Helpers ────────────────────────────────────────────────────
function Write-Ok     { param($msg) Write-Host "  " -NoNewline; Write-Host "+" -ForegroundColor Green -NoNewline; Write-Host " $msg" }
function Write-Warn   { param($msg) Write-Host "  " -NoNewline; Write-Host "!" -ForegroundColor Yellow -NoNewline; Write-Host " $msg" }
function Write-Fail   { param($msg) Write-Host "  " -NoNewline; Write-Host "x" -ForegroundColor Red -NoNewline; Write-Host " $msg"; $script:Failed++ }
function Write-Info   { param($msg) Write-Host "  " -NoNewline; Write-Host ">" -ForegroundColor Blue -NoNewline; Write-Host " $msg" }
function Write-Phase  { param($num, $msg) Write-Host "`n[$num/$TOTAL_PHASES] $msg" -ForegroundColor White }

function Write-Why {
    param($out)
    Write-Host "    Last lines from the installer:"
    $out | ForEach-Object { "$_" } | Where-Object { $_.Trim() } | Select-Object -Last 3 | ForEach-Object { Write-Host "      $_" }
}

function Test-Command { param($cmd) return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

function Add-ToPath {
    param($dir)
    if ($env:PATH -notlike "*$dir*") {
        $env:PATH = "$dir;$env:PATH"
    }
}

# ── Detect script location ────────────────────────────────────
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoDir = Split-Path -Parent $ScriptDir
$ScriptPath = $MyInvocation.MyCommand.Path

# ── Help ───────────────────────────────────────────────────────
if ($Help) {
    Get-Content $MyInvocation.MyCommand.Path | Select-Object -Skip 1 -First 25
    exit 0
}

# ══════════════════════════════════════════════════════════════
#  CHECK MODE
# ══════════════════════════════════════════════════════════════

if ($Check) {
    Write-Host "==================================================="
    Write-Host "  AI GTM Health Check - $(Get-Date -Format 'yyyy-MM-dd')"
    Write-Host "==================================================="

    $issues = 0
    function Check-Tool { param($name, $cmd)
        if (Test-Command $cmd) { Write-Ok $name } else { Write-Fail "$name - not installed"; $script:issues++ }
    }

    function Check-Optional { param($name, $cmd)
        if (Test-Command $cmd) { Write-Ok $name } else { Write-Warn "$($name): not installed (optional)" }
    }

    Write-Phase 1 "Package manager"
    Check-Tool "winget" "winget"

    Write-Phase 2 "Git"
    Check-Tool "git" "git"

    Write-Phase 3 "Developer tools"
    Check-Tool "fnm" "fnm"
    Check-Tool "jq" "jq"
    Check-Tool "gh" "gh"

    Write-Phase 4 "Runtimes"
    Check-Tool "Node.js" "node"
    Check-Tool "Python" "python"

    Write-Phase 5 "Claude Code"
    Check-Tool "Claude Code" "claude"

    Write-Phase 6 "Shell + profile"
    if ((Test-Path $PROFILE) -and (Select-String -Path $PROFILE -Pattern "AIGTM_BOOTSTRAP_START" -Quiet)) {
        Write-Ok "PowerShell profile configured"
    } else { Write-Warn "Profile not configured"; $issues++ }
    if (Test-Path "$CLAUDE_DIR\CLAUDE.md") { Write-Ok "Personal profile" } else { Write-Warn "Profile not created yet. In this repo, run: claude `"Set up my GTM profile`"" }

    Write-Phase 7 "Skills"
    $total = 0; $missing = @()
    foreach ($skillDir in (Get-ChildItem (Join-Path $RepoDir "skills") -Directory -ErrorAction SilentlyContinue)) {
        $total++
        if (-not (Test-Path "$CLAUDE_DIR\skills\$($skillDir.Name)\SKILL.md" -PathType Leaf)) { $missing += $skillDir.Name }
    }
    if ($total -gt 0 -and $missing.Count -eq 0) { Write-Ok "All skills from this repo are installed" }
    elseif ($missing.Count -eq $total) { Write-Fail "No skills installed"; $issues++ }
    else { Write-Warn "Missing skills: $($missing -join ', ')"; $issues++ }

    Write-Phase 8 "Public CLIs (optional)"
    Check-Optional "vercel" "vercel"
    Check-Optional "stripe" "stripe"
    Check-Optional "supabase" "supabase"
    Check-Optional "wrangler" "wrangler"
    Check-Optional "agent-browser" "agent-browser"

    Write-Phase 9 ".env file"
    if (Test-Path "$CLAUDE_DIR\.env") { Write-Ok ".env present at ~/.claude/.env" }
    else { Write-Warn "No ~/.claude/.env yet - most skills work without it" }

    Write-Phase 10 "GitHub, optional"
    $ghOk = $false
    if (Test-Command gh) { gh auth status 2>&1 | Out-Null; $ghOk = ($LASTEXITCODE -eq 0) }
    if ($ghOk) { Write-Ok "GitHub authenticated" }
    else { Write-Warn "GitHub not connected (optional). To connect, run: gh auth login" }

    Write-Host ""
    if ($issues -gt 0) {
        Write-Host "$issues issue(s) found. Run $ScriptPath to fix." -ForegroundColor Yellow
        exit 1
    } else {
        Write-Host "All checks passed. Run 'claude' to start." -ForegroundColor Green
        exit 0
    }
}

# ══════════════════════════════════════════════════════════════
#  INSTALL MODE
# ══════════════════════════════════════════════════════════════

Write-Host "==================================================="
Write-Host "  AI GTM Bootstrap (Windows)"
Write-Host "==================================================="
Write-Host ""
Write-Host "  This script will install everything you need to"
Write-Host "  run AI-powered GTM skills in Claude Code."
Write-Host ""
Write-Host "  What gets installed:"
Write-Host "    - Developer tools (Git, Node.js, Python)"
Write-Host "    - Public CLIs (vercel, stripe, supabase, wrangler, agent-browser)"
Write-Host "    - Claude Code CLI"
Write-Host "    - AI GTM skills for sales, marketing, and operations"
Write-Host "    - Optional .env scaffold for Bring Your Own Keys (BYOK)"
Write-Host ""

if (-not $Yes) {
    $answer = Read-Host "  Ready to start? [Y/n]"
    if ($answer -match '^[Nn]') { Write-Host "  Cancelled."; exit 0 }
}

# ── Phase 1: winget ───────────────────────────────────────────
Write-Phase 1 "Package manager"

if (Test-Command winget) {
    Write-Ok "winget available"
} else {
    Write-Fail "winget not found"
    Write-Host "    Install 'App Installer' from the Microsoft Store, then re-run this script." -ForegroundColor DarkGray
    exit 1
}

# ── Phase 2: Git ──────────────────────────────────────────────
Write-Phase 2 "Git"

if (Test-Command git) {
    Write-Ok "Git already installed"
} else {
    Write-Info "Installing Git..."
    $out = winget install Git.Git --accept-package-agreements --accept-source-agreements 2>&1
    # Refresh PATH
    $env:PATH = [Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" + [Environment]::GetEnvironmentVariable("PATH", "User")
    if (Test-Command git) { Write-Ok "Git installed" } else { Write-Fail "Git installation failed - install manually from git-scm.com"; Write-Why $out }
}

# ── Phase 3: Developer tools ──────────────────────────────────
Write-Phase 3 "Developer tools"

function Install-Winget {
    param($name, $id, $cmd)
    if (-not $cmd) { $cmd = $name.ToLower() }
    if (Test-Command $cmd) {
        Write-Ok "$name already installed"
    } else {
        Write-Info "Installing $name..."
        $out = winget install $id --accept-package-agreements --accept-source-agreements 2>&1
        # Refresh PATH after install
        $env:PATH = [Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" + [Environment]::GetEnvironmentVariable("PATH", "User")
        if (Test-Command $cmd) { Write-Ok "$name installed" } else { Write-Fail "$name installation failed"; Write-Why $out }
    }
}

Install-Winget "fnm" "Schniz.fnm" "fnm"
Install-Winget "jq" "jqlang.jq" "jq"
Install-Winget "gh" "GitHub.cli" "gh"
Install-Winget "ripgrep" "BurntSushi.ripgrep.MSVC" "rg"
Install-Winget "fd" "sharkdp.fd" "fd"
Install-Winget "bat" "sharkdp.bat" "bat"
Install-Winget "fzf" "junegunn.fzf" "fzf"
Install-Winget "direnv" "direnv.direnv" "direnv"
Install-Winget "httpie" "HTTPie.HTTPie" "http"

# Content / file-processing tools (used by docx, pdf, xlsx, pptx, one-pager,
# microsite, proposal, kit, post-call-summary, contract-review skills)
Install-Winget "pandoc" "JohnMacFarlane.Pandoc" "pandoc"
Install-Winget "poppler" "oschwartz10612.Poppler" "pdftotext"
Install-Winget "imagemagick" "ImageMagick.ImageMagick" "magick"
Install-Winget "ffmpeg" "Gyan.FFmpeg" "ffmpeg"
Install-Winget "tesseract" "UB-Mannheim.TesseractOCR" "tesseract"
Install-Winget "yt-dlp" "yt-dlp.yt-dlp" "yt-dlp"

# ── Phase 4: Runtimes ─────────────────────────────────────────
Write-Phase 4 "Node.js $FNM_NODE_VERSION + Python $PYTHON_VERSION"

# Node.js via fnm
if (Test-Command node) {
    Write-Ok "Node.js already installed"
} else {
    if (Test-Command fnm) {
        Write-Info "Installing Node.js $FNM_NODE_VERSION via fnm..."
        $out = @()
        $out += fnm install $FNM_NODE_VERSION 2>&1
        $out += fnm default $FNM_NODE_VERSION 2>&1
        fnm env --use-on-cd | Out-String | Invoke-Expression
        if (Test-Command node) { Write-Ok "Node.js installed" } else { Write-Fail "Node.js installation failed"; Write-Why $out }
    } else {
        Write-Fail "fnm not available - cannot install Node.js"
    }
}

# Python via winget
if (Test-Command python) {
    Write-Ok "Python already installed"
} else {
    Write-Info "Installing Python $PYTHON_VERSION..."
    $out = winget install Python.Python.$PYTHON_VERSION --accept-package-agreements --accept-source-agreements 2>&1
    $env:PATH = [Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" + [Environment]::GetEnvironmentVariable("PATH", "User")
    if (Test-Command python) { Write-Ok "Python installed" } else { Write-Fail "Python installation failed"; Write-Why $out }
}

# ── Phase 5: Claude Code ──────────────────────────────────────
Write-Phase 5 "Claude Code"

if (Test-Command claude) {
    Write-Ok "Claude Code already installed"
} else {
    if (Test-Command npm) {
        Write-Info "Installing Claude Code..."
        $out = npm install -g @anthropic-ai/claude-code 2>&1
        # Add npm global bin to PATH
        $npmPrefix = npm config get prefix 2>$null
        if ($npmPrefix -and (Test-Path "$npmPrefix")) { Add-ToPath "$npmPrefix" }
        if (Test-Command claude) { Write-Ok "Claude Code installed" } else { Write-Fail "Claude Code installation failed - try: npm install -g @anthropic-ai/claude-code"; Write-Why $out }
    } else {
        Write-Fail "npm not found - cannot install Claude Code"
    }
}

# ── Phase 6: PowerShell profile ──────────────────────────────
Write-Phase 6 "Shell configuration"

$profileBlock = @'
# === AIGTM_BOOTSTRAP_START ===
# Managed by aigtm/setup/bootstrap.ps1 — do not edit this block manually.

# ── fnm (Node.js version manager) ──
if (Get-Command fnm -ErrorAction SilentlyContinue) {
    fnm env --use-on-cd | Out-String | Invoke-Expression
}

# ── npm global bin ──
if (Get-Command npm -ErrorAction SilentlyContinue) {
    $npmPrefix = npm config get prefix 2>$null
    if ($npmPrefix -and (Test-Path "$npmPrefix") -and $env:PATH -notlike "*$npmPrefix*") {
        $env:PATH = "$npmPrefix;$env:PATH"
    }
}

# ── Aliases ──
Set-Alias -Name gs -Value "git status" -Option AllScope -ErrorAction SilentlyContinue
function gl { git log --oneline -20 }
function gd { git diff }

# ── BYOK env vars from ~/.claude/.env ──
$envFile = "$env:USERPROFILE\.claude\.env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match "^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$") {
            $name = $Matches[1]
            $value = $Matches[2].Trim()
            if ($value -ne "") {
                Set-Item -Path "env:$name" -Value $value -ErrorAction SilentlyContinue
            }
        }
    }
}

# === AIGTM_BOOTSTRAP_END ===
'@

$profileDir = Split-Path -Parent $PROFILE
if (-not (Test-Path $profileDir)) { New-Item -Path $profileDir -ItemType Directory -Force | Out-Null }

if (-not (Test-Path $PROFILE)) {
    Set-Content -Path $PROFILE -Value $profileBlock
    Write-Ok "Created PowerShell profile"
} elseif (Select-String -Path $PROFILE -Pattern "AIGTM_BOOTSTRAP_START" -Quiet) {
    $content = Get-Content $PROFILE -Raw
    $content = $content -replace '(?s)# === AIGTM_BOOTSTRAP_START ===.*?# === AIGTM_BOOTSTRAP_END ===', $profileBlock
    Set-Content -Path $PROFILE -Value $content
    Write-Ok "Updated PowerShell profile"
} else {
    Add-Content -Path $PROFILE -Value "`n$profileBlock"
    Write-Ok "Updated PowerShell profile"
}

# ── Phase 7: Skills ───────────────────────────────────────────
Write-Phase 7 "AI GTM Skills"

# Check for Developer Mode (required for symlinks without admin)
$devMode = $false
try {
    $regPath = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock"
    $devMode = (Get-ItemProperty -Path $regPath -Name AllowDevelopmentWithoutDevLicense -ErrorAction SilentlyContinue).AllowDevelopmentWithoutDevLicense -eq 1
} catch {}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $devMode -and -not $isAdmin) {
    Write-Warn "Developer Mode is not enabled. Symlinks may fail."
    Write-Host "    Enable it: Settings > Privacy & Security > For developers > Developer Mode" -ForegroundColor DarkGray
    Write-Host "    Or re-run this script as Administrator." -ForegroundColor DarkGray
}

New-Item -Path "$CLAUDE_DIR\skills" -ItemType Directory -Force -ErrorAction SilentlyContinue | Out-Null

$skillsSource = Join-Path $RepoDir "skills"
if (Test-Path $skillsSource) {
    # True when both folders hold the same files with the same content.
    function Test-SameFolder {
        param([string]$a, [string]$b)
        $lists = foreach ($root in @($a, $b)) {
            (Get-ChildItem -LiteralPath $root -Recurse -File -Force |
                Where-Object { $_.Name -notin @('desktop.ini', 'Thumbs.db') } |
                ForEach-Object { $_.FullName.Substring($root.Length) + '|' + (Get-FileHash -LiteralPath $_.FullName).Hash } |
                Sort-Object) -join "`n"
        }
        return $lists[0] -eq $lists[1]
    }

    $found = 0; $ready = 0; $kept = @()
    foreach ($skillDir in (Get-ChildItem $skillsSource -Directory)) {
        $found++
        $target = Join-Path "$CLAUDE_DIR\skills" $skillDir.Name
        # Get-Item, not Test-Path: Test-Path is false for a link whose target is gone.
        $existing = Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
        if ($existing -and $existing.LinkType) {
            # Delete() removes the link itself, never what it points to.
            $existing.Delete()
        } elseif ($existing) {
            # A real folder is the user's. Never delete it.
            if (Test-SameFolder $skillDir.FullName $existing.FullName) { $ready++ } else { $kept += $skillDir.Name }
            continue
        }
        try {
            New-Item -Path $target -ItemType SymbolicLink -Value $skillDir.FullName -ErrorAction Stop | Out-Null
        } catch {
            # Fallback: copy instead of symlink
            Copy-Item $skillDir.FullName $target -Recurse
        }
        if (Test-Path (Join-Path $target 'SKILL.md')) { $ready++ } else { Write-Fail "Could not install $($skillDir.Name)" }
    }
    if ($found -eq 0) { Write-Fail "No skills found" }
    else { Write-Ok "Skills ready in ~/.claude/skills: $ready" }
    if ($kept.Count -gt 0) {
        Write-Warn "Kept your own copy (not updated): $($kept -join ', ')"
        Write-Host "    To get this repo's version of one, rename or delete that folder in ~/.claude/skills,"
        Write-Host "    then run this script again."
    }
} else {
    Write-Fail "Skills directory not found at $skillsSource"
}

# ── Phase 8: Public CLIs (optional) ──────────────────────────────────────
Write-Phase 8 "Public CLIs, optional (vercel, stripe, supabase, wrangler, netlify, agent-browser)"

function Install-NpmGlobal {
    param($pkg, $cmd)
    if (-not $cmd) { $cmd = $pkg }
    if (Test-Command $cmd) {
        Write-Ok "$cmd already installed"
    } else {
        if (Test-Command npm) {
            Write-Info "Installing $pkg via npm..."
            $out = npm install -g $pkg 2>&1
            if (Test-Command $cmd) { Write-Ok "$cmd installed" }
            else { Write-Warn "$pkg install failed (optional)"; Write-Why $out }
        } else {
            Write-Warn "npm not available - skipping $pkg"
        }
    }
}

Install-NpmGlobal "vercel" "vercel"
Install-NpmGlobal "stripe" "stripe"
Install-NpmGlobal "supabase" "supabase"
Install-NpmGlobal "wrangler" "wrangler"
Install-NpmGlobal "netlify-cli" "netlify"
Install-NpmGlobal "agent-browser" "agent-browser"

# ── Phase 9: BYOK .env setup ──────────────────────────────────
Write-Phase 9 "Bring Your Own Keys, optional (.env setup)"

$envFile = "$CLAUDE_DIR\.env"
$envExample = Join-Path $RepoDir "setup\env.example"

New-Item -Path $CLAUDE_DIR -ItemType Directory -Force -ErrorAction SilentlyContinue | Out-Null

if (Test-Path $envFile) {
    Write-Ok ".env already exists at $envFile (skipping interactive setup)"
} elseif ($Yes) {
    if (Test-Path $envExample) {
        Copy-Item $envExample $envFile
        Write-Ok "Copied env.example to $envFile (auto-yes mode - edit manually to fill keys)"
    } else {
        Write-Warn "env.example not found in repo - skipping .env scaffold"
    }
} else {
    Write-Host ""
    Write-Host "  Most skills work without any API keys - Claude's built-in WebSearch"
    Write-Host "  handles research. But some skills can be supercharged with your own"
    Write-Host "  keys (Apollo, Hunter, Firecrawl, Vercel, Stripe, etc.)."
    Write-Host ""
    $envAnswer = Read-Host "  Set up .env with your API keys now? [y/N]"

    if ($envAnswer -match '^[Yy]') {
        if (Test-Path $envExample) {
            Copy-Item $envExample $envFile
            Write-Ok "Copied template to $envFile"

            Write-Host ""
            Write-Host "  I'll prompt you for the most common keys. Press Enter to skip any."
            Write-Host "  Keys stay hidden as you type or paste."
            Write-Host ""

            function Set-EnvKey {
                param($var, $desc)
                $secure = Read-Host "    $var ($desc)" -AsSecureString
                $val = [System.Net.NetworkCredential]::new('', $secure).Password
                if ($val) {
                    $content = Get-Content $envFile | ForEach-Object { if ($_ -like "$var=*") { "$var=$val" } else { $_ } }
                    Set-Content -Path $envFile -Value $content
                    Write-Ok "Set $var"
                }
            }

            Set-EnvKey "FIRECRAWL_API_KEY" "Firecrawl (web scraping)"
            Set-EnvKey "SERPER_API_KEY" "Serper (Google search)"
            Set-EnvKey "APOLLO_API_KEY" "Apollo (B2B contacts)"
            Set-EnvKey "HUNTER_API_KEY" "Hunter (email finder)"
            Set-EnvKey "HUBSPOT_API_KEY" "HubSpot CRM"
            Set-EnvKey "VERCEL_TOKEN" "Vercel (deploys)"
            Set-EnvKey "STRIPE_SECRET_KEY" "Stripe"

            Write-Ok ".env saved"
            Write-Host "  Edit $envFile anytime to add more keys." -ForegroundColor DarkGray
        } else {
            Write-Fail "env.example not found at $envExample"
        }
    } else {
        Write-Info "Skipped .env setup - copy setup\env.example to ~/.claude/.env later"
    }
}

# ── Phase 10: GitHub (optional) ───────────────────────────────
Write-Phase 10 "GitHub, optional"

if (-not (Test-Command gh)) {
    Write-Warn "gh CLI not installed - skipping GitHub auth"
} else {
    gh auth status 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-Ok "GitHub authenticated"
    } elseif ($Yes) {
        Write-Info "Skipped GitHub. To do it later, run: gh auth login"
    } else {
        Write-Host "  Optional. The skills work without it."
        $ghAnswer = Read-Host "  Connect your GitHub account now? [y/N]"
        if ($ghAnswer -match '^[Yy]') {
            Write-Info "A browser window will open - log in and authorize the CLI."
            Write-Host ""
            gh auth login --web --git-protocol https
            if ($LASTEXITCODE -eq 0) { Write-Ok "GitHub connected" }
            else { Write-Warn "GitHub not connected. To do it later, run: gh auth login" }
        } else {
            Write-Info "Skipped GitHub. To do it later, run: gh auth login"
        }
    }
}

# ══════════════════════════════════════════════════════════════
#  SUMMARY
# ══════════════════════════════════════════════════════════════

Write-Host ""
Write-Host "==================================================="
if ($script:Failed -eq 0) {
    Write-Host "  Setup complete. All $TOTAL_PHASES phases passed." -ForegroundColor Green
} else {
    Write-Host "  Setup finished with $($script:Failed) issue(s)." -ForegroundColor Yellow
    Write-Host "  Run $ScriptPath -Check to see what needs fixing."
}
Write-Host "==================================================="
Write-Host ""
Write-Host "  Next steps:"
Write-Host "    1. Close and reopen this terminal"
Write-Host "    2. Run: cd $RepoDir"
if (-not (Test-Path "$CLAUDE_DIR\CLAUDE.md")) {
    Write-Host "    3. Run: claude `"Set up my GTM profile`""
    Write-Host ""
    Write-Host "  That asks a few questions (2 minutes, and you can skip it)."
} else {
    Write-Host "    3. Run: claude"
    Write-Host ""
}
Write-Host "  Your AI GTM skills are ready to use - just ask:"
Write-Host "    'Prep me for my call with Acme Corp'" -ForegroundColor DarkGray
Write-Host "    'Audit my pipeline'" -ForegroundColor DarkGray
Write-Host "    'Draft outreach for these 5 accounts'" -ForegroundColor DarkGray
Write-Host ""

# Failed steps are reported above. Do not pass on the last command's exit code (gh, when not signed in).
exit 0
