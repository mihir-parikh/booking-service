import { describe, it, expect } from 'vitest';
import { hasOverlap } from '../src/services/conflicts.js';

const h = (hour, min = 0) =>
  new Date(`2026-01-01T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00Z`);

describe('hasOverlap', () => {
  // existing: 10:00–11:00

  it('new booking entirely before existing — no conflict', () => {
    expect(hasOverlap(h(10), h(11), h(8), h(9))).toBe(false);
  });

  it('new booking entirely after existing — no conflict', () => {
    expect(hasOverlap(h(10), h(11), h(12), h(13))).toBe(false);
  });

  it('adjacent: new ends exactly when existing starts — no conflict', () => {
    expect(hasOverlap(h(10), h(11), h(9), h(10))).toBe(false);
  });

  it('adjacent: new starts exactly when existing ends — no conflict', () => {
    expect(hasOverlap(h(10), h(11), h(11), h(12))).toBe(false);
  });

  it('new booking starts inside existing — conflict', () => {
    expect(hasOverlap(h(10), h(12), h(11), h(13))).toBe(true);
  });

  it('new booking ends inside existing — conflict', () => {
    expect(hasOverlap(h(10), h(12), h(9), h(11))).toBe(true);
  });

  it('new booking fully contains existing — conflict', () => {
    expect(hasOverlap(h(10), h(12), h(9), h(13))).toBe(true);
  });

  it('new booking fully inside existing — conflict', () => {
    expect(hasOverlap(h(9), h(13), h(10), h(12))).toBe(true);
  });

  it('exact same window — conflict', () => {
    expect(hasOverlap(h(10), h(11), h(10), h(11))).toBe(true);
  });

  it('overlap by one minute — conflict', () => {
    expect(hasOverlap(h(10), h(11), h(10, 59), h(12))).toBe(true);
  });
});
