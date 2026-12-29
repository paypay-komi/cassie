export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync, inputAsync } = ctx;

  const AN_TYPES = [
    ['ban', 'Mass Ban'], ['channel', 'Channel Delete'], ['role', 'Role Delete'],
  ];
  const AN_PUNISHMENTS = ['ban', 'kick', 'strip', 'timeout'];
  const AR_TYPES = [
    ['age', 'Account Age Check'], ['massjoin', 'Mass Join Detection'],
    ['username', 'Username Patterns'],
  ];

  function formatDurationShort(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!value) return '';
    const units = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]];
    const parts = [];
    let left = value;
    for (const [label, size] of units) {
      const amount = Math.floor(left / size);
      if (amount) {
        parts.push(`${amount}${label}`);
        left -= amount * size;
      }
    }
    return parts.join(' ');
  }

  let an = {};
  let ar = {};
  let anModules = [];
  let arModules = [];
  let channels = [];
  let members = [];

  async function loadAll() {
    const [cfgRes, tgtRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) return false;
    const cfg = cfgRes.config || {};
    an = cfg.antinukeConfig || {};
    ar = cfg.antiraidConfig || {};
    anModules = an.modules || [];
    arModules = ar.modules || [];
    channels = ((tgtRes.ok ? tgtRes : {}).channels || []).filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
    members = (tgtRes.ok ? tgtRes : {}).members || [];
    return true;
  }

  if (!(await loadAll())) {
    showMsg('Failed to load security config.');
    return;
  }

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (!el) return;
    el.dataset.disabled = String(!on);
    el.classList.toggle('on', on);
  }

  function channelOptions(selected) {
    let h = '<option value="">None</option>';
    for (const ch of channels) {
      h += `<option value="${esc(ch.id)}" ${ch.id === selected ? 'selected' : ''}>#${esc(ch.name)}</option>`;
    }
    return h;
  }

  // Empty input clears the setting.
  function optionalValue(input) {
    const value = input.value.trim();
    return value === '' ? null : value;
  }

  async function askUserId(title) {
    const raw = await inputAsync(title, 'User ID', 'Paste a user ID');
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    const text = String(raw).trim();
    const mention = /^<@!?(\d+)>$/.exec(text);
    const id = mention ? mention[1] : text;
    if (!/^\d{17,20}$/.test(id)) {
      toast('Enter a valid Discord user ID.', 'error');
      return null;
    }
    return id;
  }

  function userLabel(id) {
    const m = members.find(x => x.id === id);
    return m ? `${m.displayName || m.username} (${id})` : id;
  }

  window._toggleSecurity = async function (type, el) {
    if (type === 'antinuke') {
      const r = await api('/api/data/guild-antinuke-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, config: { enabled: !an.enabled } }),
      });
      if (r.ok) { an.enabled = !an.enabled; showSaved(); } else toast(r.error || 'Failed to save.', 'error');
      setToggle('toggle-antinuke', an.enabled);
    } else if (type === 'antiraid') {
      const r = await api('/api/data/guild-antiraid-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, config: { enabled: !ar.enabled } }),
      });
      if (r.ok) { ar.enabled = !ar.enabled; showSaved(); } else toast(r.error || 'Failed to save.', 'error');
      setToggle('toggle-antiraid', ar.enabled);
    }
  };

  // === ANTINUKE MODULES ===
  function anModuleRow(type) {
    return anModules.find(m => m.type === type) || null;
  }

  async function saveAnModule(type, patch) {
    const r = await api('/api/data/guild-antinuke-module', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, type, ...patch }),
    });
    if (!r.ok) { toast(r.error || 'Failed to save.', 'error'); return false; }
    if (r.module) {
      const i = anModules.findIndex(m => m.type === type);
      if (i >= 0) anModules[i] = r.module; else anModules.push(r.module);
    }
    showSaved();
    return true;
  }

  function renderAnModules() {
    const el = document.getElementById('antinuke-modules');
    if (!el) return;
    el.innerHTML = AN_TYPES.map(([type, label]) => {
      const mod = anModuleRow(type);
      const enabled = !!(mod && mod.enabled);
      const punishment = mod?.punishment || 'ban';
      return `
      <div class="item">
        <div class="module-header">
          <strong>${label}</strong>
          <div class="toggle${enabled ? ' on' : ''}" data-an-toggle="${type}" data-disabled="${!enabled}" data-tooltip="Enable or disable ${esc(label)} detection."></div>
        </div>
        <div class="module-controls">
          <div class="module-field">
            <label>Punishment</label>
            <select class="input" data-an-punish="${type}" style="width:110px" data-tooltip="Action taken when this module triggers.">
              ${AN_PUNISHMENTS.map(p => `<option value="${p}" ${p === punishment ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div class="module-field" style="display:${punishment === 'timeout' ? '' : 'none'}">
            <label>Timeout</label>
            <input type="text" class="input" data-an-duration="${type}" value="${esc(formatDurationShort(mod?.punishmentDuration))}" placeholder="1h" style="width:130px" data-tooltip="Accepts seconds or units such as 30m, 2h, 1d, or 1h 30m. Blank uses 1 hour.">
          </div>
          <div class="module-field">
            <label>Log</label>
            <select class="input" data-an-log="${type}" style="width:180px" data-tooltip="Channel where this module's triggers are logged.">${channelOptions(mod?.logChannelId)}</select>
          </div>
          <div class="module-field">
            <label>Threshold</label>
            <input type="number" class="input" data-an-threshold="${type}" value="${mod?.threshold ?? ''}" placeholder="1" min="1" step="1" style="width:80px" data-tooltip="Number of events within the window that triggers punishment; blank triggers on the first event.">
          </div>
          <div class="module-field">
            <label>Window (s)</label>
            <input type="text" class="input" data-an-window="${type}" value="${esc(formatDurationShort(mod?.window))}" placeholder="60s" style="width:90px" data-tooltip="Time window for counting events. Accepts seconds or units like 30s, 5m. Blank uses 60s.">
          </div>
        </div>
      </div>`;
    }).join('');

    el.querySelectorAll('[data-an-toggle]').forEach(t => {
      t.onclick = async function () {
        const type = this.dataset.anToggle;
        const mod = anModuleRow(type);
        await saveAnModule(type, { enabled: !(mod && mod.enabled) });
        renderAnModules();
      };
    });
    el.querySelectorAll('[data-an-punish]').forEach(sel => {
      sel.onchange = async function () {
        await saveAnModule(this.dataset.anPunish, { punishment: this.value });
        renderAnModules();
      };
    });
    const bindAn = (attr, key, read) => {
      el.querySelectorAll(`[${attr}]`).forEach(inp => {
        inp.onchange = async function () {
          if (!(await saveAnModule(this.getAttribute(attr), { [key]: read(this) }))) renderAnModules();
        };
      });
    };
    bindAn('data-an-duration', 'punishmentDuration', optionalValue);
    bindAn('data-an-log', 'logChannelId', optionalValue);
    bindAn('data-an-threshold', 'threshold', optionalValue);
    bindAn('data-an-window', 'window', optionalValue);
  }

  // === ANTINUKE ADMINS / WHITELIST ===
  function renderAnLists() {
    const el = document.getElementById('antinuke-lists');
    if (!el) return;
    const admins = an.admins || [];
    const whitelisted = an.whitelisted || [];
    el.innerHTML = `
      <div style="margin-bottom:var(--sp-4)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);margin-bottom:var(--sp-2)">
          <strong style="font-size:var(--text-sm)">Admins (bypass antinuke checks)</strong>
          <button class="btn btn-secondary btn-sm" id="an-add-admin" data-tooltip="Admins bypass antinuke checks. Antinuke commands still require Manage Server.">+ Add Admin</button>
        </div>
        <div class="pill-list">${admins.map(id => `<span class="pill">${esc(userLabel(id))} <button class="pill-remove" data-an-rm-admin="${esc(id)}" aria-label="Remove admin" data-tooltip="Remove this antinuke admin.">×</button></span>`).join('') || '<span style="color:var(--text-2);font-size:var(--text-sm)">No admins</span>'}</div>
      </div>
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);margin-bottom:var(--sp-2)">
          <strong style="font-size:var(--text-sm)">Whitelisted (bypasses antinuke checks)</strong>
          <button class="btn btn-secondary btn-sm" id="an-add-wl" data-tooltip="Whitelisted users bypass antinuke checks.">+ Add Whitelisted</button>
        </div>
        <div class="pill-list">${whitelisted.map(id => `<span class="pill">${esc(userLabel(id))} <button class="pill-remove" data-an-rm-wl="${esc(id)}" aria-label="Remove whitelisted user" data-tooltip="Remove this antinuke whitelist entry.">×</button></span>`).join('') || '<span style="color:var(--text-2);font-size:var(--text-sm)">No whitelisted users</span>'}</div>
      </div>`;

    el.querySelector('#an-add-admin').onclick = async () => {
      const id = await askUserId('Add Antinuke Admin');
      if (!id) return;
      const adminsNew = [...(an.admins || [])];
      if (!adminsNew.includes(id)) adminsNew.push(id);
      const r = await api('/api/data/guild-antinuke-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, admins: adminsNew }),
      });
      if (r.ok) { an.admins = r.config?.admins || adminsNew; showSaved(); renderAnLists(); } else toast(r.error || 'Failed.', 'error');
    };
    el.querySelector('#an-add-wl').onclick = async () => {
      const id = await askUserId('Add Whitelisted User');
      if (!id) return;
      const wlNew = [...(an.whitelisted || [])];
      if (!wlNew.includes(id)) wlNew.push(id);
      const r = await api('/api/data/guild-antinuke-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, whitelisted: wlNew }),
      });
      if (r.ok) { an.whitelisted = r.config?.whitelisted || wlNew; showSaved(); renderAnLists(); } else toast(r.error || 'Failed.', 'error');
    };
    el.querySelectorAll('[data-an-rm-admin]').forEach(btn => {
      btn.onclick = async function () {
        const adminsNew = (an.admins || []).filter(id => id !== this.dataset.anRmAdmin);
        const r = await api('/api/data/guild-antinuke-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, admins: adminsNew }),
        });
        if (r.ok) { an.admins = r.config?.admins || adminsNew; showSaved(); renderAnLists(); } else toast(r.error || 'Failed.', 'error');
      };
    });
    el.querySelectorAll('[data-an-rm-wl]').forEach(btn => {
      btn.onclick = async function () {
        const wlNew = (an.whitelisted || []).filter(id => id !== this.dataset.anRmWl);
        const r = await api('/api/data/guild-antinuke-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, whitelisted: wlNew }),
        });
        if (r.ok) { an.whitelisted = r.config?.whitelisted || wlNew; showSaved(); renderAnLists(); } else toast(r.error || 'Failed.', 'error');
      };
    });
  }

  // === ANTIRAID MODULES ===
  function arModuleRow(type) {
    return arModules.find(m => m.type === type) || null;
  }

  async function saveArModule(type, patch) {
    const r = await api('/api/data/guild-antiraid-module', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, type, ...patch }),
    });
    if (!r.ok) { toast(r.error || 'Failed to save.', 'error'); return false; }
    if (r.module) {
      const i = arModules.findIndex(m => m.type === type);
      if (i >= 0) arModules[i] = r.module; else arModules.push(r.module);
    }
    showSaved();
    return true;
  }

  function renderArModules() {
    const el = document.getElementById('antiraid-modules');
    if (!el) return;
    el.innerHTML = AR_TYPES.map(([type, label]) => {
      const mod = arModuleRow(type);
      const enabled = !!(mod && mod.enabled);
      let extra = '';
      if (type === 'age') {
        extra = `<div class="module-field"><label>Min account age (days)</label><input type="number" class="input" data-ar-age="${type}" value="${mod?.maxAgeDays ?? ''}" placeholder="${enabled ? 'not set' : 7}" min="1" step="1" style="width:80px" data-tooltip="Reject accounts younger than this many days. Defaults to 7 when enabled."></div>`;
      } else if (type === 'username') {
        extra = `<div class="module-field module-field-wide"><label>Username patterns</label><input class="input" data-ar-patterns="${type}" value="${esc((mod?.usernamePatterns || []).join(', '))}" placeholder="comma separated patterns" style="flex:1;min-width:200px" data-tooltip="Comma-separated patterns matched against usernames."></div>`;
      } else if (type === 'massjoin') {
        extra = `<div class="module-field"><label>Threshold</label><input type="number" class="input" data-ar-threshold="${type}" value="${mod?.threshold ?? ''}" placeholder="off" min="1" step="1" style="width:80px" data-tooltip="Number of joins within the window that triggers lockdown. Blank disables this check."></div>
                 <div class="module-field"><label>Window</label><input type="text" class="input" data-ar-window="${type}" value="${esc(formatDurationShort(mod?.window))}" placeholder="30s" style="width:90px" data-tooltip="Time window for counting joins. Accepts seconds or units like 30s, 5m. Blank uses 30s."></div>`;
      }
      const actionSel = type !== 'massjoin'
        ? `<div class="module-field"><label>Action</label><select class="input" data-ar-action="${type}" style="width:100px" data-tooltip="Action applied to accounts caught by this module.">
             <option value="kick" ${(mod?.action || 'kick') === 'kick' ? 'selected' : ''}>kick</option>
             <option value="ban" ${mod?.action === 'ban' ? 'selected' : ''}>ban</option>
           </select></div>`
        : '';
      return `
      <div class="item">
        <div class="module-header">
          <strong>${label}</strong>
          <div class="toggle${enabled ? ' on' : ''}" data-ar-toggle="${type}" data-disabled="${!enabled}" data-tooltip="Enable or disable ${esc(label)} protection."></div>
        </div>
        <div class="module-controls">
          ${actionSel}${extra}
        </div>
      </div>`;
    }).join('');

    el.querySelectorAll('[data-ar-toggle]').forEach(t => {
      t.onclick = async function () {
        const type = this.dataset.arToggle;
        const mod = arModuleRow(type);
        await saveArModule(type, { enabled: !(mod && mod.enabled) });
        renderArModules();
      };
    });
    const bindAr = (attr, key, read) => {
      el.querySelectorAll(`[${attr}]`).forEach(inp => {
        inp.onchange = async function () {
          const type = this.getAttribute(attr);
          const ok = await saveArModule(type, { [key]: read(this) });
          if (!ok) renderArModules();
          // Clearing an enabled age module restores the default.
          else if (key === 'maxAgeDays') this.value = arModuleRow(type)?.maxAgeDays ?? '';
        };
      });
    };
    bindAr('data-ar-action', 'action', inp => inp.value);
    bindAr('data-ar-age', 'maxAgeDays', optionalValue);
    bindAr('data-ar-threshold', 'threshold', optionalValue);
    bindAr('data-ar-window', 'window', optionalValue);
    bindAr('data-ar-patterns', 'usernamePatterns', inp => inp.value.split(',').map(s => s.trim()).filter(Boolean));
  }

  // === ANTIRAID WHITELIST + LOCKDOWN ===
  function renderArWhitelist() {
    const el = document.getElementById('antiraid-whitelist');
    if (!el) return;
    const whitelisted = ar.whitelisted || [];
    el.innerHTML = `
      ${ar.lockdown ? `<div class="msg msg-error" style="margin-bottom:var(--sp-3);display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3)">
        <span>Lockdown is currently ACTIVE (@everyone cannot send messages).</span>
        <button class="btn btn-secondary btn-sm" id="ar-unlock" data-tooltip="Lift the raid lockdown and restore @everyone Send Messages.">Disable Lockdown</button>
      </div>` : `<div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);margin-bottom:var(--sp-4)">
        <strong style="font-size:var(--text-sm)">Lockdown is off</strong>
        <button class="btn btn-secondary btn-sm" id="ar-lock" data-tooltip="Remove Send Messages from @everyone until lockdown is lifted.">Enable Lockdown</button>
      </div>`}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);margin-bottom:var(--sp-2)">
        <strong style="font-size:var(--text-sm)">Whitelisted (bypasses antiraid checks)</strong>
        <button class="btn btn-secondary btn-sm" id="ar-add-wl" data-tooltip="Whitelisted users bypass antiraid checks.">+ Add Whitelisted</button>
      </div>
      <div class="pill-list">${whitelisted.map(id => `<span class="pill">${esc(userLabel(id))} <button class="pill-remove" data-ar-rm-wl="${esc(id)}" aria-label="Remove whitelisted user" data-tooltip="Remove this antiraid whitelist entry.">×</button></span>`).join('') || '<span style="color:var(--text-2);font-size:var(--text-sm)">No whitelisted users</span>'}</div>`;

    const lockBtn = el.querySelector('#ar-lock');
    if (lockBtn) {
      lockBtn.onclick = async () => {
        if (!(await confirmAsync('Enable Lockdown', 'This removes <strong>Send Messages</strong> from @everyone until you disable lockdown.'))) return;
        lockBtn.disabled = true;
        const r = await api('/api/data/guild-antiraid-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, config: { lockdown: true } }),
        });
        lockBtn.disabled = false;
        if (r.ok) { ar.lockdown = true; showSaved(); renderArWhitelist(); } else toast(r.error || 'Failed to enable lockdown.', 'error');
      };
    }
    const unlockBtn = el.querySelector('#ar-unlock');
    if (unlockBtn) {
      unlockBtn.onclick = async () => {
        const r = await api('/api/data/guild-antiraid-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, config: { lockdown: false } }),
        });
        if (r.ok) { ar.lockdown = false; showSaved(); renderArWhitelist(); } else toast(r.error || 'Failed.', 'error');
      };
    }
    el.querySelector('#ar-add-wl').onclick = async () => {
      const id = await askUserId('Add Whitelisted User');
      if (!id) return;
      const wlNew = [...(ar.whitelisted || [])];
      if (!wlNew.includes(id)) wlNew.push(id);
      const r = await api('/api/data/guild-antiraid-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, whitelisted: wlNew }),
      });
      if (r.ok) { ar.whitelisted = r.config?.whitelisted || wlNew; showSaved(); renderArWhitelist(); } else toast(r.error || 'Failed.', 'error');
    };
    el.querySelectorAll('[data-ar-rm-wl]').forEach(btn => {
      btn.onclick = async function () {
        const wlNew = (ar.whitelisted || []).filter(id => id !== this.dataset.arRmWl);
        const r = await api('/api/data/guild-antiraid-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, whitelisted: wlNew }),
        });
        if (r.ok) { ar.whitelisted = r.config?.whitelisted || wlNew; showSaved(); renderArWhitelist(); } else toast(r.error || 'Failed.', 'error');
      };
    });
  }

  setToggle('toggle-antinuke', !!an.enabled);
  setToggle('toggle-antiraid', !!ar.enabled);
  renderAnModules();
  renderAnLists();
  renderArModules();
  renderArWhitelist();
}
