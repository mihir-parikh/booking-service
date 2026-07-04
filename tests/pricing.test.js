import { describe, it, expect } from 'vitest';
import { calculatePrice } from '../src/services/pricing.js';

const service = { basePrice: 50, durationMinutes: 60 };
const worker = { hourlyRate: 75 };

const at = (isoStr) => new Date(isoStr);

describe('calculatePrice', () => {
  it('weekday off-peak — no surcharge', () => {
    // Wednesday 14:00 UTC
    const result = calculatePrice(service, worker, at('2026-06-24T14:00:00Z'));
    expect(result.surchargeRate).toBe(0);
    expect(result.total).toBe(125.00);
  });

  it('weekday morning peak (09:00–12:00) — +20%', () => {
    // Wednesday 10:00 UTC
    const result = calculatePrice(service, worker, at('2026-06-24T10:00:00Z'));
    expect(result.surchargeRate).toBe(0.20);
    expect(result.total).toBe(150.00);
  });

  it('weekday evening peak (17:00–19:00) — +20%', () => {
    // Wednesday 17:00 UTC
    const result = calculatePrice(service, worker, at('2026-06-24T17:00:00Z'));
    expect(result.surchargeRate).toBe(0.20);
    expect(result.total).toBe(150.00);
  });

  it('peak boundary: exactly 12:00 is off-peak', () => {
    const result = calculatePrice(service, worker, at('2026-06-24T12:00:00Z'));
    expect(result.surchargeRate).toBe(0);
  });

  it('peak boundary: exactly 19:00 is off-peak', () => {
    const result = calculatePrice(service, worker, at('2026-06-24T19:00:00Z'));
    expect(result.surchargeRate).toBe(0);
  });

  it('weekend off-peak — +15%', () => {
    // Saturday 14:00 UTC
    const result = calculatePrice(service, worker, at('2026-06-27T14:00:00Z'));
    expect(result.surchargeRate).toBe(0.15);
    expect(result.total).toBe(143.75);
  });

  it('weekend peak — +35% (additive, not multiplicative)', () => {
    // Saturday 10:00 UTC
    const result = calculatePrice(service, worker, at('2026-06-27T10:00:00Z'));
    expect(result.surchargeRate).toBe(0.35);
    expect(result.total).toBe(168.75);
  });

  it('Sunday is a weekend day', () => {
    const result = calculatePrice(service, worker, at('2026-06-28T14:00:00Z'));
    expect(result.surchargeRate).toBe(0.15);
  });

  it('zero hourly rate — price equals basePrice (no surcharge)', () => {
    const result = calculatePrice(service, { hourlyRate: 0 }, at('2026-06-24T14:00:00Z'));
    expect(result.laborCost).toBe(0);
    expect(result.total).toBe(50.00);
  });

  it('partial hour service — labor cost prorated', () => {
    const halfHourService = { basePrice: 20, durationMinutes: 30 };
    const result = calculatePrice(halfHourService, { hourlyRate: 100 }, at('2026-06-24T14:00:00Z'));
    expect(result.laborCost).toBe(50);
    expect(result.total).toBe(70.00);
  });

  it('price breakdown fields are all present', () => {
    const result = calculatePrice(service, worker, at('2026-06-24T14:00:00Z'));
    expect(result).toMatchObject({
      basePrice: 50,
      laborCost: 75,
      surchargeRate: 0,
      total: 125,
    });
  });
});
