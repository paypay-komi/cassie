export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync } = ctx;

  let vmConfig = {};
  let hubs = [];
  let voiceChannels = [];
  let categories = [];
  let roles = [];
  let channelsLoaded = false;
  let editingHubChannelId = null;
  let maxBitrate = 96;

  function categoryOptions(selected) {
    let h = '<option value="">None</option>';
    for (const cat of categories) {
      h += `<option value="${esc(cat.id)}" ${cat.id === selected ? 'selected' : ''}>${esc(cat.name)}</option>`;
    }
    return h;
  }

  function voiceChannelOptions(selected) {
    let h = '<option value="">Select voice channel...</option>';
    for (const ch of voiceChannels) {
      h += `<option value="${esc(ch.id)}" ${ch.id === selected ? 'selected' : ''}>${esc(ch.name)}</option>`;
    }
    return h;
  }

  function roleOptions(selected) {
    let h = '<option value="">None</option>';
    for (const r of roles) {
      h += `<option value="${esc(r.id)}" ${r.id === selected ? 'selected' : ''}>@${esc(r.name)}</option>`;
    }
    return h;
  }

  function hubChannelLabel(channelId) {
    const ch = voiceChannels.find(c => c.id === channelId);
    return ch ? ch.name : channelId;
  }

  function hubIsMissing(channelId) {
    return channelsLoaded && !voiceChannels.some(c => c.id === channelId);
  }

  async function loadAll() {
    const [cfgRes, tgtRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) return false;
    const cfg = cfgRes.config || {};
    vmConfig = cfg.voiceMasterConfig || {};
    hubs = cfg.voiceMasterHubs || [];
    const targets = tgtRes.ok ? tgtRes : {};
    const allChannels = targets.channels || [];
    channelsLoaded = tgtRes.ok === true;
    voiceChannels = allChannels.filter(c => c.type === 'voice' || c.type === 2);
    categories = allChannels.filter(c => c.type === 'category' || c.type === 4);
    roles = targets.roles || [];
    maxBitrate = targets.maxBitrateKbps || 96;
    return true;
  }

  if (!(await loadAll())) {
    document.getElementById('vm-config').innerHTML = '<div class="msg msg-error">Failed to load voicemaster config.</div>';
    return;
  }

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (!el) return;
    el.dataset.disabled = String(!on);
    el.classList.toggle('on', on);
  }

  async function saveConfig(patch) {
    const r = await api('/api/data/guild-voicemaster-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (r.ok) {
      Object.assign(vmConfig, patch);
      if (r.config) Object.assign(vmConfig, r.config);
      showSaved();
      return true;
    }
    toast(r.error || 'Failed to save.', 'error');
    return false;
  }

  window._toggleVM = async function (key, el) {
    if (key !== 'enabled') return;
    const current = vmConfig.enabled !== false;
    await saveConfig({ enabled: !current });
    setToggle(el.id, vmConfig.enabled !== false);
  };

  setToggle('toggle-vm', vmConfig.enabled !== false);

  function renderConfig() {
    const el = document.getElementById('vm-config');
    if (!el) return;
    el.innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Category</div>
          <div class="toggle-desc">Category where temporary channels are created</div>
        </div>
        <select class="input" id="vm-category" style="width:260px" data-tooltip="Category where temporary voice channels are created.">${categoryOptions(vmConfig.categoryId)}</select>
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Default Bitrate</div>
          <div class="toggle-desc">Bitrate for new voice channels (8-${maxBitrate} kbps)</div>
        </div>
        <input type="number" class="input" id="vm-bitrate" value="${vmConfig.defaultBitrate ?? 64}" min="8" max="${maxBitrate}" step="1" style="width:100px" data-tooltip="Default bitrate in kbps; the available maximum depends on the server's boost tier.">
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Default Name</div>
          <div class="toggle-desc">Name template for new channels (use {user} for username)</div>
        </div>
        <input type="text" class="input" id="vm-name" value="${esc(vmConfig.defaultName || "{user}'s channel")}" maxlength="100" style="width:260px" data-tooltip="Supports {user} for the member's username.">
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Default Role</div>
          <div class="toggle-desc">Role given access to new channels by default</div>
        </div>
        <select class="input" id="vm-role" style="width:260px" data-tooltip="Role granted access to every temporary voice channel.">${roleOptions(vmConfig.defaultRoleId)}</select>
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Interface Enabled</div>
          <div class="toggle-desc">Show the control panel in the channel</div>
        </div>
        <div class="toggle" id="vm-interface" data-disabled="${vmConfig.interfaceEnabled === false}" data-tooltip="Post the control panel inside each temporary channel."></div>
      </div>
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Temporary</div>
          <div class="toggle-desc">Delete the channel when it becomes empty</div>
        </div>
        <div class="toggle" id="vm-temp" data-disabled="${vmConfig.temporary === false}" data-tooltip="Delete the temporary channel when the last member leaves."></div>
      </div>`;

    el.querySelector('#vm-category').onchange = async function () {
      if (!(await saveConfig({ categoryId: this.value || null }))) this.value = vmConfig.categoryId || '';
    };
    el.querySelector('#vm-bitrate').onchange = async function () {
      const bitrate = Number(this.value);
      if (this.value.trim() === '' || !Number.isInteger(bitrate) || bitrate < 8 || bitrate > maxBitrate) {
        toast(`Bitrate must be from 8 to ${maxBitrate} kbps in this server.`, 'error');
        this.value = vmConfig.defaultBitrate ?? 64;
        return;
      }
      if (!(await saveConfig({ defaultBitrate: bitrate }))) this.value = vmConfig.defaultBitrate ?? 64;
    };
    el.querySelector('#vm-name').onchange = async function () {
      const name = this.value.replace(/[\r\n]+/g, ' ').trim();
      const previous = vmConfig.defaultName || "{user}'s channel";
      if (!name || name.length > 100) {
        toast('Name template must be 1 to 100 characters.', 'error');
        this.value = previous;
        return;
      }
      this.value = (await saveConfig({ defaultName: name })) ? name : previous;
    };
    el.querySelector('#vm-role').onchange = async function () {
      if (!(await saveConfig({ defaultRoleId: this.value || null }))) this.value = vmConfig.defaultRoleId || '';
    };
    el.querySelector('#vm-interface').onclick = async function () {
      await saveConfig({ interfaceEnabled: vmConfig.interfaceEnabled === false });
      setToggle('vm-interface', vmConfig.interfaceEnabled !== false);
    };
    el.querySelector('#vm-temp').onclick = async function () {
      await saveConfig({ temporary: vmConfig.temporary === false });
      setToggle('vm-temp', vmConfig.temporary !== false);
    };
    setToggle('vm-interface', vmConfig.interfaceEnabled !== false);
    setToggle('vm-temp', vmConfig.temporary !== false);
  }

  async function hubAction(payload) {
    const r = await api('/api/data/guild-voicemaster-hubs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (!r.ok) {
      toast(r.error || 'Failed.', 'error');
      return false;
    }

    editingHubChannelId = null;
    if (r.panelUpdated === false) {
      toast('Saved, but the control panel is missing. Use Repair setup.', 'error');
    } else {
      showSaved();
    }
    await refresh();
    return true;
  }

  async function repairSetup() {
    if (!(await confirmAsync('Repair VoiceMaster', 'Recreate a missing VoiceMaster category, control panel, or hub channel?'))) return;
    const r = await api('/api/data/guild-voicemaster-repair', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId }),
    });
    if (!r.ok) {
      toast(r.error || 'Repair failed.', 'error');
      return;
    }
    editingHubChannelId = null;
    toast('VoiceMaster setup repaired.', 'success');
    await refresh();
  }

  function renderHubs() {
    const el = document.getElementById('vm-hubs');
    if (!el) return;
    if (editingHubChannelId && !hubs.some(h => h.channelId === editingHubChannelId)) {
      editingHubChannelId = null;
    }
    const editingHub = hubs.find(h => h.channelId === editingHubChannelId) || null;
    const editingMissing = editingHub ? hubIsMissing(editingHub.channelId) : false;

    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap">
        <select class="input" id="vm-hub-channel" style="width:220px" data-tooltip="Voice channel members join to create their own temporary channel.">${voiceChannelOptions(editingHub ? editingHub.channelId : null)}</select>
        <input class="input" id="vm-hub-name" value="${editingHub ? esc(editingHub.name) : ''}" maxlength="100" placeholder="${editingHub ? 'Hub name (e.g. Join to Create)' : 'Hub name (defaults to channel name)'}" style="width:240px" data-tooltip="Changing this renames the voice channel and updates its label in the shared control panel.">
        <button class="btn btn-secondary btn-sm" id="vm-hub-add" data-tooltip="${editingHub ? 'Save the channel, name, and panel label for this hub.' : 'Create a join-to-create hub. The voice channel is renamed only if you change its name.'}">${editingHub ? 'Update Hub' : 'Add Hub'}</button>
        ${editingHub ? '<button class="btn btn-ghost btn-sm" id="vm-hub-cancel" data-tooltip="Discard changes and return to adding a new hub.">Cancel</button>' : ''}
        <button class="btn btn-ghost btn-sm" id="vm-repair" style="margin-left:auto" data-tooltip="Recreate a missing VoiceMaster category, control panel channel, pinned panel message, or hub channel.">Repair setup</button>
      </div>
      <div style="color:var(--text-2);font-size:var(--text-sm);margin-bottom:var(--sp-3)">All hubs share one control panel. The panel lists every hub whose voice channel still exists; each hub can still create temporary channels.</div>
      ${editingMissing ? '<div class="inline-empty" style="color:var(--red)">This hub\'s voice channel is missing. Select a replacement and save, or use Recreate in the list.</div>' : ''}
      ${!hubs.length ? '<div class="inline-empty">No hubs configured. Add one above so users can create temporary channels.</div>' : ''}
      ${hubs.map(hub => {
        const missing = hubIsMissing(hub.channelId);
        return `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
            <strong>${esc(hub.name)}</strong>
            ${missing ? '<span class="badge badge-red">Channel missing</span>' : `<span style="color:var(--text-2);font-size:var(--text-sm)">${esc(hubChannelLabel(hub.channelId))}</span>`}
            <button class="btn btn-sm btn-ghost" data-hub-edit="${esc(hub.channelId)}" data-tooltip="Load this hub into the editor to rename or relink it.">Edit</button>
            ${missing ? `<button class="btn btn-sm btn-ghost" data-hub-recreate="${esc(hub.channelId)}" data-tooltip="Create a replacement voice channel in the VoiceMaster category.">Recreate</button>` : ''}
            <button class="btn btn-sm btn-ghost del-btn" data-hub-remove="${esc(hub.channelId)}" style="margin-left:auto" data-tooltip="Remove this hub; joining it will no longer create channels.">Remove</button>
          </div>
        </div>`;
      }).join('')}`;

    const hubChannel = el.querySelector('#vm-hub-channel');
    const hubName = el.querySelector('#vm-hub-name');
    if (!editingHub) {
      // Prefill with the selected channel's name unless the user typed their own.
      let prefilled = '';
      hubChannel.onchange = () => {
        const channel = voiceChannels.find(c => c.id === hubChannel.value);
        if (hubName.value.trim() && hubName.value !== prefilled) return;
        prefilled = channel ? channel.name : '';
        hubName.value = prefilled;
      };
    }

    el.querySelector('#vm-hub-add').onclick = () => {
      const channelId = hubChannel.value;
      let name = hubName.value.trim();
      if (!channelId) { toast('Select a voice channel.', 'error'); return; }
      if (!name && !editingHub) name = voiceChannels.find(c => c.id === channelId)?.name || '';
      if (!name) { toast('Enter a hub name.', 'error'); return; }
      hubAction(editingHub
        ? { action: 'edit', originalChannelId: editingHub.channelId, channelId, name }
        : { action: 'add', channelId, name });
    };

    const cancelBtn = el.querySelector('#vm-hub-cancel');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        editingHubChannelId = null;
        renderHubs();
      };
    }

    el.querySelector('#vm-repair').onclick = repairSetup;

    el.querySelectorAll('[data-hub-edit]').forEach(btn => {
      btn.onclick = function () {
        editingHubChannelId = this.dataset.hubEdit;
        renderHubs();
        const nameInput = document.getElementById('vm-hub-name');
        if (nameInput) {
          nameInput.focus();
          nameInput.select();
        }
      };
    });

    el.querySelectorAll('[data-hub-recreate]').forEach(btn => {
      btn.onclick = async function () {
        const hub = hubs.find(h => h.channelId === this.dataset.hubRecreate);
        if (!hub) return;
        if (!(await confirmAsync('Recreate Hub', `Recreate the voice channel for <strong>${esc(hub.name)}</strong>? The old channel is missing.`))) return;
        hubAction({ action: 'recreate', channelId: this.dataset.hubRecreate });
      };
    });

    el.querySelectorAll('[data-hub-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Hub', 'Remove this hub? The shared control panel will stop listing it, and joining it will no longer create channels.'))) return;
        hubAction({ action: 'remove', channelId: this.dataset.hubRemove });
      };
    });
  }

  async function refresh() {
    if (!(await loadAll())) return;
    renderConfig();
    renderHubs();
  }

  renderConfig();
  renderHubs();
}
