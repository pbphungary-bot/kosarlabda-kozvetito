#!/usr/bin/env python3
"""Documentation guard for pull requests (owner 2026-12-14: a change must update the docs in the same PR).
Reads the changed file names from stdin (one per line); the PR title is argv[1]. Exit 1 when code changed but no documentation file did.
Skip on purpose: put [no-docs] in the PR title (tiny fixes, test-only, collector data)."""
import sys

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


def check(files, title=''):
    """Returns (ok, message)."""
    if '[no-docs]' in title:
        return True, 'skipped: [no-docs] in the PR title'
    files = [f.strip() for f in files if f.strip()]
    code = [f for f in files if is_code(f)]
    if not code:
        return True, 'no code files changed'
    if any(is_doc(f) for f in files):
        return True, 'code and documentation both changed'
    return False, ('Code changed but no documentation file did. Update MANIFEST.md, the docs/ detail file and graphics/README.md '
                   '(see CLAUDE.md), or put [no-docs] in the PR title if no documentation is needed. Code files: ' + ', '.join(code[:8]))


if __name__ == '__main__':
    ok, msg = check(sys.stdin.read().splitlines(), sys.argv[1] if len(sys.argv) > 1 else '')
    print(msg)
    sys.exit(0 if ok else 1)
