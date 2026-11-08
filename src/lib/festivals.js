const FESTIVAL_WINDOWS_2026 = [
  { id: 'holi', label: 'Holi', start: '2026-03-04', end: '2026-03-05' },
  { id: 'ganesh-chaturthi', label: 'Ganesh Chaturthi', start: '2026-09-14', end: '2026-09-24' },
  { id: 'dussehra', label: 'Dussehra', start: '2026-10-19', end: '2026-10-21' },
  { id: 'diwali', label: 'Diwali', start: '2026-11-05', end: '2026-11-11' },
];

const ANNUAL_FESTIVAL_WINDOWS = [
  { id: 'halloween', label: 'Halloween', start: '10-25', end: '10-31' },
  { id: 'christmas', label: 'Christmas', start: '12-20', end: '12-26' },
  { id: 'independence-day', label: 'Independence Day', start: '08-13', end: '08-16' },
];

function indiaDateKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function getFestivalTheme(date = new Date()) {
  const dateKey = indiaDateKey(date);
  const monthDay = dateKey.slice(5);

  const datedFestival = FESTIVAL_WINDOWS_2026.find(({ start, end }) => dateKey >= start && dateKey <= end);
  if (datedFestival) return datedFestival;

  return ANNUAL_FESTIVAL_WINDOWS.find(({ start, end }) => monthDay >= start && monthDay <= end) || null;
}
