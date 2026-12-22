const { addDays, diffDays, getWeekStart, getMonthKey, shiftMonth, getTodayStr } = require('./dates');

/**
 * Compute current streak, longest streak, and completion percentage for a habit
 * given an array of completed date strings ('YYYY-MM-DD').
 */
function calculateHabitStats(habit, completedDates, todayStr = getTodayStr()) {
  const uniqueDates = Array.from(new Set(completedDates)).sort();
  const dateSet = new Set(uniqueDates);

  if (habit.frequency === 'daily') {
    // Current streak: counts back from today, or yesterday if today not yet done
    let currentStreak = 0;
    let cursor = dateSet.has(todayStr) ? todayStr : addDays(todayStr, -1);
    while (dateSet.has(cursor)) {
      currentStreak++;
      cursor = addDays(cursor, -1);
    }

    // Longest streak across all history
    let longestStreak = 0;
    let run = 0;
    let prev = null;
    for (const d of uniqueDates) {
      if (prev && diffDays(d, prev) === 1) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prev = d;
    }

    // Completion rate over active window (capped at last 30 days)
    const startWindow = habit.start_date > addDays(todayStr, -29)
      ? habit.start_date
      : addDays(todayStr, -29);
    const totalDays = Math.max(1, diffDays(todayStr, startWindow) + 1);
    const completedInWindow = uniqueDates.filter((d) => d >= startWindow && d <= todayStr).length;
    const completionRate = Math.min(100, Math.round((completedInWindow / totalDays) * 100));

    return {
      currentStreak,
      longestStreak,
      completionRate,
      totalCompletions: uniqueDates.length,
      completedToday: dateSet.has(todayStr)
    };
  }

  if (habit.frequency === 'weekly') {
    const weeks = Array.from(new Set(uniqueDates.map(getWeekStart))).sort();
    const weekSet = new Set(weeks);
    const thisWeek = getWeekStart(todayStr);

    let currentStreak = 0;
    let cursor = weekSet.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
    while (weekSet.has(cursor)) {
      currentStreak++;
      cursor = addDays(cursor, -7);
    }

    let longestStreak = 0;
    let run = 0;
    let prev = null;
    for (const w of weeks) {
      if (prev && diffDays(w, prev) === 7) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prev = w;
    }

    const startWeek = getWeekStart(habit.start_date);
    const totalWeeks = Math.max(1, Math.min(12, Math.floor(diffDays(thisWeek, startWeek) / 7) + 1));
    const recentCutoff = addDays(thisWeek, -(totalWeeks - 1) * 7);
    const completedWeeks = weeks.filter((w) => w >= recentCutoff && w <= thisWeek).length;
    const completionRate = Math.min(100, Math.round((completedWeeks / totalWeeks) * 100));

    return {
      currentStreak,
      longestStreak,
      completionRate,
      totalCompletions: uniqueDates.length,
      completedToday: weekSet.has(thisWeek)
    };
  }

  // Monthly frequency
  const months = Array.from(new Set(uniqueDates.map(getMonthKey))).sort();
  const monthSet = new Set(months);
  const thisMonth = getMonthKey(todayStr);

  let currentStreak = 0;
  let cursor = monthSet.has(thisMonth) ? thisMonth : shiftMonth(thisMonth, -1);
  while (monthSet.has(cursor)) {
    currentStreak++;
    cursor = shiftMonth(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prev = null;
  for (const m of months) {
    if (prev && shiftMonth(prev, 1) === m) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = m;
  }

  const startMonth = getMonthKey(habit.start_date);
  let totalMonths = 1;
  let probe = startMonth;
  while (probe < thisMonth && totalMonths < 12) {
    probe = shiftMonth(probe, 1);
    totalMonths++;
  }
  const completionRate = Math.min(100, Math.round((months.filter((m) => m <= thisMonth).length / totalMonths) * 100));

  return {
    currentStreak,
    longestStreak,
    completionRate,
    totalCompletions: uniqueDates.length,
    completedToday: monthSet.has(thisMonth)
  };
}

module.exports = { calculateHabitStats };
