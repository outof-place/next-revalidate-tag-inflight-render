# RESULTS

Read 2026-12-19. `npm view next dist-tags`: latest 16.5.3, canary 16.6.0-canary.26. Node v26.13.0, npm 11.20.0, react 19.2.0, macOS arm64, `next start` (self-hosted, default file-system cache).

Summary: REPRODUCED 3/3 on stable and 3/3 on canary (cacheComponents off), plus 1/1 each with cacheComponents on. Control (2nd revalidate after release) serves v3 on every variant.

| run | next | cacheComponents | mode | served versions | verdict |
|---|---|---|---|---|---|
| canary-cc-control | 16.6.0-canary.26 | true | control | 3,3,3 | CONTROL PASSES (version 3 served) |
| canary-cc-race-1 | 16.6.0-canary.26 | true | race | 2,2,2 | REPRODUCED |
| canary-control | 16.6.0-canary.26 | false | control | 3,3,3 | CONTROL PASSES (version 3 served) |
| canary-race-1 | 16.6.0-canary.26 | false | race | 2,2,2 | REPRODUCED |
| canary-race-2 | 16.6.0-canary.26 | false | race | 2,2,2 | REPRODUCED |
| canary-race-3 | 16.6.0-canary.26 | false | race | 2,2,2 | REPRODUCED |
| stable-cc-control | 16.5.3 | true | control | 3,3,3 | CONTROL PASSES (version 3 served) |
| stable-cc-race-1 | 16.5.3 | true | race | 2,2,2 | REPRODUCED |
| stable-control | 16.5.3 | false | control | 3,3,3 | CONTROL PASSES (version 3 served) |
| stable-race-1 | 16.5.3 | false | race | 2,2,2 | REPRODUCED |
| stable-race-2 | 16.5.3 | false | race | 2,2,2 | REPRODUCED |
| stable-race-3 | 16.5.3 | false | race | 2,2,2 | REPRODUCED |

## Header detail (stable race run 1)
```
next 16.5.3  variant=stable  cacheComponents=false  mode=RACE (2nd revalidate while render held)
initial GET          : v1 (x-nextjs-cache: HIT) (prerendered at version 1)
render started, data source saw version 2
revalidateTag #2 sent while the render is held
held GET finished    : v2 (x-nextjs-cache: MISS)
GET after release #1 : v2 (x-nextjs-cache: HIT)
GET after release #2 : v2 (x-nextjs-cache: HIT)
GET after release #3 : v2 (x-nextjs-cache: HIT)
served versions      : 2,2,2
```

## Header detail (canary race run 1)
```
next 16.6.0-canary.26  variant=canary  cacheComponents=false  mode=RACE (2nd revalidate while render held)
initial GET          : v1 (x-nextjs-cache: HIT) (prerendered at version 1)
render started, data source saw version 2
revalidateTag #2 sent while the render is held
held GET finished    : v2 (x-nextjs-cache: MISS)
GET after release #1 : v2 (x-nextjs-cache: HIT)
GET after release #2 : v2 (x-nextjs-cache: HIT)
GET after release #3 : v2 (x-nextjs-cache: HIT)
served versions      : 2,2,2
```

## Header detail (stable control)
```
next 16.5.3  variant=stable  cacheComponents=false  mode=CONTROL (2nd revalidate after release)
initial GET          : v1 (x-nextjs-cache: HIT) (prerendered at version 1)
render started, data source saw version 2
held GET finished    : v2 (x-nextjs-cache: MISS)
revalidateTag #2 sent after the gate was released
GET after release #1 : v3 (x-nextjs-cache: MISS)
GET after release #2 : v3 (x-nextjs-cache: HIT)
GET after release #3 : v3 (x-nextjs-cache: HIT)
served versions      : 3,3,3
VERDICT: CONTROL PASSES (version 3 served)
```

## Attempts
1. Minimal app (tagged fetch, force-cache, cacheComponents off): reproduces. No further iteration needed.
2. Same with cacheComponents on (CC=1): also reproduces (1 race run per version). Not iterated further.
Not tried: dynamic params, revalidate export, cacheTag in 'use cache' (those entries are stamped at start per the brief).
Caveat: the page's fetch data-cache entry is also written at the end of the fetch, so it is likely stale too; the page HIT shows the route entry itself is served stale without a re-render.
Mistake fixed on the way: first draft ran next build via spawnSync, which blocked the in-process data server and hung the build.

## npx next info (stable)
```

Operating System:
  Platform: darwin
  Arch: arm64
  Version: Darwin Kernel Version 27.3.0: Mon Nov  9 23:52:39 PST 2026; root:xnu-13432.60.70.0.3~25/RELEASE_ARM64_T6041
  Available memory (MB): 49152
  Available CPU cores: 16
Binaries:
  Node: 26.13.0
  npm: 11.20.0
  Yarn: N/A
  pnpm: 12.3.1
Relevant Packages:
  next: 16.5.3 // Latest available version is detected (16.5.3).
  eslint-config-next: N/A
  react: 19.2.0
  react-dom: 19.2.0
  typescript: N/A
Next.js Config:
  output: N/A
```
## npx next info (canary)
```

Operating System:
  Platform: darwin
  Arch: arm64
  Version: Darwin Kernel Version 27.3.0: Mon Nov  9 23:52:39 PST 2026; root:xnu-13432.60.70.0.3~25/RELEASE_ARM64_T6041
  Available memory (MB): 49152
  Available CPU cores: 16
Binaries:
  Node: 26.13.0
  npm: 11.20.0
  Yarn: N/A
  pnpm: 12.3.1
Relevant Packages:
  next: 16.6.0-canary.26 // Latest available version is detected (16.6.0-canary.26).
  eslint-config-next: N/A
  react: 19.2.0
  react-dom: 19.2.0
  typescript: N/A
Next.js Config:
  output: N/A
```
