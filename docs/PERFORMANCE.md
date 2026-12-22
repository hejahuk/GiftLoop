# Performance measurements

Windows, Node 24.15.0, one process. Run npm run benchmark. These are engine timings, excluding browser rendering, SQL and network. The generator uses one owner per listing, 64 category keys, three wants each, one viewer, lengths 3–6, five warmups and twenty measurements. Times in milliseconds use sorted observations 10 and 19. The results are deliberately capped and do not measure exhaustive enumeration.

| Listings | Results | Edge visits | Capped | Median | p95 |
| ---: | ---: | ---: | --- | ---: | ---: |
|100|120|1539|yes|0.89|1.32|
|1000|120|1000|yes|1.73|2.36|
|5000|120|1046|yes|3.25|3.91|
|10000|120|1121|yes|4.61|5.43|

The original forward-only traversal visited 60,000 edges at 10,000 listings and returned zero routes. Indexing eligible closing edges fixed this case. Dense graphs can still exceed the budget. Candidate ordering is deterministic, with a preference for older listings. This is a bounded heuristic. The standalone allocation function optimizes participant count first, then rank, city and wait time within its candidate and search budgets.
