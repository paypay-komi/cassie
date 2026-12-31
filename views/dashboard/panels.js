// Renders declarative panels described by lib/webpanels.
// Tabs call mountPanels(ctx, host, pageId).

let uid = 0;
let emojiData = null;

function loadEmojis() {
  if (!emojiData) {
    emojiData = fetch('/api/data/emoji-data')
      .then(r => (r.ok ? r.json() : null))
      .then(d => (Array.isArray(d?.emojis) && d.emojis.length ? d.emojis : ['👍', '❤️', '⭐', '🎉', '🔥']))
      .catch(() => ['👍', '❤️', '⭐', '🎉', '🔥']);
  }
  return emojiData;
}

const DURATION_UNITS = [[1, 'seconds'], [60, 'minutes'], [3600, 'hours'], [86400, 'days']];

function bestUnit(seconds, units) {
  let pick = units[0];
  for (const u of units) if (seconds && seconds % u[0] === 0) pick = u;
  if (!seconds) pick = units.find(u => u[0] === 60) || units[0];
  return pick[0];
}

export function makeDiscordText(esc, channels, roles, members) {
  const names = new Map();
  for (const c of channels) names.set('#' + c.id, '#' + c.name);
  for (const r of roles) names.set('&' + r.id, '@' + r.name);
  for (const m of members) names.set('@' + m.id, '@' + (m.displayName || m.username));

  // Minimal Discord markdown for bot replies. Input is escaped first.
  return function discordText(text) {
    return esc(text)
      .replace(/&lt;#(\d+)&gt;/g, (_, id) => `<span class="wp-mention">${esc(names.get('#' + id) || '#channel')}</span>`)
      .replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => `<span class="wp-mention">${esc(names.get('&' + id) || '@role')}</span>`)
      .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="wp-mention">${esc(names.get('@' + id) || '@user')}</span>`)
      .replace(/&lt;a?:\w+:(\d+)&gt;/g, (_, id) => `<img class="wp-emoji" src="https://cdn.discordapp.com/emojis/${id}.png?size=32" alt="">`)
      .replace(/&lt;t:(\d+)(?::\w)?&gt;/g, (_, t) => esc(new Date(Number(t) * 1000).toLocaleString()))
      .replace(/```(?:\w+\n)?([\s\S]*?)```/g, '<pre>$1</pre>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=$|[\s).,!?:])/gm, '$1<em>$2</em>')
      .replace(/^#{1,3} (.+)$/gm, '<strong class="wp-reply-head">$1</strong>')
      .replace(/^-# (.+)$/gm, '<small>$1</small>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  };
}

// Turn the dashboard's generic transport errors into readable text.
export function errorText(error, fallback) {
  if (error === 'network_error') return 'Could not reach Cassie. Check your connection and try again.';
  if (error === 'invalid_response' || /^HTTP \d+$/.test(error || '')) return fallback;
  return error || fallback;
}

export async function mountPanels(ctx, host, pageId) {
  const { guildId, api, esc, toast, showSaved, confirmAsync, emojiPickerAsync } = ctx;
  host.innerHTML = '<div class="wp-loading"><span class="spinner" aria-hidden="true"></span> Loading settings…</div>';

  const [page, targets] = await Promise.all([
    api(`/api/data/guild-panels?guildId=${guildId}&page=${encodeURIComponent(pageId)}`),
    api(`/api/data/guild-targets?guildId=${guildId}`),
  ]);
  if (!page.ok) {
    host.innerHTML = `<div class="msg msg-error">${esc(errorText(page.error, 'Could not load these settings.'))}</div>
      <button type="button" class="btn btn-secondary" data-retry>Try again</button>`;
    host.querySelector('[data-retry]').onclick = () => mountPanels(ctx, host, pageId);
    return;
  }
  const channels = targets.ok ? targets.channels || [] : [];
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];
  const emojis = targets.ok ? targets.emojis || [] : [];

  const discordText = makeDiscordText(esc, channels, roles, members);

  function emojiHtml(value) {
    const m = /^<(a?):(\w+):(\d+)>$/.exec(value || '');
    if (m) return `<img class="wp-emoji" src="https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? 'gif' : 'png'}?size=32" alt="${esc(m[2])}">`;
    return esc(value || '');
  }

  // Build the live emoji preview from DOM nodes so typed text is never parsed as HTML.
  function showEmoji(target, value) {
    const m = /^<(a?):(\w+):(\d+)>$/.exec(value || '');
    if (m) {
      const img = document.createElement('img');
      img.className = 'wp-emoji';
      // Encode the id as a URL path segment; it comes from the text input.
      const emojiId = encodeURIComponent(m[3]);
      img.src = `https://cdn.discordapp.com/emojis/${emojiId}.${m[1] ? 'gif' : 'png'}?size=32`;
      img.alt = m[2];
      target.replaceChildren(img);
    } else {
      target.textContent = value || '';
    }
  }

  function optionsFor(field) {
    const t = field.type;
    if (t === 'channel' || t === 'channels') {
      const types = field.channelTypes || [0, 5];
      return channels.filter(c => types.includes(c.type)).map(c => ({
        value: c.id,
        label: (c.type === 2 || c.type === 13 ? '🔊 ' : c.type === 4 ? '📁 ' : '#') + c.name,
      }));
    }
    if (t === 'role' || t === 'roles') {
      return roles.filter(r => !(field.assignable && r.managed)).map(r => ({ value: r.id, label: '@' + r.name }));
    }
    if (t === 'member' || t === 'members') {
      return members.map(m => ({ value: m.id, label: m.displayName && m.displayName !== m.username ? `${m.displayName} (${m.username})` : m.username }));
    }
    return field.options || [];
  }

  function selectHtml(id, options, value, placeholder, keepOrder) {
    const list = options.slice();
    if (value != null && value !== '' && !list.some(o => o.value === String(value))) {
      list.push({ value: String(value), label: `${value} (not found)` });
    }
    const head = placeholder != null ? `<option value="">${esc(placeholder)}</option>` : '';
    return `<select class="input" id="${id}" ${keepOrder ? 'data-keep-order="1"' : ''}>${head}${list
      .map(o => `<option value="${esc(o.value)}" ${String(value ?? '') === o.value ? 'selected' : ''}>${esc(o.label)}</option>`)
      .join('')}</select>`;
  }

  // Build a form and return { el, read, dirty tracking }.
  function buildForm(fields, initial = {}, onChange) {
    const el = document.createElement('div');
    el.className = 'wp-form';
    const controls = [];

    for (const field of fields) {
      const id = `wp-${++uid}`;
      const start = initial[field.key] !== undefined ? initial[field.key] : field.default;
      const wrap = document.createElement('div');
      const wide = field.wide || ['textarea', 'pairs', 'multi', 'channels', 'roles', 'members'].includes(field.type);
      wrap.className = 'form-group wp-field' + (wide ? ' wp-wide' : '');
      const help = field.help ? `<span class="wp-help" tabindex="0" role="img" aria-label="${esc(field.help)}" data-tooltip="${esc(field.help)}">?</span>` : '';
      const label = `<label class="form-label" for="${id}">${esc(field.label)}${field.required || (field.minItems > 0 && ['channels', 'roles', 'members'].includes(field.type)) ? ' <span class="wp-req" aria-hidden="true">*</span>' : ''}${help}</label>`;
      const hint = field.hint ? `<div class="form-hint">${esc(field.hint)}</div>` : '';
      let read;

      switch (field.type) {
        case 'toggle': {
          wrap.className = 'toggle-row wp-field wp-wide';
          wrap.innerHTML = `<div class="toggle-info"><div class="toggle-label" id="${id}-l">${esc(field.label)}${help}</div>${field.hint ? `<div class="toggle-desc">${esc(field.hint)}</div>` : ''}</div>
            <div class="toggle ${start ? 'on' : ''}" id="${id}" aria-labelledby="${id}-l"></div>`;
          const t = wrap.querySelector('.toggle');
          t.addEventListener('click', () => { if (t.getAttribute('aria-disabled') === 'true') return; t.classList.toggle('on'); changed(); });
          read = () => t.classList.contains('on');
          break;
        }
        case 'number': {
          const unit = field.unit ? `<span class="wp-unit">${esc(field.unit)}</span>` : '';
          wrap.innerHTML = `${label}<div class="wp-inline"><input class="input" type="number" id="${id}" value="${esc(start ?? '')}"
            ${field.min !== undefined ? `min="${field.min}"` : ''} ${field.max !== undefined ? `max="${field.max}"` : ''}
            step="${field.float ? field.step || 'any' : 1}" placeholder="${esc(field.placeholder || '')}">${unit}</div>${hint}`;
          const input = wrap.querySelector('input');
          read = () => (input.value === '' ? null : Number(input.value));
          break;
        }
        case 'duration': {
          const units = DURATION_UNITS.filter(u => u[0] <= (field.max || Infinity) || u[0] === 1);
          const unit = field.defaultUnit && !start ? field.defaultUnit : bestUnit(Number(start) || 0, units);
          const shown = start == null || start === '' ? '' : Number(start) / unit;
          wrap.innerHTML = `${label}<div class="wp-inline"><input class="input" type="number" min="0" step="any" id="${id}" value="${esc(shown)}" placeholder="${esc(field.placeholder || '')}">
            ${selectHtml(id + '-u', units.map(u => ({ value: String(u[0]), label: u[1] })), String(unit), null, true)}</div>${hint}`;
          const input = wrap.querySelector('input');
          const sel = wrap.querySelector('select');
          sel.setAttribute('aria-label', field.label + ' unit');
          read = () => (input.value === '' ? null : Math.round(Number(input.value) * Number(sel.value)));
          break;
        }
        case 'select':
        case 'channel':
        case 'role':
        case 'member': {
          const optional = field.type === 'select' ? field.nullable : !field.required;
          const placeholder = optional ? field.placeholder || 'None' : start == null || start === '' ? 'Choose…' : null;
          wrap.innerHTML = `${label}${selectHtml(id, optionsFor(field), start, placeholder, field.type === 'select')}${hint}`;
          const sel = wrap.querySelector('select');
          read = () => sel.value || null;
          if (field.type === 'member') {
            const extra = document.createElement('input');
            extra.className = 'input wp-idinput';
            extra.placeholder = 'Or paste a user ID';
            extra.setAttribute('aria-label', field.label + ' user ID');
            extra.inputMode = 'numeric';
            wrap.appendChild(extra);
            read = () => extra.value.trim() || sel.value || null;
          }
          break;
        }
        case 'multi': {
          const set = new Set((start || []).map(String));
          wrap.innerHTML = `<span class="form-label">${esc(field.label)}${help}</span><div class="wp-checks">${optionsFor(field)
            .map(o => `<label class="automod-check"><input type="checkbox" value="${esc(o.value)}" ${set.has(o.value) ? 'checked' : ''}>${esc(o.label)}</label>`)
            .join('')}</div>${hint}`;
          read = () => [...wrap.querySelectorAll('input:checked')].map(i => i.value);
          break;
        }
        case 'channels':
        case 'roles':
        case 'members': {
          const options = optionsFor(field);
          let picked = (start || []).map(String);
          wrap.innerHTML = `${label}<div class="wp-pills"></div>${selectHtml(id, options, '', 'Add…')}${hint}`;
          const pills = wrap.querySelector('.wp-pills');
          const sel = wrap.querySelector('select');
          const draw = () => {
            pills.innerHTML = picked.length
              ? picked.map(v => `<span class="pill"><span class="pill-text">${esc(options.find(o => o.value === v)?.label || v)}</span><button type="button" class="pill-remove" data-v="${esc(v)}" aria-label="Remove">✕</button></span>`).join('')
              : `<span class="form-hint">${esc(field.placeholder || 'None selected')}</span>`;
          };
          pills.addEventListener('click', e => {
            const b = e.target.closest('[data-v]');
            if (!b) return;
            picked = picked.filter(v => v !== b.dataset.v);
            draw();
            changed();
          });
          sel.addEventListener('change', () => {
            if (sel.value && !picked.includes(sel.value)) picked.push(sel.value);
            sel.value = '';
            draw();
          });
          if (field.type === 'members') {
            const extra = document.createElement('input');
            extra.className = 'input wp-idinput';
            extra.placeholder = 'Or paste a user ID and press Enter';
            extra.setAttribute('aria-label', field.label + ' user ID');
            extra.addEventListener('keydown', e => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const v = extra.value.trim();
              if (v && !picked.includes(v)) picked.push(v);
              extra.value = '';
              draw();
              changed();
            });
            wrap.appendChild(extra);
          }
          draw();
          read = () => picked.slice();
          break;
        }
        case 'textarea': {
          wrap.innerHTML = `${label}<textarea class="input" id="${id}" rows="${field.rows || 3}" maxlength="${field.maxLength || 2000}" placeholder="${esc(field.placeholder || '')}">${esc(start ?? '')}</textarea>${hint}`;
          const ta = wrap.querySelector('textarea');
          read = () => ta.value;
          break;
        }
        case 'emoji': {
          wrap.innerHTML = `${label}<div class="wp-inline"><span class="wp-emoji-preview"></span>
            <input class="input" id="${id}" value="${esc(start ?? '')}" maxlength="80" placeholder="${esc(field.placeholder || 'Type or pick an emoji')}">
            <button type="button" class="btn btn-secondary" data-pick>Pick</button></div>${hint}`;
          const input = wrap.querySelector('input');
          const prev = wrap.querySelector('.wp-emoji-preview');
          showEmoji(prev, start);
          input.addEventListener('input', () => { showEmoji(prev, input.value.trim()); });
          wrap.querySelector('[data-pick]').onclick = async () => {
            const v = await emojiPickerAsync(field.label, 'Choose an emoji.', await loadEmojis(), emojis);
            if (v) { input.value = v; showEmoji(prev, v); changed(); }
          };
          read = () => input.value;
          break;
        }
        case 'color': {
          wrap.innerHTML = `${label}<div class="wp-inline"><input type="color" class="wp-swatch${start ? '' : ' wp-swatch-empty'}" value="${esc(start || '#5865f2')}" aria-label="${esc(field.label)} picker">
            <input class="input" id="${id}" value="${esc(start ?? '')}" maxlength="7" placeholder="${esc(field.placeholder || '#5865f2')}"></div>${hint}`;
          const [sw, input] = wrap.querySelectorAll('input');
          sw.addEventListener('input', () => { input.value = sw.value; sw.classList.remove('wp-swatch-empty'); });
          input.addEventListener('input', () => { sw.classList.toggle('wp-swatch-empty', !input.value); if (/^#[0-9a-f]{6}$/i.test(input.value)) sw.value = input.value; });
          read = () => input.value;
          break;
        }
        case 'pairs': {
          wrap.innerHTML = `<span class="form-label">${esc(field.label)}${help}</span><div class="wp-pairs"></div>
            <div><button type="button" class="btn btn-secondary btn-sm" data-add>+ ${esc(field.addLabel || 'Add row')}</button></div>${hint}`;
          const list = wrap.querySelector('.wp-pairs');
          const rows = [];
          const addRow = vals => {
            const row = document.createElement('div');
            row.className = 'wp-pair';
            const sub = buildForm(field.fields, vals || {}, changed);
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'btn btn-ghost btn-sm';
            rm.textContent = 'Remove';
            const entry = { row, sub };
            rm.onclick = () => { rows.splice(rows.indexOf(entry), 1); row.remove(); changed(); };
            row.append(sub.el, rm);
            list.appendChild(row);
            rows.push(entry);
          };
          (start && start.length ? start : field.minItems === 0 ? [] : [{}]).forEach(addRow);
          wrap.querySelector('[data-add]').onclick = () => { if (rows.length < (field.maxItems || 20)) { addRow(); changed(); } };
          read = () => rows.map(r => r.sub.read());
          break;
        }
        default: {
          const type = field.type === 'password' ? 'password' : field.type === 'url' ? 'url' : field.type === 'date' ? 'date' : 'text';
          wrap.innerHTML = `${label}<input class="input" type="${type}" id="${id}" value="${esc(start ?? '')}" maxlength="${field.maxLength || (type === 'url' ? 500 : 200)}"
            placeholder="${esc(field.placeholder || '')}" autocomplete="${type === 'password' ? 'new-password' : 'off'}">${hint}`;
          const input = wrap.querySelector('input');
          read = () => input.value;
        }
      }
      el.appendChild(wrap);
      controls.push({ field, wrap, read });
    }

    function readAll() {
      const out = {};
      for (const c of controls) out[c.field.key] = c.read();
      return out;
    }
    function applyVisibility() {
      const vals = { ...initial, ...readAll() };
      for (const c of controls) {
        if (!c.field.showIf) continue;
        const show = Object.entries(c.field.showIf).every(([k, want]) =>
          Array.isArray(want) ? want.map(String).includes(String(vals[k])) : String(vals[k]) === String(want));
        c.wrap.hidden = !show;
      }
    }
    function changed() {
      applyVisibility();
      if (onChange) onChange();
    }
    el.addEventListener('input', changed);
    el.addEventListener('change', changed);
    applyVisibility();
    return { el, read: readAll };
  }

  function lock(root) {
    root.querySelectorAll('input, select, textarea, button').forEach(n => { n.disabled = true; });
    root.querySelectorAll('.toggle').forEach(n => n.setAttribute('aria-disabled', 'true'));
  }

  async function send(section, payload, button, statusEl) {
    const label = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = payload.op === 'save' || payload.op === 'update' ? 'Saving…' : 'Working…'; }
    if (statusEl) { statusEl.className = 'wp-status'; statusEl.textContent = ''; }
    const res = await api('/api/data/guild-panels-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, page: pageId, section: section.id, ...payload }),
    });
    if (button) { button.disabled = false; button.textContent = label; }
    if (!res.ok) {
      const msg = errorText(res.error, 'Something went wrong.');
      if (statusEl) { statusEl.className = 'wp-status wp-status-error'; statusEl.innerHTML = discordText(msg); }
      else toast(msg, 'error');
      return null;
    }
    return res;
  }

  function outcomeHtml(res, fallback) {
    if (res.reply != null) {
      const imgs = (res.images || []).map(u => `<img src="${esc(u)}" alt="" loading="lazy">`).join('');
      const extra = res.interactive && !res.link ? '<div class="form-hint">This reply has buttons that only work in Discord.</div>' : '';
      const link = res.link ? `<div class="form-hint"><a href="${esc(res.link)}" target="_blank" rel="noopener noreferrer">Open in Discord</a></div>` : '';
      const files = (res.files || []).map(f => `<div class="form-hint"><a href="${esc(f.url)}" download="${esc(f.name)}">Download ${esc(f.name)}</a></div>`).join('');
      const pending = res.pending ? '<div class="form-hint">Cassie is still working on this.</div>' : '';
      return `<div class="wp-reply">${discordText(res.reply)}${imgs ? `<div class="wp-images">${imgs}</div>` : ''}${files}${extra}${link}${pending}</div>`;
    }
    const warn = res.warning ? `<div class="wp-status wp-status-warn">${discordText(res.warning)}</div>` : '';
    return `<div class="wp-status wp-status-ok">${esc(res.message || fallback)}</div>${warn}`;
  }

  function swap(section) {
    const old = sectionNodes.get(section.id);
    const next = renderSection(section);
    next.hidden = old.hidden;
    old.replaceWith(next);
    sectionNodes.set(section.id, next);
    return next;
  }

  function finish(section, res, fallback, actionId) {
    const next = swap(res.section);
    // Show an action's result right under that action.
    const anchor = actionId && next.querySelector(`[data-action="${CSS.escape(actionId)}"]`);
    const out = next.querySelector('.wp-outcome');
    if (anchor) (anchor.parentElement.classList.contains('wp-action-row') ? anchor.parentElement : anchor).after(out);
    out.innerHTML = outcomeHtml(res, fallback);
    out.scrollIntoView({ block: 'nearest' });
    if (res.reply == null) showSaved();
    if (res.reload) { mountPanels(ctx, host, pageId); return; }
    // Live lists elsewhere on the page may have changed, such as cases after a warning.
    for (const other of page.sections) {
      if (other.id === section.id || !other.refresh) continue;
      api(`/api/data/guild-panels?guildId=${guildId}&page=${encodeURIComponent(pageId)}&section=${encodeURIComponent(other.id)}`).then(r => {
        const node = sectionNodes.get(other.id);
        // Leave a section alone while someone is working in it.
        if (!r.ok || !node || node.contains(document.activeElement) || node.querySelector('.wp-item-slot > *, .wp-create .wp-editor, [data-reset]:not([hidden])')) return;
        if ([...node.querySelectorAll('input, textarea')].some(i => !i.classList.contains('searchable-select-input') && i.value !== i.defaultValue)) return;
        swap(r.section);
      });
    }
  }

  function actionBlock(section, action, item, close) {
    const box = document.createElement('div');
    if (!item) box.dataset.action = action.id;
    box.className = action.fields.length ? 'wp-action' : 'wp-action wp-action-inline';
    box.innerHTML = action.fields.length
      ? `<div class="item-title">${esc(action.label)}</div>${action.description ? `<div class="form-hint">${esc(action.description)}</div>` : ''}`
      : `<div class="wp-action-text"><div class="item-title">${esc(action.label)}</div>${action.description ? `<div class="form-hint">${esc(action.description)}</div>` : ''}</div>`;
    const form = buildForm(action.fields, action.values || {});
    if (action.fields.length) box.appendChild(form.el);
    const bar = document.createElement('div');
    bar.className = 'ui-save-bar';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn ' + (action.danger ? 'btn-danger' : 'btn-secondary');
    btn.textContent = action.button;
    const status = document.createElement('div');
    status.className = 'wp-status';
    status.setAttribute('role', 'status');
    bar.append(btn);
    if (close) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-ghost';
      cancel.textContent = 'Cancel';
      cancel.onclick = close;
      bar.append(cancel);
    }
    bar.append(status);
    box.appendChild(bar);
    if (action.denied) {
      lock(box);
      status.textContent = action.denied;
    }
    btn.onclick = async () => {
      if (action.confirm && !(await confirmAsync(action.label, esc(action.confirm)))) return;
      const res = await send(section, { op: item ? 'itemAction' : 'action', action: action.id, itemId: item?.id, values: form.read() }, btn, status);
      if (res) finish(section, res, 'Done.', item ? null : action.id);
    };
    return box;
  }

  function editor(section, item, close) {
    const box = document.createElement('div');
    box.className = 'wp-editor';
    const fields = item ? section.fields.filter(f => !f.createOnly) : section.fields;
    const form = buildForm(fields, item ? item.values || {} : {});
    box.innerHTML = `<div class="item-title">${esc(item ? 'Edit ' + item.title : section.createLabel)}</div>`;
    box.appendChild(form.el);
    const bar = document.createElement('div');
    bar.className = 'ui-save-bar';
    bar.innerHTML = `<button type="button" class="btn btn-primary" data-save>${item ? 'Save changes' : esc(section.createLabel)}</button>
      <button type="button" class="btn btn-ghost" data-cancel>Cancel</button><div class="wp-status" role="status"></div>`;
    box.appendChild(bar);
    const save = bar.querySelector('[data-save]');
    save.onclick = async () => {
      const res = await send(section, { op: item ? 'update' : 'create', itemId: item?.id, values: form.read() }, save, bar.querySelector('.wp-status'));
      if (res) finish(section, res, item ? 'Saved.' : 'Added.');
    };
    bar.querySelector('[data-cancel]').onclick = close;
    return box;
  }

  function renderItems(section, body) {
    const list = document.createElement('div');
    list.className = 'wp-items';
    if (!section.items.length) list.innerHTML = `<div class="ui-empty">${esc(section.empty)}</div>`;
    for (const item of section.items) {
      const row = document.createElement('div');
      row.className = 'wp-item';
      const badge = item.badge ? `<span class="ui-pill ${item.badgeTone ? 'ui-pill-' + esc(item.badgeTone) : ''}">${esc(item.badge)}</span>` : '';
      const link = item.link ? ` <a class="wp-link" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">Open in Discord</a>` : '';
      row.innerHTML = `<div class="wp-item-main"><div class="wp-item-title">${item.emoji ? emojiHtml(item.emoji) + ' ' : ''}${esc(item.title)} ${badge}</div>
        ${item.meta ? `<div class="wp-item-meta">${discordText(item.meta)}${link}</div>` : link}</div><div class="wp-item-actions"></div>`;
      const acts = row.querySelector('.wp-item-actions');
      const slot = document.createElement('div');
      slot.className = 'wp-item-slot';
      const open = node => { slot.replaceChildren(node); };
      const close = () => slot.replaceChildren();
      const button = (text, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm ' + cls;
        b.textContent = text;
        b.onclick = () => fn(b);
        acts.appendChild(b);
      };
      for (const a of section.itemActions || []) {
        if (item.actions && !item.actions.includes(a.id)) continue;
        button(a.label, a.danger ? 'btn-danger' : 'btn-secondary', async b => {
          if (a.denied) { toast(a.denied, 'error'); return; }
          if (a.fields.length) { open(actionBlock(section, a, item, close)); return; }
          if (a.confirm && !(await confirmAsync(a.label, esc(a.confirm)))) return;
          const res = await send(section, { op: 'itemAction', action: a.id, itemId: item.id, values: {} }, b);
          if (res) finish(section, res, 'Done.');
        });
      }
      if (section.canUpdate && item.values) button('Edit', 'btn-secondary', () => open(editor(section, item, close)));
      if (section.canRemove) {
        button(section.removeLabel, 'btn-ghost', async b => {
          if (!(await confirmAsync(`${section.removeLabel} ${item.title}?`, 'This cannot be undone.'))) return;
          const res = await send(section, { op: 'remove', itemId: item.id }, b);
          if (res) finish(section, res, 'Removed.');
        });
      }
      row.appendChild(slot);
      list.appendChild(row);
    }
    body.appendChild(list);
    if (section.canCreate) {
      const holder = document.createElement('div');
      holder.className = 'wp-create';
      const show = () => {
        holder.innerHTML = `<button type="button" class="btn btn-primary">+ ${esc(section.createLabel)}</button>`;
        holder.firstChild.onclick = () => holder.replaceChildren(editor(section, null, show));
      };
      show();
      body.appendChild(holder);
    }
  }

  function renderSection(section) {
    const node = document.createElement('section');
    node.className = 'section wp-section';
    node.dataset.section = section.id;
    const cmds = section.commands.length
      ? `<div class="wp-cmds" tabindex="0" data-tooltip="Discord commands this section covers.">${section.commands.slice(0, 4).map(c => `<code>${esc(c)}</code>`).join('')}${section.commands.length > 4 ? `<span class="form-hint">+${section.commands.length - 4} more</span>` : ''}</div>`
      : '';
    node.innerHTML = `<div class="section-header"><div><h2 class="section-title">${esc(section.title)}</h2>
      ${section.description ? `<div class="section-desc">${esc(section.description)}</div>` : ''}</div>${cmds}</div>
      <div class="card"><div class="card-body"></div></div>`;
    const body = node.querySelector('.card-body');
    if (section.error) {
      body.innerHTML = `<div class="msg msg-error">${esc(section.error)}</div>`;
      return node;
    }
    if (section.denied) body.insertAdjacentHTML('beforeend', `<div class="ui-callout ui-callout-warn"><div class="ui-callout-title">${section.restricted || !(section.canSave || section.items) ? 'Unavailable' : 'Read only'}</div><div class="ui-callout-body">${esc(section.denied)}</div></div>`);
    if (section.botMissing.length) body.insertAdjacentHTML('beforeend', `<div class="ui-callout ui-callout-warn"><div class="ui-callout-title">Cassie is missing permissions</div><div class="ui-callout-body">Give Cassie ${esc(section.botMissing.join(', '))} for this to work in Discord.</div></div>`);
    if (section.note) body.insertAdjacentHTML('beforeend', `<div class="info-banner wp-note">${discordText(section.note)}</div>`);
    if (section.stats?.length) {
      body.insertAdjacentHTML('beforeend', `<div class="ui-status-grid">${section.stats.map(s => `<div class="ui-status-card"><div class="ui-status-label">${esc(s.label)}</div><div class="ui-status-value">${esc(s.value)}</div>${s.note ? `<div class="ui-status-note">${discordText(s.note)}</div>` : ''}</div>`).join('')}</div>`);
    }
    const controls = document.createElement('div');
    body.appendChild(controls);
    if (section.canSave) {
      const bar = document.createElement('div');
      bar.className = 'ui-save-bar';
      bar.innerHTML = `<button type="button" class="btn btn-primary" data-save>${esc(section.saveLabel)}</button>
        <button type="button" class="btn btn-ghost" data-reset hidden>Discard</button><div class="wp-status" role="status"></div>`;
      const save = bar.querySelector('[data-save]');
      const reset = bar.querySelector('[data-reset]');
      const status = bar.querySelector('.wp-status');
      const form = buildForm(section.fields, section.values || {}, () => {
        const dirty = JSON.stringify(form.read()) !== baseline;
        reset.hidden = !dirty;
        status.className = 'wp-status';
        status.textContent = dirty ? 'Unsaved changes' : '';
      });
      const baseline = JSON.stringify(form.read());
      save.onclick = async () => {
        const res = await send(section, { op: 'save', values: form.read() }, save, status);
        if (res) finish(section, res, 'Saved.');
      };
      reset.onclick = () => swap(section);
      controls.append(form.el, bar);
    }
    if (section.items) renderItems(section, controls);
    if (section.actions?.length) {
      const wrap = document.createElement('div');
      wrap.className = 'wp-actions';
      // Long lists of action forms show one form at a time behind a chooser.
      const forms = section.actions.filter(a => a.fields.length);
      let actions = section.actions;
      if (forms.length > 3) {
        const pick = document.createElement('div');
        pick.className = 'wp-action-row';
        pick.setAttribute('role', 'group');
        pick.setAttribute('aria-label', section.title);
        const slot = document.createElement('div');
        const choose = a => {
          chosenActions.set(section.id, a.id);
          pick.querySelectorAll('button').forEach(b => {
            const on = b.dataset.choose === a.id;
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('btn-secondary', !on);
            b.setAttribute('aria-pressed', String(on));
          });
          slot.replaceChildren(actionBlock(section, a));
        };
        for (const a of forms) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-sm btn-secondary';
          b.dataset.choose = a.id;
          b.textContent = a.label;
          if (a.denied) b.title = a.denied;
          b.onclick = () => choose(a);
          pick.appendChild(b);
        }
        choose(forms.find(a => a.id === chosenActions.get(section.id)) || forms.find(a => !a.denied) || forms[0]);
        wrap.append(pick, slot);
        actions = section.actions.filter(a => !a.fields.length);
      }
      // Consecutive one-click actions share a compact row.
      let row = null;
      for (const a of actions) {
        const block = actionBlock(section, a);
        if (a.fields.length || a.description) { row = null; wrap.appendChild(block); continue; }
        if (!row) { row = document.createElement('div'); row.className = 'wp-action-row'; wrap.appendChild(row); }
        const btn = block.querySelector('button');
        if (btn.textContent !== a.label) btn.textContent = a.label;
        row.appendChild(block);
      }
      controls.appendChild(wrap);
    }
    if (section.denied) lock(controls);
    if (section.refresh) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-ghost btn-sm wp-refresh';
      b.textContent = 'Refresh';
      b.onclick = async () => {
        b.disabled = true;
        const res = await api(`/api/data/guild-panels?guildId=${guildId}&page=${encodeURIComponent(pageId)}&section=${encodeURIComponent(section.id)}`);
        if (!res.ok) { b.disabled = false; toast(errorText(res.error, 'Could not refresh.'), 'error'); return; }
        swap(res.section);
      };
      body.appendChild(b);
    }
    body.insertAdjacentHTML('beforeend', '<div class="wp-outcome" aria-live="polite"></div>');
    return node;
  }

  const sectionNodes = new Map();
  const chosenActions = new Map();
  host.innerHTML = '';
  if (!targets.ok) host.insertAdjacentHTML('beforeend', '<div class="msg msg-error">Could not load channels and roles. Pickers may be empty.</div>');

  const groups = [...new Set(page.sections.map(s => s.group).filter(Boolean))];
  const container = document.createElement('div');
  container.className = 'wp-sections';
  for (const s of page.sections) {
    const node = renderSection(s);
    node.dataset.group = s.group || '';
    sectionNodes.set(s.id, node);
    container.appendChild(node);
  }
  if (groups.length > 1) {
    const key = `wp-group:${pageId}`;
    const tabs = document.createElement('div');
    tabs.className = 'dash-subtabs';
    tabs.setAttribute('role', 'tablist');
    const choose = g => {
      sessionStorage.setItem(key, g);
      tabs.querySelectorAll('button').forEach(b => { const on = b.dataset.g === g; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
      for (const [id, node] of sectionNodes) {
        const s = page.sections.find(x => x.id === id);
        node.hidden = Boolean(s.group) && s.group !== g;
      }
    };
    for (const g of groups) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dash-subtab';
      b.dataset.g = g;
      b.setAttribute('role', 'tab');
      b.textContent = g;
      b.onclick = () => choose(g);
      tabs.appendChild(b);
    }
    host.appendChild(tabs);
    const saved = sessionStorage.getItem(key);
    choose(groups.includes(saved) ? saved : groups[0]);
  }
  host.appendChild(container);
}
