from unittest import TestCase

from dashboard.services.school_usage import executive_areas, summarize_schools


class SchoolUsageTests(TestCase):
    def test_extracts_unique_executive_areas_from_nested_records(self):
        response = {"employees": [
            {"jobs": [{"EXECUTIVE_AREA": " Engineering "}, {"EXECUTIVE_AREA": "Engineering"}]},
            {"jobs": [{"executive_area": " Arts   and Sciences "}, {"EXECUTIVE_AREA": None}]},
        ]}
        self.assertEqual(executive_areas(response), ("Arts and Sciences", "Engineering"))

    def test_totals_all_affiliations_and_counts_unique_matches(self):
        points = [
            {"uniqname": "sampleone", "jobs": 8, "distinctModules": 4},
            {"uniqname": "sampletwo", "jobs": 3, "distinctModules": 1},
            {"uniqname": "samplethree", "jobs": 2, "distinctModules": 0},
        ]
        affiliations = {
            "sampleone": ("Engineering", "Medicine"),
            "sampletwo": ("Engineering",),
        }
        schools, matched = summarize_schools(points, affiliations)
        self.assertEqual(matched, 2)
        self.assertEqual(schools, [
            {"name": "Engineering", "users": 2, "jobs": 11, "averageModules": 2.5},
            {"name": "Medicine", "users": 1, "jobs": 8, "averageModules": 4},
        ])
