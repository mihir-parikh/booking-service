# Assumptions

1. **MongoDB replica set required** — transactions need `rs0`. Run `mongod --replSet rs0` locally; first-time: `mongosh --eval "rs.initiate()"`. Integration tests use `mongodb-memory-server` (auto replica set), no setup needed.

2. **No authentication** — out of scope. Rate limiting (100 req/min per IP) covers basic abuse.

3. **Time zone** — all times stored and compared as UTC. Clients send and receive UTC ISO8601 strings.

4. **Pricing surcharges are additive** — peak hours (+20%) + weekend (+15%) = +35% total, not compounded (1.20 × 1.15).

5. **Peak hours are UTC** — 09:00–12:00 and 17:00–19:00 UTC. Callers are responsible for UTC conversion.

6. **endTime is server-computed** — always `startTime + service.durationMinutes`. Clients never supply it.

7. **Availability slots** — 30-minute granularity, full day (00:00–23:30 UTC) for the requested date.

8. **Status state machine** — only `pending → confirmed` and `(pending|confirmed) → cancelled` are valid. No reverse transitions.

9. **Client email is unique** — attempting to register the same email twice returns 409.

10. **IDs** — MongoDB ObjectId (`_id`) is the document identifier. No separate UUID field.

11. **Prices rounded to 2 decimal places** — avoids floating-point drift in money calculations.
