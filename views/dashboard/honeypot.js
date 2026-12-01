// AI-assisted: honeypot dashboard. Trap channels that punish anyone who posts
// in them, with per-channel punishment settings and guild-wide exemptions.
export async function init(ctx) {
  const { guildId, api, esc, toast } = ctx;

  const bulk = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
  if (!bulk.ok) { toast('Failed to load honeypot settings.', 'error'); return; }
  let channelsCfg = (bulk.config?.honeypotChannels || []).slice();
  let exemptions = (bulk.config?.honeypotExemptions || []).slice();

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : []).filter(c => c.type === 0 || c.type === 5);
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];

  const ACTIONS = [
    ['warn', 'Warn'],
    ['verbalwarn', 'Verbal warn'],
    ['timeout', 'Timeout'],
    ['kick', 'Kick'],
    ['jail', 'Jail'],
    ['softban', 'Softban'],
    ['hardban', 'Hardban (ban + purge)'],
    ['ban', 'Ban'],
  ];

  const channelName = id => { const c = channels.find(x => x.id === id); return c ? '#' + c.name : id; };
  const roleName = id => { const r = roles.find(x => x.id === id); return r ? '@' + r.name : id; };
  const memberName = id => { const m = members.find(x => x.id === id); return m ? (m.displayName || m.username) : id; };

  async function reload() {
    const res = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
    if (res.ok) {
      channelsCfg = (res.config?.honeypotChannels || []).slice();
      exemptions = (res.config?.honeypotExemptions || []).slice();
    }
    render();
  }

  async function act(payload) {
    const r = await api('/api/data/guild-honeypot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (!r.ok) { toast(r.error || 'Failed.', 'error'); return null; }
    return r;
  }

  function renderChannels() {
    const el = document.getElementById('honeypot-list');
    if (!el) return;
    const used = new Set(channelsCfg.map(c => c.channelId));
    const options = channels
      .filter(c => !used.has(c.id))
      .map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`)
      .join('');
    const addRow = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <select class="input" id="honeypot-new-channel" style="width:240px"><option value="">Select a channel...</option>${options}</select>
        <button class="btn btn-secondary btn-sm" id="honeypot-add">Add honeypot</button>
      </div>`;

    const cards = channelsCfg.map(cfg => {
      const actionOpts = ACTIONS
        .map(([v, l]) => `<option value="${v}" ${cfg.action === v ? 'selected' : ''}>${l}</option>`)
        .join('');
      const alertOpts = [
        '<option value="">None</option>',
        ...channels.map(c => `<option value="${esc(c.id)}" ${cfg.alertChannelId === c.id ? 'selected' : ''}>#${esc(c.name)}</option>`),
      ].join('');
      return `<div class="card honeypot-card" data-channel="${esc(cfg.channelId)}" style="margin-bottom:var(--sp-3)"><div class="card-body">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-2);flex-wrap:wrap;margin-bottom:var(--sp-2)">
          <strong>${esc(channelName(cfg.channelId))}</strong>
          <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-role="enabled" ${cfg.enabled ? 'checked' : ''}> Enabled</label>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--sp-2)">
          <label>Punishment<select class="input" data-role="punishment">${actionOpts}</select></label>
          <label data-role="timeout-wrap" style="${cfg.action === 'timeout' ? '' : 'display:none'}">Timeout (seconds)<input class="input" type="number" min="1" max="2419200" data-role="timeoutSeconds" value="${cfg.timeoutSeconds || 3600}"></label>
          <label>Alert channel<select class="input" data-role="alertChannelId">${alertOpts}</select></label>
          <label>Custom reason<input class="input" type="text" maxlength="400" data-role="reason" value="${esc(cfg.reason || '')}" placeholder="Honeypot triggered"></label>
        </div>
        <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;margin-top:var(--sp-2)">
          <label><input type="checkbox" data-role="deleteMessage" ${cfg.deleteMessage ? 'checked' : ''}> Delete message</label>
          <label><input type="checkbox" data-role="notifyDm" ${cfg.notifyDm ? 'checked' : ''}> DM offender</label>
          <label><input type="checkbox" data-role="createCase" ${cfg.createCase ? 'checked' : ''}> Create mod case</label>
          <label><input type="checkbox" data-role="includeBots" ${cfg.includeBots ? 'checked' : ''}> Include bots</label>
        </div>
        <div style="margin-top:var(--sp-3);display:flex;gap:var(--sp-2)">
          <button class="btn btn-primary btn-sm" data-action="save">Save</button>
          <button class="btn btn-danger btn-sm" data-action="remove">Remove</button>
        </div>
      </div></div>`;
    }).join('');

    el.innerHTML = addRow + (channelsCfg.length ? cards : '<div class="automod-list-empty">No honeypot channels yet.</div>');

    document.getElementById('honeypot-add')?.addEventListener('click', async () => {
      const sel = document.getElementById('honeypot-new-channel');
      const channelId = sel?.value;
      if (!channelId) { toast('Pick a channel first.', 'error'); return; }
      const r = await act({ action: 'save', channelId });
      if (r) { toast('Honeypot added.'); await reload(); }
    });

    el.querySelectorAll('.honeypot-card').forEach(card => {
      const channelId = card.dataset.channel;
      const punish = card.querySelector('[data-role="punishment"]');
      const timeoutWrap = card.querySelector('[data-role="timeout-wrap"]');
      punish?.addEventListener('change', () => {
        if (timeoutWrap) timeoutWrap.style.display = punish.value === 'timeout' ? '' : 'none';
      });

      card.querySelector('[data-action="save"]')?.addEventListener('click', async () => {
        const get = role => card.querySelector(`[data-role="${role}"]`);
        const r = await act({
          action: 'save',
          channelId,
          enabled: get('enabled').checked,
          punishment: get('punishment').value,
          timeoutSeconds: Number(get('timeoutSeconds').value) || 3600,
          alertChannelId: get('alertChannelId').value,
          reason: get('reason').value,
          deleteMessage: get('deleteMessage').checked,
          notifyDm: get('notifyDm').checked,
          createCase: get('createCase').checked,
          includeBots: get('includeBots').checked,
        });
        if (r) { toast('Saved.'); await reload(); }
      });

      card.querySelector('[data-action="remove"]')?.addEventListener('click', async () => {
        const r = await act({ action: 'remove', channelId });
        if (r) { toast('Removed.'); await reload(); }
      });
    });
  }

  function renderExemptions() {
    const el = document.getElementById('honeypot-exemptions');
    if (!el) return;
    const roleOpts = roles.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('');
    const userOpts = members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)}</option>`).join('');
    const list = exemptions.map(e => {
      const label = e.targetType === 'role' ? roleName(e.targetId) : memberName(e.targetId);
      const type = e.targetType === 'role' ? 'Role' : 'User';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-2);padding:6px 0">
        <span><strong>${type}</strong> ${esc(label)}</span>
        <button class="btn btn-danger btn-sm" data-type="${esc(e.targetType)}" data-id="${esc(e.targetId)}">Remove</button>
      </div>`;
    }).join('') || '<div class="automod-list-empty">No exemptions yet.</div>';

    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-3)">
        <select class="input" id="hp-exempt-type" style="width:120px">
          <option value="role">Role</option>
          <option value="user">User</option>
        </select>
        <select class="input" id="hp-exempt-role" style="width:220px">${roleOpts}</select>
        <select class="input" id="hp-exempt-user" style="width:220px;display:none">${userOpts}</select>
        <button class="btn btn-secondary btn-sm" id="hp-exempt-add">Add exemption</button>
      </div>
      <div>${list}</div>`;

    const typeSel = document.getElementById('hp-exempt-type');
    const roleSel = document.getElementById('hp-exempt-role');
    const userSel = document.getElementById('hp-exempt-user');
    typeSel?.addEventListener('change', () => {
      const isUser = typeSel.value === 'user';
      roleSel.style.display = isUser ? 'none' : '';
      userSel.style.display = isUser ? '' : 'none';
    });
    document.getElementById('hp-exempt-add')?.addEventListener('click', async () => {
      const targetType = typeSel.value;
      const targetId = targetType === 'user' ? userSel.value : roleSel.value;
      if (!targetId) { toast('Pick one first.', 'error'); return; }
      const r = await act({ action: 'exempt-add', targetType, targetId });
      if (r) { toast('Exemption added.'); await reload(); }
    });
    el.querySelectorAll('button[data-type]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await act({
          action: 'exempt-remove',
          targetType: btn.dataset.type,
          targetId: btn.dataset.id,
        });
        if (r) { toast('Exemption removed.'); await reload(); }
      });
    });
  }

  function render() {
    renderChannels();
    renderExemptions();
  }

  render();
}
