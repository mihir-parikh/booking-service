function isPeakHour(date) {
  const h = date.getUTCHours();
  return (h >= 9 && h < 12) || (h >= 17 && h < 19);
}

function isWeekend(date) {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function calculatePrice(service, worker, startTime) {
  const start = new Date(startTime);
  const basePrice = service.basePrice;
  const laborCost = worker.hourlyRate * (service.durationMinutes / 60);

  let surchargeRate = 0;
  if (isPeakHour(start)) surchargeRate += 0.20;
  if (isWeekend(start)) surchargeRate += 0.15;

  const total = parseFloat(((basePrice + laborCost) * (1 + surchargeRate)).toFixed(2));

  return { basePrice, laborCost, surchargeRate, total };
}
