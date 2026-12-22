const express = require('express');
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { getTodayStr, addDays, getWeekStart, isValidDateStr } = require('../utils/dates');
const { calculateHabitStats } = require('../utils/streaks');

const router = express.Router();
router.use(requireAuth);

const ALLOWED_FREQUENCIES = new Set(['daily', 'weekly', 'monthly']);
const ALLOWED_CATEGORIES = new Set([
  'Health', 'Fitness', 'Mindfulness', 'Learning', 'Productivity', 'Finance', 'Personal'
]);

function formatHabitRow(h, stats, reminderEvent) {
  return {
    id: h.id,
    name: h.name,
    description: h.description || '',
    category: h.category,
    frequency: h.frequency,
    color: h.color,
    icon: h.icon,
    startDate: h.start_date,
    targetDate: h.target_date,
    reminderEnabled: Boolean(h.reminder_enabled),
    reminderTime: h.reminder_time ? h.reminder_time.slice(0, 5) : null,
    isArchived: Boolean(h.is_archived),
    createdAt: h.created_at,
    stats,
    reminderState: reminderEvent ? {
      state: reminderEvent.state,
      snoozeUntil: reminderEvent.snooze_until
    } : { state: 'pending', snoozeUntil: null }
  };
}

// GET /api/habits
router.get('/', async (req, res, next) => {
  try {
    const today = isValidDateStr(req.query.date) ? req.query.date : getTodayStr();
    const { frequency, category, search } = req.query;

    let query = 'SELECT * FROM habits WHERE user_id = ? AND is_archived = 0';
    const params = [req.user.id];

    if (frequency && ALLOWED_FREQUENCIES.has(frequency)) {
      query += ' AND frequency = ?';
      params.push(frequency);
    }
    if (category && category !== 'all') {
      query += ' AND category = ?';
      params.push(category);
    }
    if (search && search.trim()) {
      query += ' AND (name LIKE ? OR description LIKE ?)';
      const like = `%${search.trim()}%`;
      params.push(like, like);
    }
    query += ' ORDER BY frequency ASC, id ASC';

    const [habits] = await pool.query(query, params);
    if (habits.length === 0) {
      return res.json({ habits: [], date: today });
    }

    const habitIds = habits.map((h) => h.id);
    const [logs] = await pool.query(
      `SELECT habit_id, log_date FROM habit_logs
       WHERE user_id = ? AND habit_id IN (?) AND status = 'completed'
       ORDER BY log_date ASC`,
      [req.user.id, habitIds]
    );

    const [reminders] = await pool.query(
      `SELECT habit_id, state, snooze_until FROM reminder_events
       WHERE user_id = ? AND event_date = ?`,
      [req.user.id, today]
    );

    const logsByHabit = new Map();
    for (const l of logs) {
      if (!logsByHabit.has(l.habit_id)) logsByHabit.set(l.habit_id, []);
      logsByHabit.get(l.habit_id).push(l.log_date);
    }

    const remByHabit = new Map();
    for (const r of reminders) {
      remByHabit.set(r.habit_id, r);
    }

    const result = habits.map((h) => {
      const stats = calculateHabitStats(h, logsByHabit.get(h.id) || [], today);
      return formatHabitRow(h, stats, remByHabit.get(h.id));
    });

    res.json({ habits: result, date: today });
  } catch (err) {
    next(err);
  }
});

// GET /api/habits/weekly?start=YYYY-MM-DD
router.get('/weekly', async (req, res, next) => {
  try {
    const today = getTodayStr();
    const weekStart = isValidDateStr(req.query.start) ? req.query.start : getWeekStart(today);
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const weekEnd = days[6];

    const [habits] = await pool.query(
      'SELECT * FROM habits WHERE user_id = ? AND is_archived = 0 ORDER BY frequency ASC, id ASC',
      [req.user.id]
    );

    const [logs] = await pool.query(
      `SELECT habit_id, log_date, status, note FROM habit_logs
       WHERE user_id = ? AND log_date BETWEEN ? AND ? AND status = 'completed'`,
      [req.user.id, weekStart, weekEnd]
    );

    const logMap = new Map();
    for (const l of logs) {
      logMap.set(`${l.habit_id}:${l.log_date}`, l);
    }

    const rows = habits.map((h) => ({
      id: h.id,
      name: h.name,
      category: h.category,
      frequency: h.frequency,
      color: h.color,
      days: days.map((d) => ({
        date: d,
        completed: logMap.has(`${h.id}:${d}`),
        note: logMap.get(`${h.id}:${d}`)?.note || null
      }))
    }));

    res.json({ weekStart, weekEnd, days, today, rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/habits/history?limit=40&habitId=...
router.get('/history', async (req, res, next) => {
  try {
    const limit = Math.max(10, Math.min(200, Number(req.query.limit || 60)));
    const habitId = req.query.habitId ? Number(req.query.habitId) : null;

    let sql = `
      SELECT l.id, l.habit_id, l.log_date, l.status, l.note, l.completed_at,
             h.name AS habit_name, h.category, h.frequency, h.color
      FROM habit_logs l
      JOIN habits h ON h.id = l.habit_id
      WHERE l.user_id = ?`;
    const params = [req.user.id];

    if (habitId) {
      sql += ' AND l.habit_id = ?';
      params.push(habitId);
    }
    sql += ' ORDER BY l.log_date DESC, l.id DESC LIMIT ?';
    params.push(limit);

    const [rows] = await pool.query(sql, params);
    res.json({ history: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/habits
router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const category = ALLOWED_CATEGORIES.has(req.body.category) ? req.body.category : 'Productivity';
    const frequency = ALLOWED_FREQUENCIES.has(req.body.frequency) ? req.body.frequency : 'daily';
    const color = /^#[0-9A-Fa-f]{6}$/.test(req.body.color || '') ? req.body.color : '#0F766E';
    const icon = String(req.body.icon || 'check-circle').slice(0, 32);
    const startDate = isValidDateStr(req.body.startDate) ? req.body.startDate : getTodayStr();
    const targetDate = isValidDateStr(req.body.targetDate) ? req.body.targetDate : null;
    const reminderEnabled = req.body.reminderEnabled ? 1 : 0;
    const reminderTime = req.body.reminderTime && /^\d{2}:\d{2}/.test(req.body.reminderTime)
      ? `${req.body.reminderTime.slice(0, 5)}:00`
      : null;

    if (name.length < 2) {
      return res.status(400).json({ error: 'Habit name must be at least 2 characters.' });
    }

    const [result] = await pool.query(
      `INSERT INTO habits
        (user_id, name, description, category, frequency, color, icon, start_date, target_date, reminder_enabled, reminder_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, name, description, category, frequency, color, icon, startDate, targetDate, reminderEnabled, reminderTime]
    );

    const [rows] = await pool.query('SELECT * FROM habits WHERE id = ?', [result.insertId]);
    const stats = calculateHabitStats(rows[0], [], getTodayStr());
    res.status(201).json({ habit: formatHabitRow(rows[0], stats, null) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/habits/:id
router.put('/:id', async (req, res, next) => {
  try {
    const habitId = Number(req.params.id);
    const [existing] = await pool.query(
      'SELECT * FROM habits WHERE id = ? AND user_id = ?',
      [habitId, req.user.id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Habit not found.' });
    }
    const curr = existing[0];

    const name = String(req.body.name ?? curr.name).trim();
    const description = String(req.body.description ?? curr.description ?? '').trim();
    const category = ALLOWED_CATEGORIES.has(req.body.category) ? req.body.category : curr.category;
    const frequency = ALLOWED_FREQUENCIES.has(req.body.frequency) ? req.body.frequency : curr.frequency;
    const color = /^#[0-9A-Fa-f]{6}$/.test(req.body.color || '') ? req.body.color : curr.color;
    const icon = String(req.body.icon ?? curr.icon).slice(0, 32);
    const startDate = isValidDateStr(req.body.startDate) ? req.body.startDate : curr.start_date;
    const targetDate = req.body.targetDate === null || req.body.targetDate === ''
      ? null
      : (isValidDateStr(req.body.targetDate) ? req.body.targetDate : curr.target_date);
    const reminderEnabled = req.body.reminderEnabled !== undefined
      ? (req.body.reminderEnabled ? 1 : 0)
      : curr.reminder_enabled;
    const reminderTime = req.body.reminderTime === null || req.body.reminderTime === ''
      ? null
      : (req.body.reminderTime && /^\d{2}:\d{2}/.test(req.body.reminderTime)
        ? `${req.body.reminderTime.slice(0, 5)}:00`
        : curr.reminder_time);

    if (name.length < 2) {
      return res.status(400).json({ error: 'Habit name must be at least 2 characters.' });
    }

    await pool.query(
      `UPDATE habits
       SET name = ?, description = ?, category = ?, frequency = ?, color = ?, icon = ?,
           start_date = ?, target_date = ?, reminder_enabled = ?, reminder_time = ?
       WHERE id = ? AND user_id = ?`,
      [name, description, category, frequency, color, icon, startDate, targetDate, reminderEnabled, reminderTime, habitId, req.user.id]
    );

    const [updated] = await pool.query('SELECT * FROM habits WHERE id = ?', [habitId]);
    const [logs] = await pool.query(
      `SELECT log_date FROM habit_logs WHERE habit_id = ? AND user_id = ? AND status = 'completed'`,
      [habitId, req.user.id]
    );
    const stats = calculateHabitStats(updated[0], logs.map((l) => l.log_date), getTodayStr());
    res.json({ habit: formatHabitRow(updated[0], stats, null) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/habits/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const habitId = Number(req.params.id);
    const [result] = await pool.query(
      'DELETE FROM habits WHERE id = ? AND user_id = ?',
      [habitId, req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Habit not found.' });
    }
    res.json({ ok: true, id: habitId });
  } catch (err) {
    next(err);
  }
});

// POST /api/habits/:id/toggle
router.post('/:id/toggle', async (req, res, next) => {
  try {
    const habitId = Number(req.params.id);
    const logDate = isValidDateStr(req.body.date) ? req.body.date : getTodayStr();
    const note = req.body.note !== undefined ? String(req.body.note).slice(0, 255) : null;

    const [habits] = await pool.query(
      'SELECT * FROM habits WHERE id = ? AND user_id = ?',
      [habitId, req.user.id]
    );
    if (habits.length === 0) {
      return res.status(404).json({ error: 'Habit not found.' });
    }
    const habit = habits[0];

    const [existing] = await pool.query(
      'SELECT id, status FROM habit_logs WHERE habit_id = ? AND user_id = ? AND log_date = ?',
      [habitId, req.user.id, logDate]
    );

    let completed;
    if (existing.length > 0 && existing[0].status === 'completed' && req.body.status !== 'completed') {
      await pool.query('DELETE FROM habit_logs WHERE id = ?', [existing[0].id]);
      completed = false;
    } else if (existing.length > 0) {
      await pool.query(
        `UPDATE habit_logs SET status = 'completed', note = COALESCE(?, note), completed_at = NOW() WHERE id = ?`,
        [note, existing[0].id]
      );
      completed = true;
    } else {
      await pool.query(
        `INSERT INTO habit_logs (habit_id, user_id, log_date, status, note, completed_at)
         VALUES (?, ?, ?, 'completed', ?, NOW())`,
        [habitId, req.user.id, logDate, note]
      );
      completed = true;
    }

    const [logs] = await pool.query(
      `SELECT log_date FROM habit_logs WHERE habit_id = ? AND user_id = ? AND status = 'completed'`,
      [habitId, req.user.id]
    );
    const stats = calculateHabitStats(habit, logs.map((l) => l.log_date), getTodayStr());

    res.json({ habitId, date: logDate, completed, stats });
  } catch (err) {
    next(err);
  }
});

// POST /api/habits/:id/reminder-state (snooze/dismiss/notified)
router.post('/:id/reminder-state', async (req, res, next) => {
  try {
    const habitId = Number(req.params.id);
    const today = getTodayStr();
    const state = ['pending', 'notified', 'snoozed', 'dismissed'].includes(req.body.state)
      ? req.body.state
      : 'dismissed';
    const snoozeMinutes = state === 'snoozed' ? Math.max(5, Math.min(120, Number(req.body.snoozeMinutes || 10))) : 0;
    const snoozeUntil = state === 'snoozed' ? new Date(Date.now() + snoozeMinutes * 60 * 1000) : null;

    await pool.query(
      `INSERT INTO reminder_events (habit_id, user_id, event_date, state, snooze_until)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE state = VALUES(state), snooze_until = VALUES(snooze_until)`,
      [habitId, req.user.id, today, state, snoozeUntil]
    );

    res.json({ ok: true, habitId, state, snoozeUntil });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
