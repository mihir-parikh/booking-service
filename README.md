# Booking Service

A minimal, real-time REST API for creating bookings, calculating pricing, and preventing worker scheduling conflicts.

**Stack:** Node.js · Express 5 · MongoDB · Mongoose · WebSockets (`ws`)

---

## Features

- **Bookings** — create, list, filter, and update status with a strict state machine
- **Pricing** — base price + labor cost, with peak-hour (+20%) and weekend (+15%) surcharges
- **Conflict prevention** — per-worker mutex ensures no double-bookings under concurrent load
- **Real-time** — WebSocket broadcast on every booking create/update
- **4 collections** — Worker, Client, Service, Booking

---

## Getting Started

**Prerequisites:** Node.js 20+, MongoDB 6+

```sh
git clone <repo>
cd booking-service
npm install
cp .env.example .env   # set MONGO_URI
npm start              # http://localhost:3000
```

### Environment

| Variable | Default | Description |
|----------|---------|-------------|
| `MONGO_URI` | — | MongoDB connection string |
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | `development` | Set to `production` to suppress stack traces |

---

## API

All endpoints are prefixed with `/api`. Request/response bodies are JSON.

### Workers

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/workers` | Create a worker |
| `GET` | `/api/workers` | List all workers |
| `GET` | `/api/workers/:id` | Get a worker |
| `GET` | `/api/workers/:id/availability?date=YYYY-MM-DD` | List free 30-min slots for a date |

**Create worker**
```json
POST /api/workers
{ "name": "Alice", "skills": ["plumbing"], "hourlyRate": 80 }
```

### Clients

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/clients` | Create a client |
| `GET` | `/api/clients` | List all clients |
| `GET` | `/api/clients/:id` | Get a client |
| `GET` | `/api/clients/:id/bookings` | Get booking history for a client |

**Create client**
```json
POST /api/clients
{ "name": "Bob", "email": "bob@example.com", "phone": "+1 555 0100" }
```

### Services

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/services` | Create a service |
| `GET` | `/api/services` | List all services |
| `GET` | `/api/services/:id` | Get a service |

**Create service**
```json
POST /api/services
{ "name": "Pipe Fix", "durationMinutes": 60, "basePrice": 50 }
```

### Bookings

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/bookings` | Create a booking |
| `GET` | `/api/bookings` | List bookings (filter: `workerId`, `clientId`, `date`, `status`) |
| `GET` | `/api/bookings/:id` | Get a booking |
| `PATCH` | `/api/bookings/:id/status` | Update status |

**Create booking**
```json
POST /api/bookings
{
  "workerId": "<id>",
  "serviceId": "<id>",
  "clientId": "<id>",
  "startTime": "2026-07-01T10:00:00Z"
}
```

`endTime` and `price` are always computed server-side.

**Response**
```json
{
  "_id": "...",
  "status": "pending",
  "startTime": "2026-07-01T10:00:00.000Z",
  "endTime": "2026-07-01T11:00:00.000Z",
  "price": 130,
  "priceBreakdown": {
    "basePrice": 50,
    "laborCost": 80,
    "surchargeRate": 0,
    "total": 130
  }
}
```

**Update status**
```json
PATCH /api/bookings/:id/status
{ "status": "confirmed" }   // or "cancelled"
```

Valid transitions: `pending → confirmed`, `pending/confirmed → cancelled`.

**Conflict response (409)**
```json
{ "error": "Worker has a conflicting booking", "conflictsWith": ["<bookingId>"] }
```

### Real-time (WebSocket)

Connect to `ws://localhost:3000` to receive live booking events.

```js
const ws = new WebSocket('ws://localhost:3000');
ws.onmessage = ({ data }) => console.log(JSON.parse(data));
// { type: 'booking:created', data: { ... } }
// { type: 'booking:updated', data: { ... } }
```

---

## Pricing

```
price = (basePrice + laborCost) × (1 + surchargeRate)

laborCost     = worker.hourlyRate × (durationMinutes / 60)
surchargeRate = +0.20  peak hours (09:00–12:00 or 17:00–19:00 UTC)
              + +0.15  weekend (Saturday or Sunday UTC)
```

Surcharges are additive: a weekend peak booking carries +35%.

---

## Error Responses

| Status | Meaning |
|--------|---------|
| `400` | Invalid state transition |
| `404` | Resource not found |
| `409` | Conflict (duplicate email, overlapping booking) |
| `422` | Validation failed — `{ errors: [...] }` |
| `429` | Rate limit exceeded (100 req/min per IP) |

---

## Tests

```sh
npm test
```

No local MongoDB needed — integration tests use an in-memory server.

```
✓ tests/pricing.test.js    (11 tests)
✓ tests/conflicts.test.js  (10 tests)
✓ tests/bookings.test.js   (17 tests)
```

---

## Project Structure

```
src/
├── app.js              # Express app (middleware + routes)
├── server.js           # HTTP server entry point
├── db/index.js         # Mongoose connection
├── models/             # Worker, Client, Service, Booking schemas
├── routes/             # workers, clients, services, bookings
├── middleware/         # Input validation, error handler
└── services/
    ├── pricing.js      # Pure pricing function
    ├── conflicts.js    # Overlap detection query
    ├── workerLock.js   # Per-worker mutex (race condition prevention)
    └── ws.js           # WebSocket broadcast
```

See [`PLAN.md`](./PLAN.md) for architecture diagrams and design decisions, and [`assumptions.md`](./assumptions.md) for documented assumptions.
