#!/usr/bin/env bash
# Runs one k6 scenario against a fresh api-bench process, samples docker stats
# while it runs and records the MongoDB explain of the GET query.
#
#   backend-desafio/bench/run.sh <label>
#   env: MODE=get|write VUS=10 DURATION=30s EXPECTED_ITEMS=<n>
#
# Output: backend-desafio/bench/results/<label>/{k6.txt,k6.json,stats.tsv,explain.json}
set -euo pipefail
cd "$(dirname "$0")/../.."

label=${1:?usage: run.sh <label>}
MODE=${MODE:-get} VUS=${VUS:-10} DURATION=${DURATION:-30s} EXPECTED_ITEMS=${EXPECTED_ITEMS:-0}
out=backend-desafio/bench/results/$label
mkdir -p "$out"
compose="docker compose --profile bench"

$compose up -d --no-deps --force-recreate --wait api-bench >/dev/null 2>&1
api=$($compose ps -q api-bench)
mongo=$($compose ps -q mongo)

sample() {
  while :; do
    docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' \
      $(docker ps -q --filter name=menu-bench-k6) "$api" "$mongo" 2>/dev/null |
      sed "s/^/$(date +%s)\t/" || true
  done
}
sample >"$out/stats.tsv" &
sampler=$!
trap 'kill $sampler 2>/dev/null || true' EXIT

# A crossed threshold (any error) makes k6 exit non-zero; keep going to record stats and explain.
$compose run --rm --name menu-bench-k6 -u "$(id -u):$(id -g)" k6 run --quiet \
  -e MODE="$MODE" -e VUS="$VUS" -e DURATION="$DURATION" -e EXPECTED_ITEMS="$EXPECTED_ITEMS" \
  -e SUMMARY_FILE="/bench/results/$label/k6.json" /bench/menu.js 2>&1 | grep -v ' Container \| Image ' | tee "$out/k6.txt" || true

kill $sampler 2>/dev/null || true
wait $sampler 2>/dev/null || true

# CPU % (100 = one core) and memory in MiB per container: median and max of the samples.
awk -F'\t' '
  function mib(v,  x) { x = v + 0; if (v ~ /GiB/) x *= 1024; else if (v ~ /KiB/) x /= 1024; else if (v !~ /MiB/) x /= 1048576; return x }
  { name = $2; sub(/-[0-9]+$/, "", name); cpu = $3 + 0; split($4, m, " / "); c[name, ++n[name]] = cpu; if (cpu > cmax[name]) cmax[name] = cpu; if (mib(m[1]) > mmax[name]) mmax[name] = mib(m[1]) }
  END { for (k in n) { cnt = n[k]; for (i = 1; i <= cnt; i++) a[i] = c[k, i]; asort(a); printf "%s samples=%d cpu_median=%.0f%% cpu_max=%.0f%% mem_max=%.0fMiB\n", k, cnt, a[int((cnt + 1) / 2)], cmax[k], mmax[k]; delete a } }
' "$out/stats.tsv" | sort | tee "$out/stats-summary.txt"

docker compose exec -T mongo mongosh --quiet menu_bench --eval '
  const e = db.menus.find({}, { name: 1, relatedId: 1 }).sort({ _id: 1 }).explain("executionStats")
  const stages = []
  for (let s = e.queryPlanner.winningPlan; s; s = s.inputStage) stages.push(s.stage)
  print(JSON.stringify({
    plan: stages.join(" <- "),
    nReturned: e.executionStats.nReturned,
    executionTimeMillis: e.executionStats.executionTimeMillis,
    totalKeysExamined: e.executionStats.totalKeysExamined,
    totalDocsExamined: e.executionStats.totalDocsExamined,
  }))' | tee "$out/explain.json"
