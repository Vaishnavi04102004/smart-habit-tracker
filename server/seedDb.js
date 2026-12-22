const bcrypt = require('bcryptjs');
const pool = require('./config/db');
const { formatDate, addDays, getTodayStr } = require('./utils/dates');

async function seedDemoForUser(conn, userId) {
  const today = getTodayStr();
  const start60 = addDays(today, -60);
  const targetFuture = addDays(today, 90);

  const demoHabits = [
    {
      name: 'Morning Hydration',
      description: 'Drink 500ml of water right after waking up before coffee.',
      category: 'Health',
      frequency: 'daily',
      color: '#0F766E',
      icon: 'droplet',
      reminder_enabled: 1,
      reminder_time: '07:15:00',
      rate: 0.92,
      doneToday: true,
      streakTail: 14
    },
    {
      name: '30-Min Strength or Run',
      description: 'Outdoor jog, kettlebell circuit, or structured cardio session.',
      category: 'Fitness',
      frequency: 'daily',
      color: '#0284C7',
      icon: 'activity',
      reminder_enabled: 1,
      reminder_time: '08:00:00',
      rate: 0.78,
      doneToday: true,
      streakTail: 6
    },
    {
      name: 'Deep Work Block',
      description: '90 uninterrupted minutes on top priority task with phone away.',
      category: 'Productivity',
      frequency: 'daily',
      color: '#1E293B',
      icon: 'target',
      reminder_enabled: 1,
      reminder_time: '10:00:00',
      rate: 0.85,
      doneToday: true,
      streakTail: 9
    },
    {
      name: 'Mindful Breathing',
      description: '10 minutes of box breathing or guided meditation to reset.',
      category: 'Mindfulness',
      frequency: 'daily',
      color: '#059669',
      icon: 'sun',
      reminder_enabled: 1,
      reminder_time: '13:30:00',
      rate: 0.72,
      doneToday: false,
      streakTail: 4
    },
    {
      name: 'Read 25 Pages',
      description: 'Non-fiction or classic literature before winding down at night.',
      category: 'Learning',
      frequency: 'daily',
      color: '#D97706',
      icon: 'book-open',
      reminder_enabled: 1,
      reminder_time: '21:15:00',
      rate: 0.8,
      doneToday: false,
      streakTail: 5
    },
    {
      name: 'Evening Mobility Stretch',
      description: '15-minute hip, shoulder, and spine decompression routine.',
      category: 'Fitness',
      frequency: 'daily',
      color: '#0D9488',
      icon: 'heart',
      reminder_enabled: 1,
      reminder_time: '20:30:00',
      rate: 0.65,
      doneToday: false,
      streakTail: 2
    },
    {
      name: 'Weekly Budget Review',
      description: 'Reconcile expenses, review savings target, and plan upcoming week.',
      category: 'Finance',
      frequency: 'weekly',
      color: '#B45309',
      icon: 'trending-up',
      reminder_enabled: 1,
      reminder_time: '18:00:00',
      rate: 0.88,
      doneToday: true,
      streakTail: 4
    },
    {
      name: 'Digital Declutter',
      description: 'Clear inbox zero, archive desktop files, and organize notes.',
      category: 'Productivity',
      frequency: 'weekly',
      color: '#475569',
      icon: 'layers',
      reminder_enabled: 0,
      reminder_time: '17:00:00',
      rate: 0.75,
      doneToday: false,
      streakTail: 2
    },
    {
      name: 'Monthly Skill Reflection',
      description: 'Audit learning progress, set next month milestones, and celebrate wins.',
      category: 'Learning',
      frequency: 'monthly',
      color: '#BE123C',
      icon: 'award',
      reminder_enabled: 1,
      reminder_time: '19:00:00',
      rate: 1.0,
      doneToday: false,
      streakTail: 2
    }
  ];

  // Clear existing demo habits for this user if reseeding
  await conn.query('DELETE FROM habits WHERE user_id = ?', [userId]);

  let seedCounter = 42;
  const rand = () => {
    seedCounter = (seedCounter * 1664525 + 1013904223) % 4294967296;
    return seedCounter / 4294967296;
  };

  for (const h of demoHabits) {
    const [res] = await conn.query(
      `INSERT INTO habits
        (user_id, name, description, category, frequency, color, icon, start_date, target_date, reminder_enabled, reminder_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        h.name,
        h.description,
        h.category,
        h.frequency,
        h.color,
        h.icon,
        start60,
        targetFuture,
        h.reminder_enabled,
        h.reminder_time
      ]
    );
    const habitId = res.insertId;

    const values = [];
    if (h.frequency === 'daily') {
      for (let i = 59; i >= 1; i--) {
        const dStr = addDays(today, -i);
        const inTail = i <= h.streakTail;
        const completed = inTail ? true : rand() < h.rate;
        if (completed) {
          values.push([habitId, userId, dStr, 'completed', null, `${dStr} ${h.reminder_time || '09:00:00'}`]);
        }
      }
      if (h.doneToday) {
        values.push([habitId, userId, today, 'completed', 'Completed right on schedule', `${today} 08:45:00`]);
      }
    } else if (h.frequency === 'weekly') {
      for (let w = 8; w >= 1; w--) {
        const dStr = addDays(today, -w * 7 + 1);
        const completed = w <= h.streakTail || rand() < h.rate;
        if (completed) {
          values.push([habitId, userId, dStr, 'completed', 'Weekly check-in completed', `${dStr} 18:10:00`]);
        }
      }
      if (h.doneToday) {
        values.push([habitId, userId, today, 'completed', 'Reviewed monthly spending', `${today} 09:20:00`]);
      }
    } else if (h.frequency === 'monthly') {
      const d1 = addDays(today, -35);
      const d2 = addDays(today, -60);
      values.push([habitId, userId, d2, 'completed', 'Reviewed October goals', `${d2} 19:05:00`]);
      values.push([habitId, userId, d1, 'completed', 'Reviewed November milestones', `${d1} 19:12:00`]);
    }

    if (values.length > 0) {
      await conn.query(
        `INSERT INTO habit_logs (habit_id, user_id, log_date, status, note, completed_at)
         VALUES ?`,
        [values]
      );
    }
  }
}

async function seedDb() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const demoEmail = 'alex@cadence.app';
    const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [demoEmail]);
    let userId;

    if (existing.length > 0) {
      userId = existing[0].id;
      console.log(`Demo user ${demoEmail} already exists (id=${userId}), refreshing demo habits...`);
    } else {
      const hash = await bcrypt.hash('HabitDemo2026!', 10);
      const [res] = await conn.query(
        `INSERT INTO users (full_name, email, password_hash, timezone, daily_goal_percent, theme, notifications_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['Alex Morgan', demoEmail, hash, 'UTC', 80, 'light', 1]
      );
      userId = res.insertId;
      console.log(`Created demo user ${demoEmail} (id=${userId})`);
    }

    await seedDemoForUser(conn, userId);
    await conn.commit();
    console.log('Seed data populated successfully.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

if (require.main === module) {
  seedDb()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Failed to seed DB:', err);
      process.exit(1);
    });
}

module.exports = { seedDb, seedDemoForUser };
