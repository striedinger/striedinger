import importlib.util
import json
from pathlib import Path
import unittest
import sys

sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location("rust_affected", Path(__file__).with_name("rust-affected.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class AffectedTests(unittest.TestCase):
    def test_parity_compiler_inputs_select_engine_and_cli(self):
        crates, dependencies = module.workspace_crates(Path(__file__).parents[2])
        for path in (".node-version", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
            selected = module.affected_packages([path], crates, dependencies)
            self.assertTrue({"parity-core", "parity-cli"}.issubset(selected))

    def test_live_application_declarations_select_parity_cli(self):
        root = Path(__file__).parents[2]
        crates, dependencies = module.workspace_crates(root)
        modules = json.loads((root / "crates/parity-cli/applications/modules.json").read_text())
        for path in [*modules, "apps/web/app/[locale]/tools/_tools/utilities/world-clock/zone-converter.tsx"]:
            with self.subTest(path=path):
                self.assertEqual(module.affected_packages([path], crates, dependencies), ["parity-cli"])

    def test_collection_changes_select_real_dependents(self):
        crates, dependencies = module.workspace_crates(Path(__file__).parents[2])
        changed = ["crates/pkmn-tcg-dex-sqlite/src/lib.rs"]
        self.assertEqual(module.affected_packages(changed, crates, dependencies), ["pkmn-tcg-dex", "pkmn-tcg-dex-sqlite"])

    def test_workspace_discovery_excludes_murmur(self):
        crates, dependencies = module.workspace_crates(Path(__file__).parents[2])
        self.assertIn("pkmn", crates)
        self.assertEqual(crates["pkmn-tcg-dex"], "crates/pkmn-tcg-dex-cli")
        self.assertTrue(module.EXCLUDED.isdisjoint(crates))
        self.assertIn("pkmn-tcg-dex-core", dependencies["pkmn-tcg-dex"])


if __name__ == "__main__":
    unittest.main()
