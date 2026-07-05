# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```sh
npm start                              # run server (src/server.js), needs MONGO_URI
npm run dev                            # run server with --watch (auto-restart)
npm test                               # run full test suite (vitest run)
npm run test:watch                     # vitest watch mode
npx vitest run tests/pricing.test.js   # run a single test file
npx vitest run -t "test name"          # run tests matching a name
```

Tests need no local MongoDB — `tests/bookings.test.js` spins up `mongodb-memory-server` in `beforeAll`. `tests/pricing.test.js` and `tests/conflicts.test.js` are pure unit tests with no DB.

There is no `.env.example` in the repo despite being referenced in the docs; running the server for real requires a `.env` with `MONGO_URI` (and optionally `PORT`, `NODE_ENV`).

## Architecture

Express 5 + Mongoose REST API with a `ws` WebSocket layer, for booking workers to do jobs for clients. Four collections: `Worker`, `Client`, `Service`, `Booking`.

**Request flow:** `src/server.js` connects to Mongo, wraps `src/app.js` in an `http.Server`, and attaches the WebSocket server to that same server/port. `src/app.js` wires helmet/cors/rate-limiting/json-body-parsing, then mounts one router per collection under `/api/*`, then the central `errorHandler`.

**Routes are not thin controllers** — the booking-creation logic (`src/routes/bookings.js` `POST /`) contains the core business logic inline: resolve related docs, compute `endTime`, acquire the per-worker lock, check conflicts, price, and write, all in the handler. Read this file to understand the domain, don't expect a service layer to hide it.

**Errors:** routes throw/`next()` an `AppError(status, message, conflictsWith?)` (`src/middleware/errors.js`). The error handler also special-cases Mongoose `CastError` → 404 and `ValidationError` → 422. Route handlers generally don't have their own try/catch — invalid ObjectIds are swallowed with `.catch(() => null)` at the query site and turned into a 404 by checking for `null`, rather than relying on the CastError path.

**Validation:** `express-validator` rule arrays defined per-route, run through `validate(rules)` (`src/middleware/validate.js`), which short-circuits with 422 before the handler runs.

**Conflict prevention (the trickiest part of this codebase):** a new booking must not overlap an existing `pending`/`confirmed` booking for the same worker (`src/services/conflicts.js` — half-open interval test, adjacent bookings are not conflicts, `cancelled` bookings don't block). Overlap-checking + insert is made atomic *at the Node.js process level* via a per-worker mutex (`src/services/workerLock.js`, backed by `async-mutex`) rather than a Mongo transaction — the lock is acquired before the conflict query and released in a `finally` after the insert. This only serializes correctly within a single Node process; scaling to multiple instances would need a distributed lock instead. Ignore `assumptions.md`'s claim that a Mongo replica set/transactions are required — that doesn't match the current implementation, which is plain mutex-based and needs only a standalone MongoDB.

**Pricing:** pure function `calculatePrice(service, worker, startTime)` in `src/services/pricing.js`. Surcharges are additive, not multiplicative: peak hours (09:00–12:00 or 17:00–19:00 UTC) is +20%, weekend (UTC Sat/Sun) is +15%, so a weekend-peak booking is +35%, not `1.20 × 1.15`. All time-of-day logic uses UTC getters (`getUTCHours`/`getUTCDay`) — never local time. Totals are rounded via `toFixed(2)`.

**Status state machine:** `pending → confirmed`, and `pending|confirmed → cancelled` only (`VALID_TRANSITIONS` in `src/routes/bookings.js`). No reverse transitions; enforced server-side, not in the Mongoose schema.

**Real-time:** `src/services/ws.js` exports `init(httpServer)` and `broadcast(type, data)`. Booking create/status-update broadcast to all connected clients via `wss.clients` — there's no per-client filtering or room concept.

**Design docs:** `PLAN.md` has the original architecture plan and diagrams; `assumptions.md` lists explicit assumptions (UTC times, no auth, additive surcharges, 30-min availability granularity, ObjectId as the only ID). Treat both as historical design intent, not necessarily current fact — verify against the actual source (as with the replica-set point above) before relying on them.
