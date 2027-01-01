from datetime import date, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch

from dashboard.services import software_usage


def hit(job, script, *, index="slurm_greatlakes", task=None):
    return {
        "_index": index,
        "_id": str(job),
        "_source": {
            "jobid": job, "cluster": "greatlakes", "@submit": "2026-11-20T10:00:00Z",
            "array_task_id": task, "job_script": script,
        },
    }


class SoftwareUsageTests(TestCase):
    def test_redirection_descriptors_do_not_count_as_module_requests(self):
        data = software_usage.summarize([
            hit(1, "module load gcc/13 2>/dev/null"),
            hit(2, "ml 7zip/24 2>&1; module load python/3.11 3>log"),
            hit(3, "module load 2>/dev/null"),
        ])
        self.assertEqual(data["modules"], [
            {"name": "7zip/24", "jobs": 1},
            {"name": "gcc/13", "jobs": 1},
            {"name": "python/3.11", "jobs": 1},
        ])
        self.assertEqual(data["moduleLoads"], 3)
        self.assertEqual(data["jobsWithLoads"], 2)

    def test_counts_literal_loads_and_ignores_non_load_commands(self):
        script = (
            '# module load ignored\n'
            'module load "gcc/13.2" \\\n  openmpi/5 # comment\n'
            'module add python/3.11 > log.txt; ml -gcc/12 clang/18\n'
            'if true; then ml intel/2025; fi\n'
            'module unload cuda/12; ml spider lammps\n'
            'echo "module load ignored"; module load "$dynamic_module"\n'
        )
        self.assertEqual(software_usage.requested_modules(script), {
            "gcc/13.2", "openmpi/5", "python/3.11", "clang/18", "intel/2025",
        })

    def test_deduplicates_jobs_across_indices_and_keeps_array_tasks(self):
        fallback = hit(8, "")
        fallback["_source"]["command_line"] = "ml python/3.11"
        data = software_usage.summarize([
            hit(5, "ml gcc/13 gcc/13", task=0),
            hit(5, "ml gcc/13", index="slurm", task=0),
            hit(5, "module load gcc/13 openmpi/5", task=1),
            fallback,
        ])
        self.assertEqual(data["jobsScanned"], 3)
        self.assertEqual(data["jobsWithLoads"], 3)
        self.assertEqual(data["moduleLoads"], 4)
        self.assertEqual(data["modules"][0], {"name": "gcc/13", "jobs": 2})
        self.assertEqual(data["compilers"], [{"name": "gcc/13", "jobs": 2}])

    def test_uniqnames_have_deduplicated_jobs_and_distinct_modules(self):
        first = hit(1, "ml gcc/13")
        duplicate = hit(1, "ml gcc/13", index="slurm")
        second = hit(2, "ml gcc/13 python/3")
        no_loads = hit(3, "echo ready")
        anonymous = hit(4, "ml clang/18")
        first["_source"]["username"] = second["_source"]["username"] = "testuser"
        no_loads["_source"]["username"] = "otheruser"

        data = software_usage.summarize([duplicate, first, second, no_loads, anonymous])

        self.assertEqual(data["jobsScanned"], 4)
        self.assertEqual(data["uniqnames"], [
            {"uniqname": "otheruser", "jobs": 1, "distinctModules": 0},
            {"uniqname": "testuser", "jobs": 2, "distinctModules": 2},
        ])

    def test_calendar_bounds_cover_the_full_detroit_day_across_dst(self):
        first, last = software_usage.calendar_bounds(date(2026, 11, 1), date(2026, 11, 1))
        duration = last.astimezone(timezone.utc) - first.astimezone(timezone.utc)
        self.assertEqual(duration, timedelta(hours=25))

    @patch.object(software_usage, "MAX_RECORDS", 1)
    @patch.object(software_usage, "scan")
    @patch.object(software_usage, "Elasticsearch")
    def test_scan_marks_limited_results_and_closes_connection(self, client, scan):
        scan.return_value = (row for row in [hit(1, "ml gcc/13"), hit(2, "ml gcc/14")])
        data = software_usage.fetch_usage(7)
        self.assertTrue(data["limited"])
        self.assertEqual(data["compilers"], [{"name": "gcc/13", "jobs": 1}])
        self.assertEqual(scan.call_args.kwargs["query"]["sort"], [{"@end": "desc"}])
        client.return_value.close.assert_called_once()
