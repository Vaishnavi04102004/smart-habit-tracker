const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const {
  createSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  SESSION_COOKIE,
  hashToken
} = require('../middleware/auth');
const { seedDemoForUser } = require('../seedDb');

const router = express.Router();

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function sanitizeUser(u) {
  return {
    id: u.id,
    fullName: u.full_name,
    email: u.email,
    timezone: u.timezone,
    dailyGoalPercent: Number(u.daily_goal_percent),
    theme: u.theme,
    notificationsEnabled: Boolean(u.notifications_enabled),
    soundEnabled: Boolean(u.sound_enabled),
    createdAt: u.created_at
  };
}

// POST /api/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, timezone, daily_goal_percent, theme, notifications_enabled)
       VALUES (?, ?, ?, 'UTC', 80, 'light', 1)`,
      [fullName, email, hash]
    );

    const userId = result.insertId;
    const { rawToken, expiresAt } = await createSession(userId);
    setSessionCookie(res, rawToken, expiresAt);

    const [rows] = await pool.query(
      `SELECT id, full_name, email, timezone, daily_goal_percent, theme,
              notifications_enabled, sound_enabled, created_at
       FROM users WHERE id = ?`,
      [userId]
    );

    res.status(201).json({ user: sanitizeUser(rows[0]) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Please enter both email and password.' });
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, email, password_hash, timezone, daily_goal_percent,
              theme, notifications_enabled, sound_enabled, created_at
       FROM users WHERE email = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { rawToken, expiresAt } = await createSession(user.id);
    setSessionCookie(res, rawToken, expiresAt);

    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      await pool.query('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

// PUT /api/auth/profile
router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName ?? req.user.full_name).trim();
    const email = String(req.body.email ?? req.user.email).trim().toLowerCase();
    const dailyGoal = Math.max(10, Math.min(100, Number(req.body.dailyGoalPercent ?? req.user.daily_goal_percent)));
    const theme = req.body.theme === 'dark' ? 'dark' : req.body.theme === 'light' ? 'light' : req.user.theme;
    const notificationsEnabled = req.body.notificationsEnabled !== undefined
      ? (req.body.notificationsEnabled ? 1 : 0)
      : req.user.notifications_enabled;
    const soundEnabled = req.body.soundEnabled !== undefined
      ? (req.body.soundEnabled ? 1 : 0)
      : req.user.sound_enabled;

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    if (email !== req.user.email) {
      const [taken] = await pool.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, req.user.id]);
      if (taken.length > 0) {
        return res.status(409).json({ error: 'That email is already in use.' });
      }
    }

    await pool.query(
      `UPDATE users
       SET full_name = ?, email = ?, daily_goal_percent = ?, theme = ?,
           notifications_enabled = ?, sound_enabled = ?
       WHERE id = ?`,
      [fullName, email, dailyGoal, theme, notificationsEnabled, soundEnabled, req.user.id]
    );

    const [rows] = await pool.query(
      `SELECT id, full_name, email, timezone, daily_goal_percent, theme,
              notifications_enabled, sound_enabled, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );

    res.json({ user: sanitizeUser(rows[0]) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/auth/password
router.put('/password', requireAuth, async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/load-demo (lets a brand-new user optionally populate sample habits)
router.post('/load-demo', requireAuth, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await seedDemoForUser(conn, req.user.id);
    await conn.commit();
    res.json({ ok: true, message: 'Sample habits loaded successfully.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

module.exports = router;
