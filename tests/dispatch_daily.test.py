#!/usr/bin/env python3
"""The dispatcher of late once-a-day workflows (scripts/dispatch_daily.py): which slot is due, and when it starts a job."""
import sys, unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import dispatch_daily as dd

def at(y, mo, d, h, mi):
    return datetime(y, mo, d, h, mi, tzinfo=timezone.utc)

class T(unittest.TestCase):
    def test_slot_is_due_only_after_the_grace_time(self):
        self.assertEqual(dd.latest_due(at(2026, 12, 11, 5, 21), ['04:20'], None), at(2026, 12, 11, 4, 20))
        self.assertIsNone(dd.latest_due(at(2026, 12, 11, 5, 19), ['04:20'], None), 'normal schedule still has its hour')
        self.assertIsNone(dd.latest_due(at(2026, 12, 11, 3, 0), ['04:20'], None), 'before the slot: nothing due (yesterday is not looked at)')

    def test_latest_of_several_slots(self):
        s = ['05:40', '11:40', '17:40']
        self.assertEqual(dd.latest_due(at(2026, 12, 11, 12, 45), s, None), at(2026, 12, 11, 11, 40))
        self.assertEqual(dd.latest_due(at(2026, 12, 11, 19, 0), s, None), at(2026, 12, 11, 17, 40))

    def test_weekdays(self):
        # 2026-12-11 is a Friday (4), 2026-12-10 a Thursday (3)
        self.assertEqual(dd.latest_due(at(2026, 12, 11, 8, 0), ['05:00'], [0, 4]), at(2026, 12, 11, 5, 0))
        self.assertIsNone(dd.latest_due(at(2026, 12, 10, 8, 0), ['05:00'], [0, 4]))

    def test_decisions(self):
        self.assertEqual(dd.decide([])[0], 'dispatch')
        self.assertEqual(dd.decide([{'status': 'completed', 'conclusion': 'success'}])[0], 'skip')
        self.assertEqual(dd.decide([{'status': 'in_progress', 'conclusion': None}])[0], 'skip')
        self.assertEqual(dd.decide([{'status': 'queued', 'conclusion': None}])[0], 'skip')
        fail = {'status': 'completed', 'conclusion': 'failure'}
        self.assertEqual(dd.decide([fail])[0], 'dispatch', 'a failed run is retried')
        self.assertEqual(dd.decide([fail, fail, fail])[0], 'skip', 'but not forever')
        self.assertEqual(dd.decide([fail, {'status': 'completed', 'conclusion': 'success'}])[0], 'skip')
        self.assertEqual(dd.decide([{'status': 'completed', 'conclusion': 'cancelled'}])[0], 'dispatch')

    def test_every_job_has_a_workflow_file_with_dispatch(self):
        wf = Path(__file__).resolve().parent.parent / '.github' / 'workflows'
        for name, slots, days in dd.JOBS:
            text = (wf / name).read_text(encoding='utf-8')
            self.assertIn('workflow_dispatch', text, name)
            for s in slots:  # the slot is the workflow's own cron time (minute and hour)
                h, m = s.split(':')
                self.assertTrue(f"'{int(m)}" in text or f'"{int(m)}' in text or f' {int(m)} ' in text, f'{name}: minute of {s}')

if __name__ == '__main__':
    unittest.main()
