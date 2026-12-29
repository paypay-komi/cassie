export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast } = ctx;

  const data = await api(`/api/data/guild-theme?guildId=${guildId}`);
  if (!data.ok) {
    showMsg('Failed to load theme settings.');
    return;
  }

  const { packs = [], messages = {} } = data;
  let overrides = data.overrides || {};
  let themePack = data.themePack;
  const el = document.getElementById('theme-content');

  const groupOf = (key) => {
    const match = key.match(/^[a-z]+/);
    return match ? match[0] : 'other';
  };
  const groupLabel = (group) => group.charAt(0).toUpperCase() + group.slice(1);

  const groups = new Map();
  for (const key of Object.keys(messages)) {
    const group = groupOf(key);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(key);
  }

  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Theme pack</div></div>
      <div class="card-body">
        <div class="form-group">
          <label class="form-label" for="theme-pack">Active pack</label>
          <div class="form-row" style="max-width:480px">
            <select class="input" id="theme-pack" style="width:280px">
              ${packs
                .map(
                  (pack) =>
                    `<option value="${esc(pack.id)}" ${
                      pack.id === themePack ? 'selected' : ''
                    }>${esc(pack.name)}</option>`,
                )
                .join('')}
            </select>
            <span class="save-indicator" id="theme-pack-status">Saved</span>
          </div>
          <div class="form-hint" id="theme-pack-desc"></div>
          <div class="form-hint">Overrides below always apply on top of the selected pack.</div>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-header"><div class="section-title">Message overrides</div></div>
      <div class="card"><div class="card-body">
        <div class="form-group" style="max-width:420px">
          <input type="text" class="input" id="theme-search" placeholder="Filter messages&hellip;">
        </div>
        <div id="theme-groups"></div>
      </div></div>
    </div>`;

  const packSelect = el.querySelector('#theme-pack');
  const packStatus = el.querySelector('#theme-pack-status');
  const packDesc = el.querySelector('#theme-pack-desc');
  const updatePackDesc = () => {
    const pack = packs.find((item) => item.id === packSelect.value);
    packDesc.textContent = pack?.description || '';
  };
  updatePackDesc();

  let packTimer = null;
  packSelect.addEventListener('change', async () => {
    const previous = themePack;
    packSelect.disabled = true;
    try {
      const res = await api('/api/data/guild-theme-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, themePack: packSelect.value }),
      });
      if (!res.ok) {
        toast(res.error || 'Failed to save theme pack.', 'error');
        packSelect.value = previous;
        updatePackDesc();
        return;
      }
      themePack = packSelect.value;
      updatePackDesc();
      packStatus.classList.add('show');
      clearTimeout(packTimer);
      packTimer = setTimeout(() => packStatus.classList.remove('show'), 1500);
    } finally {
      packSelect.disabled = false;
    }
  });

  const groupsEl = el.querySelector('#theme-groups');

  const renderRow = (key) => {
    const override = overrides[key];
    const value = override ?? '';
    return `<div class="theme-row" data-key="${esc(key)}" style="border-top:1px solid var(--border,#2b2d31);padding:12px 0">
      <div class="theme-row-head" style="display:flex;align-items:center;gap:12px">
        <code style="flex:1">${esc(key)}</code>
        <button class="btn btn-secondary theme-save" type="button">Save</button>
        <button class="btn btn-secondary theme-reset" type="button" ${
          override === undefined ? 'disabled' : ''
        }>Reset</button>
      </div>
      <div class="form-hint">Default: <code>${esc(messages[key])}</code></div>
      <textarea class="input theme-input" rows="2" maxlength="4000" style="width:100%;margin-top:6px" placeholder="${esc(
        messages[key],
      )}">${esc(value)}</textarea>
    </div>`;
  };

  const renderGroups = (filter = '') => {
    const needle = filter.trim().toLowerCase();
    let html = '';
    for (const [group, keys] of groups) {
      const visible = keys.filter(
        (key) =>
          !needle ||
          key.toLowerCase().includes(needle) ||
          String(messages[key]).toLowerCase().includes(needle),
      );
      if (!visible.length) continue;
      html += `<div class="theme-group" data-group="${esc(group)}" style="margin-top:12px">
        <div class="theme-group-title" style="font-weight:600;color:var(--text,#fff);margin-bottom:4px">${esc(
          groupLabel(group),
        )}</div>
        ${visible.map(renderRow).join('')}
      </div>`;
    }
    groupsEl.innerHTML = html || '<div class="inline-empty">No matching messages.</div>';
  };

  groupsEl.addEventListener('click', async (event) => {
    const row = event.target.closest('.theme-row');
    if (!row) return;
    const key = row.dataset.key;
    const input = row.querySelector('.theme-input');

    if (event.target.closest('.theme-save')) {
      const res = await api('/api/data/guild-theme-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, key, value: input.value }),
      });
      if (!res.ok) {
        toast(res.error || 'Failed to save message.', 'error');
        return;
      }
      // The server drops empty overrides, so mirror what it actually stored.
      overrides = res.overrides || {};
      const saved = overrides[key] !== undefined;
      if (!saved) input.value = '';
      row.querySelector('.theme-reset').disabled = !saved;
      toast(saved ? 'Message saved.' : 'Override cleared. Using the default message.', 'success');
      return;
    }

    if (event.target.closest('.theme-reset')) {
      const res = await api('/api/data/guild-theme-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, key, value: '' }),
      });
      if (!res.ok) {
        toast(res.error || 'Failed to reset message.', 'error');
        return;
      }
      overrides = res.overrides || {};
      input.value = '';
      row.querySelector('.theme-reset').disabled = true;
      toast('Message reset.', 'success');
    }
  });

  el.querySelector('#theme-search').addEventListener('input', (event) => {
    renderGroups(event.target.value);
  });

  renderGroups();
}
