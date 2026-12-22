window.HabitCharts = (function () {
  const instances = {};

  function palette() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      isDark,
      accent: isDark ? '#14B8A6' : '#0F766E',
      accentFill: isDark ? 'rgba(20, 184, 166, 0.16)' : 'rgba(15, 118, 110, 0.12)',
      amber: isDark ? '#F59E0B' : '#D97706',
      blue: isDark ? '#38BDF8' : '#0284C7',
      green: isDark ? '#34D399' : '#059669',
      rose: isDark ? '#FB7185' : '#BE123C',
      slate: isDark ? '#94A3B8' : '#475569',
      grid: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(20,24,28,0.06)',
      tick: isDark ? '#82908C' : '#6B7280',
      tooltipBg: isDark ? '#1F2529' : '#14181C',
      tooltipText: '#F8FAFC'
    };
  }

  function destroy(key) {
    if (instances[key]) {
      instances[key].destroy();
      delete instances[key];
    }
  }

  function shortDateLabel(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function shortMonthLabel(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  }

  function renderDashboardMini(dailyTrend) {
    const ctx = document.getElementById('dash-mini-chart');
    if (!ctx || typeof Chart === 'undefined') return;
    destroy('mini');
    const c = palette();
    const slice = dailyTrend.slice(-14);

    instances.mini = new Chart(ctx, {
      type: 'line',
      data: {
        labels: slice.map((d) => shortDateLabel(d.date)),
        datasets: [{
          data: slice.map((d) => d.percentage),
          borderColor: c.accent,
          backgroundColor: c.accentFill,
          fill: true,
          tension: 0.38,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: c.accent
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 8, bottom: 2 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.tooltipBg,
            titleColor: c.tooltipText,
            bodyColor: c.tooltipText,
            displayColors: false,
            callbacks: {
              label: (item) => `${item.parsed.y}% completed`
            }
          }
        },
        scales: {
          x: {
            display: false
          },
          y: {
            display: false,
            min: 0,
            max: 105
          }
        }
      }
    });
  }

  function renderAnalytics(data) {
    if (typeof Chart === 'undefined') return;
    const c = palette();

    const baseTooltip = {
      backgroundColor: c.tooltipBg,
      titleColor: c.tooltipText,
      bodyColor: c.tooltipText,
      padding: 10,
      cornerRadius: 8
    };

    // 1. Daily Completion Trend (Line)
    const dailyCanvas = document.getElementById('chart-daily-trend');
    if (dailyCanvas) {
      destroy('daily');
      instances.daily = new Chart(dailyCanvas, {
        type: 'line',
        data: {
          labels: data.dailyTrend.map((d) => shortDateLabel(d.date)),
          datasets: [{
            label: 'Completion %',
            data: data.dailyTrend.map((d) => d.percentage),
            borderColor: c.accent,
            backgroundColor: c.accentFill,
            fill: true,
            tension: 0.35,
            borderWidth: 2.2,
            pointRadius: 2.5,
            pointHoverRadius: 5,
            pointBackgroundColor: c.accent
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 8 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (ctx) => {
                  const row = data.dailyTrend[ctx.dataIndex];
                  return `${row.percentage}% (${row.completed}/${row.total} daily habits)`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: c.tick, maxTicksLimit: 8, font: { size: 11 } }
            },
            y: {
              min: 0,
              max: 100,
              grid: { color: c.grid },
              ticks: { color: c.tick, callback: (v) => `${v}%`, font: { size: 11 } }
            }
          }
        }
      });
    }

    // 2. Weekly Consistency (Bar)
    const weeklyCanvas = document.getElementById('chart-weekly-bar');
    if (weeklyCanvas) {
      destroy('weekly');
      instances.weekly = new Chart(weeklyCanvas, {
        type: 'bar',
        data: {
          labels: data.weeklyTrend.map((w) => `Wk ${shortDateLabel(w.weekStart)}`),
          datasets: [{
            label: 'Weekly Rate',
            data: data.weeklyTrend.map((w) => w.percentage),
            backgroundColor: c.accent,
            borderRadius: 6,
            maxBarThickness: 32
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (ctx) => {
                  const row = data.weeklyTrend[ctx.dataIndex];
                  return `${row.percentage}% (${row.completed}/${row.expected})`;
                }
              }
            }
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: c.tick, font: { size: 11 } } },
            y: {
              min: 0,
              max: 100,
              grid: { color: c.grid },
              ticks: { color: c.tick, callback: (v) => `${v}%`, font: { size: 11 } }
            }
          }
        }
      });
    }

    // 3. Monthly Activity Volume (Bar)
    const monthlyCanvas = document.getElementById('chart-monthly-bar');
    if (monthlyCanvas) {
      destroy('monthly');
      instances.monthly = new Chart(monthlyCanvas, {
        type: 'bar',
        data: {
          labels: data.monthlyTrend.map((m) => shortMonthLabel(m.month)),
          datasets: [{
            label: 'Completed Check-ins',
            data: data.monthlyTrend.map((m) => m.completed),
            backgroundColor: c.amber,
            borderRadius: 6,
            maxBarThickness: 38
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (ctx) => `${ctx.parsed.y} check-ins`
              }
            }
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: c.tick, font: { size: 11 } } },
            y: {
              beginAtZero: true,
              grid: { color: c.grid },
              ticks: { color: c.tick, precision: 0, font: { size: 11 } }
            }
          }
        }
      });
    }

    // 4. Category Breakdown (Doughnut)
    const catCanvas = document.getElementById('chart-category-donut');
    if (catCanvas) {
      destroy('category');
      const catColors = [c.accent, c.blue, c.amber, c.green, c.rose, c.slate, '#0D9488'];
      const hasData = data.categoryBreakdown.length > 0;
      instances.category = new Chart(catCanvas, {
        type: 'doughnut',
        data: {
          labels: hasData ? data.categoryBreakdown.map((x) => x.category) : ['No data'],
          datasets: [{
            data: hasData ? data.categoryBreakdown.map((x) => x.totalCompletions || x.habitsCount) : [1],
            backgroundColor: hasData ? catColors.slice(0, data.categoryBreakdown.length) : [c.grid],
            borderWidth: 0,
            hoverOffset: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '64%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: c.tick, boxWidth: 11, padding: 12, font: { size: 12 } }
            },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (ctx) => {
                  if (!hasData) return 'No completions yet';
                  const row = data.categoryBreakdown[ctx.dataIndex];
                  return `${row.category}: ${row.totalCompletions} logs (${row.avgRate}% avg)`;
                }
              }
            }
          }
        }
      });
    }

    // 5. Strongest Days of Week (Bar)
    const wkCanvas = document.getElementById('chart-weekday-radar');
    if (wkCanvas) {
      destroy('weekday');
      instances.weekday = new Chart(wkCanvas, {
        type: 'bar',
        data: {
          labels: data.weekdayBreakdown.map((d) => d.label),
          datasets: [{
            label: 'Avg Completion %',
            data: data.weekdayBreakdown.map((d) => d.percentage),
            backgroundColor: data.weekdayBreakdown.map((d) =>
              d.percentage >= 80 ? c.accent : d.percentage >= 55 ? c.blue : c.slate
            ),
            borderRadius: 6,
            maxBarThickness: 28
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (ctx) => `${ctx.parsed.x}% average completion`
              }
            }
          },
          scales: {
            x: {
              min: 0,
              max: 100,
              grid: { color: c.grid },
              ticks: { color: c.tick, callback: (v) => `${v}%`, font: { size: 11 } }
            },
            y: {
              grid: { display: false },
              ticks: { color: c.tick, font: { size: 12 } }
            }
          }
        }
      });
    }
  }

  return { renderDashboardMini, renderAnalytics };
})();
