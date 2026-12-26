#!/usr/bin/env python3
"""Keeps the free Supabase project behind the dashboard's shared notes ("Kosárlabda Jegyzetek") from being auto-paused (owner 2026-12-26: Supabase warned that
a project without activity for 7 days is paused). One harmless read of one row of `matchup_notes` with the PUBLIC publishable key that is already in index.html
(never a secret key); nothing is written. Exit 1 when the project does not answer, so the workflow run fails and GitHub e-mails the owner."""
import json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def config():
    """The project URL and the public key, read from index.html so there is one place to change them."""
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    url = re.search(r"url:\s*'(https://[a-z0-9]+\.supabase\.co)'", html)
    key = re.search(r"publishableKey:\s*'(sb_publishable_[A-Za-z0-9_\-]+)'", html)
    if not url or not key:
        raise RuntimeError('SHARED_NOTES_CONFIG not found in index.html')
    return url.group(1), key.group(1)


def main():
    url, key = config()
    req = urllib.request.Request(f'{url}/rest/v1/matchup_notes?select=*&limit=1', headers={'apikey': key, 'Authorization': f'Bearer {key}', 'User-Agent': 'kosarlabda-kozvetito-keepalive/1.0'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            rows = json.loads(r.read().decode('utf-8'))
            print(f'Supabase answered {r.status}: {len(rows)} row(s) read – the project stays active')
    except Exception as e:
        print(f'Supabase did not answer: {e}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
