const express = require('express');
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const {
  getTodayStr,
  addDays,
  getWeekStart,
  getMonthKey,
  shiftMonth,
  parseDateUTC,
  formatDate,
  isValidDateStr
} = require('../utils/dates');
const { calculateHabitStats } = require('../utils/streaks');

const router = express.Router();
router.use(requireAuth);

// GET /api/analytics/overview?range=14|30
router.get('/overview', async (req, res, next) => {
  try {
    const today = getTodayStr();
    const rangeDays = Number(req.query.range) === 14 ? 14 : 30;

    const [habits] = await pool.query(
      'SELECT * FROM habits WHERE user_id = ? AND is_archived = 0 ORDER BY id ASC',
      [req.user.id]
    );

    const [logs] = await pool.query(
      `SELECT habit_id, log_date FROM habit_logs
       WHERE user_id = ? AND status = 'completed'
       ORDER BY log_date ASC`,
      [req.user.id]
    );

    const logsByHabit = new Map();
    const logsByDate = new Map();
    for (const l of logs) {
      if (!logsByHabit.has(l.habit_id)) logsByHabit.set(l.habit_id, []);
      logsByHabit.get(l.habit_id).push(l.log_date);

      if (!logsByDate.has(l.log_date)) logsByDate.set(l.log_date, new Set());
      logsByDate.get(l.log_date).add(l.habit_id);
    }

    const dailyHabits = habits.filter((h) => h.frequency === 'daily');
    let bestActiveStreak = 0;
    let longestEverStreak = 0;
    let completedTodayCount = 0;

    const habitProgress = habits.map((h) => {
      const hLogs = logsByHabit.get(h.id) || [];
      const stats = calculateHabitStats(h, hLogs, today);
      if (stats.completedToday) completedTodayCount++;
      if (stats.currentStreak > bestActiveStreak) bestActiveStreak = stats.currentStreak;
      if (stats.longestStreak > longestEverStreak) longestEverStreak = stats.longestStreak;

      return {
        id: h.id,
        name: h.name,
        category: h.category,
        frequency: h.frequency,
        color: h.color,
        ...stats
      };
    });

    const totalHabits = habits.length;
    const pendingTodayCount = Math.max(0, totalHabits - completedTodayCount);
    const todayCompletionPct = totalHabits > 0
      ? Math.round((completedTodayCount / totalHabits) * 100)
      : 0;

    // Daily trend series (based on daily habits denominator for accuracy)
    const dailyDenom = Math.max(1, dailyHabits.length);
    const dailyHabitIds = new Set(dailyHabits.map((h) => h.id));
    const dailyTrend = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      const set = logsByDate.get(d);
      const count = set
        ? Array.from(set).filter((id) => dailyHabitIds.has(id)).length
        : 0;
      const pct = dailyHabits.length > 0 ? Math.round((count / dailyDenom) * 100) : 0;
      dailyTrend.push({ date: d, completed: count, total: dailyHabits.length, percentage: pct });
    }

    // Weekly trend (last 8 weeks)
    const thisWeekStart = getWeekStart(today);
    const weeklyTrend = [];
    for (let w = 7; w >= 0; w--) {
      const wStart = addDays(thisWeekStart, -w * 7);
      const wEnd = addDays(wStart, 6);
      let completedCount = 0;
      let expectedCount = 0;
      for (let d = 0; d < 7; d++) {
        const cur = addDays(wStart, d);
        if (cur > today) break;
        const set = logsByDate.get(cur);
        expectedCount += dailyHabits.length;
        if (set) {
          completedCount += Array.from(set).filter((id) => dailyHabitIds.has(id)).length;
        }
      }
      // include weekly habits due once per week
      const weeklyHabits = habits.filter((h) => h.frequency === 'weekly');
      for (const wh of weeklyHabits) {
        expectedCount += 1;
        const hDates = logsByHabit.get(wh.id) || [];
        if (hDates.some((d) => d >= wStart && d <= wEnd)) completedCount += 1;
      }

      const pct = expectedCount > 0 ? Math.min(100, Math.round((completedCount / expectedCount) * 100)) : 0;
      weeklyTrend.push({
        label: wStart.slice(5),
        weekStart: wStart,
        completed: completedCount,
        expected: expectedCount,
        percentage: pct
      });
    }

    // Monthly trend (last 6 months)
    const thisMonth = getMonthKey(today);
    const monthlyTrend = [];
    for (let m = 5; m >= 0; m--) {
      const mKey = shiftMonth(thisMonth, -m);
      let completedInMonth = 0;
      for (const l of logs) {
        if (l.log_date.slice(0, 7) === mKey) completedInMonth++;
      }
      monthlyTrend.push({
        month: mKey,
        completed: completedInMonth
      });
    }

    // Category breakdown (average completion rate & total completions)
    const catMap = new Map();
    for (const hp of habitProgress) {
      if (!catMap.has(hp.category)) {
        catMap.set(hp.category, { category: hp.category, count: 0, rateSum: 0, completions: 0 });
      }
      const entry = catMap.get(hp.category);
      entry.count++;
      entry.rateSum += hp.completionRate;
      entry.completions += hp.totalCompletions;
    }
    const categoryBreakdown = Array.from(catMap.values()).map((c) => ({
      category: c.category,
      habitsCount: c.count,
      avgRate: Math.round(c.rateSum / c.count),
      totalCompletions: c.completions
    })).sort((a, b) => b.totalCompletions - a.totalCompletions);

    // Overall 30-day average productivity score
    const avgDailyPct = habitProgress.length > 0
      ? Math.round(habitProgress.reduce((acc, h) => acc + h.completionRate, 0) / habitProgress.length)
      : 0;

    // Best day of week performance
    const dowLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dowTotals = Array(7).fill(0);
    const dowCounts = Array(7).fill(0);
    for (let i = 0; i < 30; i++) {
      const d = addDays(today, -i);
      const dow = parseDateUTC(d).getUTCDay();
      dowTotals[dow]++;
      const set = logsByDate.get(d);
      if (set && dailyHabits.length > 0) {
        const done = Array.from(set).filter((id) => dailyHabitIds.has(id)).length;
        dowCounts[dow] += done / dailyHabits.length;
      }
    }
    const weekdayBreakdown = dowLabels.map((label, idx) => ({
      label,
      percentage: dowTotals[idx] > 0 ? Math.round((dowCounts[idx] / dowTotals[idx]) * 100) : 0
    }));

    res.json({
      today,
      summary: {
        totalHabits,
        dailyHabitsCount: dailyHabits.length,
        completedToday: completedTodayCount,
        pendingToday: pendingTodayCount,
        todayCompletionPct,
        productivityScore: avgDailyPct,
        bestActiveStreak,
        longestEverStreak,
        totalLogs: logs.length
      },
      dailyTrend,
      weeklyTrend,
      monthlyTrend,
      categoryBreakdown,
      weekdayBreakdown,
      habitProgress: habitProgress.sort((a, b) => b.completionRate - a.completionRate)
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/calendar?month=YYYY-MM
router.get('/calendar', async (req, res, next) => {
  try {
    const today = getTodayStr();
    const monthKey = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : getMonthKey(today);
    const [y, m] = monthKey.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startStr = `${monthKey}-01`;
    const endStr = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;

    const [habits] = await pool.query(
      'SELECT id, name, frequency, color, start_date FROM habits WHERE user_id = ? AND is_archived = 0',
      [req.user.id]
    );
    const dailyTotal = Math.max(1, habits.filter((h) => h.frequency === 'daily').length);

    const [logs] = await pool.query(
      `SELECT log_date, COUNT(*) AS cnt FROM habit_logs
       WHERE user_id = ? AND status = 'completed' AND log_date BETWEEN ? AND ?
       GROUP BY log_date`,
      [req.user.id, startStr, endStr]
    );

    const countsByDate = new Map();
    for (const r of logs) countsByDate.set(r.log_date, Number(r.cnt));

    const days = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = formatDate(new Date(Date.UTC(y, m - 1, day)));
      const completed = countsByDate.get(dateStr) || 0;
      const ratio = habits.length > 0 ? Math.min(1, completed / dailyTotal) : 0;
      days.push({
        date: dateStr,
        day,
        completed,
        target: habits.filter((h) => h.frequency === 'daily').length,
        percentage: Math.round(ratio * 100),
        level: completed === 0 ? 0 : ratio >= 0.85 ? 4 : ratio >= 0.6 ? 3 : ratio >= 0.3 ? 2 : 1
      });
    }

    res.json({
      month: monthKey,
      firstWeekday: firstDay.getUTCDay(), // 0=Sun..6=Sat
      daysInMonth,
      today,
      days
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/calendar/day?date=YYYY-MM-DD
router.get('/calendar/day', async (req, res, next) => {
  try {
    const dateStr = isValidDateStr(req.query.date) ? req.query.date : getTodayStr();

    const [habits] = await pool.query(
      `SELECT h.id, h.name, h.category, h.frequency, h.color, h.reminder_time,
              CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END AS completed,
              l.note, l.completed_at
       FROM habits h
       LEFT JOIN habit_logs l
         ON l.habit_id = h.id AND l.log_date = ? AND l.status = 'completed'
       WHERE h.user_id = ? AND h.is_archived = 0
       ORDER BY completed DESC, h.frequency ASC, h.id ASC`,
      [dateStr, req.user.id]
    );

    res.json({
      date: dateStr,
      habits: habits.map((h) => ({
        id: h.id,
        name: h.name,
        category: h.category,
        frequency: h.frequency,
        color: h.color,
        reminderTime: h.reminder_time ? h.reminder_time.slice(0, 5) : null,
        completed: Boolean(h.completed),
        note: h.note || '',
        completedAt: h.completed_at
      }))
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/export (CSV report download)
router.get('/export', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.log_date, h.name, h.category, h.frequency, l.status, COALESCE(l.note, '') AS note
       FROM habit_logs l
       JOIN habits h ON h.id = l.habit_id
       WHERE l.user_id = ?
       ORDER BY l.log_date DESC, h.name ASC`,
      [req.user.id]
    );

    const escape = (val) => `"${String(val).replace(/"/g, '""')}"`;
    const header = ['Date', 'Habit', 'Category', 'Frequency', 'Status', 'Note'].join(',');
    const lines = rows.map((r) => [r.log_date, r.name, r.category, r.frequency, r.status, r.note].map(escape).join(','));

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cadence-habit-report-${getTodayStr()}.csv"`);
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
