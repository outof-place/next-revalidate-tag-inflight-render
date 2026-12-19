# Stale page after revalidateTag during an in-flight render

Shows: a prerendered App Router page (route/ISR entry, `x-nextjs-cache`) keeps serving old data
after `revalidateTag(tag, { expire: 0 })` when the render that wrote it started BEFORE the call
and finished AFTER it. Default cache only: no custom `cacheHandler`, no Redis, `next start`.
Tested on 16.5.3 (latest) and 16.6.0-canary.26 (canary).

## App (src/)
- `app/page.js`: one page, one `fetch` of a data server with `cache: 'force-cache'`, `next.tags: ['data']`.
- `app/api/revalidate/route.js`: `revalidateTag('data', { expire: 0 })`.
- `next.config.mjs`: `cacheComponents` on when `CC=1`.
- `repro.mjs` starts the data/gate server itself. `/data` reads `data.json` (a version number) when the
  request arrives, then waits while the gate is closed. No sleeps used for sync.

## Run
    cd stable && npm install && cd ..      # next 16.5.3 (dist-tag latest)
    cd canary && npm install && cd ..      # next 16.6.0-canary.26 (dist-tag canary)
    node repro.mjs stable                  # race
    node repro.mjs stable --control        # 2nd revalidate after release
    node repro.mjs canary [--control] [--cc]   # --cc = cacheComponents on
    ./run-all.sh                           # 3 race + 1 control per variant, logs in logs/

## Sequence
1. Build with version 1; page cached (HIT v1).
2. data -> 2, revalidateTag #1. Next GET starts a render that blocks in the data fetch (it read v2).
3. While held: data -> 3, revalidateTag #2 (race). Control: send #2 after the release instead.
4. Release the gate. The held render finishes and writes the page entry. Then GET x3.

## Expected vs actual
- Expected: after #2 the page is expired, so a GET after release serves v3.
- Actual (race): v2 served 3 times, `x-nextjs-cache: HIT`. Control: v3.

## Cause
`FileSystemCache.set` (`packages/next/src/server/lib/incremental-cache/file-system-cache.ts`) stamps the
entry with `Math.floor(performance.timeOrigin + performance.now())`, the END of the render
(`ResponseCache.handleRevalidate` calls `incrementalCache.set` after `responseGenerator`).
`areTagsExpired` expires an entry only when the tag's expired timestamp is greater than the entry
timestamp, so an invalidation that landed during the render does not expire the entry.
`set(key, data, ctx)` gets only `{ tags }`, no render start time. `'use cache'` entries are stamped at
computation start and are not affected.

Note: under `next start` the page entry is written by the minified copy of `FileSystemCache` inside
`node_modules/next/dist/compiled/next-server/app-page.runtime.prod.js` (and sibling runtime bundles), not
by `dist/server/lib/incremental-cache/file-system-cache.js` (that file handles FETCH entries here).
The fetch data-cache entry of this app is also stamped at the end of the fetch, so a fix has to
stamp both entries with their start time (or let the tag expiry reject a write that started before it).

## Results
See `RESULTS.md`: 16.5.3 and 16.6.0-canary.26, 3/3 reproduced each (cacheComponents off), 1/1 each with
cacheComponents on, control serves v3 everywhere.

## Related
- https://github.com/vercel/next.js/issues/102637 (same cause, `updateTag`)
- https://github.com/vercel/next.js/issues/102542 (closed, same mechanism)
- https://github.com/vercel/next.js/pull/102661 and https://github.com/vercel/next.js/pull/102864 (open fixes)
