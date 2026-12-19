#!/bin/sh
# 3 race runs + 1 control per variant; logs in logs/
cd "$(dirname "$0")"
for v in stable canary; do
  for i in 1 2 3; do node repro.mjs $v > logs/$v-race-$i.log 2>&1; done
  node repro.mjs $v --control > logs/$v-control.log 2>&1
done
echo done > logs/ALL_DONE
