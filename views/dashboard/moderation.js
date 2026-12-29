export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync } = ctx;

  const INVOKE_COMMANDS = ['warn', 'kick', 'ban', 'hardban', 'softban', 'timeout', 'jail', 'imute', 'rmute'];
  const WARN_ACTIONS = ['timeout', 'kick', 'jail', 'hardban', 'softban', 'ban'];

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

  let jail = { enabled: false };
  let imute = { enabled: false };
  let rmute = { enabled: false };
  let warnPunish = [];
  let invokes = [];
  let channels = [];
  let voiceChannels = [];
  let allChannels = [];
  let roles = [];

  async function loadAll() {
    const [cfgRes, tgtRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) return false;
    const cfg = cfgRes.config || {};
    jail = cfg.jailConfig || { enabled: false };
    imute = cfg.imuteConfig || { enabled: false };
    rmute = cfg.rmuteConfig || { enabled: false };
    warnPunish = cfg.warnPunishments || [];
    invokes = cfg.invokeConfigs || [];
    const targets = tgtRes.ok ? tgtRes : {};
    allChannels = targets.channels || [];
    channels = allChannels.filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
    voiceChannels = allChannels.filter(c => c.type === 'voice' || c.type === 2);
    roles = targets.roles || [];
    return true;
  }

  if (!(await loadAll())) {
    showMsg('Failed to load moderation config.');
    return;
  }

  // The bot enables each feature as soon as a role is configured.
  function setStatus(kind, cfg) {
    const el = document.getElementById(`status-${kind}`);
    if (!el) return;
    const on = !!cfg.roleId;
    el.className = `badge ${on ? 'badge-green' : 'badge-yellow'}`;
    el.textContent = on ? 'On' : 'Off';
  }

  function channelOptions(selected, list = channels, prefix = '#') {
    let h = '<option value="">None</option>';
    for (const ch of list) {
      h += `<option value="${esc(ch.id)}" ${ch.id === selected ? 'selected' : ''}>${prefix}${esc(ch.name)}</option>`;
    }
    // Keep a stale stored value visible so it can be cleared.
    if (selected && !list.some(ch => ch.id === selected)) {
      const stale = allChannels.find(ch => ch.id === selected);
      h += `<option value="${esc(selected)}" selected>${esc(stale ? stale.name : selected)} (unsupported)</option>`;
    }
    return h;
  }

  function roleOptions(selected) {
    let h = '<option value="">None</option>';
    for (const r of roles) {
      if (r.managed && r.id !== selected) continue;
      h += `<option value="${esc(r.id)}" ${r.id === selected ? 'selected' : ''}>@${esc(r.name)}${r.managed ? ' (managed)' : ''}</option>`;
    }
    if (selected && !roles.some(r => r.id === selected)) {
      h += `<option value="${esc(selected)}" selected>${esc(selected)} (missing)</option>`;
    }
    return h;
  }

  function roleLabel(id) {
    const r = roles.find(x => x.id === id);
    return r ? '@' + r.name : id;
  }

  async function saveJail(patch) {
    const r = await api('/api/data/guild-jail-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (r.ok) {
      Object.assign(jail, patch);
      if (r.config) Object.assign(jail, r.config);
      showSaved();
      return true;
    }
    toast(r.error || 'Failed to save.', 'error');
    return false;
  }

  async function saveMute(muteType, patch) {
    const r = await api('/api/data/guild-muted-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, muteType, config: patch }),
    });
    if (r.ok) {
      const target = muteType === 'imute' ? imute : rmute;
      Object.assign(target, patch);
      if (r.config) Object.assign(target, r.config);
      showSaved();
      return true;
    }
    toast(r.error || 'Failed to save.', 'error');
    return false;
  }

  // === SHARED MOD LOG ===
  function renderModLog() {
    const el = document.getElementById('mod-log-config');
    if (!el) return;
    const current = jail.logChannelId || imute.logChannelId || rmute.logChannelId || null;
    el.innerHTML = `
      <div class="toggle-row" style="padding-top:0">
        <div class="toggle-info">
          <div class="toggle-label">Log Channel</div>
          <div class="toggle-desc">Moderation cases are posted here</div>
        </div>
        <select class="input" id="mod-log" style="width:260px" data-tooltip="Channel where moderation actions such as warns, bans, jails, and mutes are logged.">${channelOptions(current)}</select>
      </div>`;
    el.querySelector('#mod-log').onchange = async function () {
      const logChannelId = this.value || null;
      // The API writes this to all three configs.
      if (await saveJail({ logChannelId })) {
        imute.logChannelId = logChannelId;
        rmute.logChannelId = logChannelId;
      }
      renderModLog();
    };
  }

  // === JAIL CONFIG ===
  function renderJailConfig() {
    setStatus('jail', jail);
    const el = document.getElementById('jail-config');
    if (!el) return;
    el.innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Jail Voice Channel</div>
          <div class="toggle-desc">Voice channel jailed members are moved to if they are in voice</div>
        </div>
        <select class="input" id="jail-channel" style="width:260px" data-tooltip="Voice channel used to hold jailed members.">${channelOptions(jail.channelId, voiceChannels, '🔊 ')}</select>
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Jail Role</div>
          <div class="toggle-desc">Role given to jailed users</div>
        </div>
        <select class="input" id="jail-role" style="width:260px" data-tooltip="Role applied to jailed members.">${roleOptions(jail.roleId)}</select>
      </div>`;
    el.querySelector('#jail-channel').onchange = async function () { await saveJail({ channelId: this.value || null }); renderJailConfig(); };
    el.querySelector('#jail-role').onchange = async function () { await saveJail({ roleId: this.value || null }); renderJailConfig(); };
  }

  // === IMUTE / RMUTE CONFIG ===
  function renderMuteConfig(id, hostId, muteType) {
    const cfg = muteType === 'imute' ? imute : rmute;
    setStatus(muteType, cfg);
    const el = document.getElementById(hostId);
    if (!el) return;
    el.innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">${muteType === 'imute' ? 'Image' : 'Reaction'} Mute Role</div>
          <div class="toggle-desc">Role applied to ${muteType === 'imute' ? 'image' : 'reaction'} muted users</div>
        </div>
        <select class="input" id="${id}-role" style="width:260px" data-tooltip="Role applied to ${muteType === 'imute' ? 'image' : 'reaction'} muted members.">${roleOptions(cfg.roleId)}</select>
      </div>`;
    el.querySelector(`#${id}-role`).onchange = async function () {
      await saveMute(muteType, { roleId: this.value || null });
      renderMuteConfig(id, hostId, muteType);
    };
  }

  // === WARN PUNISHMENTS ===
  async function warnAction(payload) {
    const r = await api('/api/data/guild-warn-punishments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function renderWarnPunishments() {
    const el = document.getElementById('warn-punishments');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap">
        <input type="number" class="input" id="wp-threshold" placeholder="Warn count" min="1" style="width:110px" data-tooltip="Number of warnings that triggers this punishment.">
        <select class="input" id="wp-action" style="width:120px" data-tooltip="Action applied when the warning threshold is reached.">
          ${WARN_ACTIONS.map(a => `<option value="${a}">${a}</option>`).join('')}
        </select>
        <input type="text" class="input" id="wp-duration" placeholder="Duration, e.g. 1h" style="width:150px" data-tooltip="Accepts seconds or units such as 30m, 2h, 1d, or 1h 30m. Only used for timeout actions.">
        <button class="btn btn-secondary btn-sm" id="wp-add" data-tooltip="Add this warning escalation.">Add Punishment</button>
      </div>
      ${!warnPunish.length ? '<div class="inline-empty">No warn punishments configured. Add thresholds to escalate action automatically.</div>' : ''}
      ${warnPunish.slice().sort((a, b) => a.threshold - b.threshold).map(wp => `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
            <strong style="min-width:110px">${wp.threshold} warn${wp.threshold === 1 ? '' : 's'}</strong>
            <span class="badge badge-red">${esc(wp.action)}</span>
            ${wp.duration ? `<span style="color:var(--text-2)">${esc(formatDurationShort(wp.duration))}</span>` : ''}
            <button class="btn btn-sm btn-ghost del-btn" data-wp-remove="${wp.threshold}" style="margin-left:auto" data-tooltip="Remove this warning escalation.">Remove</button>
          </div>
        </div>`).join('')}`;

    const actionSel = el.querySelector('#wp-action');
    const durInput = el.querySelector('#wp-duration');
    actionSel.onchange = () => { durInput.style.display = actionSel.value === 'timeout' ? '' : 'none'; };
    actionSel.onchange();

    el.querySelector('#wp-add').onclick = () => {
      const threshold = Number(el.querySelector('#wp-threshold').value);
      const punishAction = el.querySelector('#wp-action').value;
      const durRaw = el.querySelector('#wp-duration').value.trim();
      if (!Number.isInteger(threshold) || threshold < 1) { toast('Enter a whole warn count of at least 1.', 'error'); return; }
      if (punishAction === 'timeout' && (!durRaw || Number(durRaw) === 0)) { toast('Enter a timeout duration, such as 1h.', 'error'); return; }
      warnAction({ action: 'add', threshold, punishAction, duration: punishAction === 'timeout' ? durRaw : null });
    };
    el.querySelectorAll('[data-wp-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Punishment', `Remove the punishment at <strong>${this.dataset.wpRemove}</strong> warns?`))) return;
        warnAction({ action: 'remove', threshold: Number(this.dataset.wpRemove) });
      };
    });
  }

  // === INVOKE MESSAGES ===
  async function invokeAction(payload) {
    const r = await api('/api/data/guild-invoke-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  let editingInvoke = null;

  function renderInvokes() {
    const el = document.getElementById('invoke-templates');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:var(--sp-3);margin-bottom:var(--sp-2)">
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <select class="input" id="iv-command" style="width:130px" data-tooltip="Moderation command this message is for.">
            ${INVOKE_COMMANDS.map(c => `<option value="${c}">${c}</option>`).join('')}
          </select>
          <select class="input" id="iv-type" style="width:130px" data-tooltip="Send the message by DM or in the current channel.">
            <option value="dm">DM</option>
            <option value="message">Channel message</option>
          </select>
          <button class="btn btn-primary btn-sm" id="iv-save" data-tooltip="Save this invoke message for the selected command and destination.">${editingInvoke ? 'Update' : 'Add'} Invoke Message</button>
          ${editingInvoke ? '<button class="btn btn-ghost btn-sm" id="iv-cancel" data-tooltip="Discard changes and clear the invoke message editor.">Cancel edit</button>' : ''}
        </div>
        <textarea class="input" id="iv-content" rows="3" placeholder="Message content. Tokens: {user} {user.tag} {moderator} {guild} {reason} {duration} {case} {channel}" data-tooltip="Tokens in braces are replaced with details of the moderation action."></textarea>
      </div>
      ${!invokes.length ? '<div class="inline-empty">No invoke messages configured. These are sent when a moderation action is taken.</div>' : ''}
      ${invokes.map(iv => `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);align-items:flex-start;flex-wrap:wrap">
            <strong style="min-width:80px">${esc(iv.command)}</strong>
            <span class="badge badge-blue">${iv.type === 'dm' ? 'DM' : 'message'}</span>
            <div style="flex:1;min-width:200px;color:var(--text-1);font-size:var(--text-sm);word-break:break-word">${esc(iv.content)}</div>
            <button class="btn btn-sm btn-ghost" data-iv-edit="${esc(iv.command)}|${esc(iv.type)}" data-tooltip="Load this message into the editor.">Edit</button>
            <button class="btn btn-sm btn-ghost del-btn" data-iv-remove="${esc(iv.command)}" data-iv-type="${esc(iv.type)}" data-tooltip="Delete this invoke message.">Remove</button>
          </div>
        </div>`).join('')}`;

    const cmdSel = el.querySelector('#iv-command');
    const typeSel = el.querySelector('#iv-type');
    const content = el.querySelector('#iv-content');
    if (editingInvoke) {
      cmdSel.value = editingInvoke.command;
      typeSel.value = editingInvoke.type;
      content.value = editingInvoke.content;
    }
    el.querySelector('#iv-save').onclick = () => {
      const command = cmdSel.value;
      const type = typeSel.value;
      const text = content.value.trim();
      if (!text) { toast('Enter message content.', 'error'); return; }
      editingInvoke = null;
      invokeAction({ command, type, content: text });
    };
    const cancelBtn = el.querySelector('#iv-cancel');
    if (cancelBtn) cancelBtn.onclick = () => { editingInvoke = null; renderInvokes(); };
    el.querySelectorAll('[data-iv-edit]').forEach(btn => {
      btn.onclick = function () {
        const [command, type] = this.dataset.ivEdit.split('|');
        const iv = invokes.find(x => x.command === command && x.type === type);
        editingInvoke = iv ? { command, type, content: iv.content } : null;
        renderInvokes();
      };
    });
    el.querySelectorAll('[data-iv-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Invoke Message', `Remove the <strong>${esc(this.dataset.ivRemove)}</strong> (${esc(this.dataset.ivType)}) invoke message?`))) return;
        invokeAction({ action: 'delete', command: this.dataset.ivRemove, type: this.dataset.ivType });
      };
    });
  }

  async function refresh() {
    if (!(await loadAll())) return;
    renderWarnPunishments();
    renderInvokes();
  }

  renderModLog();
  renderJailConfig();
  renderMuteConfig('imu', 'imute-config', 'imute');
  renderMuteConfig('rmu', 'rmute-config', 'rmute');
  renderWarnPunishments();
  renderInvokes();
}
