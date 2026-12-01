function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;
  return `${total}s`;
}

const RANGES = [
  ['24h', 'Last 24 hours'],
  ['7d', 'Last 7 days (hourly)'],
  ['14d', 'Last 14 days (hourly)'],
  ['30d', 'Last 30 days (daily)'],
  ['90d', 'Last 90 days (daily)'],
  ['12w', 'Last 12 weeks'],
];

function lineChart(points, series) {
  const width = 820;
  const height = 280;
  const left = 48;
  const right = 16;
  const top = 16;
  const bottom = 32;
  const plotW = width - left - right;
  const plotH = height - top - bottom;

  const max = Math.max(
    1,
    ...points.flatMap((p) => series.map((s) => p[s.key])),
  );
  const n = points.length;
  const x = (i) => left + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
  const y = (v) => top + plotH - (v / max) * plotH;

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const value = Math.round(max * f);
      const gy = y(value);
      return `<line x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
        <text x="${left - 6}" y="${gy + 3}" font-size="9" fill="currentColor" text-anchor="end">${value.toLocaleString()}</text>`;
    })
    .join('');

  const lines = series
    .map((s) => {
      const d = points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[s.key]).toFixed(1)}`)
        .join(' ');
      const dots = points
        .map(
          (p, i) =>
            `<circle cx="${x(i).toFixed(1)}" cy="${y(p[s.key]).toFixed(1)}" r="2.5" fill="${s.color}" data-tooltip="${p.label} — ${s.label}: ${s.format(p[s.key])}"></circle>`,
        )
        .join('');
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
    })
    .join('');

  const step = Math.max(1, Math.ceil(n / 8));
  const xLabels = points
    .map((p, i) =>
      i % step === 0 || i === n - 1
        ? `<text x="${x(i).toFixed(1)}" y="${height - 10}" font-size="9" fill="currentColor" text-anchor="middle">${p.label}</text>`
        : '',
    )
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img">${grid}${lines}${xLabels}</svg>`;
}

function barChart(items, color, format) {
  if (!items || !items.length) return '<div class="inline-empty">No data yet.</div>';
  const rowH = 26;
  const gap = 6;
  const width = 560;
  const left = 150;
  const right = 90;
  const plotW = width - left - right;
  const height = items.length * (rowH + gap) + 8;
  const max = Math.max(1, ...items.map((item) => item.value));
  const rows = items
    .map((item, i) => {
      const y = i * (rowH + gap);
      const w = Math.max(1, (item.value / max) * plotW);
      return `<text x="${left - 8}" y="${y + 17}" font-size="11" fill="currentColor" text-anchor="end">${escLabel(item.label)}</text>
        <rect x="${left}" y="${y}" width="${plotW}" height="${rowH}" rx="4" fill="rgba(255,255,255,0.05)"/>
        <rect x="${left}" y="${y}" width="${w.toFixed(1)}" height="${rowH}" rx="4" fill="${color}"/>
        <text x="${left + plotW + 8}" y="${y + 17}" font-size="11" fill="currentColor">${format(item.value)}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img">${rows}</svg>`;
}

function escLabel(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function init(ctx) {
  const { guildId, api, esc, showMsg } = ctx;
  const el = document.getElementById('activity-content');

  const state = {
    range: '7d',
    metric: 'both',
    channelId: '',
    userId: '',
    data: null,
  };

  const load = async () => {
    const params = new URLSearchParams({ guildId, range: state.range });
    if (state.channelId) params.set('channelId', state.channelId);
    if (state.userId) params.set('userId', state.userId);
    const data = await api(`/api/data/guild-activity?${params.toString()}`);
    if (!data.ok) {
      showMsg('Failed to load activity.');
      return;
    }
    state.data = data;
    render();
  };

  const seriesFor = () => {
    const all = [
      { key: 'messages', label: 'Messages', color: '#5865F2', format: (v) => v.toLocaleString() },
      { key: 'voiceSeconds', label: 'Voice', color: '#57F287', format: formatDuration },
    ];
    if (state.metric === 'messages') return [all[0]];
    if (state.metric === 'voice') return [all[1]];
    return all;
  };

  const render = () => {
    const data = state.data;
    const latest = data.series.points[data.series.points.length - 1] || { messages: 0, voiceSeconds: 0 };
    const totalsMsgs = data.series.points.reduce((sum, p) => sum + p.messages, 0);
    const totalsVoice = data.series.points.reduce((sum, p) => sum + p.voiceSeconds, 0);
    const scopeLabel = state.userId
      ? `user ${state.userId}`
      : state.channelId
        ? `channel ${state.channelId}`
        : 'whole server';

    el.innerHTML = `
      <div class="section">
        <div class="section-header"><div class="section-title">Trends</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row" style="flex-wrap:wrap;gap:12px;align-items:flex-end">
            <div class="form-group" style="min-width:200px">
              <label class="form-label">Range</label>
              <select class="input" id="act-range">
                ${RANGES.map(([v, l]) => `<option value="${v}" ${v === state.range ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="min-width:160px">
              <label class="form-label">Metric</label>
              <select class="input" id="act-metric">
                <option value="both" ${state.metric === 'both' ? 'selected' : ''}>Messages + voice</option>
                <option value="messages" ${state.metric === 'messages' ? 'selected' : ''}>Messages</option>
                <option value="voice" ${state.metric === 'voice' ? 'selected' : ''}>Voice time</option>
              </select>
            </div>
            <div class="form-group" style="min-width:200px">
              <label class="form-label">Channel ID (optional)</label>
              <input class="input" id="act-channel" value="${esc(state.channelId)}" placeholder="e.g. 123456789">
            </div>
            <div class="form-group" style="min-width:200px">
              <label class="form-label">User ID (optional)</label>
              <input class="input" id="act-user" value="${esc(state.userId)}" placeholder="e.g. 123456789">
            </div>
            <button class="btn btn-primary" id="act-apply">Apply</button>
          </div>
          <div class="form-hint" style="margin-top:8px">Showing <strong>${esc(state.range)}</strong> for ${esc(scopeLabel)} — ${data.series.granularity} buckets.</div>
        </div></div>
      </div>

      <div class="section">
        <div class="section-header"><div class="section-title">Activity over time</div></div>
        <div class="card"><div class="card-body" style="color:var(--text,#fff)">
          ${lineChart(data.series.points, seriesFor())}
          <div style="margin-top:8px;display:flex;gap:16px;font-size:12px">
            ${seriesFor().map((s) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color};margin-right:6px"></span>${s.label}</span>`).join('')}
          </div>
        </div></div>
      </div>

      <div class="section">
        <div class="section-header"><div class="section-title">Totals for this range</div></div>
        <div class="card"><div class="card-body">
          ${barChart(
            [
              { label: 'Messages', value: totalsMsgs },
              { label: 'Voice (minutes)', value: Math.round(totalsVoice / 60) },
              { label: `Latest (${latest.messages} msgs / ${formatDuration(latest.voiceSeconds)})`, value: Math.max(1, latest.messages) },
            ],
            '#5865F2',
            (v) => v.toLocaleString(),
          )}
        </div></div>
      </div>

      <div class="section">
        <div class="section-header"><div class="section-title">Live voice</div></div>
        <div class="card"><div class="card-body">
          ${barChart(
            (data.liveVoiceSessions || []).map((session) => ({
              label: session.name || session.userId,
              value: Math.max(1, Math.floor((Date.now() - new Date(session.startedAt).getTime()) / 1000)),
            })),
            '#FEE75C',
            formatDuration,
          )}
        </div></div>
      </div>

      <div class="section">
        <div class="section-header"><div class="section-title">Top members (all time)</div></div>
        <div class="grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
          <div class="card"><div class="card-header"><div class="card-title">Most messages</div></div>
            <div class="card-body">${barChart(
              data.topMessages.map((row) => ({ label: row.name || row.userId, value: row.messages })),
              '#5865F2',
              (v) => v.toLocaleString(),
            )}</div></div>
          <div class="card"><div class="card-header"><div class="card-title">Most voice time</div></div>
            <div class="card-body">${barChart(
              data.topVoice.map((row) => ({ label: row.name || row.userId, value: row.voiceSeconds })),
              '#57F287',
              formatDuration,
            )}</div></div>
        </div>
      </div>

      <div class="section">
        <div class="section-header"><div class="section-title">Top channels (all time)</div></div>
        <div class="grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
          <div class="card"><div class="card-header"><div class="card-title">Most messages</div></div>
            <div class="card-body">${barChart(
              data.channelsMessages.map((row) => ({ label: row.channelId, value: row.messages })),
              '#5865F2',
              (v) => v.toLocaleString(),
            )}</div></div>
          <div class="card"><div class="card-header"><div class="card-title">Most voice time</div></div>
            <div class="card-body">${barChart(
              data.channelsVoice.map((row) => ({ label: row.channelId, value: row.voiceSeconds })),
              '#57F287',
              formatDuration,
            )}</div></div>
        </div>
      </div>`;

    el.querySelector('#act-range').addEventListener('change', (e) => {
      state.range = e.target.value;
      load();
    });
    el.querySelector('#act-metric').addEventListener('change', (e) => {
      state.metric = e.target.value;
      render();
    });
    el.querySelector('#act-apply').addEventListener('click', () => {
      state.channelId = el.querySelector('#act-channel').value.trim();
      state.userId = el.querySelector('#act-user').value.trim();
      load();
    });
  };

  await load();
}
