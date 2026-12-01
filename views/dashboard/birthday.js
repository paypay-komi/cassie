// AI-assisted: birthdays dashboard.
export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast, showSaved, setToggle } = ctx;

  const data = await api(`/api/data/guild-birthday?guildId=${guildId}`);
  if (!data.ok) { showMsg('Failed to load birthday settings.'); return; }
  let config = data.config || null;
  let upcoming = data.upcoming || [];

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : []).filter(c => c.type === 0 || c.type === 5);

  function cfg() {
    return config || { enabled: false, hour: 9, ping: true, dm: true, channelId: null, message: null };
  }

  async function saveConfig(patch) {
    const r = await api('/api/data/guild-birthday-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (!r.ok) { toast(r.error || 'Failed to save.', 'error'); return false; }
    config = { ...(config || {}), ...r.config };
    showSaved();
    renderAll();
    return true;
  }

  function renderAll() { renderConfig(); renderUpcoming(); }

  function renderConfig() {
    const el = document.getElementById('birthday-config');
    const c = cfg();
    const channelOptions = '<option value="">Select a channel...</option>' +
      channels.map(ch => `<option value="${esc(ch.id)}" ${c.channelId === ch.id ? 'selected' : ''}>#${esc(ch.name)}</option>`).join('');
    const hourOptions = Array.from({ length: 24 }, (_, h) =>
      `<option value="${h}" ${(c.hour ?? 9) === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');

    el.innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Enable birthday announcements</div>
          <div class="toggle-desc">Post a happy birthday message in the chosen channel.</div>
        </div>
        <div class="toggle" id="bd-enabled" data-disabled="${!c.enabled}" data-tooltip="Turn birthday announcements on or off."></div>
      </div>
      <div class="automod-filter-grid" style="margin-top:var(--sp-4)">
        <div class="automod-field">
          <label for="bd-channel">Channel</label>
          <select class="input" id="bd-channel">${channelOptions}</select>
        </div>
        <div class="automod-field">
          <label for="bd-hour">Post at (member's local time)</label>
          <select class="input" id="bd-hour">${hourOptions}</select>
        </div>
      </div>
      <div class="automod-field automod-field-wide" style="margin-top:var(--sp-3)">
        <label for="bd-message">Message template</label>
        <input class="input" id="bd-message" maxlength="1000" value="${esc(c.message || '')}" placeholder="🎉 Happy Birthday, {user}! Everyone in {server} wishes you a great day! 🎂" data-tooltip="Placeholders: {user}, {server}.">
      </div>
      <div class="automod-filter-grid" style="margin-top:var(--sp-3)">
        <div class="automod-field">
          <label for="bd-ping">Mention the member</label>
          <select class="input" id="bd-ping">
            <option value="1" ${c.ping !== false ? 'selected' : ''}>Yes — ping them</option>
            <option value="0" ${c.ping === false ? 'selected' : ''}>No — just their name</option>
          </select>
        </div>
        <div class="automod-field">
          <label for="bd-dm">Also DM the member</label>
          <select class="input" id="bd-dm">
            <option value="1" ${c.dm !== false ? 'selected' : ''}>Yes</option>
            <option value="0" ${c.dm === false ? 'selected' : ''}>No</option>
          </select>
        </div>
      </div>`;

    setToggle('bd-enabled', c.enabled);
    el.querySelector('#bd-enabled').onclick = () => saveConfig({ enabled: !c.enabled });
    el.querySelector('#bd-channel').onchange = function () { saveConfig({ channelId: this.value || null }); };
    el.querySelector('#bd-hour').onchange = function () { saveConfig({ hour: Number(this.value) }); };
    el.querySelector('#bd-message').onchange = function () { saveConfig({ message: this.value.trim() || null }); };
    el.querySelector('#bd-ping').onchange = function () { saveConfig({ ping: this.value === '1' }); };
    el.querySelector('#bd-dm').onchange = function () { saveConfig({ dm: this.value === '1' }); };
  }

  function renderUpcoming() {
    const el = document.getElementById('birthday-upcoming');
    if (!upcoming.length) {
      el.innerHTML = '<div class="automod-list-empty">No upcoming birthdays. Members set theirs with <code>c.birthday set MM/DD</code>.</div>';
      return;
    }
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    el.innerHTML = upcoming.map(u => `
      <div class="item" style="display:flex;gap:var(--sp-3);align-items:center;justify-content:space-between">
        <span>${esc(u.name)}</span>
        <span style="color:var(--text-2)">${esc(MONTHS[u.month - 1] || '?')} ${u.day}</span>
        <span class="badge badge-${u.days === 0 ? 'green' : 'blue'}">${u.days === 0 ? 'Today' : `in ${u.days}d`}</span>
      </div>`).join('');
  }

  renderAll();
}
