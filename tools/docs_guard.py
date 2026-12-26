#!/usr/bin/env python3
"""Documentation guard for pull requests (owner 2026-12-14: a change must update the docs in the same PR).
Reads the changed file names from stdin (one per line); the PR title is argv[1], the PR description argv[2]. Exit 1 when code changed but no documentation file did,
or when the PR does not say what it LEAVES OPEN (owner 2026-12-26: "if I merge something, I want it documented immediately … what we have done, what we left open, either as an option or as a task").
The open items are accounted for when docs/open-items.md changed, or the PR description has a line `Left open: …` (write `Left open: nothing` when nothing).
Skip on purpose: put [no-docs] in the PR title (tiny fixes, test-only, collector data)."""
import re, sys

CODE = ('graphics/js/', 'graphics/css/', 'tools/', 'scripts/', '.github/workflows/')
CODE_EXT = ('graphics/',)  # html pages directly in graphics/
DOCS = ('MANIFEST.md', 'DESIGN-SYSTEM.md', 'CLAUDE.md', 'graphics/README.md', 'docs/')


def is_code(f):
    if f.startswith('tools/docs_guard.py'):
        return False
    if f.startswith(CODE):
        return True
    return f.startswith('graphics/') and f.count('/') == 1 and f.endswith('.html')


def is_doc(f):
    return f in DOCS or f.startswith('docs/')


def left_open_stated(files, body=''):
    """True when the PR records what it leaves open: docs/open-items.md changed, or a `Left open: …` line in the description."""
    return 'docs/open-items.md' in files or bool(re.search(r'(?im)^[\s>*_-]*left open\*{0,2}\s*:\s*\S', body or ''))


def check(files, title='', body=''):
    """Returns (ok, message)."""
    if '[no-docs]' in title:
        return True, 'skipped: [no-docs] in the PR title'
    files = [f.strip() for f in files if f.strip()]
    code = [f for f in files if is_code(f)]
    if not code:
        return True, 'no code files changed'
    if any(is_doc(f) for f in files):
        if not left_open_stated(files, body):
            return False, ('Documentation changed, but the PR does not say what it leaves open. Add it to docs/open-items.md (an option or a task), or put a line '
                           '`Left open: …` in the PR description (`Left open: nothing` when nothing is left).')
        return True, 'code and documentation both changed, open items accounted for'
    return False, ('Code changed but no documentation file did. Update MANIFEST.md, the docs/ detail file and graphics/README.md '
                   '(see CLAUDE.md), or put [no-docs] in the PR title if no documentation is needed. Code files: ' + ', '.join(code[:8]))


if __name__ == '__main__':
    ok, msg = check(sys.stdin.read().splitlines(), sys.argv[1] if len(sys.argv) > 1 else '', sys.argv[2] if len(sys.argv) > 2 else '')
    print(msg)
    sys.exit(0 if ok else 1)
