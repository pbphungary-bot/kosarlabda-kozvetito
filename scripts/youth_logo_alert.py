#!/usr/bin/env python3
"""Missing-logo notice for the youth A finals (owner rule 2026-12-28): when a team is FIXED for an A final and the logo set has no logo
for its team id, ONE GitHub issue "Missing logo: <team> (<competition>, team id <id>)" is opened, which GitHub e-mails to the repo's
watchers (same pattern as referee_alert.py). It is closed again once the logo exists. Teams that are only candidates never trigger it.

Logo set (team id = the key, never the name):
  * graphics/logos/youth/<team id>.png  - the owner's logo file for that team, or
  * data/youth_logos.json  "files" (hand-kept) or "mapped" (written by scripts/youth_logo_map.py from the club logos extracted from the owner's PSDs):
    {"<team id>": "<repo path of an existing logo>"}  (e.g. ETO Basket = the senior team's logo), or
  * data/youth_logos.json  "covered": {"<team id>": "<name>"}  - teams the owner confirmed to have logos when this notice was built
    (2026-12-28: "nothing is missing now"); they never trigger a notice until removed from the list.
Run from .github/workflows/youth.yml after the collector (needs node, the gh CLI and GH_TOKEN). --dry-run only prints."""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TITLE = re.compile(r'^Missing logo: .* \(.*, team id (\d+)\)$')
FOLDER = 'graphics/logos/youth'


def logo_config(root=ROOT):
    path = root / 'data' / 'youth_logos.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def has_logo(team_id, cfg, root=ROOT):
    if (root / FOLDER / f'{team_id}.png').exists():
        return True
    for key in ('files', 'mapped'):
        f = (cfg.get(key) or {}).get(str(team_id))
        if f and (root / f).exists():
            return True
    return str(team_id) in (cfg.get('covered') or {})


def issue_for(team, comps, season):
    first = comps[0]
    title = f"Missing logo: {team['name']} ({first['label']}, team id {team['team']})"
    body = '\n'.join([
        f"**{team['name']}** (team id `{team['team']}`) is now **fixed for the A final** of: " + ', '.join(c['label'] for c in comps) + f' (season {season}).',
        '',
        *[f"* {c['label']}: {c['spot']}" for c in comps],
        '',
        'There is no owner logo for this team id in the youth logo set.',
        '',
        f"**Where to put it:** `{FOLDER}/{team['team']}.png` (transparent PNG), or map an existing logo in `data/youth_logos.json` (`files`).",
        'The issue closes itself once the logo exists. Until then the graphics show the site\'s small logo (if any) or the team name.',
    ])
    return title, body


def plan(fixed, cfg, open_issues, season, root=ROOT):
    """fixed: [{code,label,team,name,spot}], open_issues: [{number,title}] -> {'create': [(title, body)], 'close': [(number, comment)]}"""
    by_team = {}
    for f in fixed:
        by_team.setdefault(f['team'], []).append(f)
    have = {}
    for i in open_issues:
        m = TITLE.match(i['title'])
        if m:
            have[m.group(1)] = i
    create, close = [], []
    for tid, rows in sorted(by_team.items(), key=lambda kv: int(kv[0])):
        if has_logo(tid, cfg, root) or tid in have:
            continue
        create.append(issue_for(rows[0], rows, season))
    for tid, issue in have.items():
        if has_logo(tid, cfg, root):
            close.append((issue['number'], f'The logo for team id {tid} exists now.'))
    return {'create': create, 'close': close}


def run(cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)


def main():
    dry = '--dry-run' in sys.argv
    data = json.loads(run(['node', 'scripts/youth_fixed.mjs']).stdout)
    listed = run(['gh', 'issue', 'list', '--state', 'open', '--limit', '200', '--json', 'number,title'])
    open_issues = json.loads(listed.stdout) if listed.returncode == 0 and listed.stdout.strip() else []
    if listed.returncode != 0 and not dry:
        print('could not list issues:', listed.stderr.strip())
        return 1
    todo = plan(data['fixed'], logo_config(), open_issues, data['season'])
    for title, body in todo['create']:
        print(title)
        if dry:
            print(body)
            continue
        r = run(['gh', 'issue', 'create', '--title', title, '--body', body])
        print(r.stdout.strip() or r.stderr.strip())
    for number, comment in todo['close']:
        print('close', number)
        if not dry:
            run(['gh', 'issue', 'close', str(number), '--comment', comment])
    return 0


if __name__ == '__main__':
    sys.exit(main())
