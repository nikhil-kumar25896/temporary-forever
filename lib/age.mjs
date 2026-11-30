function ordinal(number) {
  const teens = number % 100;
  if (teens >= 11 && teens <= 13) return number + 'th';
  return number + (['th', 'st', 'nd', 'rd'][number % 10] || 'th');
}

// A Feb 29 anniversary falls on Feb 28 in years without a leap day.
function wholeMonths(from, to) {
  const lastDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0)).getUTCDate();
  const anniversaryDay = Math.min(from.getUTCDate(), lastDay);
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  return months - Number(to.getUTCDate() < anniversaryDay);
}

export function ageAt(timestamp, now) {
  const from = new Date(timestamp * 1000);
  const committedDate = from.toISOString().slice(0, 10);
  const dayStart = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const days = (dayStart(now) - dayStart(from)) / 86400000;
  if (days < 0) return { committedDate, ageLabel: 'future-dated', anniversaryLabel: 'Hello from the future!' };
  if (days === 0) return { committedDate, ageLabel: 'today', anniversaryLabel: 'Born today!' };

  const months = wholeMonths(from, now);
  const years = Math.floor(months / 12);
  if (years) {
    return { committedDate, ageLabel: years === 1 ? '1 year' : years + ' years', anniversaryLabel: 'Happy ' + ordinal(years) + ' birthday!' };
  }
  const unit = months ? 'month' : 'day';
  const count = months || days;
  const ageLabel = count + ' ' + unit + (count === 1 ? '' : 's');
  return { committedDate, ageLabel, anniversaryLabel: 'Already ' + ageLabel + ' old!' };
}
