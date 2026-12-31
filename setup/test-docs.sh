#!/bin/bash
# The docs name only skills that exist, and README lists every one. Usage: bash setup/test-docs.sh
cd "$(dirname "$0")/.." || exit 1
BAD=0
no() { echo "FAIL $1"; BAD=$((BAD + 1)); }
for name in $(grep -oE '\]\(skills/[a-z0-9-]+/\)' README.md | sed -E 's#.*skills/([^/]+)/.*#\1#' | sort -u); do
  [ -d "skills/$name" ] || no "README.md links to skills/$name, which does not exist"
done
for d in skills/*/; do
  grep -qF "]($d)" README.md || no "README.md does not list $d"
done
for name in $(grep -E '^- \*\*' COWORK.md | grep -oE '`[a-z0-9-]+`' | tr -d '`' | sort -u); do
  [ -d "skills/$name" ] || no "COWORK.md names $name, which does not exist"
done
if grep -nE '\b[0-9]{2}\+? ([A-Za-z-]+ ){0,3}[Ss]kills' README.md COWORK.md CLAUDE.md CUSTOMIZATION.md setup/env.example setup/bootstrap.sh setup/bootstrap.ps1; then
  no "a hand-written skill count (it goes stale)"
fi
REMOVED="bookkeeping-helper campaign cash-flow-forecast competitor-alternatives customer-support-triage invoice-generator kit launch local-marketing microsite owner-dashboard pricing-services programmatic-seo review-response seo-audit tax-prep-helper"
for name in $REMOVED; do
  if grep -rnF "\`$name\`" skills; then no "a skill points at $name, which does not exist"; fi
  if grep -nE "Used by:.*\b$name\b" setup/env.example; then no "setup/env.example says $name uses a key"; fi
done
[ ! -e env.example ] || no "two env templates: only setup/env.example should exist"
[ "$BAD" -eq 0 ] && echo "docs match skills/"
exit "$BAD"
