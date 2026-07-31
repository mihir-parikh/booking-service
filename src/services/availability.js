const SLOT_MINUTES = 30;

/**
 * Outcome: This worker is available in these time slots. 
 * 
 * @param {*} dayStart Start time - Date object
 * @param {*} dayEnd End time - Date object
 * @param {*} bookings Already booked timeslots for this worker
 * 
 * @returns Based on the already booked timeslots, return the available timeslots for this worker.
 */
export function computeAvailableSlots(dayStart, dayEnd, bookings) {
  const slots = [];
  for (let t = dayStart.getTime(); t < dayEnd.getTime(); t += SLOT_MINUTES * 60 * 1000) {
    const slotStart = new Date(t);
    const slotEnd = new Date(t + SLOT_MINUTES * 60 * 1000);
    const occupied = bookings.some((b) => b.startTime < slotEnd && b.endTime > slotStart);
    if (!occupied) slots.push({ startTime: slotStart, endTime: slotEnd });
  }
  return slots;
}
