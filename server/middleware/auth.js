const crypto = require('crypto');
const pool = require('../config/db');

const SESSION_COOKIE = 'cadence_session';
const SESSION_TTL_DAYS = 14;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createSession(userId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await pool.query(
    'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [userId, tokenHash, expiresAt]
  );

  return { rawToken, expiresAt };
}

function setSessionCookie(res, rawToken, expiresAt) {
  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.FORCE_SECURE_COOKIES === 'true',
    expires: expiresAt,
    path: '/'
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const tokenHash = hashToken(token);
    const [rows] = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.timezone, u.daily_goal_percent,
              u.theme, u.notifications_enabled, u.sound_enabled, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    if (rows.length === 0) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }

    req.user = rows[0];
    req.sessionTokenHash = tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  SESSION_COOKIE,
  hashToken,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth
};
