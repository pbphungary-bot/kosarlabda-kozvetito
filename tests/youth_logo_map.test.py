"""Test of scripts/youth_logo_map.py (club name patterns -> team ids). Run: python3 tests/youth_logo_map.test.py"""
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('youth_logo_map', ROOT / 'scripts' / 'youth_logo_map.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
CLUBS = json.loads((ROOT / 'data' / 'youth_logos.json').read_text(encoding='utf-8'))['clubs']


class T(unittest.TestCase):
    def test_names_find_their_club(self):
        k = lambda name, g='boys': m.match_club(name, g, CLUBS)
        self.assertEqual(k('BEAC-Újbuda KA/B', 'girls'), 'beac')
        self.assertEqual(k('NKA Universitas Pécs U21'), 'nkapecs')
        self.assertEqual(k('AKMÉ Körmendi Törpördögök/A'), 'akme')
        self.assertEqual(k('Újbuda MAFC U21'), 'mafc')
        self.assertEqual(k('DVTK Akadémia/A', 'girls'), 'dvtk')

    def test_no_wrong_matches(self):
        k = lambda name, g='boys': m.match_club(name, g, CLUBS)
        self.assertIsNone(k('Peka Bau-MEAFC Wolves U21'))  # MEAFC is not MAFC; the wolf head is not confirmed
        self.assertIsNone(k('DVTK Tiszaújváros'))  # not the DVTK academy
        self.assertIsNone(k('Sopron KC U21'))  # the senior club, not the Sportiskola academy
        self.assertIsNone(k('ETO Basket', 'girls'))  # owner: the senior Győr logo, mapped by hand in "files"

    def test_vasas_logo_follows_the_gender(self):
        self.assertEqual(m.match_club('Vasas Akadémia/A', 'girls', CLUBS), 'vasas_girls')
        self.assertEqual(m.match_club('Vasas Akadémia/A', 'boys', CLUBS), 'vasas_boys')

    def test_build_maps_ids_only_to_existing_files(self):
        docs = [{'gender': 'girls', 'teams': {'2200': {'name': 'BEAC-Újbuda KA/A'}, '1': {'name': 'Unknown SE'}}}]
        mapped, unmatched = m.build(CLUBS, docs)
        self.assertEqual(mapped, {'2200': 'graphics/logos/women/eltebeacujbuda.png'})  # BEAC has the same crest as the senior club: its transparent, outlined file (owner 2026-12-30)
        self.assertEqual(unmatched, {'1': 'Unknown SE'})


if __name__ == '__main__':
    unittest.main()
