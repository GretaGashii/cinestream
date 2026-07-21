# CineStream

Movie streaming platform interacting with two NoSQL databases.
- **Document DB — MongoDB v8:** catalog, users, reviews. CRUD, aggregations, indexes.
- **Key-Value DB — Redis:** sessions, trending cache, recommendation cache, watch progress.

Built for the "Large-Scale and Multi-Structured Databases" course (UNIPI).

---

## 1. Quick start (single MongoDB node)

Use this to develop and test everything. Needs Docker + Node 18+.

```bash
docker compose up -d              # MongoDB v8 + Redis
cp .env.example .env
npm install
npm run seed                      # 200 movies / 100 users / 800 reviews
npm start
```

- API:        http://localhost:3000
- **API docs:** http://localhost:3000/api-docs   (Swagger UI — click "Try it out")

If you already have Redis running on your PC, start only MongoDB:
`docker compose up -d mongo`

---

## 2. Replica set (3 nodes) — required by the spec

The spec requires at least three replica sets for the Document DB, managed for
eventual consistency. This is a separate compose file.

```bash
# stop the single node first if it is running
docker compose down

# start the 3-node replica set + Redis
docker compose -f docker-compose.replica.yml up -d

# initialise the replica set (run once)
bash scripts/init-replica.sh
```

The script elects a PRIMARY and prints the status of all three nodes. It then
tells you to set this in `.env`:

```
MONGO_URI=mongodb://localhost:27017,localhost:27018,localhost:27019/cinestream?replicaSet=rs0
```

Then `npm run seed && npm start` as usual.

**How eventual consistency is managed** (in `config/db.js`): when the URI names
a replica set, the app connects with `writeConcern: { w: 'majority' }` and
`readPreference: 'primaryPreferred'`. A write is acknowledged only once a
majority of the three nodes have it, so a newly elected primary never loses a
write; secondaries catch up asynchronously.

---

## 3. Tests

Offline (no database needed — they prove the query logic):
```bash
npm run test:pipelines    # the 3 MongoDB aggregations
npm run test:recs         # genre recommendation logic
npm run test:redis        # Redis cache / session / progress logic
```

End-to-end (needs the app running in another terminal):
```bash
npm start                 # terminal 1
npm run test:crud         # terminal 2 — exercises all CRUD + Redis features
```

Index validation (needs MongoDB + seeded data):
```bash
npm run validate:indexes  # measures docsExamined and time, with vs without each index
```

---

## 4. What the project covers (against the requirements)

| Requirement | Where |
|---|---|
| Two NoSQL architectures, Document DB mandatory | MongoDB + Redis |
| CRUD for every architecture | `routes/movies.js`, `users.js`, `reviews.js` (Mongo) + `users_redis.js` (Redis) |
| ≥3 aggregation pipelines (Document DB) | `routes/analytics.js`: trending, genre-evolution, top-actors (+ stats) |
| Key-Value DB stores ≥2 entities + a one-to-many | session, trending, recs, and `progress:{userId}:{movieId}` (one user → many movies) |
| Indexes for Document DB, validated experimentally | `scripts/validate_indexes.js` |
| Analytics & statistics | `GET /analytics/stats` + the three pipelines |
| Replica set (≥3) + eventual consistency | `docker-compose.replica.yml`, `scripts/init-replica.sh`, `config/db.js` |
| RESTful API + documentation | Express routes + Swagger at `/api-docs` |
| Real dataset, large volume, variety/velocity | MovieLens 32M + TMDB (subset seeded locally) |

Still to do on the UNIPI **Virtual Lab** (needs their access): deploy the same
replica set there. The local replica set is identical in configuration.

---

## 5. Data model

### MongoDB
- **Movie** — embeds `cast[]` (actorId, name, character) and `director`
  (directorId, name). Derived: `avgRating`, `reviewCount`.
  *Embedded because the movie page is read-heavy and the cast rarely changes,
  so there is no join. One director directs many movies: the same directorId
  appears in many Movie documents.*
- **User** — `preferences` (favourite genres) drive recommendations;
  `watchHistory` embedded and capped at 20 via `$slice`.
- **Review** — separate collection (written constantly, would grow unbounded);
  denormalizes `movieTitle` + `userName` so the feed needs no join.

### Redis
| Key | TTL | Purpose |
|---|---|---|
| `session:{userId}` | 24h | avoid hitting MongoDB every request |
| `trending:movies` | 1h | cache the heavy trending aggregation |
| `recs:{userId}` | 30m | cache genre recommendations; cleared when the user watches something |
| `progress:{userId}:{movieId}` | none | resume playback weeks later; one user → many movies |

Everything in Redis can be rebuilt from MongoDB — losing Redis is a speed
problem, never a correctness one.

---

## 6. Main endpoints

Full interactive list at `/api-docs`. Highlights:

```
# Movies (CRUD)
POST   /movies                 GET /movies?search=&genre=&page=&limit=
GET    /movies/:id             PUT /movies/:id      DELETE /movies/:id

# Users (CRUD) + Redis
POST   /users                  GET /users/:id       PUT /users/:id   DELETE /users/:id
POST   /users/:id/watch        (add to bounded watch history)
POST   /users/login            GET /users/:id/session    POST /users/:id/logout
POST   /users/:id/progress/:movieId    GET /users/:id/progress

# Reviews (CRUD)
POST   /reviews                GET /reviews?movieId=&userId=
PUT    /reviews/:id            DELETE /reviews/:id       POST /reviews/:id/helpful

# Recommendations (Redis-cached)
GET    /recommendations/:userId

# Analytics
GET    /analytics/trending     /genre-evolution   /top-actors   /stats
```
