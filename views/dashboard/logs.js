// AI-assisted: deleted/edited message logging dashboard.
export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast, showSaved, confirmAsync, setToggle } = ctx;

  const bulk = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
  if (!bulk.ok) { showMsg('Failed to load logging config.'); return; }
  const cfg = bulk.config || {};
  let logConfig = cfg.logConfig || null;
  let destinations = (logConfig?.destinations || []).slice();

  let allChannels = [];
  let textChannels = [];
  let categories = [];
  let roleList = [];
  let memberList = [];

  async function loadTargets(refresh) {
    const targets = await api(`/api/data/guild-targets?guildId=${guildId}${refresh ? '&refresh=1' : ''}`);
    if (!targets.ok) return false;
    allChannels = targets.channels || [];
    textChannels = allChannels.filter(c => c.type === 0 || c.type === 5);
    categories = allChannels.filter(c => c.type === 4);
    roleList = targets.roles || [];
    memberList = targets.members || [];
    return true;
  }

  await loadTargets(false);

  const MEDIA = [
    ['image', 'Images'], ['video', 'Videos'], ['gif', 'GIFs'], ['audio', 'Audio'],
    ['file', 'Files'], ['sticker', 'Stickers'], ['embed', 'Embeds'], ['spoiler', 'Spoiler media'],
  ];
  const PRESETS = [
    ['everything', 'Everything'], ['media_only', 'Media only'], ['text_only', 'Text only'], ['links', 'Links'],
  ];
  const OUTPUT_TOGGLES = [
    ['includeText', 'Message text'], ['includeAuthor', 'Author name/tag'], ['includeAuthorId', 'Author mention/ID'],
    ['includeAvatar', 'Author avatar'], ['includeChannel', 'Channel'], ['includeTimestamp', 'Timestamp'],
    ['includeLink', 'Jump link'], ['includeAttachments', 'Attachments/media'], ['includeEmbeds', 'Embeds'], ['includeStickers', 'Stickers'],
  ];

  let editingId = null;
  let draft = null;

  const channelName = id => { const c = allChannels.find(x => x.id === id); return c ? '#' + c.name : id; };
  const categoryName = id => { const c = categories.find(x => x.id === id); return c ? c.name : id; };
  const roleName = id => { const r = roleList.find(x => x.id === id); return r ? '@' + r.name : id; };
  const memberName = id => { const m = memberList.find(x => x.id === id); return m ? (m.displayName || m.username || id) : id; };

  function filterLabels(d) {
    const f = d.filters || {};
    const labels = [];
    if (f.text === 'only') labels.push('Text-only');
    else if (f.text === 'required') labels.push('Contains text');
    else if (f.text === 'none') labels.push('No text');
    if (f.links === 'required') labels.push('Links');
    else if (f.links === 'none') labels.push('No links');
    for (const m of f.media || []) labels.push((MEDIA.find(x => x[0] === m) || [m, m])[1]);
    if (f.minAttachments) labels.push(`${f.minAttachments}+ attachments`);
    if (f.author === 'bots') labels.push('Bots/webhooks');
    else if (f.author === 'humans') labels.push('Humans only');
    if ((f.keywords || []).length) labels.push(`${f.keywords.length} keyword(s)`);
    if (f.regex) labels.push('Regex');
    const scopes = d.scopes || {};
    for (const key of ['channels', 'categories', 'users', 'roles']) {
      const s = scopes[key];
      if (s && (s.ids || []).length) labels.push(`${s.mode === 'allow' ? 'Only' : 'Except'} ${s.ids.length} ${key}`);
    }
    return labels;
  }

  async function saveConfig(patch) {
    const r = await api('/api/data/guild-logs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, action: 'config', config: patch }),
    });
    if (!r.ok) { toast(r.error || 'Failed.', 'error'); return false; }
    logConfig = { ...(logConfig || {}), ...r.config };
    showSaved();
    renderAll();
    return true;
  }

  async function destAction(payload) {
    const r = await api('/api/data/guild-logs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (!r.ok) { toast(r.error || 'Failed.', 'error'); return null; }
    return r;
  }

  async function reload() {
    const res = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
    if (res.ok) {
      logConfig = res.config?.logConfig || null;
      destinations = (logConfig?.destinations || []).slice();
    }
    renderAll();
  }

  function renderAll() {
    renderConfig();
    renderDestinations();
  }

  function renderConfig() {
    const el = document.getElementById('logs-config');
    const c = logConfig || { enabled: false, attribution: true, cacheTtlDays: 30 };
    el.innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info">
          <div class="toggle-label">Enable message logging</div>
          <div class="toggle-desc">Master switch. When off, nothing is logged and messages are not cached.</div>
        </div>
        <div class="toggle" id="logs-enabled" data-disabled="${!c.enabled}" data-tooltip="Turn message logging on or off."></div>
      </div>
      <div class="automod-filter-grid" style="margin-top:var(--sp-4)">
        <div class="automod-field">
          <label for="logs-attribution">Deletion attribution</label>
          <select class="input" id="logs-attribution" data-tooltip="Best-effort audit-log lookup of who deleted a message. Requires the bot to have View Audit Log.">
            <option value="1" ${c.attribution !== false ? 'selected' : ''}>Best-effort (audit log)</option>
            <option value="0" ${c.attribution === false ? 'selected' : ''}>Off — author only</option>
          </select>
        </div>
        <div class="automod-field">
          <label for="logs-ttl">Cache retention (days)</label>
          <input type="number" class="input" id="logs-ttl" min="1" max="3650" value="${c.cacheTtlDays ?? 30}" data-tooltip="How long pre-cached media is kept before it is discarded.">
        </div>
      </div>
      <div class="automod-help" style="margin-top:var(--sp-2)">Media is pre-cached for channels covered by an enabled destination so deleted media can be re-uploaded. Cache files are stored on the host and expire after the retention period.</div>`;

    setToggle('logs-enabled', !!c.enabled);
    el.querySelector('#logs-enabled').onclick = () => saveConfig({ enabled: !c.enabled });
    el.querySelector('#logs-attribution').onchange = function () { saveConfig({ attribution: this.value === '1' }); };
    el.querySelector('#logs-ttl').onchange = function () { saveConfig({ cacheTtlDays: Number(this.value) }); };
  }

  function renderWarnings() {
    const el = document.getElementById('logs-warnings');
    const warnings = [];
    if (!logConfig?.enabled) {
      warnings.push(['', 'Message logging is off. Enable it in Settings to start logging.']);
    } else if (!destinations.some(d => d.enabled && d.channelId)) {
      warnings.push(['', 'No enabled destination has a channel set. Nothing will be logged yet.']);
    }
    el.innerHTML = warnings.length
      ? `<div class="automod-warnings">${warnings.map(([tone, text]) => `<div class="automod-warning ${tone}">${esc(text)}</div>`).join('')}</div>`
      : '';
  }

  function renderDestinations() {
    renderWarnings();
    const el = document.getElementById('logs-destinations');
    const presetOptions = PRESETS.map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join('');
    const addRow = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <select class="input" id="logs-preset" style="width:200px" data-tooltip="Start from a preset, then edit it.">${presetOptions}</select>
        <button class="btn btn-secondary btn-sm" id="logs-add">Add destination</button>
        <button class="btn btn-ghost btn-sm" id="logs-refresh" data-tooltip="Re-fetch channels and roles from Discord, e.g. after creating a new channel.">Refresh channels</button>
      </div>`;

    if (!destinations.length) {
      el.innerHTML = addRow + '<div class="automod-list-empty">No destinations yet. Add one to start logging.</div>';
      wireAdd();
      return;
    }

    el.innerHTML = addRow + destinations.map(d => {
      const labels = filterLabels(d);
      const events = [d.logDeletes && 'deletes', d.logEdits && 'edits', d.logBulk && 'bulk'].filter(Boolean).join(', ') || 'no events';
      return `
      <div class="automod-filter-card" data-log-card="${esc(d.id)}">
        <div class="automod-filter-head">
          <div>
            <div class="automod-filter-title">${esc(d.name)} ${d.enabled ? '' : '<span class="badge badge-red">Disabled</span>'}</div>
            <div class="automod-filter-summary">${d.channelId ? esc(channelName(d.channelId)) : '<span style="color:var(--red)">No channel set</span>'} · ${esc(events)}</div>
          </div>
          <div class="toggle" data-log-toggle="${esc(d.id)}" data-disabled="${!d.enabled}" data-tooltip="Enable or disable this destination."></div>
        </div>
        <div class="automod-badge-row">
          ${labels.length ? labels.map(l => `<span class="badge badge-blue">${esc(l)}</span>`).join('') : '<span class="badge">Matches everything</span>'}
          ${d.includeText ? '<span class="badge badge-green">Text included</span>' : '<span class="badge badge-yellow">Text excluded</span>'}
        </div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-3)">
          <button class="btn btn-secondary btn-sm" data-log-edit="${esc(d.id)}">Edit</button>
          <button class="btn btn-sm btn-ghost" data-log-test="${esc(d.id)}">Send test</button>
          <button class="btn btn-sm btn-ghost del-btn" data-log-del="${esc(d.id)}">Delete</button>
        </div>
        ${editingId === d.id && draft ? renderEditor(draft) : ''}
      </div>`;
    }).join('');

    wireAdd();
    el.querySelectorAll('[data-log-toggle]').forEach(t => {
      const d = destinations.find(x => x.id === t.dataset.logToggle);
      t.classList.toggle('on', !!d?.enabled);
      t.onclick = async () => {
        const next = !d?.enabled;
        t.classList.toggle('on', next);
        const r = await destAction({ action: 'destination-toggle', id: t.dataset.logToggle, enabled: next });
        if (r) { const dd = destinations.find(x => x.id === t.dataset.logToggle); if (dd) dd.enabled = next; showSaved(); renderDestinations(); }
        else renderDestinations();
      };
    });
    el.querySelectorAll('[data-log-edit]').forEach(b => {
      b.onclick = () => {
        if (editingId === b.dataset.logEdit) {
          editingId = null;
          draft = null;
        } else {
          editingId = b.dataset.logEdit;
          openDraft();
        }
        renderDestinations();
      };
    });
    el.querySelectorAll('[data-log-del]').forEach(b => {
      b.onclick = async () => {
        if (!(await confirmAsync('Delete destination', 'Delete this logging destination? Messages will no longer be logged here.'))) return;
        const r = await destAction({ action: 'destination-remove', id: b.dataset.logDel });
        if (r) { showSaved(); await reload(); }
      };
    });
    el.querySelectorAll('[data-log-test]').forEach(b => {
      b.onclick = async () => {
        const r = await api('/api/data/guild-logs-test', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, id: b.dataset.logTest }),
        });
        toast(r.ok ? 'Test sent.' : (r.error || 'Test failed.'), r.ok ? 'success' : 'error');
      };
    });
    if (editingId) wireEditor();
  }

  function openDraft() {
    const dest = destinations.find(x => x.id === editingId);
    if (!dest) { editingId = null; draft = null; return; }
    draft = JSON.parse(JSON.stringify(dest));
    draft.scopes = draft.scopes || {};
    for (const target of ['channels', 'categories', 'users', 'roles']) {
      const scope = draft.scopes[target] || {};
      draft.scopes[target] = {
        mode: scope.mode === 'allow' ? 'allow' : 'exclude',
        ids: Array.isArray(scope.ids) ? scope.ids.slice() : [],
      };
    }
  }

  function wireAdd() {
    const el = document.getElementById('logs-destinations');
    const btn = el.querySelector('#logs-add');
    if (btn) btn.onclick = async () => {
      const preset = el.querySelector('#logs-preset').value;
      const r = await destAction({ action: 'destination-add', preset });
      if (r) {
        showSaved();
        editingId = r.destination.id;
        await reload();
        editingId = r.destination.id;
        openDraft();
        renderDestinations();
      }
    };
    const refresh = el.querySelector('#logs-refresh');
    if (refresh) refresh.onclick = async () => {
      refresh.disabled = true;
      const ok = await loadTargets(true);
      refresh.disabled = false;
      if (!ok) { toast('Could not refresh channels.', 'error'); return; }
      toast('Channels refreshed.', 'success');
      renderAll();
    };
  }

  function scopeChips(target, scope) {
    if (!scope || !(scope.ids || []).length) return '<span class="automod-help">No entries.</span>';
    return scope.ids.map(id => {
      const label = target === 'channels' ? channelName(id) : target === 'categories' ? categoryName(id) : target === 'roles' ? roleName(id) : memberName(id);
      return `<span class="badge badge-blue" style="display:inline-flex;align-items:center;gap:6px">${esc(label)}<button class="btn btn-sm btn-ghost" data-scope-remove="${esc(target)}" data-scope-id="${esc(id)}" style="padding:0 4px;min-width:0">×</button></span>`;
    }).join('');
  }

  function scopePicker(target) {
    if (target === 'channels') return `<select class="input" data-scope-select="${target}" style="width:220px">${textChannels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('')}</select>`;
    if (target === 'categories') return `<select class="input" data-scope-select="${target}" style="width:220px">${categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>`;
    if (target === 'roles') return `<select class="input" data-scope-select="${target}" style="width:220px">${roleList.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('')}</select>`;
    return `<input class="input" data-scope-input="${target}" placeholder="User ID" style="width:220px">`;
  }

  function scopeBlock(target, label, scope) {
    const s = scope || { mode: 'exclude', ids: [] };
    return `
      <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)">
        <label>${esc(label)}</label>
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <select class="input" data-scope-mode="${target}" style="width:130px">
            <option value="exclude" ${s.mode !== 'allow' ? 'selected' : ''}>Except these</option>
            <option value="allow" ${s.mode === 'allow' ? 'selected' : ''}>Only these</option>
          </select>
          ${scopePicker(target)}
          <button class="btn btn-secondary btn-sm" data-scope-add="${target}">Add</button>
        </div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-2)">${scopeChips(target, s)}</div>
      </div>`;
  }

  function renderEditor(d) {
    const f = d.filters || {};
    const media = f.media || [];
    const scopes = d.scopes || {};
    return `
      <div class="automod-details-body" style="border-top:1px solid var(--border);margin-top:var(--sp-3);padding-top:var(--sp-3)">
        <div class="automod-filter-grid">
          <div class="automod-field"><label for="le-name">Name</label><input class="input" id="le-name" value="${esc(d.name)}"></div>
          <div class="automod-field"><label for="le-channel">Channel</label>
            <select class="input" id="le-channel"><option value="">Select channel...</option>${textChannels.map(c => `<option value="${esc(c.id)}" ${d.channelId === c.id ? 'selected' : ''}>#${esc(c.name)}</option>`).join('')}</select>
          </div>
          <div class="automod-field"><label for="le-spoiler">Spoiler media</label>
            <select class="input" id="le-spoiler">
              <option value="include" ${d.spoilerMedia !== 'hide' && d.spoilerMedia !== 'ignore' ? 'selected' : ''}>Include</option>
              <option value="hide" ${d.spoilerMedia === 'hide' ? 'selected' : ''}>Hide (blur)</option>
              <option value="ignore" ${d.spoilerMedia === 'ignore' ? 'selected' : ''}>Ignore spoiler media</option>
            </select>
          </div>
        </div>

        <div class="automod-config-block-title" style="margin-top:var(--sp-4)">Events</div>
        <div class="automod-check-row">
          <label class="automod-check"><input type="checkbox" data-edit="logDeletes" ${d.logDeletes ? 'checked' : ''}><span>Deletions</span></label>
          <label class="automod-check"><input type="checkbox" data-edit="logEdits" ${d.logEdits ? 'checked' : ''}><span>Edits</span></label>
          <label class="automod-check"><input type="checkbox" data-edit="logBulk" ${d.logBulk ? 'checked' : ''}><span>Bulk deletes</span></label>
          <label class="automod-check"><input type="checkbox" data-edit="includeBot" ${d.includeBot ? 'checked' : ''}><span>Include bot actions</span></label>
        </div>

        <div class="automod-config-block-title" style="margin-top:var(--sp-4)">Output</div>
        <div class="automod-check-row">
          ${OUTPUT_TOGGLES.map(([key, label]) => `<label class="automod-check"><input type="checkbox" data-edit="${key}" ${d[key] ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}
        </div>

        <div class="automod-config-block-title" style="margin-top:var(--sp-4)">Filters</div>
        <div class="automod-filter-grid">
          <div class="automod-field"><label>Text</label>
            <select class="input" id="le-text">
              <option value="any" ${f.text !== 'required' && f.text !== 'only' && f.text !== 'none' ? 'selected' : ''}>Any</option>
              <option value="required" ${f.text === 'required' ? 'selected' : ''}>Contains text</option>
              <option value="only" ${f.text === 'only' ? 'selected' : ''}>Text-only (no attachments)</option>
              <option value="none" ${f.text === 'none' ? 'selected' : ''}>No text</option>
            </select>
          </div>
          <div class="automod-field"><label>Links</label>
            <select class="input" id="le-links">
              <option value="any" ${f.links !== 'required' && f.links !== 'none' ? 'selected' : ''}>Any</option>
              <option value="required" ${f.links === 'required' ? 'selected' : ''}>Contains links</option>
              <option value="none" ${f.links === 'none' ? 'selected' : ''}>No links</option>
            </select>
          </div>
          <div class="automod-field"><label>Author</label>
            <select class="input" id="le-author">
              <option value="any" ${f.author !== 'bots' && f.author !== 'humans' ? 'selected' : ''}>Any</option>
              <option value="bots" ${f.author === 'bots' ? 'selected' : ''}>Bots/webhooks</option>
              <option value="humans" ${f.author === 'humans' ? 'selected' : ''}>Humans only</option>
            </select>
          </div>
          <div class="automod-field"><label>Min attachments</label><input type="number" class="input" id="le-min" min="0" max="50" value="${f.minAttachments || 0}"></div>
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)"><label>Media (match ANY selected)</label>
          <div class="automod-check-row">${MEDIA.map(([key, label]) => `<label class="automod-check"><input type="checkbox" data-edit-media="${key}" ${media.includes(key) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>
        </div>
        <div class="automod-filter-grid" style="margin-top:var(--sp-2)">
          <div class="automod-field"><label for="le-keywords">Keywords (comma separated)</label><input class="input" id="le-keywords" value="${esc((f.keywords || []).join(', '))}"></div>
          <div class="automod-field"><label for="le-regex">Regex</label><input class="input" id="le-regex" value="${esc(f.regex || '')}" placeholder="optional"></div>
        </div>

        <div class="automod-config-block-title" style="margin-top:var(--sp-4)">Exemptions</div>
        ${scopeBlock('channels', 'Channels', scopes.channels)}
        ${scopeBlock('categories', 'Categories', scopes.categories)}
        ${scopeBlock('roles', 'Roles', scopes.roles)}
        ${scopeBlock('users', 'Users', scopes.users)}

        <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-4)">
          <button class="btn btn-primary btn-sm" id="le-save">Save destination</button>
          <button class="btn btn-ghost btn-sm" id="le-cancel">Cancel</button>
        </div>
      </div>`;
  }

  function syncDraft() {
    const el = document.getElementById('logs-destinations');
    const d = draft;
    d.name = el.querySelector('#le-name').value.trim() || 'Destination';
    d.channelId = el.querySelector('#le-channel').value || null;
    d.spoilerMedia = el.querySelector('#le-spoiler').value;
    el.querySelectorAll('[data-edit]').forEach(box => { d[box.dataset.edit] = box.checked; });
    d.filters = {
      text: el.querySelector('#le-text').value,
      links: el.querySelector('#le-links').value,
      author: el.querySelector('#le-author').value,
      minAttachments: Number(el.querySelector('#le-min').value) || 0,
      media: [...el.querySelectorAll('[data-edit-media]')].filter(b => b.checked).map(b => b.dataset.editMedia),
      keywords: el.querySelector('#le-keywords').value.split(',').map(s => s.trim()).filter(Boolean),
      regex: el.querySelector('#le-regex').value.trim() || null,
    };
  }

  function wireEditor() {
    const el = document.getElementById('logs-destinations');
    const dest = destinations.find(d => d.id === editingId);
    if (!dest) { editingId = null; return; }
    if (!draft || draft.id !== editingId) openDraft();

    el.querySelectorAll('[data-scope-mode]').forEach(sel => {
      sel.onchange = () => { syncDraft(); const t = sel.dataset.scopeMode; draft.scopes[t] = draft.scopes[t] || { ids: [] }; draft.scopes[t].mode = sel.value; renderDestinations(); };
    });
    el.querySelectorAll('[data-scope-add]').forEach(btn => {
      btn.onclick = () => {
        syncDraft();
        const t = btn.dataset.scopeAdd;
        const picker = el.querySelector(`[data-scope-select="${t}"]`);
        const input = el.querySelector(`[data-scope-input="${t}"]`);
        const id = (picker ? picker.value : (input ? input.value.trim() : '')).trim();
        if (!/^\d{17,20}$/.test(id)) { toast('Pick a valid target.', 'error'); return; }
        draft.scopes[t] = draft.scopes[t] || { mode: 'exclude', ids: [] };
        if (!draft.scopes[t].ids.includes(id)) draft.scopes[t].ids.push(id);
        renderDestinations();
      };
    });
    el.querySelectorAll('[data-scope-remove]').forEach(btn => {
      btn.onclick = () => {
        syncDraft();
        const t = btn.dataset.scopeRemove;
        draft.scopes[t].ids = draft.scopes[t].ids.filter(x => x !== btn.dataset.scopeId);
        renderDestinations();
      };
    });
    el.querySelector('#le-cancel').onclick = () => { editingId = null; draft = null; renderDestinations(); };
    el.querySelector('#le-save').onclick = async () => {
      syncDraft();
      const r = await destAction({ action: 'destination-save', id: draft.id, destination: draft });
      if (r) { showSaved(); editingId = null; draft = null; await reload(); }
    };
  }

  renderAll();
}
