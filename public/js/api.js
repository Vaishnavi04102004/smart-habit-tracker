window.API = (function () {
  async function request(path, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    };
    if (config.body && typeof config.body !== 'string') {
      config.body = JSON.stringify(config.body);
    }

    const res = await fetch(path, config);
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const msg = (data && data.error) ? data.error : `Request failed (${res.status})`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    me: () => request('/api/auth/me'),
    login: (body) => request('/api/auth/login', { method: 'POST', body }),
    register: (body) => request('/api/auth/register', { method: 'POST', body }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    updateProfile: (body) => request('/api/auth/profile', { method: 'PUT', body }),
    updatePassword: (body) => request('/api/auth/password', { method: 'PUT', body }),
    loadDemo: () => request('/api/auth/load-demo', { method: 'POST' }),

    getHabits: (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return request(`/api/habits${qs ? '?' + qs : ''}`);
    },
    createHabit: (body) => request('/api/habits', { method: 'POST', body }),
    updateHabit: (id, body) => request(`/api/habits/${id}`, { method: 'PUT', body }),
    deleteHabit: (id) => request(`/api/habits/${id}`, { method: 'DELETE' }),
    toggleHabit: (id, date, status) => request(`/api/habits/${id}/toggle`, { method: 'POST', body: { date, status } }),
    getWeekly: (start) => request(`/api/habits/weekly${start ? '?start=' + start : ''}`),
    getHistory: (limit = 60) => request(`/api/habits/history?limit=${limit}`),
    setReminderState: (id, state, snoozeMinutes = 10) =>
      request(`/api/habits/${id}/reminder-state`, { method: 'POST', body: { state, snoozeMinutes } }),

    getAnalytics: (range = 30) => request(`/api/analytics/overview?range=${range}`),
    getCalendar: (month) => request(`/api/analytics/calendar?month=${month}`),
    getCalendarDay: (date) => request(`/api/analytics/calendar/day?date=${date}`)
  };
})();
