function formatDate(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayStr() {
  return formatDate(new Date());
}

function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(dateStr, deltaDays) {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatDate(dt);
}

function diffDays(dateStrA, dateStrB) {
  const a = parseDateUTC(dateStrA).getTime();
  const b = parseDateUTC(dateStrB).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

function getWeekStart(dateStr) {
  const dt = parseDateUTC(dateStr);
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  dt.setUTCDate(dt.getUTCDate() + diff);
  return formatDate(dt);
}

function getMonthKey(dateStr) {
  return dateStr.slice(0, 7); // YYYY-MM
}

function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function isValidDateStr(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

module.exports = {
  formatDate,
  getTodayStr,
  parseDateUTC,
  addDays,
  diffDays,
  getWeekStart,
  getMonthKey,
  shiftMonth,
  isValidDateStr
};
