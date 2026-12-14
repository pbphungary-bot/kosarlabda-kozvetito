#!/usr/bin/env python3
"""Opens one GitHub issue per NEW entry of data/referee_changes.json (compared with the committed copy), so GitHub e-mails the watchers.
Run in .github/workflows/referees.yml right after update_referees.py, BEFORE the commit. Needs the gh CLI and GH_TOKEN; --dry-run only prints."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILE = 'data/referee_changes.json'
KINDS = {'referees': 'REFEREE', 'controller': 'CONTROLLER'}


def load(text):
    try:
        return json.loads(text).get('changes', [])
    except Exception:
        return []


def new_entries(old, new):
    seen = {c.get('id') for c in old}
    return [c for c in new if c.get('id') not in seen]


def issue_for(c):
    what = KINDS.get(c.get('kind'), 'OFFICIAL')
    title = f"🚨 GRAPHICS CHANGE: {what} CHANGED – {c.get('home', '?')} – {c.get('away', '?')}"
    league = 'men' if c.get('league') == 'men' else 'women'
    body = '\n'.join([
        '# 🚨 GRAPHICS CHANGE 🚨',
        '',
        f"**{what} CHANGED** for **{c.get('home', '?')} – {c.get('away', '?')}** ({league}).",
        '',
        f"* Before: {', '.join(c.get('old', []))}",
        f"* Now: {', '.join(c.get('new', []))}",
        f"* Out: {', '.join(c.get('removed', [])) or '–'}",
        f"* In: {', '.join(c.get('added', [])) or '–'}",
        f"* Detected: {c.get('at', '')}",
        f"* Hunbasket: {c.get('url', '')}",
        '',
        'Check the Játékvezetők graphic (and any ZIP package already made) for this game.',
    ])
    return title, body


def main():
    dry = '--dry-run' in sys.argv
    try:
        old_text = subprocess.run(['git', 'show', f'HEAD:{FILE}'], cwd=ROOT, capture_output=True, text=True).stdout
    except Exception:
        old_text = ''
    path = ROOT / FILE
    new = load(path.read_text(encoding='utf-8')) if path.exists() else []
    for c in new_entries(load(old_text), new):
        title, body = issue_for(c)
        if dry:
            print(title)
            print(body)
            continue
        r = subprocess.run(['gh', 'issue', 'create', '--title', title, '--body', body], cwd=ROOT, capture_output=True, text=True)
        print(r.stdout.strip() or r.stderr.strip())


if __name__ == '__main__':
    main()
