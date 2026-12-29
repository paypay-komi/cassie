// AI-assisted: sticky messages dashboard.
export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast, showSaved, confirmAsync, setToggle } = ctx;

  const bulk = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
  if (!bulk.ok) { showMsg('Failed to load sticky messages.'); return; }
  let stickies = (bulk.config?.stickyMessages || []).slice();

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : []).filter(c => c.type === 0 || c.type === 5);

  let editingChannel = null;
  let draft = null;

  const channelName = id => { const c = channels.find(x => x.id === id); return c ? '#' + c.name : id; };

  async function reload() {
    const res = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
    if (res.ok) stickies = (res.config?.stickyMessages || []).slice();
    renderAll();
  }

  async function stickyAction(payload) {
    const r = await api('/api/data/guild-sticky', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (!r.ok) { toast(r.error || 'Failed.', 'error'); return null; }
    return r;
  }

  // A saved sticky that failed to post is reported as a warning, not a success.
  function notifySaved(r) {
    if (r.warning) toast(`Saved, but not posted. ${r.warning}`, 'error');
    else showSaved();
  }

  function renderAll() { renderWarnings(); renderList(); }

  function renderWarnings() {
    const el = document.getElementById('sticky-warnings');
    if (!stickies.length) { el.innerHTML = ''; return; }
    const off = stickies.filter(s => !s.enabled).length;
    el.innerHTML = off
      ? `<div class="automod-warnings"><div class="automod-warning">${off} sticky message(s) are disabled.</div></div>`
      : '';
  }

  function embedOf(s) {
    const e = Array.isArray(s.embeds) && s.embeds.length ? s.embeds[0] : null;
    return e || {};
  }

  function renderList() {
    const el = document.getElementById('sticky-list');
    const used = new Set(stickies.map(s => s.channelId));
    const options = channels.filter(c => !used.has(c.id)).map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('');
    const addRow = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <select class="input" id="sticky-new-channel" style="width:220px"><option value="">Select a text channel...</option>${options}</select>
        <button class="btn btn-secondary btn-sm" id="sticky-add">Add sticky</button>
      </div>`;

    if (!stickies.length) {
      el.innerHTML = addRow + '<div class="automod-list-empty">No sticky messages yet.</div>';
    } else {
      el.innerHTML = addRow + stickies.map(s => `
        <div class="automod-filter-card" data-sticky-card="${esc(s.channelId)}">
          <div class="automod-filter-head">
            <div>
              <div class="automod-filter-title">#${esc(channelName(s.channelId).replace(/^#/, ''))} ${s.enabled ? '' : '<span class="badge badge-red">Disabled</span>'}</div>
              <div class="automod-filter-summary">Reposts ${s.debounceSeconds}s after chat stops · ${(Array.isArray(s.attachments) ? s.attachments.length : 0)} attachment(s)</div>
            </div>
            <div class="toggle" data-sticky-toggle="${esc(s.channelId)}" data-disabled="${!s.enabled}" data-tooltip="Enable or disable this sticky."></div>
          </div>
          <div class="automod-badge-row">
            ${esc((s.content || '').slice(0, 120)) || '<span style="color:var(--text-2)">(no text)</span>'}
          </div>
          <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-3)">
            <button class="btn btn-secondary btn-sm" data-sticky-edit="${esc(s.channelId)}">Edit</button>
            <button class="btn btn-sm btn-ghost" data-sticky-refresh="${esc(s.channelId)}">Repost now</button>
            <button class="btn btn-sm btn-ghost del-btn" data-sticky-del="${esc(s.channelId)}">Delete</button>
          </div>
          ${editingChannel === s.channelId && draft ? renderEditor(draft) : ''}
        </div>`).join('');
    }

    const addBtn = el.querySelector('#sticky-add');
    if (addBtn) addBtn.onclick = async () => {
      const channelId = el.querySelector('#sticky-new-channel').value;
      if (!channelId) { toast('Select a channel first.', 'error'); return; }
      const r = await stickyAction({ action: 'save', channelId, content: '' });
      if (r) { notifySaved(r); await reload(); editingChannel = channelId; draft = JSON.parse(JSON.stringify(stickies.find(x => x.channelId === channelId))); renderList(); }
    };

    el.querySelectorAll('[data-sticky-toggle]').forEach(t => {
      const s = stickies.find(x => x.channelId === t.dataset.stickyToggle);
      t.classList.toggle('on', !!s?.enabled);
      t.onclick = async () => {
        const next = !s?.enabled;
        const r = await stickyAction({ action: 'toggle', channelId: t.dataset.stickyToggle, enabled: next });
        if (r) { notifySaved(r); await reload(); } else renderList();
      };
    });
    el.querySelectorAll('[data-sticky-edit]').forEach(b => {
      b.onclick = () => {
        if (editingChannel === b.dataset.stickyEdit) { editingChannel = null; draft = null; }
        else { editingChannel = b.dataset.stickyEdit; draft = JSON.parse(JSON.stringify(stickies.find(x => x.channelId === editingChannel))); }
        renderList();
      };
    });
    el.querySelectorAll('[data-sticky-refresh]').forEach(b => {
      b.onclick = async () => {
        const r = await stickyAction({ action: 'refresh', channelId: b.dataset.stickyRefresh });
        if (r) toast('Reposted.', 'success');
      };
    });
    el.querySelectorAll('[data-sticky-del]').forEach(b => {
      b.onclick = async () => {
        if (!(await confirmAsync('Delete sticky', 'Delete this sticky message and remove the posted message?'))) return;
        const r = await stickyAction({ action: 'remove', channelId: b.dataset.stickyDel });
        if (r) { showSaved(); editingChannel = null; draft = null; await reload(); }
      };
    });

    if (editingChannel) wireEditor();
  }

  function renderEditor(d) {
    const e = embedOf(d);
    const atts = (Array.isArray(d.attachments) ? d.attachments : []).map(a => a.url).filter(Boolean).join('\n');
    return `
      <div class="automod-details-body" style="border-top:1px solid var(--border);margin-top:var(--sp-3);padding-top:var(--sp-3)">
        <div class="automod-field automod-field-wide">
          <label for="st-content">Message text</label>
          <textarea class="input" id="st-content" rows="3" maxlength="2000" placeholder="Text shown in the sticky.">${esc(d.content || '')}</textarea>
        </div>
        <div class="automod-filter-grid" style="margin-top:var(--sp-2)">
          <div class="automod-field"><label for="st-debounce">Repost after (seconds)</label><input type="number" class="input" id="st-debounce" min="1" max="3600" value="${d.debounceSeconds || 5}"></div>
          <div class="automod-field"><label for="st-color">Embed color</label><input type="text" class="input" id="st-color" placeholder="#5865F2" value="${e.color !== undefined && e.color !== null ? '#' + Number(e.color).toString(16).padStart(6, '0') : ''}"></div>
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)">
          <label for="st-embed-title">Embed title</label>
          <input class="input" id="st-embed-title" maxlength="256" value="${esc(e.title || '')}">
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)">
          <label for="st-embed-desc">Embed description</label>
          <textarea class="input" id="st-embed-desc" rows="2" maxlength="4000">${esc(e.description || '')}</textarea>
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)">
          <label for="st-embed-image">Embed image URL</label>
          <input class="input" id="st-embed-image" value="${esc(e.image?.url || '')}" placeholder="https://...">
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-2)">
          <label for="st-attachments">Attachment URLs (one per line)</label>
          <textarea class="input" id="st-attachments" rows="2" placeholder="https://...">${esc(atts)}</textarea>
          <div class="automod-help">Files are downloaded once and re-uploaded on each repost. Links that fail are shown as text.</div>
        </div>
        <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-3)">
          <button class="btn btn-primary btn-sm" id="st-save">Save sticky</button>
          <button class="btn btn-ghost btn-sm" id="st-cancel">Cancel</button>
        </div>
      </div>`;
  }

  function wireEditor() {
    const el = document.getElementById('sticky-list');
    el.querySelector('#st-cancel').onclick = () => { editingChannel = null; draft = null; renderList(); };
    el.querySelector('#st-save').onclick = async () => {
      const content = el.querySelector('#st-content').value;
      if (content.length > 2000) { toast('Sticky text must be 2000 characters or fewer.', 'error'); return; }
      const debounceSeconds = Number(el.querySelector('#st-debounce').value) || 5;
      const colorHex = el.querySelector('#st-color').value.trim().replace(/^#/, '');
      const title = el.querySelector('#st-embed-title').value.trim();
      const description = el.querySelector('#st-embed-desc').value.trim();
      const imageUrl = el.querySelector('#st-embed-image').value.trim();
      const attLines = el.querySelector('#st-attachments').value.split('\n').map(s => s.trim()).filter(Boolean);

      const embed = {};
      if (title) embed.title = title;
      if (description) embed.description = description;
      if (imageUrl) embed.image = { url: imageUrl };
      if (/^[0-9a-fA-F]{6}$/.test(colorHex)) embed.color = parseInt(colorHex, 16);
      const embeds = Object.keys(embed).length ? [embed] : [];

      const r = await stickyAction({
        action: 'save',
        channelId: editingChannel,
        content,
        debounceSeconds,
        embeds,
        attachments: attLines.map(url => ({ url })),
      });
      if (r) { notifySaved(r); editingChannel = null; draft = null; await reload(); }
    };
  }

  renderAll();
}
