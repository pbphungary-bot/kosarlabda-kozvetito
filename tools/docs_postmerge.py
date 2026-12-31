#!/usr/bin/env python3
"""Post-merge documentation bot (owner 2026-12-31: "a post-merge bot that flags missing docs").
Runs after a pull request was MERGED (.github/workflows/docs-postmerge.yml). Reads the changed file names from stdin; argv: PR number, title, description,
and the path of MANIFEST.md as it is on the merged branch. Prints the findings, one per line (nothing = all documented). The workflow opens ONE GitHub issue
when there is a finding, so a skipped / forgotten piece of documentation is never lost. It flags (it never blocks, never edits):
  1. [no-docs] in the title although code files changed (the skip was on purpose – the issue asks whether the docs are really not needed);
  2. code changed, but no documentation file did;
  3. the PR did not say what it leaves open (no docs/open-items.md change, no `Left open: …` line);
  4. MANIFEST.md still says `PR open` for this very PR number (it must read merged, owner rule 2026-12-26)."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from docs_guard import is_code, is_doc, left_open_stated  # noqa: E402


def findings(number, title, body, files, manifest=''):
    files = [f.strip() for f in files if f.strip()]
    code = [f for f in files if is_code(f)]
    out = []
    if code:
        if '[no-docs]' in (title or ''):
            out.append('The PR was merged with `[no-docs]` although it changed code (' + ', '.join(code[:5]) + '). Confirm that no documentation is needed, or document it now.')
        elif not any(is_doc(f) for f in files):
            out.append('Code changed but no documentation file did (MANIFEST.md, docs/, graphics/README.md): ' + ', '.join(code[:5]) + '.')
        if '[no-docs]' not in (title or '') and not left_open_stated(files, body):
            out.append('The PR does not say what it leaves open: add it to docs/open-items.md (an option or a task) or state `Left open: nothing`.')
    if number and re.search(rf'(?im)^.*(?:#|PR\s*){int(number)}\b.*\bPR open\b|^.*\bPR open\b.*(?:#|PR\s*){int(number)}\b', manifest or ''):
        out.append(f'MANIFEST.md still says `PR open` for #{number}; mark it merged.')
    return out


if __name__ == '__main__':
    num, title, body, manifest_path = (sys.argv[1:5] + ['', '', '', ''])[:4]
    manifest = Path(manifest_path).read_text(encoding='utf-8') if manifest_path and Path(manifest_path).exists() else ''
    for line in findings(num, title, body, sys.stdin.read().splitlines(), manifest):
        print(line)
