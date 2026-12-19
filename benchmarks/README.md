# Performance tests

[Project overview](../README.md) · [Development](../docs/development.md)

## Run the tests

1. Complete the [installation and build procedure](../docs/development.md).
2. Open a terminal in the project directory.
3. Run `npm run benchmark`.

The [test program](grid.mjs) starts a new Chromium process for each test. The standard input sizes are approximately 1, 10, 50, and 100 MiB. The program writes one JSON record for each test.

To repeat the 100 MiB test three times, run `npm run benchmark -- 100 100 100`.

### Optional settings

| Environment variable | Function |
|---|---|
| `CHROMIUM_PATH` | Specifies the path to the Chromium executable. |
| `VARIED=1` | Changes the customer name, order ID, and product code in each record. |
| `DROP=1` | Simulates a file drop instead of a paste. |

## Test data

Each order contains a customer, an item, and a payment. In the standard test, only the last order has a different customer name. The program checks that the search finds the correct array index.

The timer starts after Chromium prepares the input. Load time excludes browser startup and disk access. Each measurement of load time or search time ends one frame after the result appears.

| Output | Description |
|---|---|
| `mib` | Approximate input size in MiB |
| `rows` | Number of orders |
| `loadMs` | Time from the paste or drop to the first view of the orders array |
| `lastMs` | Time to find `Needle` in the last order |
| `commonMs` | Time to find `paid` in all orders |
| `repeatMs` | Time to find `Needle` again |
| `longest` | Duration of the longest main thread task that the Long Tasks API reports |
| `nodes` | Number of HTML elements after the last search |

## Results

The tests ran on Windows with Chromium in December 2026. All times are in milliseconds.

Each pair shows the time before and after the introduction of the web worker. The first value is from one test. For 100 MiB, the second value is the median of three tests. For each smaller input, the second value is from one test.

| Input | Orders | Load | Last order | All orders | Repeat search | Longest task |
|---|---:|---:|---:|---:|---:|---:|
| 1 MiB | 5,433 | 29 / 69 | 180 / 67 | 287 / 156 | 164 / 77 | 113 / 77 |
| 10 MiB | 54,330 | 78 / 132 | 519 / 137 | 621 / 232 | 429 / 81 | 144 / 97 |
| 50 MiB | 271,651 | 479 / 497 | 1,930 / 368 | 2,610 / 508 | 1,956 / 75 | 667 / 139 |
| 100 MiB | 543,303 | 880 / 800 | 3,492 / 532 | 4,851 / 598 | 3,986 / 68 | 1,339 / 76 |

For the three 100 MiB tests with the worker, load time was 712 to 1,103 ms. The search for the last order took 500 to 634 ms.

### Tests with different order data

Each test used 100 MiB of data with the optional setting `VARIED=1`.

| Input method | Load time (ms) | Time to find the last order (ms) |
|---|---:|---:|
| Paste | 1,847 | 549 |
| File drop | 1,216 | 466 |

The worker can increase the load time for small documents. The longest task measurement excludes worker time. These tests do not specify a maximum file size or a memory limit. They do not measure XML processing, changes to the source, document comparison, or export.
