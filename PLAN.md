# Booking Service — Design Plan

## Context

A minimal, real-time backend service that handles:
- Creating bookings for clients with workers
- Calculating accurate pricing (base price + worker labor, with time-of-day surcharges)
- Preventing double-booking of workers via atomic conflict detection

Stack: Node.js + Express 5, MongoDB + Mongoose, WebSockets (`ws`) for real-time events.

---

## Architecture

```
booking-service/
├── src/
│   ├── app.js               # Express app wiring (middleware, routes)
│   ├── server.js            # HTTP server entry point
│   ├── db/
│   │   └── index.js         # Mongoose connection setup
│   ├── models/
│   │   ├── Worker.js        # Mongoose schema + model
│   │   ├── Client.js        # Mongoose schema + model
│   │   ├── Service.js       # Mongoose schema + model
│   │   └── Booking.js       # Mongoose schema + model + indexes
│   ├── routes/
│   │   ├── workers.js
│   │   ├── clients.js
│   │   ├── services.js
│   │   └── bookings.js
│   ├── middleware/
│   │   ├── validate.js      # express-validator schemas + runner
│   │   └── errors.js        # Central 4-arg error handler
│   └── services/
│       ├── pricing.js       # Pure pricing function
│       ├── conflicts.js     # Overlap detection query
│       ├── workerLock.js    # Per-worker async-mutex map
│       └── ws.js            # WebSocket server + broadcast helper
├── tests/
│   ├── pricing.test.js      # Unit tests for pricing formula
│   ├── conflicts.test.js    # Unit tests for conflict logic
│   └── bookings.test.js     # Integration tests (supertest + real MongoDB)
├── .env.example
├── assumptions.md
└── package.json
```

---

## Data Models (Mongoose Schemas)

### Worker
```js
{
  name:        { type: String, required: true, trim: true },
  skills:      [{ type: String, trim: true }],
  hourlyRate:  { type: Number, required: true, min: 0 },
  createdAt:   { type: Date, default: Date.now }
}
```

### Client
```js
{
  name:      { type: String, required: true, trim: true },
  email:     { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone:     { type: String, trim: true },
  createdAt: { type: Date, default: Date.now }
}

// Index
{ email: 1 }  // unique — enforced by schema
```

### Service
```js
{
  name:            { type: String, required: true, trim: true },
  description:     { type: String, trim: true },
  durationMinutes: { type: Number, required: true, min: 1 },
  basePrice:       { type: Number, required: true, min: 0 }
}
```

### Booking
```js
{
  workerId:       { type: ObjectId, ref: 'Worker', required: true },
  serviceId:      { type: ObjectId, ref: 'Service', required: true },
  clientId:       { type: ObjectId, ref: 'Client', required: true },
  startTime:      { type: Date, required: true },
  endTime:        { type: Date, required: true },        // computed server-side
  status:         { type: String, enum: ['pending','confirmed','cancelled'], default: 'pending' },
  price:          { type: Number, required: true },
  priceBreakdown: {
    basePrice:    Number,
    laborCost:    Number,
    surchargeRate: Number,
    total:        Number
  },
  createdAt:      { type: Date, default: Date.now }
}

// Indexes
{ workerId: 1, startTime: 1 }   // conflict queries
{ workerId: 1, status: 1 }      // availability queries
{ clientId: 1 }                 // booking history per client
```

MongoDB `_id` (ObjectId) is used as the document ID. No separate uuid field.

---

## Pricing Formula

```
laborCost     = worker.hourlyRate × (service.durationMinutes / 60)
surchargeRate = +0.20  if peak hours (09:00–12:00 or 17:00–19:00 UTC)
              + +0.15  if weekend (Saturday or Sunday)
              (additive, not multiplicative)

price = (basePrice + laborCost) × (1 + surchargeRate)
```

Implemented as a **pure function** in `src/services/pricing.js`:
```js
calculatePrice(service, worker, startTime) → { basePrice, laborCost, surchargeRate, total }
```

---

## Conflict Detection

A new booking conflicts with an existing one when:

```
existing.startTime < newBooking.endTime
  AND
existing.endTime   > newBooking.startTime
```

Expressed as a MongoDB query in `src/services/conflicts.js`:
```js
Booking.findOne({
  workerId,
  status: { $in: ['pending', 'confirmed'] },
  startTime: { $lt: endTime },
  endTime:   { $gt: startTime }
})
```

Rules:
- Only `pending` and `confirmed` bookings block the slot — `cancelled` do not.
- `endTime` is always server-computed: `startTime + service.durationMinutes`.
- Adjacent bookings (one ends exactly when next starts) are **not** conflicts.

---

## Atomic Conflict Check — Race Condition Prevention

Concurrent requests for the same worker slot could both pass a naive conflict check if their DB reads interleave before either write commits. MongoDB transactions alone don't prevent this for concurrent inserts (no document-level write conflict exists between two new documents).

Solution: **per-worker `async-mutex`** in `src/services/workerLock.js`. A `Map<workerId, Mutex>` serializes all requests for the same worker at the Node.js level. The conflict check and insert are atomic from the application's perspective.

```js
const release = await getWorkerLock(workerId).acquire();
try {
  const conflict = await findConflict(workerId, start, end);
  if (conflict) throw new AppError(409, ...);
  booking = await Booking.create({ ... });
} finally {
  release(); // always release even on error
}
```

```
[Request A] ─┐
             ├── acquire workerMutex(workerId)
[Request B] ─┘   (B blocks until A releases)

A: findConflict → none → insert booking → release
B: findConflict → sees A's booking → 409 → release
```

Note: this works for a single Node.js process. For multi-instance deployments, replace with a distributed lock (e.g. Redis RedLock).

---

## Booking Creation Flow

```
POST /api/bookings
        │
        ▼
  [Validate input]          ← express-validator
  invalid → 422
        │
        ▼
  [Resolve Worker, Service & Client by ID]
  not found → 404
        │
        ▼
  [Compute endTime = startTime + durationMinutes]
        │
        ▼
  [Acquire per-worker mutex lock]
        │
        ▼
  [Query: any overlapping booking for worker?]
  conflict found → 409 { conflictsWith: ["_id"] }
        │
        ▼
  [calculatePrice(service, worker, startTime)]
        │
        ▼
  [Booking.create({ ... })]
        │
        ▼
  [Release mutex]
        │
        ▼
  [broadcast WS: booking:created]
        │
        ▼
  201 { booking }
```

---

## API Endpoints

### Workers
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/workers | Create worker |
| GET | /api/workers | List all workers |
| GET | /api/workers/:id | Get worker |
| GET | /api/workers/:id/availability?date=YYYY-MM-DD | List free 30-min slots for date |

### Clients
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/clients | Create client |
| GET | /api/clients | List all clients |
| GET | /api/clients/:id | Get client |
| GET | /api/clients/:id/bookings | Get all bookings for a client |

### Services
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/services | Create service |
| GET | /api/services | List all services |
| GET | /api/services/:id | Get service |

### Bookings
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/bookings | Create booking (conflict check + pricing) |
| GET | /api/bookings | List bookings (filter: workerId, date, status) |
| GET | /api/bookings/:id | Get booking |
| PATCH | /api/bookings/:id/status | Update status (`confirmed` / `cancelled`) |

### Real-time
| Transport | Path | Description |
|-----------|------|-------------|
| WebSocket | `ws://host/` | Connect to receive booking events (same port as HTTP) |

---

## WebSocket Real-time Design

The `ws` `WebSocketServer` is attached to the same `http.Server` instance as Express — no extra port needed.

```
Client                              Server (same port)
  │── WS upgrade: ws://host/ ─────► │
  │◄── { type: 'connected' } ─────  │  on open
  │                                 │
  │◄── { type: 'booking:created',   │  on POST /api/bookings success
  │       data: { booking } }        │
  │◄── { type: 'booking:updated',   │  on PATCH /api/bookings/:id/status
  │       data: { booking } }        │
  │── (disconnect) ───────────────► │  ws is removed from wss.clients automatically
```

`src/services/ws.js` exports:
- `init(httpServer)` — attaches `WebSocketServer` to the HTTP server
- `broadcast(type, data)` — iterates `wss.clients`, sends JSON to all `OPEN` connections

```js
function broadcast(type, data) {
  const msg = JSON.stringify({ type, data });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  });
}
```

No custom client registry needed — `wss.clients` is maintained automatically by `ws`.

---

## Security

| Concern | Approach |
|---------|----------|
| Input validation | `express-validator` — all fields, all routes |
| HTTP headers | `helmet` |
| CORS | `cors` — explicit origin allowlist |
| Rate limiting | `express-rate-limit` — 100 req/min per IP |
| MongoDB injection | Mongoose schema typing prevents operator injection |
| Error leakage | Central error handler omits stack traces in production |
| Status transitions | Server enforces valid state machine (pending→confirmed, pending/confirmed→cancelled) |
| Config | `MONGO_URI` via `.env` — never hardcoded |

---

## Dependencies

**Runtime**
```
express            ^5.1.0
express-validator  ^7.x
mongoose           ^8.x
ws                 ^8.x
async-mutex        ^0.5.x
dotenv             ^16.x
helmet             ^8.x
cors               ^2.x
express-rate-limit ^7.x
```

**Dev**
```
vitest                ^2.x
supertest             ^7.x
mongodb-memory-server ^10.x
```

No `uuid` needed — MongoDB ObjectId serves as the document identifier.

---

## Test Plan

### Unit — `tests/pricing.test.js`
- Weekday off-peak → no surcharge
- Weekday peak (morning) → +20%
- Weekday peak (evening) → +20%
- Weekend off-peak → +15%
- Weekend peak → +35%
- Zero hourly rate → price equals basePrice

### Unit — `tests/conflicts.test.js`
Tests the pure overlap logic (no DB):
- No existing bookings → no conflict
- New booking entirely before existing → no conflict
- New booking entirely after existing → no conflict
- Adjacent (new end == existing start) → no conflict
- New booking starts inside existing → conflict
- New booking ends inside existing → conflict
- New booking fully contains existing → conflict
- Cancelled bookings excluded from check

### Integration — `tests/bookings.test.js`
Uses supertest against a real MongoDB (test DB, wiped between tests):
- Create worker + service + booking → 201 with priceBreakdown
- Duplicate booking same worker/slot → 409 with `conflictsWith`
- Missing required fields → 422 with field-level errors
- Invalid workerId → 404
- Patch status confirm → 200
- Patch status cancel → 200, slot becomes available again
- Concurrent requests same slot → exactly one 201, one 409

---

## Environment

`.env.example`:
```
MONGO_URI=mongodb://localhost:27017/booking-service
PORT=3000
NODE_ENV=development
```

Integration tests use `mongodb-memory-server` — no local MongoDB needed for `npm test`.

---

## Assumptions

See `assumptions.md` in the project root. Key ones:

1. **Standard MongoDB** — no replica set required. Per-worker `async-mutex` handles conflict serialization at the app level. For multi-instance deployments a distributed lock (Redis RedLock) would be needed instead.
2. **No authentication** — out of scope. Rate limiting covers basic abuse.
3. **Time zone** — all times stored and compared as UTC. Clients send UTC ISO8601.
4. **Surcharges are additive** — peak + weekend = +35%, not 1.20 × 1.15.
5. **endTime is server-computed** — `startTime + service.durationMinutes`. Clients never supply it.
6. **Availability slots** — 30-minute granularity for the `/availability` endpoint.
7. **Status machine** — `pending → confirmed`, `pending/confirmed → cancelled` only. No reverse.
8. **IDs** — MongoDB ObjectId is used as document identifier. No separate uuid field.

---

## Build Order

1. `package.json`, project scaffold, `.env.example`
2. `assumptions.md`
3. Unit tests first (`pricing.test.js`, `conflicts.test.js`)
4. `src/db/index.js` — Mongoose connection
5. `src/models/` — Worker, Client, Service, Booking schemas + indexes
6. `src/services/pricing.js` + `src/services/conflicts.js`
7. `src/middleware/` — validate + errors
8. `src/services/ws.js` + `src/services/workerLock.js`
9. `src/routes/` — workers, clients, services, bookings
10. `src/app.js` + `src/server.js`
11. Integration tests (`bookings.test.js`)
