import Booking from '../models/Booking.js';

export function hasOverlap(existingStart, existingEnd, newStart, newEnd) {
  return existingStart < newEnd && existingEnd > newStart;
}

export async function findConflict(workerId, startTime, endTime) {
  return Booking.findOne({
    workerId,
    status: { $in: ['pending', 'confirmed'] },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  });
}
