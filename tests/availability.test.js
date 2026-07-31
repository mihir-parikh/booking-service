import { describe, it, expect } from 'vitest';
import { computeAvailableSlots } from '../src/services/availability.js';

// Helper
const t = (hour, min = 0) =>
  new Date(`2026-01-01T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00Z`);

describe('computeAvailableSlots', () => {
    it('should return all slots when there are no bookings', () => {
        const dayStart = t(9);
        const dayEnd = t(11);
        const bookings = [];
        const slots = computeAvailableSlots(dayStart, dayEnd, bookings);
        expect(slots).toEqual([
            { startTime: t(9), endTime: t(9, 30) },
            { startTime: t(9, 30), endTime: t(10) },
            { startTime: t(10), endTime: t(10, 30) },
            { startTime: t(10, 30), endTime: t(11) },
        ]);
    });

    it('should return only available slots when there are bookings', () => {
        const dayStart = t(9);
        const dayEnd = t(11);
        const bookings = [
            { startTime: t(9, 15), endTime: t(9, 45) }, // overlaps with first two slots
        ];
        const slots = computeAvailableSlots(dayStart, dayEnd, bookings);
        expect(slots).toEqual([
            { startTime: t(10), endTime: t(10, 30) },
            { startTime: t(10, 30), endTime: t(11) },
        ]);
    });

    it('should return no slots when all are booked', () => {
        const dayStart = t(9);
        const dayEnd = t(11);
        const bookings = [
            { startTime: t(9), endTime: t(11) }, // entire range booked
        ];
        const slots = computeAvailableSlots(dayStart, dayEnd, bookings);
        expect(slots).toEqual([]);
    });

    it('should handle edge cases where bookings start or end exactly at slot boundaries', () => {
        const dayStart = t(9);
        const dayEnd = t(11);
        const bookings = [
            { startTime: t(9, 30), endTime: t(10) }, 
        ];
        const slots = computeAvailableSlots(dayStart, dayEnd, bookings);
        expect(slots).toEqual([
            { startTime: t(9), endTime: t(9, 30) },
            { startTime: t(10), endTime: t(10, 30) },
            { startTime: t(10, 30), endTime: t(11) },
        ]);
    });

    it('should handle a zero-length time range', () => {
        const dayStart = t(9);
        const dayEnd = t(9); // zero-length range
        const bookings = [];
        const slots = computeAvailableSlots(dayStart, dayEnd, bookings);
        expect(slots).toEqual([]);
    });
});
