"""Parser test for scripts/update_referees.py on a small page with the structure of the Hunbasket full schedule.
Names and arenas are invented. Run: python3 tests/referees_parser.test.py"""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('update_referees', ROOT / 'scripts' / 'update_referees.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def main_row(home, away, link):
    return f'''<tr><td><div class="data-group-team"><div class="home-team-cell"><div class="home-team-name"><a href="https://x/csapat/1"><span>{home}</span></a></div></div>
    <div class="game-cell"><a href="{link}">x</a></div>
    <div class="away-team-cell"><div class="away-team-name"><a href="https://x/csapat/2"><span>{away}</span></a></div></div></div></td></tr>'''


def detail_row(arena, refs, controller, gid):
    title = ','.join(refs) if refs else ',,'
    names = ', '.join(refs)
    return f'''<tr><td class="arena-name" title="{arena}"><span>{arena}</span></td><td colspan="2"><div class="data-group data-group-staff-overview">
    <div class="data-group data-group-team"><div title="{title}"> Játékvezetők: {names} </div><div> Ellenőr: {controller} </div></div>
    <button onclick="location.href='https://hunbasket.hu/merkozes/x2627/hun/{gid}'">összefoglaló</button></div></td></tr>'''


HTML = '<table class="desktop-only"><tbody>' + ''.join([
    main_row('Alfa', 'Béta', 'https://hunbasket.hu/merkozes/x2627/hun/hun_1'),
    detail_row('Teszt Aréna', ['Egy Elek', 'Két Kata', 'Három Hugó'], 'Ellen Őr', 'hun_1'),
    # upcoming game: the main row links to a preview page, the detail row to the match page
    main_row('Gamma', 'Delta', 'https://hunbasket.hu/merkozesbeharangozo/x2627/hun/hun_2'),
    detail_row('Másik Csarnok', [], '', 'hun_2'),
    # a detail row that belongs to a different game id must not be attached to the previous main row
    main_row('Epszilon', 'Zéta', 'https://hunbasket.hu/merkozes/x2627/hun/hun_3'),
    detail_row('Idegen Aréna', ['X Y', 'Z W', 'Q R'], 'Más Ellenőr', 'hun_99'),
]) + '</tbody></table>'


class ParseTests(unittest.TestCase):
    def test_played_and_upcoming_games(self):
        g = mod.parse(HTML)
        k1 = 'https://hunbasket.hu/merkozes/x2627/hun/hun_1'
        k2 = 'https://hunbasket.hu/merkozes/x2627/hun/hun_2'
        self.assertEqual(g[k1], {'home': 'Alfa', 'away': 'Béta', 'venue': 'Teszt Aréna',
                                 'referees': ['Egy Elek', 'Két Kata', 'Három Hugó'], 'controller': 'Ellen Őr'})
        self.assertEqual(g[k2]['referees'], [])        # upcoming game: arena known, referees not yet published
        self.assertEqual(g[k2]['controller'], '')
        self.assertEqual(g[k2]['venue'], 'Másik Csarnok')

    def test_mismatched_detail_row_is_not_attached(self):
        g = mod.parse(HTML)
        self.assertNotIn('https://hunbasket.hu/merkozes/x2627/hun/hun_3', g)
        self.assertNotIn('https://hunbasket.hu/merkozes/x2627/hun/hun_99', g)
        self.assertEqual(len(g), 2)

    def test_published_referees_are_never_blanked(self):
        k = 'https://hunbasket.hu/merkozes/x2627/hun/hun_1'
        old = {k: {'home': 'Alfa', 'away': 'Béta', 'venue': 'Teszt Aréna', 'referees': ['A', 'B', 'C'], 'controller': 'K'}}
        new = {k: {'home': 'Alfa', 'away': 'Béta', 'venue': '', 'referees': [], 'controller': ''}}
        merged = mod.merge_keep_known(old, new)[k]
        self.assertEqual(merged['referees'], ['A', 'B', 'C'])
        self.assertEqual(merged['controller'], 'K')
        self.assertEqual(merged['venue'], 'Teszt Aréna')

    def test_only_changes_of_known_officials_are_reported(self):
        k = 'https://hunbasket.hu/merkozes/x2627/hun/hun_1'
        g = lambda refs, c='K': {k: {'home': 'Alfa', 'away': 'Béta', 'venue': 'V', 'referees': refs, 'controller': c}}
        det = lambda old, new: mod.detect_changes('men', old, new, '2026-12-13T10:00:00+00:00')
        self.assertEqual(det(g([]), g(['A', 'B', 'C'])), [], 'the first publication of the trio is no change')
        self.assertEqual(det({}, g(['A', 'B', 'C'])), [], 'a game we did not know before is no change')
        self.assertEqual(det(g(['A', 'B', 'C']), g(['C', 'A', 'B'])), [], 'a different order is no change')
        self.assertEqual(det(g(['A', 'B', 'C']), g([])), [], 'a missing value is no change (it is never blanked)')
        c = det(g(['A', 'B', 'C']), g(['A', 'B', 'D']))
        self.assertEqual(len(c), 1); self.assertEqual((c[0]['kind'], c[0]['removed'], c[0]['added'], c[0]['game'], c[0]['home']), ('referees', ['C'], ['D'], 'hun_1', 'Alfa'))
        self.assertEqual(det(g(['A', 'B', 'C'], 'K'), g(['A', 'B', 'C'], 'L'))[0]['kind'], 'controller')
        self.assertEqual(det(g(['A', 'B', 'C'], ''), g(['A', 'B', 'C'], 'L')), [], 'a first controller is no change')

    def test_changes_file_is_written_only_when_something_new_happens(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            mod.CHANGES = Path(d) / 'referee_changes.json'
            mod.write_changes([], '2026-12-13T10:00:00+00:00')
            self.assertEqual(json.loads(mod.CHANGES.read_text(encoding='utf-8'))['changes'], [], 'created empty so the page can read it')
            before = mod.CHANGES.read_text(encoding='utf-8')
            mod.write_changes([], '2026-12-13T11:00:00+00:00')
            self.assertEqual(mod.CHANGES.read_text(encoding='utf-8'), before, 'untouched without news (the stamp only moves with content)')
            ch = {'id': 'x', 'at': '2099-01-01T00:00:00+00:00'}
            mod.write_changes([ch], '2026-12-13T12:00:00+00:00')
            self.assertEqual(json.loads(mod.CHANGES.read_text(encoding='utf-8'))['changes'], [ch])

    def test_real_data_files_are_consistent(self):
        for lg in ('men', 'women'):
            data = json.loads((ROOT / 'data' / f'referees_{lg}.json').read_text(encoding='utf-8'))
            self.assertEqual(data['league'], lg)
            for url, g in data['matches'].items():
                self.assertIn('/merkozes/', url)
                self.assertIn(len(g['referees']), (0, 3), url)


if __name__ == '__main__':
    unittest.main()
