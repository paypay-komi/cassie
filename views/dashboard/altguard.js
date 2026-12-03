// AI-assisted: Verification & Alt Guard dashboard. Web verification,
// alt-account review, VPN/proxy classification, exemptions and data deletion.
export async function init(ctx) {
  const { guildId, api, esc, toast } = ctx;

  const GUIDE_KEY = 'altguard-guide-hidden';
  const guide = document.getElementById('altguard-guide');
  if (guide) {
    if (localStorage.getItem(GUIDE_KEY) === '1') guide.style.display = 'none';
    const hideBtn = document.getElementById('altguard-guide-hide');
    if (hideBtn) hideBtn.onclick = () => { localStorage.setItem(GUIDE_KEY, '1'); guide.style.display = 'none'; };
  }
  const altLink = document.getElementById('ag-open-altdetect');
  if (altLink) altLink.onclick = e => { e.preventDefault(); ctx.switchTab('altdetect'); };

  const DEFAULTS = {
    enabled: false,
    verificationEnabled: false,
    verifyDmEnabled: true,
    verifyLinkTtlMinutes: 30,
    verificationRequired: false,
    unverifiedAction: 'none',
    unverifiedGraceDays: 3,
    altDetectionEnabled: false,
    altSensitivity: 'medium',
    altMinAccounts: 2,
    altConfidenceMin: 70,
    altAutoAction: 'none',
    subnetMatching: false,
    altNotifyUser: true,
    vpnDetectionEnabled: false,
    ipProvider: 'none',
    vpnEnforcementMode: 'monitor',
    vpnAction: 'warn',
    vpnTimeoutSeconds: 3600,
    vpnMaxAttempts: 3,
    unknownPolicy: 'allow',
    vpnConfidenceMin: 70,
    vpnNotifyUser: true,
    vpnRetryTtlMinutes: 30,
    retentionDays: 90,
    globalMatching: false,
  };
  let cfg = { ...DEFAULTS };
  let exemptions = [];
  let flags = [];

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : []).filter(c => c.type === 0 || c.type === 5);
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];

  const roleName = id => { const r = roles.find(x => x.id === id); return r ? '@' + r.name : id; };
  const memberName = id => { const m = members.find(x => x.id === id); return m ? (m.displayName || m.username) : id; };

  async function act(payload) {
    const r = await api('/api/data/guild-altguard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (!r.ok) { toast(r.error || 'Failed.', 'error'); return null; }
    return r;
  }

  async function load() {
    const bulk = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
    if (!bulk.ok) return false;
    cfg = { ...DEFAULTS, ...(bulk.config?.altGuardConfig || {}) };
    exemptions = (cfg.exemptions || []).slice();
    flags = (bulk.config?.altFlags || []).slice();
    return true;
  }

  async function reload() {
    await load();
    render();
  }

  async function saveCurrent() {
    const payload = { action: 'save' };
    document.querySelectorAll('[data-field]').forEach(el => {
      const key = el.dataset.field;
      if (el.type === 'number') payload[key] = el.value === '' ? null : Number(el.value);
      else payload[key] = el.value;
    });
    document.querySelectorAll('.toggle[data-toggle]').forEach(el => {
      payload[el.dataset.toggle] = el.classList.contains('on');
    });
    return act(payload);
  }

  async function saveAll() {
    const r = await saveCurrent();
    if (r) { toast('Settings saved.'); await reload(); }
  }

  const field = (label, inner, hint = '') => `
    <div style="display:block;margin-bottom:var(--sp-3)">
      <span style="display:block;font-weight:600;margin-bottom:4px">${label}</span>
      ${inner}
      ${hint ? `<span style="display:block;color:var(--text-muted);font-size:12px;margin-top:4px">${hint}</span>` : ''}
    </div>`;

  const check = (name, label, checked, desc = '') => `
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">${label}</div>
        ${desc ? `<div class="toggle-desc">${desc}</div>` : ''}
      </div>
      <div class="toggle ${checked ? 'on' : ''}" data-toggle="${name}" data-tooltip="${esc(label)}"></div>
    </div>`;

  const num = (name, value, min, max, fallback) => `
    <input class="input" type="number" data-field="${name}" min="${min}" max="${max}" value="${value ?? fallback}">`;

  const text = (name, value, placeholder = '') => `
    <input class="input" type="text" data-field="${name}" maxlength="2000" value="${esc(value || '')}" placeholder="${esc(placeholder)}">`;

  const area = (name, value, placeholder = '') => `
    <textarea class="input" data-field="${name}" rows="3" maxlength="2000" placeholder="${esc(placeholder)}">${esc(value || '')}</textarea>`;

  const select = (name, options, selected) => `
    <select class="input" data-field="${name}">
      ${options.map(([v, l]) => `<option value="${v}" ${String(selected) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}
    </select>`;

  const roleOptions = selected => {
    const list = ['<option value="">None</option>'];
    let found = !selected;
    roles.forEach(r => {
      if (r.id === selected) found = true;
      list.push(`<option value="${esc(r.id)}" ${selected === r.id ? 'selected' : ''}>@${esc(r.name)}</option>`);
    });
    if (!found) list.push(`<option value="${esc(selected)}" selected>Unknown role (${esc(selected)})</option>`);
    return list.join('');
  };

  const channelOptions = selected => {
    const list = ['<option value="">None</option>'];
    let found = !selected;
    channels.forEach(c => {
      if (c.id === selected) found = true;
      list.push(`<option value="${esc(c.id)}" ${selected === c.id ? 'selected' : ''}>#${esc(c.name)}</option>`);
    });
    if (!found) list.push(`<option value="${esc(selected)}" selected>Unknown channel (${esc(selected)})</option>`);
    return list.join('');
  };

  function saveButton() {
    return '<div style="margin-top:var(--sp-2)"><button class="btn btn-primary btn-sm" data-save>Save settings</button></div>';
  }

  function renderGeneral() {
    const el = document.getElementById('ag-general');
    if (!el) return;
    el.innerHTML = `
      ${check('enabled', 'Enable the verification &amp; alt-guard system', cfg.enabled)}
      ${check('verificationEnabled', 'Enable member verification', cfg.verificationEnabled)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);margin-top:var(--sp-3)">
        ${field('Verified role', `<select class="input" data-field="verifyRoleId">${roleOptions(cfg.verifyRoleId)}</select>`)}
        ${field('Unverified role (optional)', `<select class="input" data-field="unverifiedRoleId">${roleOptions(cfg.unverifiedRoleId)}</select>`)}
        ${field('Panel channel', `<select class="input" data-field="verifyChannelId">${channelOptions(cfg.verifyChannelId)}</select>`, 'Where the persistent “Verify” panel lives.')}
        ${field('Link lifetime (minutes)', num('verifyLinkTtlMinutes', cfg.verifyLinkTtlMinutes, 5, 1440, 30))}
      </div>
      ${field('Panel message', area('verifyPanelMessage', cfg.verifyPanelMessage, 'Leave empty for the default panel text.'))}
      ${field('Button label', text('verifyButtonLabel', cfg.verifyButtonLabel, 'Verify'))}
      <div style="margin-bottom:var(--sp-3)"><button class="btn btn-secondary btn-sm" data-panel-post>Post / update panel</button><span style="margin-left:8px;font-size:12px;color:var(--text-muted)">Saves, then posts the button panel in the selected channel.</span></div>
      ${check('verifyDmEnabled', 'DM members a verification link when they join', cfg.verifyDmEnabled)}
      ${field('Direct-message text', area('verifyDmMessage', cfg.verifyDmMessage, 'Placeholders: {guild} {link} {retentionDays}'))}
      <hr style="border:none;border-top:1px solid var(--border);margin:var(--sp-3) 0">
      ${check('verificationRequired', 'Require verification to keep access', cfg.verificationRequired)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);margin-top:var(--sp-3)">
        ${field('If not verified', select('unverifiedAction', [['none', 'Do nothing'], ['warn', 'Warn'], ['kick', 'Kick after grace period']], cfg.unverifiedAction))}
        ${field('Grace period (days)', num('unverifiedGraceDays', cfg.unverifiedGraceDays, 0, 365, 3))}
      </div>
      ${saveButton()}`;
  }

  function renderVpn() {
    const el = document.getElementById('ag-vpn');
    if (!el) return;
    el.innerHTML = `
      ${check('vpnDetectionEnabled', 'Enable VPN / proxy / Tor detection', cfg.vpnDetectionEnabled)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);margin-top:var(--sp-3)">
        ${field('IP intelligence provider', select('ipProvider', [['none', 'None'], ['local', 'Local + ASN (offline, no keys)'], ['auto', 'Automatic (local + configured APIs)'], ['ipinfo', 'ipinfo.io (IPINFO_TOKEN)'], ['proxycheck', 'proxycheck.io (PROXYCHECK_KEY)'], ['ipqualityscore', 'IPQualityScore (IPQUALITYSCORE_KEY)'], ['ipapi', 'ip-api.com (free, opt-in)']], cfg.ipProvider), 'Local adds live ASN/hosting checks via Team Cymru DNS. Automatic merges local with any hosted provider whose key is set.')}
        ${field('Enforcement mode', select('vpnEnforcementMode', [['off', 'Off'], ['monitor', 'Monitor only'], ['enforce', 'Enforce']], cfg.vpnEnforcementMode))}
        ${field('Minimum confidence', num('vpnConfidenceMin', cfg.vpnConfidenceMin, 0, 100, 70))}
        ${field('If still detected after retries', select('vpnAction', [['warn', 'Warn'], ['require_verification', 'Require verification'], ['timeout', 'Timeout'], ['kick', 'Kick'], ['ban', 'Ban']], cfg.vpnAction))}
        ${field('Timeout duration (seconds)', num('vpnTimeoutSeconds', cfg.vpnTimeoutSeconds, 1, 2419200, 3600))}
        ${field('Retry attempts', num('vpnMaxAttempts', cfg.vpnMaxAttempts, 1, 20, 3))}
        ${field('Retry window (minutes)', num('vpnRetryTtlMinutes', cfg.vpnRetryTtlMinutes, 5, 1440, 30))}
        ${field('Unknown / provider error', select('unknownPolicy', [['allow', 'Allow (never punish)'], ['hold', 'Hold verification'], ['flag', 'Flag for review']], cfg.unknownPolicy))}
      </div>
      ${check('vpnNotifyUser', 'Notify the member', cfg.vpnNotifyUser)}
      ${field('Member notification', area('vpnNotifyMessage', cfg.vpnNotifyMessage, 'Placeholders: {guild} {link}'))}
      ${saveButton()}`;
  }

  function renderData() {
    const el = document.getElementById('ag-data');
    if (!el) return;
    el.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3)">
        ${field('Moderator log channel', `<select class="input" data-field="modLogChannelId">${channelOptions(cfg.modLogChannelId)}</select>`)}
        ${field('Legacy retention (days)', num('retentionDays', cfg.retentionDays, 1, 3650, 90), 'Used for legacy flags and verification logs. New alt detections use the Alt Detection tab retention.')}
      </div>
      <div class="automod-inline-note" style="margin-top:var(--sp-3)">
        Cross-server matching and confidence rules are managed in the <a href="#altdetect" id="ag-data-open-altdetect">Alt Detection</a> tab.
      </div>
      ${saveButton()}`;
    const link = document.getElementById('ag-data-open-altdetect');
    if (link) link.onclick = e => { e.preventDefault(); ctx.switchTab('altdetect'); };
  }

  function renderExemptions() {
    const el = document.getElementById('ag-exemptions');
    if (!el) return;
    const roleOpts = roles.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('');
    const userOpts = members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)}</option>`).join('');
    const list = exemptions.map(e => {
      const label = e.targetType === 'role' ? roleName(e.targetId) : memberName(e.targetId);
      const type = e.targetType === 'role' ? 'Role' : 'User';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-2);padding:6px 0;border-top:1px solid var(--border)">
        <span><strong>${type}</strong> ${esc(label)}</span>
        <button class="btn btn-danger btn-sm" data-type="${esc(e.targetType)}" data-id="${esc(e.targetId)}">Remove</button>
      </div>`;
    }).join('') || '<div class="automod-list-empty">No exemptions yet.</div>';

    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-3)">
        <select class="input" id="ag-exempt-type" style="width:120px">
          <option value="role">Role</option>
          <option value="user">User</option>
        </select>
        <select class="input" id="ag-exempt-role" style="width:220px">${roleOpts}</select>
        <select class="input" id="ag-exempt-user" style="width:220px;display:none">${userOpts}</select>
        <button class="btn btn-secondary btn-sm" id="ag-exempt-add">Add exemption</button>
      </div>
      <div>${list}</div>`;

    const typeSel = document.getElementById('ag-exempt-type');
    const roleSel = document.getElementById('ag-exempt-role');
    const userSel = document.getElementById('ag-exempt-user');
    typeSel?.addEventListener('change', () => {
      const isUser = typeSel.value === 'user';
      roleSel.style.display = isUser ? 'none' : '';
      userSel.style.display = isUser ? '' : 'none';
    });
    document.getElementById('ag-exempt-add')?.addEventListener('click', async () => {
      const targetType = typeSel.value;
      const targetId = targetType === 'user' ? userSel.value : roleSel.value;
      if (!targetId) { toast('Pick one first.', 'error'); return; }
      const r = await act({ action: 'exempt-add', targetType, targetId });
      if (r) { toast('Exemption added.'); await reload(); }
    });
    el.querySelectorAll('button[data-type]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await act({ action: 'exempt-remove', targetType: btn.dataset.type, targetId: btn.dataset.id });
        if (r) { toast('Exemption removed.'); await reload(); }
      });
    });
  }

  function renderReview() {
    const el = document.getElementById('ag-review');
    if (!el) return;
    if (!flags.length) {
      el.innerHTML = '<div class="automod-list-empty">No alternate-account flags yet.</div>';
      return;
    }
    const pending = flags.filter(f => f.status === 'pending');
    const others = flags.filter(f => f.status !== 'pending');
    const card = (f, actionable) => {
      const matched = (f.matchedUserIds || []).map(id => esc(memberName(id))).join(', ') || '—';
      const created = f.createdAt ? new Date(f.createdAt).toLocaleString() : '—';
      const badge = f.status === 'pending'
        ? '<span style="color:var(--warning,#f0a020);font-weight:600">Pending</span>'
        : `<span style="color:var(--text-muted)">${esc(f.status)}</span>`;
      return `<div class="card" style="margin-bottom:var(--sp-3)"><div class="card-body">
        <div style="display:flex;justify-content:space-between;gap:var(--sp-2);flex-wrap:wrap;align-items:center;margin-bottom:6px">
          <strong>${esc(memberName(f.userId))}</strong>${badge}
        </div>
        <div style="font-size:13px;color:var(--text-muted);display:grid;gap:4px">
          <span>Matched accounts: ${matched}</span>
          <span>Accounts on this hash: ${esc(f.accountCount ?? '—')} &middot; Confidence: ${esc(f.confidence ?? '—')}%</span>
          <span>Type: ${esc(f.matchType || 'exact')} &middot; Detected: ${esc(created)}</span>
        </div>
        ${actionable ? `<div style="margin-top:var(--sp-3);display:flex;gap:var(--sp-2);flex-wrap:wrap;align-items:center">
          <button class="btn btn-secondary btn-sm" data-flag="${esc(f.id)}" data-status="reviewed">Mark reviewed</button>
          <button class="btn btn-danger btn-sm" data-flag="${esc(f.id)}" data-status="dismissed">Dismiss</button>
          <select class="input" data-flag-act="${esc(f.id)}" style="width:160px">
            <option value="">Apply action…</option>
            <option value="warn">Warn</option>
            <option value="timeout">Timeout</option>
            <option value="kick">Kick</option>
            <option value="ban">Ban</option>
          </select>
        </div>` : ''}
      </div></div>`;
    };
    el.innerHTML = pending.map(f => card(f, true)).join('') + others.map(f => card(f, false)).join('');
    el.querySelectorAll('button[data-flag]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await act({ action: 'flag-review', flagId: btn.dataset.flag, status: btn.dataset.status });
        if (r) { toast('Flag updated.'); await reload(); }
      });
    });
    el.querySelectorAll('select[data-flag-act]').forEach(sel => {
      sel.addEventListener('change', async () => {
        const act_ = sel.value;
        if (!act_) return;
        sel.value = '';
        if (!confirm(`Apply "${act_}" to this member?`)) return;
        const r = await act({ action: 'flag-action', flagId: sel.dataset.flagAct, action: act_ });
        if (r) { toast('Action applied.'); await reload(); }
      });
    });
  }

  function renderPurge() {
    const el = document.getElementById('ag-purge');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <input class="input" id="ag-purge-user" list="ag-purge-users" placeholder="User ID" style="width:240px">
        <datalist id="ag-purge-users">${members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)}</option>`).join('')}</datalist>
        <button class="btn btn-danger btn-sm" id="ag-purge-user-btn">Delete this user's data</button>
      </div>
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
        <button class="btn btn-danger btn-sm" id="ag-purge-guild-btn">Delete all stored data for this server</button>
        <span style="color:var(--text-muted);font-size:12px">Keeps your configuration; removes verification records, IP hashes and flags.</span>
      </div>`;
    document.getElementById('ag-purge-user-btn')?.addEventListener('click', async () => {
      const userId = document.getElementById('ag-purge-user')?.value.trim();
      if (!userId) { toast('Enter a user ID.', 'error'); return; }
      if (!confirm('Delete all verification and IP-association data for this user?')) return;
      const r = await act({ action: 'purge-user', userId });
      if (r) { toast('User data deleted.'); await reload(); }
    });
    document.getElementById('ag-purge-guild-btn')?.addEventListener('click', async () => {
      if (!confirm('Delete ALL stored verification/IP/flag data for this server? This cannot be undone.')) return;
      const r = await act({ action: 'purge-guild' });
      if (r) { toast('Server data deleted.'); await reload(); }
    });
  }

  function render() {
    renderGeneral();
    renderVpn();
    renderData();
    renderExemptions();
    renderReview();
    renderPurge();
    document.querySelectorAll('[data-save]').forEach(btn => btn.addEventListener('click', saveAll));
    document.querySelectorAll('.toggle[data-toggle]').forEach(t => {
      t.addEventListener('click', () => t.classList.toggle('on'));
    });
    document.querySelectorAll('[data-panel-post]').forEach(btn => btn.addEventListener('click', async () => {
      const saved = await saveCurrent();
      if (!saved) return;
      const posted = await act({ action: 'panel-post' });
      if (posted) { toast('Verification panel posted.'); await reload(); }
    }));
  }

  if (!(await load())) {
    toast('Failed to load verification settings.', 'error');
    return;
  }
  render();
}
