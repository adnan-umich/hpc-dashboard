### 
Create ssh tunnel to gl/lh/a2-build for Shim
Port 8000 for gl-build
Port 8001 for a2-build
Port 8002 for lh-build

Keep the Great Lakes SSH tunnel running on host port 8000. Local Django uses
`https://localhost:8000` and Docker Compose uses `https://host.docker.internal:8000`.
Leave `GREATLAKES_API_URL` unset to switch automatically. For a custom endpoint,
set it in `backend/.env` for local Django or the root `.env` for Compose.

### Setup Docker
$ docker network create hpc-dashboard
$ docker-compose up --build
### License usage

Open `/licenses` (also available in the dashboard menu). The dedicated Django
`GET /licenses/?cluster=greatlakes&start=2026-09-01&end=2026-09-30` endpoint scans
all matching COMPLETED records and sums `license/<name>=<count>` entries from
`tres_req`. Dates filter `@end` inclusively; ranges are limited to 366 days.
These are historical requested quantities, not live availability or license-hours.

Install the updated `backend/requirements.txt`. The connection defaults to
`https://es.arc-ts.umich.edu:443`, a 60-second timeout, disabled certificate
verification, and Elasticsearch 7 compatibility headers. Optional backend environment
variables: `LICENSE_ES_URL`, `LICENSE_ES_API_KEY`, `LICENSE_ES_INDEX_GREATLAKES`,
`LICENSE_ES_INDEX_ARMIS2`, `LICENSE_ES_INDEX_LIGHTHOUSE` (defaults: `slurm_<cluster>`),
`LICENSE_ES_TRES_FIELD` (default `tres_req`), `LICENSE_ES_STATE_FIELD` (default `state`),
and `LICENSE_ES_END_FIELD` (default `@end`). Adjust these to the actual SlurmDB mapping.

The licenses page includes an interactive monthly chart, per-license analysis,
monthly average/median/min/max, and minimum/maximum requested quantity per licensed
job. Zero-request months are included. Comparisons exclude partial calendar months.
Heavy months have at least 1.5 times the complete-month average; outliers fall
outside Tukey 1.5 IQR fences (median-of-halves quartiles, at least four complete
months). The initial range starts eleven months before the current month.

### ReFrame test results

Open **ReFrame** in the dashboard menu or go directly to `/reframe`.
The React page uses `GET /api/reframe/` on the same origin. Django reads the
ReFrame SQLite file in read-only mode. Run history, test filters, metric comparisons,
and printing are available from the page.

- With Docker Compose, use the Nginx URL (port 80 by default). Compose mounts
  `./backend/data/reframe` read-only into Django. Set `RESULTS_DB_DIR` to mount
  a different directory containing `results.db`.
- For local development, start Django on port 8888 and run `npm start` in
  `frontend`. The React dev server proxies the API. Django defaults to
  `backend/data/reframe/results.db`. Set `RESULTS_DB` in the Django process
  environment to use another file.

For a fresh checkout, place a ReFrame SQLite database at
`backend/data/reframe/results.db` or use one of the overrides above. The database
is kept out of Git and the container image. The endpoint includes failure details and paths from
the ReFrame report, so use it within the same audience as the underlying reports.

The run map groups test cases by partition. Select a partition to filter the test
table, or select a cell in the outcome heatmap to open its run. ReFrame results
and the selected cluster's telemetry refresh every minute. The header shows
when results were last fetched, and the selected run shows when the tests ran.

Cluster telemetry reuses `/get_health/<cluster>/` and
`/get_partition_stats/<cluster>/`. Shim health and idle/mixed node counts are
shown independently, with the last successful readings retained if a feed
fails. The node counts are per partition. Cluster connectivity still depends on
the configured shim URLs and SSH tunnels.

The Slurm software usage panels query Elasticsearch through
`GET /api/reframe/software-usage/`. Configure `ES_URL` and `ES_API_KEY`
(or `ES_USERNAME` and `ES_PASSWORD`) in the backend environment. The existing
`LICENSE_ES_URL` and `LICENSE_ES_API_KEY` are also accepted as fallbacks.
`ES_INDICES` defaults to `slurm,slurm_greatlakes,slurm_lighthouse`, matching the
job-statistics notebooks.

Module and compiler rankings count each literal load once per Slurm job across
the selected completion window. The query inspects up to 5,000 recent matching
records and caches each window for five minutes. The rankings measure explicit
requests in stored scripts or commands. They exclude dynamic loads, automatic
dependencies, and jobs without stored script or command fields.

The uniqname scatter plot uses the same Slurm sample as the rankings. Each point
shows one Slurm username, with deduplicated scanned jobs on the horizontal axis
and distinct requested modules on the vertical axis.

Set `REFRAME_SPACK_UPDATES=1` in the backend environment to mark loaded module
versions with a red **update** superscript when the Spack build cache has a newer
numeric release of the same package. Set it to `0` to disable checks. Compose
reads the root `.env`. For local Django, set the variable in `backend/.env` or
export it before starting Django. `REFRAME_SPACK_MIRROR` can point to another
binary mirror and defaults to `https://binaries.spack.io/v2026.06.0`.

The dashboard checks versioned names such as `hdf5/1.14.3` and caches the index
for one hour. An update marker indicates a newer cached version. Cluster
compatibility and upstream releases are outside this check.

**Software Usage by School** groups the sampled Slurm uniqnames by their U-M
`EXECUTIVE_AREA` from UMRelationship. Django uses `MCOMM_KEY` and
`MCOMM_SECRET` from its environment to obtain an OAuth token. `MCOMM_SCOPE`
defaults to `umrelationship` and can be set to the scope assigned to your app.
Provide credentials through the server environment or the ignored `backend/.env`
file. Compose also reads that file at runtime.
The school endpoint returns only area totals and lookup coverage. The dashboard
counts a user with multiple executive areas once in each applicable area.

The ReFrame toolbar shows the last 14 Detroit calendar days and defaults to
selecting the most recent seven, including today. Changing the selection filters
the Slurm software rankings and both usage plots. The daily chart counts each
module once per deduplicated job, using up to 1,000 matching records per day.
Hover over a day to see the count and whether that day hit the limit.
