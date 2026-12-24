# Load testing

`pnpm test:load` starts the API on a database of its own, lets [k6](https://k6.io) use it like many people at once,
and prints how fast it answered. It needs `pnpm infra:up` and Linux; k6 runs in Docker. It takes about eight minutes.

```bash
pnpm test:load                         # every scenario with the expected load
pnpm test:load pos --times 4           # one of them with four times as much
pnpm test:load products --seconds 20   # shorter; 60 seconds is normal
```

- `apps/api/test/load/scenarios.js` holds the load and the limits, `seed.ts` the data, `run.mjs` starts everything.
- **Every run deletes the database `zylvexa_load`** and Redis db 13. Development data is never touched. The log of
  the API stays in `apps/api/test-results/load`.
- The large shop has 10,000 products (20,000 variants). 20 other businesses with 1,000 products each fill the tables.
- It fails when 95% of the answers take longer than the limit, when requests fail, or when the database disagrees:
  every confirmed sale and order must be saved once, all stock must match its ledger, and no number may be missing.
- It does not run in CI, because the speed of those computers changes from run to run.

## Expected load

An assumption for the first customers, for all businesses together. Change it in `scenarios.js` when real numbers
are known.

| Scenario   | Load                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------- |
| `login`    | 5 sign-ins per second, as at the start of a shift                                         |
| `products` | 50 pages per second: lists, searches and product pages, in the store and the admin        |
| `checkout` | 5 orders per second, each with 1 to 3 products                                            |
| `pos`      | 50 tills, each selling 3 products every 10 seconds                                        |
| `all`      | all four at the same time                                                                 |
| `race`     | 50 tills and 50 online customers want 500 pieces of a product of which there are only 300 |

## Results

24 December 2026, on a desktop computer (Intel i3-8100, 4 cores) that ran the API as one process, PostgreSQL,
Redis, k6 and a developer's other programs. The API, PostgreSQL and Redis had their default settings.

| Request                        | 95% within, alone | 95% within, `all` | Limit              |
| ------------------------------ | ----------------- | ----------------- | ------------------ |
| Sign-in                        | 38 ms             | 69 ms             | 500 ms             |
| Store: list / product / search | 37 / 9 / 25 ms    | 49 / 25 / 48 ms   | 300 / 300 / 500 ms |
| Admin: product list / search   | 25 / 84 ms        | 51 / 114 ms       | 500 ms             |
| Add to cart / checkout         | 15 / 36 ms        | 43 / 77 ms        | 500 / 1000 ms      |
| Till: scan / sale              | 13 / 48 ms        | 47 / 139 ms       | 300 / 500 ms       |

No request failed. In `race` exactly 300 pieces were sold, 200 at the tills and 100 online, and the other 200
buyers were told that it is sold out.

With more load, one scenario at a time still kept its limits at 50 sign-ins, 200 pages, 20 orders or 40 sales per
second. All four together did not with twice the expected load: the four cores were busy, so everybody waited about
a second. Nothing got lost then either.

## What limits it

- **Processor time.** The API and PostgreSQL need about as much as each other. A server of its own for each is the
  first step, then more API processes, which share nothing but PostgreSQL and Redis. A larger connection pool
  (`connection_limit` 20 and 30 instead of 9) did not help and made the slowest requests slower.
- **Searching reads the whole catalog of that shop**: about 70 ms with 10,000 products. Trigram indexes did not
  help, because PostgreSQL stops using them for prepared statements after five runs.
- **The first two seconds after a start** are slow, up to half a second per request. The test warms up first.
- **Rate limits, which the test turns off.** They count per address and route, and all tills of a shop usually share
  one address. Together they get 120 scans per minute and 10 sign-ins per minute, then the API answers 429. That is
  enough for about 6 tills at the load above.

Not tested: the web apps, Nginx, the worker and reports.
