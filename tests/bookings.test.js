import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})),
  );
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function createWorker(overrides = {}) {
  const res = await request(app).post('/api/workers').send({
    name: 'Alice', skills: ['plumbing'], hourlyRate: 80, ...overrides,
  });
  return res.body;
}

async function createClient(overrides = {}) {
  const res = await request(app).post('/api/clients').send({
    name: 'Bob', email: 'bob@example.com', ...overrides,
  });
  return res.body;
}

async function createService(overrides = {}) {
  const res = await request(app).post('/api/services').send({
    name: 'Pipe Fix', durationMinutes: 60, basePrice: 50, ...overrides,
  });
  return res.body;
}

// ─── workers ────────────────────────────────────────────────────────────────

describe('POST /api/workers', () => {
  it('creates a worker and returns 201', async () => {
    const res = await request(app).post('/api/workers').send({ name: 'Alice', hourlyRate: 80 });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Alice');
    expect(res.body._id).toBeDefined();
  });

  it('returns 422 when hourlyRate is missing', async () => {
    const res = await request(app).post('/api/workers').send({ name: 'Alice' });
    expect(res.status).toBe(422);
  });
});

// ─── clients ────────────────────────────────────────────────────────────────

describe('POST /api/clients', () => {
  it('creates a client and returns 201', async () => {
    const res = await request(app).post('/api/clients').send({ name: 'Bob', email: 'bob@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.email).toBe('bob@example.com');
  });

  it('returns 409 on duplicate email', async () => {
    await request(app).post('/api/clients').send({ name: 'Bob', email: 'bob@example.com' });
    const res = await request(app).post('/api/clients').send({ name: 'Bob2', email: 'bob@example.com' });
    expect(res.status).toBe(409);
  });

  it('returns 422 on invalid email', async () => {
    const res = await request(app).post('/api/clients').send({ name: 'Bob', email: 'not-an-email' });
    expect(res.status).toBe(422);
  });
});

// ─── bookings ───────────────────────────────────────────────────────────────

describe('POST /api/bookings', () => {
  it('creates a booking with correct price breakdown', async () => {
    const worker  = await createWorker({ hourlyRate: 80 });
    const client  = await createClient();
    const service = await createService({ durationMinutes: 60, basePrice: 50 });

    // Wednesday 14:00 UTC — off-peak, no surcharge
    const res = await request(app).post('/api/bookings').send({
      workerId: worker._id,
      serviceId: service._id,
      clientId: client._id,
      startTime: '2026-07-01T14:00:00Z',
    });

    expect(res.status).toBe(201);
    expect(res.body.priceBreakdown).toMatchObject({
      basePrice: 50,
      laborCost: 80,
      surchargeRate: 0,
      total: 130,
    });
    expect(res.body.price).toBe(130);
    expect(res.body.status).toBe('pending');
    expect(res.body.endTime).toBeDefined();
  });

  it('sets endTime = startTime + durationMinutes', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 90 });

    const res = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T10:00:00Z',
    });

    expect(res.status).toBe(201);
    const end = new Date(res.body.endTime);
    expect(end.toISOString()).toBe('2026-07-01T11:30:00.000Z');
  });

  it('returns 409 when worker has an overlapping booking', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 60 });

    await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T10:00:00Z',
    });

    const res = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T10:30:00Z', // overlaps — existing ends at 11:00
    });

    expect(res.status).toBe(409);
    expect(res.body.conflictsWith).toHaveLength(1);
  });

  it('allows adjacent bookings (no overlap)', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 60 });

    await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T10:00:00Z',
    });

    const res = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T11:00:00Z', // starts exactly when previous ends
    });

    expect(res.status).toBe(201);
  });

  it('returns 404 on unknown workerId', async () => {
    const client  = await createClient();
    const service = await createService();

    const res = await request(app).post('/api/bookings').send({
      workerId: new mongoose.Types.ObjectId().toString(),
      serviceId: service._id, clientId: client._id,
      startTime: '2026-07-01T10:00:00Z',
    });
    expect(res.status).toBe(404);
  });

  it('returns 422 on missing required fields', async () => {
    const res = await request(app).post('/api/bookings').send({ workerId: 'bad' });
    expect(res.status).toBe(422);
    expect(res.body.errors).toBeDefined();
  });
});

// ─── status transitions ──────────────────────────────────────────────────────

describe('PATCH /api/bookings/:id/status', () => {
  async function makeBooking() {
    const worker  = await createWorker({ email: `w${Date.now()}@x.com` });
    const client  = await createClient({ email: `c${Date.now()}@x.com` });
    const service = await createService();
    const res = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-02T10:00:00Z',
    });
    return res.body;
  }

  it('pending → confirmed succeeds', async () => {
    const booking = await makeBooking();
    const res = await request(app).patch(`/api/bookings/${booking._id}/status`).send({ status: 'confirmed' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('confirmed');
  });

  it('pending → cancelled frees the slot', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 60 });

    const first = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-03T10:00:00Z',
    });
    expect(first.status).toBe(201);

    await request(app).patch(`/api/bookings/${first.body._id}/status`).send({ status: 'cancelled' });

    // same slot should now be available
    const second = await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-03T10:00:00Z',
    });
    expect(second.status).toBe(201);
  });

  it('cancelled → confirmed is rejected', async () => {
    const booking = await makeBooking();
    await request(app).patch(`/api/bookings/${booking._id}/status`).send({ status: 'cancelled' });
    const res = await request(app).patch(`/api/bookings/${booking._id}/status`).send({ status: 'confirmed' });
    expect(res.status).toBe(400);
  });

  it('returns 404 for unknown booking', async () => {
    const res = await request(app)
      .patch(`/api/bookings/${new mongoose.Types.ObjectId()}/status`)
      .send({ status: 'confirmed' });
    expect(res.status).toBe(404);
  });
});

// ─── client booking history ──────────────────────────────────────────────────

describe('GET /api/clients/:id/bookings', () => {
  it('returns all bookings for a client', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 30 });

    await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-04T09:00:00Z',
    });
    await request(app).post('/api/bookings').send({
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-04T10:00:00Z',
    });

    const res = await request(app).get(`/api/clients/${client._id}/bookings`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

// ─── concurrent conflict ─────────────────────────────────────────────────────

describe('concurrent booking requests', () => {
  it('only one succeeds when two requests race for the same slot', async () => {
    const worker  = await createWorker();
    const client  = await createClient();
    const service = await createService({ durationMinutes: 60 });

    const payload = {
      workerId: worker._id, serviceId: service._id, clientId: client._id,
      startTime: '2026-07-05T10:00:00Z',
    };

    const [res1, res2] = await Promise.all([
      request(app).post('/api/bookings').send(payload),
      request(app).post('/api/bookings').send(payload),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });
});
