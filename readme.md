# Menu API — Paketa technical challenge

REST API that stores a corporate website menu with unlimited nesting. Each menu item is an independent MongoDB document, and `GET /api/v1/menu` returns the whole menu as a JSON tree.

Built on the challenge boilerplate in [`backend-desafio/`](./backend-desafio) (original instructions in [`backend-desafio/readme.md`](./backend-desafio/readme.md)) with Node.js 26, TypeScript 7, Express 5, Mongoose 9 and MongoDB 8.0. Architectural decisions are recorded in [ADR 0001](./docs/adr/0001-adr-master.md).

## Running

The only requirement is Docker with Docker Compose. Node.js and MongoDB run in containers.

```bash
docker compose up --build -d   # build and start the api and mongo services
docker compose logs -f         # follow the logs
docker compose down            # stop the containers and keep the data
docker compose down -v         # stop the containers and DELETE the MongoDB volume
```

The API listens on `http://localhost:8000`. It starts only after the MongoDB health check passes, and Compose marks it `healthy` once `GET /health` returns 200 (`docker compose ps`). MongoDB is not published on the host; open a shell with `docker compose exec mongo mongosh menu`.

`backend-desafio/` is bind-mounted into the container and `tsx watch` restarts the server when a source file changes.

## Environment variables

`docker-compose.yml` sets them for the `api` service. [`backend-desafio/.env.example`](./backend-desafio/.env.example) lists them for runs outside Compose.

| Variable | Compose value | Description |
|---|---|---|
| `MONGO_URL` | `mongodb://mongo:27017/menu` | MongoDB connection string. Required: the server exits at startup without it. |
| `PORT` | `8000` | HTTP port. Defaults to `8000`. |
| `HOST` | not set | Base URL shown in the startup log. Defaults to `http://localhost`. |
| `NODE_ENV` | `development` | Runtime environment. Error responses are the same in every environment. |

## Endpoints

### `POST /api/v1/menu`

Creates a menu item. `relatedId` is the parent id; omit it or send `null` to create a root item.

```bash
curl -X POST http://localhost:8000/api/v1/menu \
  -H 'Content-Type: application/json' \
  -d '{"name": "Televisores", "relatedId": "6b0cde136e013d517184c4e9"}'
```

`201 Created`

```json
{ "id": "6b0cde136e013d517184c4ea" }
```

- `name`: string, required, unique across the whole menu, 1 to 100 characters after trimming surrounding spaces. Comparison is case-sensitive.
- `relatedId`: optional 24-character hexadecimal id of an existing item.
- Other fields are ignored.

### `GET /api/v1/menu`

Returns the whole menu. Roots and siblings come in creation order, and leaf items have no `submenus` key.

```bash
curl http://localhost:8000/api/v1/menu
```

`200 OK`

```json
[
  {
    "id": "6b0cde136e013d517184c4e9",
    "name": "Eletrodomésticos",
    "submenus": [{ "id": "6b0cde136e013d517184c4ea", "name": "Televisores" }]
  }
]
```

### `DELETE /api/v1/menu/{id}`

Deletes an item that has no children.

```bash
curl -X DELETE http://localhost:8000/api/v1/menu/6b0cde136e013d517184c4ea
```

`200 OK`

```json
{ "id": "6b0cde136e013d517184c4ea" }
```

### `GET /health`

Reports whether the API can reach MongoDB. It sits outside `/api/v1` because it is for Docker and operators, not part of the menu contract.

```bash
curl http://localhost:8000/health
```

`200 OK` when the Mongoose connection is open and MongoDB answers a `ping`:

```json
{ "status": "ok", "mongo": "up" }
```

`503 Service Unavailable` otherwise:

```json
{ "status": "error", "mongo": "down" }
```

### Errors

Every error has the same JSON body:

```json
{ "error": { "code": "MENU_HAS_CHILDREN", "message": "Cannot delete a menu item that has children." } }
```

| Status | `code` | When |
|---:|---|---|
| 400 | `INVALID_REQUEST` | Invalid body or id, including a non-string `name`, a numeric `relatedId` and malformed JSON |
| 404 | `PARENT_NOT_FOUND` | `relatedId` points to an item that does not exist |
| 404 | `MENU_NOT_FOUND` | `DELETE` of an item that does not exist |
| 404 | `NOT_FOUND` | Unknown route |
| 409 | `MENU_NAME_ALREADY_EXISTS` | Another item already has this `name` |
| 409 | `MENU_HAS_CHILDREN` | `DELETE` of an item that still has children |
| 413 | `PAYLOAD_TOO_LARGE` | Request body larger than 10 kb |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | JSON body with a non-UTF charset (for example `charset=latin1`) or an unsupported `Content-Encoding` |
| 500 | `INTERNAL_ERROR` | Unexpected error. The details go to the log only |

### API clients

Postman and Insomnia collections with the three endpoints are in [`backend-desafio/.docs/`](./backend-desafio/.docs). Both point to `http://localhost:8000` and follow a demo flow: create a root item, create a child under it, read the tree, try to delete the root (409 while it has children), delete the child, then delete the root (200). In Postman, the create requests store the new ids in the `rootId` and `childId` collection variables; in Insomnia, paste them into the `Local` environment.

## Tests

With the stack running:

```bash
docker compose exec api npm test
```

The command type-checks with `tsc --noEmit` and then runs Vitest against the Compose MongoDB, in the `menu_test` database. Test files run one at a time and clean the collection with `deleteMany` between tests, so the unique index stays in place.

| Suite | Covers |
|---|---|
| `tests/unit` | Tree building: ordering, leaves, orphans, a 1,000-level chain |
| `tests/integration` | Every endpoint through HTTP, including validation and error cases, and `GET /health` with MongoDB connected and disconnected |
| `tests/contract` | The 12-item example from the challenge PDF, created via `POST` and compared with the expected tree |
| `tests/concurrency` | Parallel duplicate names; 300 rounds of deleting a parent while creating its child |

## Performance

The load test (ADR-018) runs entirely in Docker, against a separate `menu_bench` database and a separate API process, so the `menu` data and the dev `api` service are not touched. The `bench` Compose profile adds two services: `api-bench` (the same image, `npx tsx src/server.ts` without watch, `NODE_ENV=production`, port 8001) and `k6` (`grafana/k6:2.4.0`).

```bash
# seed menu_bench with a shape (wide | deep | multi-root | mixed) and a size
docker compose --profile bench run --rm api-bench npx tsx bench/seed.ts mixed 100000

# one k6 run: fresh api-bench process, docker stats sampled during the run, MongoDB explain at the end
MODE=get VUS=10 DURATION=30s EXPECTED_ITEMS=100000 backend-desafio/bench/run.sh mixed-100k
MODE=write VUS=10 DURATION=30s backend-desafio/bench/run.sh write-mixed-100k   # POST a child, then DELETE it

# every shape and size, alternating 1 and 10 VUs
SHAPES="mixed wide deep multi-root" SIZES="100 10000 100000 1000000" VUS_LIST="1 10" RUNS=1 \
  backend-desafio/bench/matrix.sh

# where the GET time goes (fetch, tree build, JSON.stringify, ETag), measured in-process
docker compose --profile bench run --rm api-bench npx tsx bench/split.ts 5

# clean up: drop the bench database and stop the bench API
docker compose exec mongo mongosh --quiet menu_bench --eval 'db.dropDatabase()'
docker compose --profile bench stop api-bench && docker compose --profile bench rm -f api-bench
```

Results from 2026-11-30 (WSL2 laptop, i9-13900HX; full tables, environment and caveats in [ADR §22.4](./docs/adr/0001-adr-master.md#224-resultados-executado-em-2026-11-30)). `GET /api/v1/menu`, mixed tree, 1 VU, median of 5 runs, 0 errors:

| Items | Body | p50 | req/s |
|---:|---:|---:|---:|
| 10,000 | 589 KB | 26 ms | 38 |
| 100,000 | 6.0 MB | 289 ms | 3.4 |
| 1,000,000 | 60.9 MB | 3.5 s | 0.29 |

With 10 VUs the throughput stays the same and latency grows about tenfold. The limit is the Node main thread (BSON decoding, tree building, serialization), not MongoDB.

The seed refuses any database whose name does not end in `_bench`. Results go to `backend-desafio/bench/results/<label>/` (ignored by git): `k6.txt`, `k6.json`, `stats.tsv`, `stats-summary.txt` and `explain.json`. The k6 `setup` downloads the tree once, checks that it is an array with the expected item count, and makes 5 warm-up requests. Each measured request must return 200 with the same `Content-Length` as the validated body.

## Project layout

```text
docker-compose.yml          api + mongo services, both with health checks
backend-desafio/
  Dockerfile                development image (node:26, npm ci)
  src/
    app.ts                  Express app: health route, JSON body limit, routes, 404 and error middleware
    server.ts               connects to MongoDB, waits for the indexes, starts listening
    routes/menu.ts          route -> validation -> controller
    validation/menu.ts      Yup schema (strict) and id format check
    controllers/menu.ts     HTTP in and out
    controllers/health.ts   GET /health: connection state and MongoDB ping
    services/menu.ts        create, delete and tree-building rules
    models/menu.ts          Mongoose schema and unique index on name
    middlewares/error.ts    maps errors to { error: { code, message } }
    errors/app-error.ts     business error with status and code
  tests/
  bench/                    load test: seed.ts, k6 script menu.js, run.sh, matrix.sh, split.ts
```

## Key decisions

The full reasoning, alternatives and evidence are in [ADR 0001](./docs/adr/0001-adr-master.md).

- **Adjacency list** (ADR-004). Each document stores `name`, `relatedId` (parent id or `null`) and an internal `childrenCount`.
- **ObjectId in the database, string in the API** (ADR-005). Ids are validated with `^[0-9a-fA-F]{24}$`. The PDF calls `relatedId` a Number, but its own examples use strings; a numeric `relatedId` is rejected with 400.
- **Globally unique names** (ADR-006), enforced by a unique index on `name`. The server waits for the index before it listens.
- **Restricted delete without transactions** (ADR-008, ADR-009). Creating a child increments the parent's `childrenCount` only if the parent exists, and a delete only matches items with `childrenCount: 0`. Both are single-document atomic operations on the parent, so a delete racing with a child creation cannot leave an orphan. The concurrency suite checks this.
- **One query per tree read** (ADR-010). `GET` loads every item in one sorted query and links children to parents through a `Map`, with no query per level.
- **Layered structure kept from the boilerplate** (ADR-013). The boilerplate's `user` example module was removed.
- **Health check and security scope** (ADR-015, ADR-016). `GET /health` checks the MongoDB connection with a `ping`. CORS and rate limiting are not configured: there is no browser client on another origin and the API is not exposed publicly. `npm audit` reports 0 vulnerabilities.
- **Dependencies updated** (ADR-019), with `package-lock.json` committed so `npm ci` is reproducible.

## Known limitations

- A numeric `relatedId` (for example `1`) is rejected, although the PDF declares it as a Number (ADR-005).
- If the process dies between the parent counter update and the child insert or delete, the parent's `childrenCount` stays higher than its real number of children. The parent then cannot be deleted, but no child is orphaned (ADR §31.1).
- `GET /api/v1/menu` loads the whole collection into memory. At 100,000 items it already returns 6 MB in 289 ms, at 3.4 req/s per instance; at 1,000,000 it takes 3.5 s and about 1.6 GiB per in-flight request (see Performance). Lazy loading by parent (ADR-011) and a version-based ETag (ADR §34.1) are the documented next steps.
