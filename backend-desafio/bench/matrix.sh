#!/usr/bin/env bash
# Seeds each shape and size into menu_bench and runs the k6 scenario for each
# VU count, alternating VU counts within each repetition.
#
#   SHAPES="wide deep multi-root mixed" SIZES="100 10000 100000 1000000" \
#   VUS_LIST="1 10" RUNS=1 MODE=get backend-desafio/bench/matrix.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

SHAPES=${SHAPES:-mixed} SIZES=${SIZES:-10000} VUS_LIST=${VUS_LIST:-"1 10"} RUNS=${RUNS:-1}
MODE=${MODE:-get} DURATION=${DURATION:-30s} DURATION_1M=${DURATION_1M:-60s}

for shape in $SHAPES; do
  for size in $SIZES; do
    docker compose --profile bench run --rm api-bench npx tsx bench/seed.ts "$shape" "$size" 2>/dev/null
    duration=$DURATION
    [ "$size" -ge 1000000 ] && duration=$DURATION_1M
    for run in $(seq 1 "$RUNS"); do
      for vus in $VUS_LIST; do
        MODE=$MODE VUS=$vus DURATION=$duration EXPECTED_ITEMS=$size \
          backend-desafio/bench/run.sh "$MODE-$shape-$size-vus$vus-run$run"
      done
    done
  done
done
