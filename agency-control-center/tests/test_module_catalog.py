import unittest
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agency_core.module_catalog import load_modules_catalog, catalog_summary, list_modules_with_status


class ModuleCatalogTests(unittest.TestCase):
    def test_catalog_loads(self):
        cat = load_modules_catalog()
        self.assertGreaterEqual(len(cat.get("modules") or []), 10)

    def test_summary(self):
        s = catalog_summary()
        self.assertIn("total", s)
        self.assertGreater(s["total"], 0)

    def test_list_status(self):
        items = list_modules_with_status()
        self.assertTrue(any(m.get("id") == "accounting" for m in items))


if __name__ == "__main__":
    unittest.main(verbosity=2)
