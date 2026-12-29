export async function init(ctx) {
  const { guildId, api, esc, showMsg, showSaved, toast, confirmAsync, saveToggle } = ctx;

  function fmtDur(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!value) return '';
    const units = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]];
    const parts = [];
    let left = value;
    for (const [label, size] of units) {
      const amount = Math.floor(left / size);
      if (amount) { parts.push(`${amount}${label}`); left -= amount * size; }
    }
    return parts.join(' ');
  }

  function revealCounting() {
    document.getElementById('counting-pending')?.remove();
    const body = document.getElementById('counting-body');
    if (body) body.hidden = false;
  }

  const data = await api(`/api/data/guild-counting?guildId=${guildId}`);
  if (!data.ok) {
    const pending = document.getElementById('counting-pending');
    if (pending) pending.textContent = 'Failed to load counting config.';
    showMsg('Failed to load counting config.');
    return;
  }

  // Mirrors the CountingConfig schema defaults for servers that have not saved yet.
  let config = data.config || {
    enabled: false,
    channelId: null,
    currentCount: '0',
    highScore: '0',
    lastCounterId: null,
    resetOnFail: true,
    deleteWrong: true,
    allowDecimals: false,
    allowMath: false,
    allowText: false,
    cooldownMs: 0,
    showOnFail: true,
    reactOnWrong: true,
    reactOnCorrect: true,
    failMsgDeleteSeconds: 0,
  };
  const leaderboard = data.leaderboard || [];

  // Channel dropdown
  const channelsRes = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const allChannels = channelsRes.ok ? channelsRes.channels || [] : [];
  const channels = allChannels.filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
  // Keep a channel configured elsewhere (e.g. a thread or voice chat) selectable.
  if (config.channelId && !channels.some(c => c.id === config.channelId)) {
    channels.push(allChannels.find(c => c.id === config.channelId) || { id: config.channelId, name: config.channelId });
  }
  const channelSelect = document.getElementById('counting-channel');
  channelSelect.innerHTML = '<option value="">Select a channel...</option>' +
    channels.map(c => `<option value="${esc(c.id)}"${config.channelId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');

  const toggleIds = {
    enabled: 'counting-enabled',
    resetOnFail: 'counting-reset',
    deleteWrong: 'counting-delete',
    allowDecimals: 'counting-decimals',
    allowMath: 'counting-math',
    allowText: 'counting-text',
    reactOnWrong: 'counting-reactwrong',
    reactOnCorrect: 'counting-reactcorrect',
    showOnFail: 'counting-showfail',
  };
  const statInputs = {
    currentCount: { input: 'counting-current-input', display: 'stat-current', label: 'Current count' },
    highScore: { input: 'counting-high-input', display: 'stat-high', label: 'High score' },
  };

  function renderToggles() {
    for (const [key, id] of Object.entries(toggleIds)) {
      // Leave a toggle alone while its own save is in flight.
      if (document.getElementById(id)?.dataset.saving === 'true') continue;
      setToggle(id, !!config[key]);
    }
  }

  function renderStat(key) {
    const { input, display } = statInputs[key];
    const value = String(config[key] ?? '0');
    document.getElementById(display).textContent = value;
    document.getElementById(input).value = value;
  }

  function applyConfig(next) {
    config = next;
    renderToggles();
    for (const key of Object.keys(statInputs)) {
      // Don't clobber a stat the user is in the middle of editing.
      const { input, display } = statInputs[key];
      const field = document.getElementById(input);
      const shown = document.getElementById(display);
      if (field.value === shown.textContent) renderStat(key);
      else shown.textContent = String(config[key] ?? '0');
    }
  }

  async function saveConfig(patch, fallbackError) {
    const res = await api('/api/data/guild-counting-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (!res.ok) {
      toast(res.error || fallbackError, 'error');
      return false;
    }
    applyConfig(res.config || { ...config, ...patch });
    showSaved();
    return true;
  }

  // Load config into UI
  renderToggles();
  document.getElementById('counting-cooldown').value = config.cooldownMs || 0;
  document.getElementById('counting-failmsg-delete').value = fmtDur(config.failMsgDeleteSeconds);
  renderStat('currentCount');
  renderStat('highScore');
  // Last Counter is filled in after the user fetch.

  // Leaderboard
  const lbBody = document.getElementById('counting-leaderboard');
  if (leaderboard.length === 0) {
    lbBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-2);padding:var(--sp-6)">No scores yet</td></tr>';
  } else {
    // Fetch user info for display names
    const userIds = [...new Set([...leaderboard.map(s => s.userId), config.lastCounterId].filter(Boolean))];
    const userInfoRes = await api('/api/data/guild-users-bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, userIds })
    });
    const userMap = userInfoRes.ok ? userInfoRes.users : {};
    
    // Update Last Counter stat
    if (config.lastCounterId) {
      const u = userMap[config.lastCounterId];
      const displayName = u?.member?.nickname || u?.globalName || u?.username;
      document.getElementById('stat-last').textContent = displayName ? `${displayName}` : `<@${config.lastCounterId}>`;
    }
    
    lbBody.innerHTML = leaderboard.map((s, i) => {
      const u = userMap[s.userId];
      const displayName = u?.member?.nickname || u?.globalName || u?.username || `<@${s.userId}>`;
      return `<tr><td>${i + 1}</td><td><a href="#" class="user-link" data-user-id="${s.userId}">${esc(displayName)}</a></td><td>${s.score}</td><td>${s.correct}</td><td>${s.wrong}</td></tr>`;
    }).join('');
    
    // Add click handlers for user links
    lbBody.querySelectorAll('.user-link').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        showProfileModal(link.dataset.userId, guildId);
      });
    });
  }

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (!el) return;
    el.dataset.disabled = String(!on);
    el.classList.toggle('on', on);
  }

  window._toggleSetting = async function(key, el) {
    const next = el.dataset.disabled === 'true';

    const saved = await saveToggle({
      el,
      next,
      request: async () => {
        const res = await api('/api/data/guild-counting-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, config: { [key]: next } }),
        });
        if (res.ok) applyConfig(res.config || { ...config, [key]: next });
        return res.ok;
      },
    });
    if (saved) renderToggles();
  };

  window._saveChannel = async function() {
    const sel = document.getElementById('counting-channel');
    const channelId = sel.value || null;
    // Like the create command, picking the first counting channel turns counting on.
    const enable = !!channelId && !config.channelId && !config.enabled;
    const saved = await saveConfig(enable ? { channelId, enabled: true } : { channelId }, 'Failed to set channel.');
    if (!saved) sel.value = config.channelId || '';
    else if (enable) toast('Counting enabled for this channel.', 'success');
  };

  window._saveCooldown = async function() {
    const input = document.getElementById('counting-cooldown');
    const raw = input.value.trim();
    const cooldown = Number(raw);
    if (raw === '' || !Number.isInteger(cooldown) || cooldown < 0 || cooldown > 60000) {
      toast('Cooldown must be a whole number between 0 and 60000.', 'error');
      input.value = config.cooldownMs || 0;
      return;
    }
    if (!(await saveConfig({ cooldownMs: cooldown }, 'Failed to save cooldown.'))) {
      input.value = config.cooldownMs || 0;
    }
  };

  window._saveCountStat = async function(key, btn) {
    const { input, label } = statInputs[key];
    const raw = document.getElementById(input).value.trim();
    if (!/^\d+$/.test(raw) || BigInt(raw) > 9223372036854775807n) {
      toast(`${label} must be a whole number of 0 or more.`, 'error');
      renderStat(key);
      return;
    }
    btn.disabled = true;
    // Send as a string so large counts keep full precision.
    await saveConfig({ [key]: raw }, `Failed to save ${label.toLowerCase()}.`);
    btn.disabled = false;
    renderStat(key);
  };

  window._saveFailMsgDelete = async function() {
    const input = document.getElementById('counting-failmsg-delete');
    const raw = input.value.trim();
    if (!(await saveConfig({ failMsgDeleteSeconds: raw === '' ? 0 : raw }, 'Failed to save setting.'))) {
      input.value = fmtDur(config.failMsgDeleteSeconds);
    }
  };

  window._resetCount = async function() {
    if (!(await confirmAsync('Reset Count', 'Reset the current count to 0? This cannot be undone.'))) return;
    const res = await api('/api/data/guild-counting-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId }),
    });
    if (res.ok) {
      config = { ...config, currentCount: '0', lastCounterId: null };
      renderStat('currentCount');
      document.getElementById('stat-last').textContent = '—';
      toast('Count reset to 0', 'success');
    } else {
      toast('Failed to reset count.', 'error');
    }
  };

  revealCounting();
}
