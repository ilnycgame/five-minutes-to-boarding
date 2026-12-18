#!/bin/bash
cd /home/claude/five-minutes-to-boarding
for upg in 0 full; do
  for cfg in "base|" "late20|latefrac=0.2&latewin=45-80" "late35|latefrac=0.35&latewin=45-80" "fc75|fc=0.75"; do
    name=${cfg%%|*}; q=${cfg#*|}
    [ -f qa/design_audit/pacing_sim/${name}_${upg}.json ] && continue
    args="--only=0 --reps=8 --dest=0,1,2,3,4 --upg=$upg"; [ -n "$q" ] && args="$args --q=$q"
    python3 tools/design_audit_sim.py dist/index.html qa/design_audit/pacing_sim/${name}_${upg}.json $args > qa/design_audit/pacing_sim/${name}_${upg}.log 2>&1
    echo "done $name $upg $(date +%H:%M)" >> qa/design_audit/pacing_sim/progress.txt
  done
done
echo ALLDONE >> qa/design_audit/pacing_sim/progress.txt
