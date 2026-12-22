(function () {
  const state = {
    user: null,
    view: 'dashboard',
    habits: [],
    analytics: null,
    analyticsRange: 30,
    dashFilter: 'all',
    habitSubtab: 'list',
    calMonth: null,
    selectedDate: null,
    weekStart: null,
    today: null,
    deletingHabitId: null,
    notifiedKeys: new Set(),
    reminderTimer: null
  };

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: '' },
    habits: { title: 'My Habits', subtitle: 'Create, organize, and track daily, weekly & monthly routines' },
    analytics: { title: 'Progress Analytics', subtitle: 'Visual insights into consistency, trends, and streaks' },
    reminders: { title: 'Reminders', subtitle: 'Stay on schedule with pending habit notifications' },
    settings: { title: 'Settings', subtitle: 'Manage your profile, appearance, and notifications' }
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatPrettyDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    });
  }

  function formatMonthTitle(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function shiftMonth(monthKey, delta) {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  function addDaysStr(dateStr, delta) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return dt.toISOString().slice(0, 10);
  }

  function getLocalTodayStr() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  function initials(name) {
    return String(name || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
  }

  // ================= TOASTS =================
  function showToast({ title, message, type = 'success', duration = 4000, actions = [] }) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <div class="toast-dot"></div>
      <div class="toast-content">
        <strong>${escapeHtml(title)}</strong>
        ${message ? `<p>${escapeHtml(message)}</p>` : ''}
        ${actions.length ? `<div class="toast-actions"></div>` : ''}
      </div>
    `;
    if (actions.length) {
      const wrap = el.querySelector('.toast-actions');
      actions.forEach((act) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn btn-sm ${act.primary ? 'btn-primary' : 'btn-secondary'}`;
        b.textContent = act.label;
        b.addEventListener('click', () => {
          act.onClick();
          el.remove();
        });
        wrap.appendChild(b);
      });
    }
    container.appendChild(el);
    if (duration > 0) {
      setTimeout(() => el.remove(), duration);
    }
  }

  // ================= THEME =================
  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    const moon = document.querySelector('.icon-moon');
    const sun = document.querySelector('.icon-sun');
    if (moon && sun) {
      moon.classList.toggle('hidden', mode === 'dark');
      sun.classList.toggle('hidden', mode === 'light');
    }
    const darkToggle = $('set-dark-theme');
    if (darkToggle) darkToggle.checked = mode === 'dark';

    // Re-render charts so grid/tick colors match theme
    if (state.analytics) {
      HabitCharts.renderDashboardMini(state.analytics.dailyTrend);
      if (state.view === 'analytics') HabitCharts.renderAnalytics(state.analytics);
    }
  }

  // ================= NAVIGATION =================
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      if (btn.classList.contains('nav-item') || btn.classList.contains('mb-item')) {
        btn.classList.toggle('active', btn.dataset.nav === viewName);
      }
    });

    const meta = VIEW_META[viewName] || VIEW_META.dashboard;
    $('page-title').textContent = meta.title;
    $('page-subtitle').textContent = viewName === 'dashboard'
      ? formatPrettyDate(state.today || getLocalTodayStr())
      : meta.subtitle;

    // Close mobile sidebar
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.add('hidden');

    if (viewName === 'analytics' && state.analytics) {
      setTimeout(() => HabitCharts.renderAnalytics(state.analytics), 30);
    } else if (viewName === 'habits') {
      if (state.habitSubtab === 'weekly') loadWeeklyMatrix();
      else if (state.habitSubtab === 'history') loadHistoryTable();
      else renderHabitsGrid();
    } else if (viewName === 'reminders') {
      renderRemindersView();
    } else if (viewName === 'settings') {
      populateSettings();
    }
  }

  // ================= DATA LOADING =================
  async function refreshAll() {
    try {
      const [habRes, anaRes] = await Promise.all([
        API.getHabits(),
        API.getAnalytics(state.analyticsRange)
      ]);
      state.habits = habRes.habits;
      state.today = anaRes.today;
      state.analytics = anaRes;

      if (!state.calMonth) state.calMonth = anaRes.today.slice(0, 7);
      if (!state.selectedDate) state.selectedDate = anaRes.today;

      updateUserBadges();
      renderDashboard();
      renderHabitsGrid();
      renderRemindersView();
      renderNotificationsPopover();

      if (state.view === 'analytics') {
        HabitCharts.renderAnalytics(anaRes);
        renderHabitBars(anaRes.habitProgress);
      } else {
        renderHabitBars(anaRes.habitProgress);
      }

      if (state.view === 'habits' && state.habitSubtab === 'weekly') {
        loadWeeklyMatrix();
      } else if (state.view === 'habits' && state.habitSubtab === 'history') {
        loadHistoryTable();
      }

      await Promise.all([
        loadCalendar(state.calMonth),
        loadCalendarDay(state.selectedDate)
      ]);
    } catch (err) {
      if (err.status === 401) {
        showAuthView();
      } else {
        showToast({ title: 'Could not sync data', message: err.message, type: 'error' });
      }
    }
  }

  function updateUserBadges() {
    if (!state.user || !state.analytics) return;
    $('user-name-label').textContent = state.user.fullName;
    $('user-email-label').textContent = state.user.email;
    $('user-avatar').textContent = initials(state.user.fullName);

    const s = state.analytics.summary;
    $('sidebar-pending-badge').textContent = s.pendingToday;
    $('sidebar-goal-pct').textContent = `${s.todayCompletionPct}%`;
    $('sidebar-goal-bar').style.width = `${s.todayCompletionPct}%`;

    const dot = $('notif-dot');
    if (s.pendingToday > 0) {
      dot.textContent = s.pendingToday;
      dot.classList.remove('hidden');
    } else {
      dot.classList.add('hidden');
    }
  }

  // ================= DASHBOARD RENDER =================
  function renderDashboard() {
    if (!state.analytics) return;
    const s = state.analytics.summary;

    $('page-subtitle').textContent = state.view === 'dashboard'
      ? formatPrettyDate(state.today)
      : (VIEW_META[state.view]?.subtitle || '');

    $('kpi-total').textContent = s.totalHabits;
    $('kpi-total-meta').textContent = `${s.dailyHabitsCount} daily • ${s.totalHabits - s.dailyHabitsCount} weekly/monthly`;

    $('kpi-completed').textContent = s.completedToday;
    $('kpi-completed-meta').textContent = `${s.todayCompletionPct}% completion rate`;

    $('kpi-pending').textContent = s.pendingToday;
    $('kpi-pending-meta').textContent = s.pendingToday === 0 && s.totalHabits > 0
      ? 'All caught up today!'
      : 'Remaining check-ins';

    $('kpi-streak').textContent = s.bestActiveStreak;
    $('kpi-streak-meta').textContent = `Longest ever: ${s.longestEverStreak} days`;

    // Score Ring
    const pct = s.productivityScore;
    const circ = 314.16;
    const offset = circ - (circ * pct) / 100;
    $('score-ring-arc').style.strokeDashoffset = offset;
    $('score-ring-value').textContent = `${pct}%`;
    $('score-total-logs').textContent = s.totalLogs;
    $('score-target-goal').textContent = `${state.user?.dailyGoalPercent || 80}%`;

    HabitCharts.renderDashboardMini(state.analytics.dailyTrend);

    // Checklist
    const listEl = $('dash-habit-list');
    let filtered = state.habits;
    if (state.dashFilter === 'pending') filtered = state.habits.filter((h) => !h.stats.completedToday);
    if (state.dashFilter === 'completed') filtered = state.habits.filter((h) => h.stats.completedToday);

    if (state.habits.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>No habits yet</h3>
          <p>Start building momentum by adding your first daily, weekly, or monthly habit.</p>
          <button type="button" class="btn btn-primary btn-sm" id="empty-add-habit-btn">+ Create First Habit</button>
        </div>`;
      $('empty-add-habit-btn')?.addEventListener('click', () => openHabitModal());
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>${state.dashFilter === 'pending' ? 'Nothing pending!' : 'No completed habits yet'}</h3>
          <p>${state.dashFilter === 'pending' ? 'You completed every active habit for today.' : 'Check off a habit to start your streak.'}</p>
        </div>`;
      return;
    }

    listEl.innerHTML = filtered.map((h) => {
      const done = h.stats.completedToday;
      const unit = h.frequency === 'daily' ? 'd' : h.frequency === 'weekly' ? 'w' : 'mo';
      return `
        <div class="check-row ${done ? 'done' : ''}" data-habit-id="${h.id}">
          <button type="button" class="check-btn ${done ? 'checked' : ''}" data-toggle-id="${h.id}" aria-label="Mark ${escapeHtml(h.name)} ${done ? 'pending' : 'completed'}">
            ${done ? Icons.check : ''}
          </button>
          <div class="check-info">
            <div class="check-name">
              <span style="width:8px;height:8px;border-radius:50%;background:${escapeHtml(h.color)};flex-shrink:0;"></span>
              <span class="check-name-text">${escapeHtml(h.name)}</span>
            </div>
            <div class="check-meta">
              <span class="cat-tag">${escapeHtml(h.category)}</span>
              <span class="freq-badge">${escapeHtml(h.frequency)}</span>
              ${h.reminderEnabled && h.reminderTime ? `<span>${Icons.bell} ${escapeHtml(h.reminderTime)}</span>` : ''}
            </div>
          </div>
          <div class="streak-chip" title="Current streak">
            ${Icons.flame} ${h.stats.currentStreak}${unit}
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-toggle-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleToggleHabit(Number(btn.dataset.toggleId), state.today));
    });
  }

  async function handleToggleHabit(habitId, dateStr) {
    try {
      const res = await API.toggleHabit(habitId, dateStr);
      const h = state.habits.find((item) => item.id === habitId);
      if (res.completed) {
        showToast({
          title: 'Habit completed!',
          message: h ? `${h.name} — ${res.stats.currentStreak} streak` : 'Nice work staying consistent.',
          type: 'success',
          duration: 2400
        });
      }
      await refreshAll();
    } catch (err) {
      showToast({ title: 'Update failed', message: err.message, type: 'error' });
    }
  }

  // ================= CALENDAR =================
  async function loadCalendar(monthKey) {
    try {
      const data = await API.getCalendar(monthKey);
      $('cal-month-label').textContent = formatMonthTitle(data.month);
      const grid = $('calendar-grid');
      const cells = [];

      for (let i = 0; i < data.firstWeekday; i++) {
        cells.push('<div class="cal-cell empty"></div>');
      }
      for (const d of data.days) {
        const isToday = d.date === data.today;
        const isSel = d.date === state.selectedDate;
        cells.push(`
          <button type="button"
            class="cal-cell lv-${d.level} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}"
            data-cal-date="${d.date}"
            title="${d.date}: ${d.completed} completed (${d.percentage}%)">
            <span>${d.day}</span>
            ${d.completed > 0 ? `<small>${d.completed}</small>` : ''}
          </button>
        `);
      }
      grid.innerHTML = cells.join('');

      grid.querySelectorAll('[data-cal-date]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedDate = btn.dataset.calDate;
          grid.querySelectorAll('.cal-cell').forEach((c) => c.classList.remove('selected'));
          btn.classList.add('selected');
          loadCalendarDay(state.selectedDate);
        });
      });
    } catch (err) {
      console.error('Calendar load error', err);
    }
  }

  async function loadCalendarDay(dateStr) {
    try {
      const data = await API.getCalendarDay(dateStr);
      const doneCount = data.habits.filter((h) => h.completed).length;
      $('day-detail-title').textContent = dateStr === state.today ? 'Today' : formatPrettyDate(dateStr);
      $('day-detail-subtitle').textContent = `${doneCount} of ${data.habits.length} habits completed`;

      const list = $('day-detail-list');
      if (data.habits.length === 0) {
        list.innerHTML = '<div class="empty-state"><p>No habits scheduled.</p></div>';
        return;
      }
      list.innerHTML = data.habits.map((h) => `
        <div class="day-item">
          <button type="button" class="check-btn ${h.completed ? 'checked' : ''}" data-day-toggle="${h.id}" aria-label="Toggle ${escapeHtml(h.name)} on ${dateStr}">
            ${h.completed ? Icons.check : ''}
          </button>
          <div style="flex:1;min-width:0;">
            <strong style="font-size:13.2px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(h.name)}</strong>
            <span style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(h.category)} • ${escapeHtml(h.frequency)}</span>
          </div>
          <span class="status-pill ${h.completed ? 'done' : 'pending'}">${h.completed ? 'Done' : 'Pending'}</span>
        </div>
      `).join('');

      list.querySelectorAll('[data-day-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => handleToggleHabit(Number(btn.dataset.dayToggle), dateStr));
      });
    } catch (err) {
      console.error('Day detail load error', err);
    }
  }

  // ================= HABITS MANAGEMENT =================
  function renderHabitsGrid() {
    const grid = $('habits-cards-grid');
    if (!grid) return;
    const search = ($('habit-search-input')?.value || '').trim().toLowerCase();
    const freq = $('habit-freq-filter')?.value || 'all';
    const cat = $('habit-cat-filter')?.value || 'all';

    let items = state.habits.slice();
    if (freq !== 'all') items = items.filter((h) => h.frequency === freq);
    if (cat !== 'all') items = items.filter((h) => h.category === cat);
    if (search) {
      items = items.filter((h) =>
        h.name.toLowerCase().includes(search) || h.description.toLowerCase().includes(search)
      );
    }

    if (items.length === 0) {
      grid.innerHTML = `
        <div class="card empty-state" style="grid-column:1/-1;">
          <h3>No matching habits found</h3>
          <p>Try clearing your filters or create a new habit to track.</p>
          <button type="button" class="btn btn-primary btn-sm" id="grid-add-btn">+ New Habit</button>
        </div>`;
      $('grid-add-btn')?.addEventListener('click', () => openHabitModal());
      return;
    }

    grid.innerHTML = items.map((h) => {
      const done = h.stats.completedToday;
      const unit = h.frequency === 'daily' ? 'd' : h.frequency === 'weekly' ? 'w' : 'mo';
      return `
        <article class="habit-card">
          <div class="habit-card-top">
            <div class="habit-color-icon" style="background:${escapeHtml(h.color)};">
              ${window.categoryIcon(h.category)}
            </div>
            <div class="habit-card-title">
              <h3>${escapeHtml(h.name)}</h3>
              <div class="habit-card-tags" style="margin-top:4px;">
                <span class="cat-tag">${escapeHtml(h.category)}</span>
                <span class="freq-badge">${escapeHtml(h.frequency)}</span>
              </div>
            </div>
          </div>
          <p class="habit-card-desc">${escapeHtml(h.description || 'No description added yet.')}</p>
          <div>
            <div class="habit-card-stats">
              <span>Consistency: <strong>${h.stats.completionRate}%</strong></span>
              <span class="streak-chip">${Icons.flame} ${h.stats.currentStreak}${unit} (best ${h.stats.longestStreak}${unit})</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${h.stats.completionRate}%;background:${escapeHtml(h.color)};"></div>
            </div>
          </div>
          <div class="habit-card-footer">
            <button type="button" class="btn btn-sm ${done ? 'btn-secondary' : 'btn-primary'}" data-card-toggle="${h.id}">
              ${done ? 'Completed ✓' : 'Mark Done'}
            </button>
            <div class="habit-card-actions">
              <button type="button" class="icon-btn" title="Edit habit" aria-label="Edit ${escapeHtml(h.name)}" data-edit-id="${h.id}">${Icons.edit}</button>
              <button type="button" class="icon-btn" title="Delete habit" aria-label="Delete ${escapeHtml(h.name)}" data-delete-id="${h.id}">${Icons.trash}</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-card-toggle]').forEach((b) =>
      b.addEventListener('click', () => handleToggleHabit(Number(b.dataset.cardToggle), state.today))
    );
    grid.querySelectorAll('[data-edit-id]').forEach((b) =>
      b.addEventListener('click', () => {
        const habit = state.habits.find((x) => x.id === Number(b.dataset.editId));
        if (habit) openHabitModal(habit);
      })
    );
    grid.querySelectorAll('[data-delete-id]').forEach((b) =>
      b.addEventListener('click', () => {
        const habit = state.habits.find((x) => x.id === Number(b.dataset.deleteId));
        if (habit) openDeleteModal(habit);
      })
    );
  }

  async function loadWeeklyMatrix() {
    try {
      const data = await API.getWeekly(state.weekStart);
      state.weekStart = data.weekStart;
      $('week-range-label').textContent = `${data.weekStart.slice(5)} — ${data.weekEnd.slice(5)}`;

      const table = $('weekly-matrix-table');
      if (data.rows.length === 0) {
        table.innerHTML = '<tbody><tr><td style="text-align:center;padding:30px;color:var(--text-muted);">No habits to display yet.</td></tr></tbody>';
        return;
      }

      const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const thead = `
        <thead>
          <tr>
            <th>Habit</th>
            ${data.days.map((d, i) => `<th class="day-col">${dayNames[i]}<br><span style="font-weight:500;">${d.slice(8)}</span></th>`).join('')}
            <th class="day-col">Rate</th>
          </tr>
        </thead>
      `;

      const tbody = `
        <tbody>
          ${data.rows.map((r) => {
            const doneCount = r.days.filter((d) => d.completed).length;
            const pct = Math.round((doneCount / 7) * 100);
            return `
              <tr>
                <td>
                  <strong style="display:flex;align-items:center;gap:8px;">
                    <span style="width:8px;height:8px;border-radius:50%;background:${escapeHtml(r.color)};"></span>
                    ${escapeHtml(r.name)}
                  </strong>
                  <span style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(r.category)} • ${escapeHtml(r.frequency)}</span>
                </td>
                ${r.days.map((d) => `
                  <td class="day-col">
                    <button type="button" class="matrix-btn ${d.completed ? 'done' : ''}"
                      data-matrix-habit="${r.id}" data-matrix-date="${d.date}"
                      aria-label="Toggle ${escapeHtml(r.name)} on ${d.date}">
                      ${Icons.check}
                    </button>
                  </td>
                `).join('')}
                <td class="day-col" style="font-variant-numeric:tabular-nums;font-weight:600;">${pct}%</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      `;

      table.innerHTML = thead + tbody;
      table.querySelectorAll('[data-matrix-habit]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await handleToggleHabit(Number(btn.dataset.matrixHabit), btn.dataset.matrixDate);
        });
      });
    } catch (err) {
      showToast({ title: 'Could not load weekly grid', message: err.message, type: 'error' });
    }
  }

  async function loadHistoryTable() {
    try {
      const data = await API.getHistory(60);
      const tbody = $('history-table-body');
      if (data.history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--text-muted);">No completion history recorded yet.</td></tr>';
        return;
      }
      tbody.innerHTML = data.history.map((row) => `
        <tr>
          <td style="font-variant-numeric:tabular-nums;font-weight:500;">${escapeHtml(row.log_date)}</td>
          <td>
            <span style="display:inline-flex;align-items:center;gap:7px;font-weight:600;">
              <span style="width:8px;height:8px;border-radius:50%;background:${escapeHtml(row.color)};"></span>
              ${escapeHtml(row.habit_name)}
            </span>
          </td>
          <td>${escapeHtml(row.category)}</td>
          <td style="text-transform:capitalize;">${escapeHtml(row.frequency)}</td>
          <td style="color:var(--text-muted);">${escapeHtml(row.note || '—')}</td>
          <td><span class="status-pill done">${escapeHtml(row.status)}</span></td>
        </tr>
      `).join('');
    } catch (err) {
      showToast({ title: 'Could not load history', message: err.message, type: 'error' });
    }
  }

  // ================= ANALYTICS BARS =================
  function renderHabitBars(list = []) {
    const container = $('analytics-habit-bars');
    if (!container) return;
    if (list.length === 0) {
      container.innerHTML = '<div class="empty-state"><p>Add habits to view completion bars and streaks.</p></div>';
      return;
    }
    container.innerHTML = list.map((h) => {
      const unit = h.frequency === 'daily' ? 'd' : h.frequency === 'weekly' ? 'w' : 'mo';
      return `
        <div class="hbar-item">
          <div class="hbar-head">
            <span class="hbar-name">
              <span class="hbar-dot" style="background:${escapeHtml(h.color)};"></span>
              ${escapeHtml(h.name)}
            </span>
            <span class="hbar-stats">
              <span class="streak-chip">${Icons.flame} ${h.currentStreak}${unit} / best ${h.longestStreak}${unit}</span>
              <strong style="color:var(--text-primary);">${h.completionRate}%</strong>
            </span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${h.completionRate}%;background:${escapeHtml(h.color)};"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // ================= REMINDERS & NOTIFICATIONS =================
  function renderNotificationsPopover() {
    const list = $('notif-popover-list');
    const pending = state.habits.filter((h) => !h.stats.completedToday);
    if (pending.length === 0) {
      list.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:12.5px;">Every habit is completed today!</div>';
      return;
    }
    list.innerHTML = pending.slice(0, 6).map((h) => `
      <div class="popover-item">
        <span class="dot" style="background:${escapeHtml(h.color)};"></span>
        <div class="popover-item-info">
          <strong>${escapeHtml(h.name)}</strong>
          <span>${h.reminderTime ? 'Reminder at ' + h.reminderTime : h.frequency}</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-pop-done="${h.id}" style="padding:5px 9px;font-size:11.5px;">Done</button>
      </div>
    `).join('');

    list.querySelectorAll('[data-pop-done]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        handleToggleHabit(Number(b.dataset.popDone), state.today);
      });
    });
  }

  function renderRemindersView() {
    const pendingList = $('reminders-pending-list');
    const schedList = $('reminders-schedule-list');
    if (!pendingList || !schedList) return;

    const pending = state.habits.filter((h) => !h.stats.completedToday);
    if (pending.length === 0) {
      pendingList.innerHTML = '<div class="empty-state"><h3>All clear!</h3><p>No pending habits need attention right now.</p></div>';
    } else {
      pendingList.innerHTML = pending.map((h) => `
        <div class="rem-row">
          <div class="rem-info">
            <strong>${escapeHtml(h.name)}</strong>
            <span>${h.reminderEnabled && h.reminderTime ? `Scheduled for ${h.reminderTime}` : 'No specific time set'} • ${escapeHtml(h.category)}</span>
          </div>
          <div class="rem-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-snooze="${h.id}">Snooze</button>
            <button type="button" class="btn btn-sm btn-primary" data-rem-done="${h.id}">Done</button>
          </div>
        </div>
      `).join('');

      pendingList.querySelectorAll('[data-rem-done]').forEach((b) =>
        b.addEventListener('click', () => handleToggleHabit(Number(b.dataset.remDone), state.today))
      );
      pendingList.querySelectorAll('[data-snooze]').forEach((b) =>
        b.addEventListener('click', async () => {
          const id = Number(b.dataset.snooze);
          await API.setReminderState(id, 'snoozed', 10);
          showToast({ title: 'Reminder snoozed', message: 'We will remind you again in 10 minutes.', type: 'warn' });
        })
      );
    }

    if (state.habits.length === 0) {
      schedList.innerHTML = '<div class="empty-state"><p>Create a habit to configure reminder times.</p></div>';
    } else {
      schedList.innerHTML = state.habits.map((h) => `
        <div class="rem-row">
          <div class="rem-info">
            <strong>${escapeHtml(h.name)}</strong>
            <span>${h.reminderEnabled && h.reminderTime ? `Alert at ${h.reminderTime}` : 'Reminder paused'} • ${escapeHtml(h.frequency)}</span>
          </div>
          <div class="rem-actions">
            <button type="button" class="icon-btn" title="Edit reminder" data-rem-edit="${h.id}">${Icons.edit}</button>
            <label class="switch" title="Toggle reminder">
              <input type="checkbox" data-rem-toggle="${h.id}" ${h.reminderEnabled ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
        </div>
      `).join('');

      schedList.querySelectorAll('[data-rem-edit]').forEach((b) =>
        b.addEventListener('click', () => {
          const h = state.habits.find((x) => x.id === Number(b.dataset.remEdit));
          if (h) openHabitModal(h);
        })
      );
      schedList.querySelectorAll('[data-rem-toggle]').forEach((chk) =>
        chk.addEventListener('change', async () => {
          const id = Number(chk.dataset.remToggle);
          await API.updateHabit(id, { reminderEnabled: chk.checked });
          showToast({ title: chk.checked ? 'Reminder enabled' : 'Reminder paused', duration: 2000 });
          refreshAll();
        })
      );
    }
  }

  function startReminderScheduler() {
    if (state.reminderTimer) clearInterval(state.reminderTimer);
    state.reminderTimer = setInterval(() => {
      if (!state.user || !state.user.notificationsEnabled) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      state.habits.forEach((h) => {
        if (h.reminderEnabled && h.reminderTime === hhmm && !h.stats.completedToday) {
          const key = `${h.id}:${state.today}:${hhmm}`;
          if (state.notifiedKeys.has(key)) return;
          state.notifiedKeys.add(key);
          fireReminderAlert(h);
        }
      });
    }, 25000);
  }

  function fireReminderAlert(habit) {
    showToast({
      title: `Reminder: ${habit.name}`,
      message: `${habit.category} habit is still pending today.`,
      type: 'warn',
      duration: 9000,
      actions: [
        { label: 'Mark Done', primary: true, onClick: () => handleToggleHabit(habit.id, state.today) },
        { label: 'Snooze 10m', onClick: () => API.setReminderState(habit.id, 'snoozed', 10) }
      ]
    });

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`Cadence Reminder: ${habit.name}`, {
        body: habit.description || 'Keep your streak going today!'
      });
    }
  }

  // ================= MODALS =================
  let selectedColor = '#0F766E';

  function openHabitModal(habit = null) {
    $('habit-form-error').classList.add('hidden');
    $('habit-modal-title').textContent = habit ? 'Edit Habit' : 'Create New Habit';
    $('habit-save-btn').textContent = habit ? 'Save Changes' : 'Create Habit';
    $('habit-id').value = habit ? habit.id : '';
    $('habit-name').value = habit ? habit.name : '';
    $('habit-desc').value = habit ? habit.description : '';
    $('habit-category').value = habit ? habit.category : 'Productivity';
    $('habit-frequency').value = habit ? habit.frequency : 'daily';
    $('habit-start-date').value = habit ? habit.startDate : (state.today || getLocalTodayStr());
    $('habit-target-date').value = habit && habit.targetDate ? habit.targetDate : '';
    $('habit-rem-enabled').checked = habit ? habit.reminderEnabled : false;
    $('habit-rem-time').value = habit && habit.reminderTime ? habit.reminderTime : '09:00';
    $('habit-rem-time-wrap').classList.toggle('hidden', !$('habit-rem-enabled').checked);

    selectedColor = habit ? habit.color : '#0F766E';
    document.querySelectorAll('#color-swatches .swatch').forEach((s) => {
      s.classList.toggle('active', s.dataset.color.toLowerCase() === selectedColor.toLowerCase());
    });

    $('habit-modal').classList.remove('hidden');
    setTimeout(() => $('habit-name').focus(), 60);
  }

  function closeHabitModal() {
    $('habit-modal').classList.add('hidden');
  }

  function openDeleteModal(habit) {
    state.deletingHabitId = habit.id;
    $('delete-habit-name').textContent = habit.name;
    $('delete-modal').classList.remove('hidden');
  }

  function closeDeleteModal() {
    state.deletingHabitId = null;
    $('delete-modal').classList.add('hidden');
  }

  // ================= SETTINGS =================
  function populateSettings() {
    if (!state.user) return;
    $('set-name').value = state.user.fullName;
    $('set-email').value = state.user.email;
    $('set-goal').value = state.user.dailyGoalPercent;
    $('set-goal-val').textContent = state.user.dailyGoalPercent;
    $('set-notifs').checked = state.user.notificationsEnabled;
    $('set-dark-theme').checked = state.user.theme === 'dark';
  }

  // ================= AUTH VIEWS =================
  function showAuthView() {
    state.user = null;
    $('boot-loader').classList.add('hidden');
    $('app-shell').classList.add('hidden');
    $('auth-view').classList.remove('hidden');
  }

  function showAppShell(user) {
    state.user = user;
    applyTheme(user.theme);
    $('boot-loader').classList.add('hidden');
    $('auth-view').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    populateSettings();
    refreshAll();
    startReminderScheduler();
  }

  function setAuthMode(mode) {
    const isLogin = mode === 'login';
    $('tab-login').classList.toggle('active', isLogin);
    $('tab-register').classList.toggle('active', !isLogin);
    $('login-form').classList.toggle('hidden', !isLogin);
    $('register-form').classList.toggle('hidden', isLogin);
    $('auth-title').textContent = isLogin ? 'Welcome back' : 'Create your account';
    $('auth-subtitle').textContent = isLogin
      ? 'Sign in to review your habits and keep your streaks alive.'
      : 'Start building consistent routines with visual analytics.';
    $('auth-error').classList.add('hidden');
  }

  function downloadCsvReport() {
    window.location.href = '/api/analytics/export';
  }

  // ================= EVENT BINDINGS =================
  function bindEvents() {
    // Auth tabs
    $('tab-login').addEventListener('click', () => setAuthMode('login'));
    $('tab-register').addEventListener('click', () => setAuthMode('register'));

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').classList.add('hidden');
      const btn = $('login-submit');
      btn.disabled = true;
      try {
        const res = await API.login({
          email: $('login-email').value,
          password: $('login-password').value
        });
        showAppShell(res.user);
      } catch (err) {
        $('auth-error').textContent = err.message;
        $('auth-error').classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });

    $('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').classList.add('hidden');
      const btn = $('reg-submit');
      btn.disabled = true;
      try {
        const res = await API.register({
          fullName: $('reg-name').value,
          email: $('reg-email').value,
          password: $('reg-password').value
        });
        showAppShell(res.user);
        showToast({ title: 'Welcome to Cadence!', message: 'Create your first habit or load sample routines in Settings.' });
      } catch (err) {
        $('auth-error').textContent = err.message;
        $('auth-error').classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });

    $('demo-login-btn').addEventListener('click', async () => {
      $('demo-login-btn').disabled = true;
      $('auth-error').classList.add('hidden');
      try {
        const res = await API.login({ email: 'alex@cadence.app', password: 'HabitDemo2026!' });
        showAppShell(res.user);
      } catch (err) {
        $('auth-error').textContent = err.message;
        $('auth-error').classList.remove('hidden');
      } finally {
        $('demo-login-btn').disabled = false;
      }
    });

    $('logout-btn').addEventListener('click', async () => {
      await API.logout();
      if (state.reminderTimer) clearInterval(state.reminderTimer);
      showAuthView();
    });

    // Navigation
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(el.dataset.nav);
      });
    });

    // Mobile drawer
    $('menu-open-btn').addEventListener('click', () => {
      $('sidebar').classList.add('open');
      $('sidebar-backdrop').classList.remove('hidden');
    });
    const closeSidebar = () => {
      $('sidebar').classList.remove('open');
      $('sidebar-backdrop').classList.add('hidden');
    };
    $('sidebar-close-btn').addEventListener('click', closeSidebar);
    $('sidebar-backdrop').addEventListener('click', closeSidebar);

    // Theme quick toggle
    $('theme-toggle-btn').addEventListener('click', async () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      if (state.user) {
        state.user.theme = next;
        API.updateProfile({ theme: next }).catch(() => {});
      }
    });

    // Notification popover
    $('notif-bell-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('notif-popover');
      const open = pop.classList.toggle('hidden');
      $('notif-bell-btn').setAttribute('aria-expanded', String(!open));
    });
    $('popover-view-all').addEventListener('click', () => {
      $('notif-popover').classList.add('hidden');
      switchView('reminders');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.notif-wrap')) {
        $('notif-popover').classList.add('hidden');
      }
    });

    // New Habit CTA
    $('new-habit-btn').addEventListener('click', () => openHabitModal());

    // Dashboard filter pills
    document.querySelectorAll('#dash-filter-pills .pill').forEach((p) => {
      p.addEventListener('click', () => {
        document.querySelectorAll('#dash-filter-pills .pill').forEach((x) => x.classList.remove('active'));
        p.classList.add('active');
        state.dashFilter = p.dataset.filter;
        renderDashboard();
      });
    });

    // Calendar nav
    $('cal-prev-btn').addEventListener('click', () => {
      state.calMonth = shiftMonth(state.calMonth, -1);
      loadCalendar(state.calMonth);
    });
    $('cal-next-btn').addEventListener('click', () => {
      state.calMonth = shiftMonth(state.calMonth, 1);
      loadCalendar(state.calMonth);
    });

    // Habits subtabs
    document.querySelectorAll('[data-habittab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-habittab]').forEach((t) => {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');
        state.habitSubtab = tab.dataset.habittab;
        document.querySelectorAll('.subtab').forEach((s) => s.classList.add('hidden'));
        $(`habittab-${state.habitSubtab}`).classList.remove('hidden');
        $('habits-filter-controls').classList.toggle('hidden', state.habitSubtab !== 'list');

        if (state.habitSubtab === 'weekly') loadWeeklyMatrix();
        if (state.habitSubtab === 'history') loadHistoryTable();
        if (state.habitSubtab === 'list') renderHabitsGrid();
      });
    });

    $('habit-search-input').addEventListener('input', renderHabitsGrid);
    $('habit-freq-filter').addEventListener('change', renderHabitsGrid);
    $('habit-cat-filter').addEventListener('change', renderHabitsGrid);

    $('week-prev-btn').addEventListener('click', () => {
      if (!state.weekStart) return;
      state.weekStart = addDaysStr(state.weekStart, -7);
      loadWeeklyMatrix();
    });
    $('week-next-btn').addEventListener('click', () => {
      if (!state.weekStart) return;
      state.weekStart = addDaysStr(state.weekStart, 7);
      loadWeeklyMatrix();
    });

    // Analytics range switch
    document.querySelectorAll('[data-range]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        document.querySelectorAll('[data-range]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.analyticsRange = Number(btn.dataset.range);
        const ana = await API.getAnalytics(state.analyticsRange);
        state.analytics = ana;
        HabitCharts.renderAnalytics(ana);
      });
    });

    // CSV export buttons
    $('export-csv-btn').addEventListener('click', downloadCsvReport);
    $('export-csv-btn-habits').addEventListener('click', downloadCsvReport);
    $('settings-export-btn').addEventListener('click', downloadCsvReport);

    // Reminders banner actions
    $('request-notif-perm-btn').addEventListener('click', async () => {
      if (!('Notification' in window)) {
        showToast({ title: 'Not supported', message: 'Browser notifications are unavailable here; in-app alerts remain active.', type: 'warn' });
        return;
      }
      const perm = await Notification.requestPermission();
      showToast({
        title: perm === 'granted' ? 'Browser alerts enabled' : 'Permission not granted',
        message: perm === 'granted' ? 'You will receive timely habit alerts.' : 'In-app toast alerts will still notify you.'
      });
    });
    $('test-reminder-btn').addEventListener('click', () => {
      const pending = state.habits.find((h) => !h.stats.completedToday) || state.habits[0];
      if (!pending) {
        showToast({ title: 'No habits to preview', message: 'Create a habit first to test reminders.', type: 'warn' });
        return;
      }
      fireReminderAlert(pending);
    });

    // Habit modal
    $('habit-modal-close').addEventListener('click', closeHabitModal);
    $('habit-modal-cancel').addEventListener('click', closeHabitModal);
    $('habit-rem-enabled').addEventListener('change', (e) => {
      $('habit-rem-time-wrap').classList.toggle('hidden', !e.target.checked);
    });
    document.querySelectorAll('#color-swatches .swatch').forEach((s) => {
      s.addEventListener('click', () => {
        document.querySelectorAll('#color-swatches .swatch').forEach((x) => x.classList.remove('active'));
        s.classList.add('active');
        selectedColor = s.dataset.color;
      });
    });

    $('habit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('habit-form-error').classList.add('hidden');
      const id = $('habit-id').value;
      const payload = {
        name: $('habit-name').value.trim(),
        description: $('habit-desc').value.trim(),
        category: $('habit-category').value,
        frequency: $('habit-frequency').value,
        color: selectedColor,
        startDate: $('habit-start-date').value,
        targetDate: $('habit-target-date').value || null,
        reminderEnabled: $('habit-rem-enabled').checked,
        reminderTime: $('habit-rem-enabled').checked ? $('habit-rem-time').value : null
      };

      const saveBtn = $('habit-save-btn');
      saveBtn.disabled = true;
      try {
        if (id) {
          await API.updateHabit(Number(id), payload);
          showToast({ title: 'Habit updated', message: payload.name });
        } else {
          await API.createHabit(payload);
          showToast({ title: 'Habit created', message: payload.name });
        }
        closeHabitModal();
        await refreshAll();
      } catch (err) {
        $('habit-form-error').textContent = err.message;
        $('habit-form-error').classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
      }
    });

    // Delete modal
    $('delete-cancel-btn').addEventListener('click', closeDeleteModal);
    $('delete-confirm-btn').addEventListener('click', async () => {
      if (!state.deletingHabitId) return;
      try {
        await API.deleteHabit(state.deletingHabitId);
        showToast({ title: 'Habit deleted', type: 'warn' });
        closeDeleteModal();
        await refreshAll();
      } catch (err) {
        showToast({ title: 'Delete failed', message: err.message, type: 'error' });
      }
    });

    // Close modals on Escape or backdrop click
    document.querySelectorAll('.modal-overlay').forEach((ov) => {
      ov.addEventListener('click', (e) => {
        if (e.target === ov) ov.classList.add('hidden');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeHabitModal();
        closeDeleteModal();
      }
    });

    // Settings
    $('set-goal').addEventListener('input', (e) => {
      $('set-goal-val').textContent = e.target.value;
    });
    $('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await API.updateProfile({
          fullName: $('set-name').value.trim(),
          email: $('set-email').value.trim(),
          dailyGoalPercent: Number($('set-goal').value),
          notificationsEnabled: $('set-notifs').checked,
          theme: $('set-dark-theme').checked ? 'dark' : 'light'
        });
        state.user = res.user;
        applyTheme(res.user.theme);
        updateUserBadges();
        $('score-target-goal').textContent = `${res.user.dailyGoalPercent}%`;
        showToast({ title: 'Preferences saved' });
      } catch (err) {
        showToast({ title: 'Save failed', message: err.message, type: 'error' });
      }
    });

    $('password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.updatePassword({
          currentPassword: $('pw-current').value,
          newPassword: $('pw-new').value
        });
        $('pw-current').value = '';
        $('pw-new').value = '';
        showToast({ title: 'Password updated successfully' });
      } catch (err) {
        showToast({ title: 'Password update failed', message: err.message, type: 'error' });
      }
    });

    $('settings-load-demo-btn').addEventListener('click', async () => {
      if (!confirm('Replace your current habits with 9 sample demo habits and 60 days of history?')) return;
      try {
        await API.loadDemo();
        showToast({ title: 'Sample habits loaded', message: '60 days of demo analytics are ready.' });
        await refreshAll();
      } catch (err) {
        showToast({ title: 'Failed to load demo data', message: err.message, type: 'error' });
      }
    });
  }

  // ================= BOOTSTRAP =================
  async function init() {
    bindEvents();
    try {
      const res = await API.me();
      showAppShell(res.user);
    } catch {
      showAuthView();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
