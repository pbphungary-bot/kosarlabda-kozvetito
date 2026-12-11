#!/usr/bin/env python3
"""Starts the once-a-day workflows that GitHub's scheduler did not start in time.

Why (2026-12-11): GitHub started every once-a-day morning workflow of this repo 10-15 h late, a little later each day, while the
frequent ones (every 5-30 min) were on time. This script runs from `.github/workflows/dispatch-daily.yml` every 30 minutes (an
on-time schedule) and, for every job below, looks at the latest slot that is due (slot + GRACE_MIN, so a normal on-time schedule
is never doubled). If the workflow has no successful / running run since that slot, it is started with `workflow_dispatch`.
A job that failed is retried at the next check, at most MAX_FAILS times per slot.

Usage: dispatch_daily.py [--dry-run]   (needs the `gh` CLI with GH_TOKEN, and GITHUB_REPOSITORY)
"""
import json, os, subprocess, sys
from datetime import datetime, timedelta, timezone

# (workflow file, slots 'HH:MM' UTC = the cron times of the workflow, weekdays Mon=0 … Sun=6 or None for every day)
JOBS = [
    ('fb-pages.yml', ['04:17'], None),
    ('player-pages.yml', ['04:20'], None),
    ('h2h-history.yml', ['04:35'], [0]),
    ('zone-history.yml', ['05:00'], [0, 4]),
    ('player-stats.yml', ['05:20'], None),
    ('cups.yml', ['05:40', '11:40', '17:40'], None),
    ('women-team-stats.yml', ['06:15', '12:15', '18:15'], None),
    ('team-stats.yml', ['06:17', '12:17', '18:17'], None),
    ('kosarstat-h2h.yml', ['06:22'], [1]),
    ('data-health.yml', ['06:30'], None),
]
GRACE_MIN = 60   # the normal schedule gets this long before we step in
MAX_FAILS = 3    # failed runs of one slot before we stop retrying
LIVE = {'queued', 'in_progress', 'waiting', 'requested', 'pending'}


def latest_due(now, slots, days):
    """Start (UTC datetime) of the latest slot of TODAY that is due at `now`, or None."""
    if days is not None and now.weekday() not in days:
        return None
    due = []
    for s in slots:
        h, m = map(int, s.split(':'))
        t = now.replace(hour=h, minute=m, second=0, microsecond=0)
        if t + timedelta(minutes=GRACE_MIN) <= now:
            due.append(t)
    return max(due) if due else None


def decide(runs):
    """runs = workflow runs created since the slot: [{'status', 'conclusion'}]. -> 'dispatch' | 'skip' + reason."""
    if any(r.get('status') in LIVE for r in runs):
        return 'skip', 'a run is queued / running'
    if any(r.get('conclusion') == 'success' for r in runs):
        return 'skip', 'already succeeded since the slot'
    fails = sum(1 for r in runs if r.get('conclusion') in ('failure', 'timed_out'))
    if fails >= MAX_FAILS:
        return 'skip', f'{fails} failed runs since the slot, not retrying'
    return 'dispatch', 'no successful run since the slot'


def gh(*args, method=None, fields=()):
    cmd = ['gh', 'api'] + (['-X', method] if method else []) + list(args)
    for f in fields:
        cmd += ['-f', f]
    return subprocess.run(cmd, capture_output=True, text=True)


def main(argv):
    dry = '--dry-run' in argv
    repo = os.environ['GITHUB_REPOSITORY']
    now = datetime.now(timezone.utc)
    for wf, slots, days in JOBS:
        slot = latest_due(now, slots, days)
        if slot is None:
            print(f'{wf}: nothing due')
            continue
        since = slot.strftime('%Y-%m-%dT%H:%M:%SZ')
        r = gh(f'repos/{repo}/actions/workflows/{wf}/runs?per_page=50&created=>={since}', '--jq', '.workflow_runs')
        if r.returncode:
            print(f'{wf}: cannot list runs ({r.stderr.strip()[:200]}) - skipped')
            continue
        action, why = decide(json.loads(r.stdout or '[]'))
        print(f'{wf}: slot {since} -> {action} ({why})')
        if action == 'dispatch' and not dry:
            d = gh(f'repos/{repo}/actions/workflows/{wf}/dispatches', method='POST', fields=['ref=main'])
            print(f'  dispatched' if d.returncode == 0 else f'  dispatch failed: {d.stderr.strip()[:200]}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
