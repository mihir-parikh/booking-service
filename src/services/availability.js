const SLOT_MINUTES = 30;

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
