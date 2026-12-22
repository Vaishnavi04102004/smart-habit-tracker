# Cadence — Smart Habit Tracker with Progress Analytics

A modern, responsive full-stack web application built with **HTML5, Vanilla CSS, Vanilla JavaScript, Node.js/Express, Chart.js, and MySQL**.

## Features

1. **User Registration & Authentication**
   - Secure account creation, login, and logout.
   - Passwords hashed with `bcryptjs` and persisted in MySQL.
   - Persistent `HttpOnly` cookie sessions backed by the MySQL `sessions` table (SHA-256 hashed tokens).
   - Profile management and password updates in Settings.

2. **Habit Management**
   - Full CRUD (Create, Read, Update, Delete) for **daily**, **weekly**, and **monthly** habits.
   - Configure name, description, category, color tag, start date, target date, and reminder schedules.
   - Filter by frequency, category, and real-time search.

3. **Daily & Weekly Habit Tracking**
   - One-click Today's Check-in list with streak badges.
   - Interactive 7-day **Weekly Activity Grid** (click any day cell to toggle completion).
   - Chronological **Completion History** log stored in MySQL.

4. **Progress Analytics Dashboard**
   - Daily completion trend line chart (14 / 30 day toggle).
   - Weekly consistency bar chart (last 8 weeks).
   - Monthly activity volume bar chart (last 6 months).
   - Category breakdown doughnut chart & strongest weekday bar chart.
   - Individual habit progress bars with accurate **current streak** and **longest streak** calculations.
   - Downloadable CSV progress report.

5. **Reminder Notifications**
   - Per-habit reminder times and enable/disable toggles.
   - Live client-side reminder scheduler with actionable in-app toast alerts (**Mark Done** / **Snooze 10m**).
   - Optional Web Notifications API browser alerts.
   - Header notification bell popover listing pending habits.

6. **Dashboard & Calendar Heatmap**
   - KPI summary cards: Total Habits, Completed Today, Pending Today, Best Active Streak.
   - 30-day Productivity Score ring + 14-day sparkline.
   - Interactive monthly **Activity Calendar Heatmap** — click any date to inspect and toggle habits for that day.

7. **Light & Dark Themes + Full Responsiveness**
   - Warm editorial light theme and charcoal dark theme.
   - Responsive across desktop, tablet, and mobile devices (including slide-over drawer and bottom mobile navigation bar).

## Quick Start

### Prerequisites
- Node.js 18+
- MySQL 8.0+ or MariaDB 10.6+

### Setup
```bash
npm install
cp .env.example .env
# Update DB credentials in .env

npm run db:init   # Creates smart_habit_tracker database & tables
npm run db:seed   # Seeds demo account with 60 days of history
npm start         # Starts server on http://localhost:3000
```

### Demo Account
- **Email:** `alex@cadence.app`
- **Password:** `HabitDemo2026!`
- *(Or click **Try Demo Account** directly on the sign-in screen.)*

## Project Structure
```
smart-habit-tracker/
├── sql/
│   └── schema.sql            # MySQL DDL schema
├── server/
│   ├── config/db.js          # mysql2 connection pool
│   ├── middleware/auth.js    # MySQL-backed cookie session auth
│   ├── routes/
│   │   ├── auth.js           # Auth, profile, password, demo loader
│   │   ├── habits.js         # CRUD, toggle, weekly matrix, history, reminders
│   │   └── analytics.js      # Trends, streaks, calendar heatmap, CSV export
│   ├── utils/
│   │   ├── dates.js          # UTC date helpers
│   │   └── streaks.js        # Daily/weekly/monthly streak engine
│   ├── initDb.js             # Schema initializer
│   ├── seedDb.js             # Realistic 60-day demo data seeder
│   └── index.js              # Express server entry point
└── public/
    ├── assets/auth-hero.jpg  # Minimalist morning desk artwork
    ├── css/styles.css        # Vanilla CSS design system (light/dark/responsive)
    ├── js/
    │   ├── api.js            # Fetch wrapper
    │   ├── icons.js          # Crisp inline SVG icons
    │   ├── charts.js         # Theme-aware Chart.js renderers
    │   └── app.js            # Interactive SPA controller
    └── index.html            # Semantic application shell
```
