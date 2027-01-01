from unittest import TestCase
from unittest.mock import Mock, patch

from dashboard.services import spack_updates


class SpackUpdateTests(TestCase):
    def setUp(self):
        self.payload = {
            "modules": [
                {"name": "HDF5/1.9", "jobs": 4},
                {"name": "hdf5/1.10.0", "jobs": 3},
                {"name": "hdf5", "jobs": 2},
                {"name": "site-tool/2.0", "jobs": 1},
            ],
            "compilers": [{"name": "gcc/12.2", "jobs": 2}],
        }

    def test_latest_stable_versions_ignore_prereleases_and_uninstalled_records(self):
        records = [
            ("1.9", True), ("1.10", True), ("1.12rc1", True),
            ("2.0", False), ("develop", True),
        ]
        index = {"database": {"installs": {
            str(i): {"spec": {"name": "hdf5", "version": version}, "installed": installed}
            for i, (version, installed) in enumerate(records)
        }}}
        self.assertEqual(spack_updates.latest_versions(index), {"hdf5": "1.10"})

    @patch.dict("os.environ", {"REFRAME_SPACK_UPDATES": "0"})
    @patch.object(spack_updates, "read_index")
    def test_disabled_does_not_fetch(self, read_index):
        self.assertIs(spack_updates.add_spack_updates(self.payload), self.payload)
        read_index.assert_not_called()

    @patch.dict("os.environ", {"REFRAME_SPACK_UPDATES": "1"})
    def test_enriches_both_rankings_without_mutating_usage_cache(self):
        cache = Mock()
        cache.get.return_value = {"hdf5": "1.10", "gcc": "13.2"}
        with patch.dict(spack_updates.__dict__, {"cache": cache}):
            result = spack_updates.add_spack_updates(self.payload)
        self.assertEqual(result["modules"][0]["updateVersion"], "1.10")
        self.assertEqual(result["modules"][1:], self.payload["modules"][1:])
        self.assertEqual(result["compilers"][0]["updateVersion"], "13.2")
        self.assertNotIn("updateVersion", self.payload["modules"][0])
