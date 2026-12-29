import { makeDiscordText, errorText } from './panels.js';

const MODES = [
  ['private', 'Only here'],
  ['quiet', 'Here, plus Discord posts'],
  ['public', 'Everything in Discord'],
];

export async function init(ctx) {
  const { guildId, api, esc, switchTab, confirmAsync } = ctx;
  const host = document.getElementById('runner-content');
  host.innerHTML = '<div class="wp-loading"><span class="spinner" aria-hidden="true"></span> Loading commands…</div>';
  const [data, targets] = await Promise.all([
    api(`/api/data/guild-command-catalog?guildId=${guildId}`),
    api(`/api/data/guild-targets?guildId=${guildId}`),
  ]);
  if (!data.ok) {
    host.innerHTML = `<div class="msg msg-error">${esc(errorText(data.error, 'Could not load commands.'))}</div>`;
    return;
  }
  const channels = targets.ok ? targets.channels || [] : [];
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];
  const discordText = makeDiscordText(esc, channels, roles, members);
  const commands = data.commands;
  const categories = [...new Set(commands.map(c => c.category))].sort();
  const textChannels = channels.filter(c => c.type === 0 || c.type === 5);
  const state = { channelId: data.defaultChannel || textChannels[0]?.id || '', mode: 'quiet' };
  const econChannel = textChannels.some(c => c.id === data.economyChannel) ? data.economyChannel : null;

  host.innerHTML = `
    ${data.member ? '' : '<div class="ui-callout ui-callout-warn"><div class="ui-callout-title">Not a member</div><div class="ui-callout-body">You need to be in this server to run commands.</div></div>'}
    <div class="wr-layout">
      <div class="card wr-side"><div class="card-body">
        <label class="form-label" for="wr-search">Search ${commands.length} commands</label>
        <input class="input" id="wr-search" type="search" placeholder="weather, daily, giveaway…">
        <select class="input" id="wr-cat" aria-label="Category" style="margin-top:8px"><option value="">All categories</option>${categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
        <div class="wr-list" id="wr-list"></div>
      </div></div>
      <div class="card"><div class="card-body wr-main" id="wr-main"><div class="ui-empty">Pick a command to run it.</div></div></div>
    </div>`;
  const search = host.querySelector('#wr-search');
  const cat = host.querySelector('#wr-cat');
  const list = host.querySelector('#wr-list');
  const main = host.querySelector('#wr-main');
  let current = null;

  function drawList() {
    const q = search.value.trim().toLowerCase();
    const hits = commands.filter(c => (!cat.value || c.category === cat.value) &&
      (!q || c.path.includes(q) || c.description.toLowerCase().includes(q) || c.aliases.some(a => a.includes(q))));
    // Put name matches ahead of description matches.
    if (q) {
      const rank = c => (c.path === q ? 0 : c.path.startsWith(q) ? 1 : c.path.includes(q) || c.aliases.includes(q) ? 2 : 3);
      hits.sort((a, b) => rank(a) - rank(b));
    }
    list.innerHTML = hits.length
      ? hits.slice(0, 150).map(c => `<button type="button" class="wr-cmd ${current === c ? 'active' : ''}" data-path="${esc(c.path)}">${esc(c.path)}<small>${esc(c.description)}</small></button>`).join('')
        + (hits.length > 150 ? `<div class="form-hint">Showing 150 of ${hits.length}. Search to narrow it down.</div>` : '')
      : '<div class="ui-empty">No commands match.</div>';
  }
  search.oninput = drawList;
  cat.onchange = drawList;
  list.onclick = e => {
    const b = e.target.closest('[data-path]');
    if (!b) return;
    select(commands.find(c => c.path === b.dataset.path));
    if (window.innerWidth <= 760) main.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const opts = (items, blank) => `<option value="">${esc(blank)}</option>` + items.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  const memberOpts = () => members.map(m => [m.id, m.displayName || m.username]);
  const roleOpts = () => roles.map(r => [r.id, '@' + r.name]);
  const chanOpts = () => channels.map(c => [c.id, (c.type === 2 ? '🔊 ' : '#') + c.name]);

  function argHtml(a, i) {
    const id = `wr-arg-${i}`;
    const label = `<label class="form-label" for="${id}">${esc(a.name.charAt(0).toUpperCase() + a.name.slice(1))}${a.required ? ' <span class="wp-req">*</span>' : ''}</label>`;
    const hint = a.description && a.description !== a.name ? `<div class="form-hint">${esc(a.description)}</div>` : '';
    let input;
    if (a.type === 'user' || a.type === 'mentionable') input = `<select class="input" id="${id}" data-mention="@">${opts(memberOpts(), 'Choose a member')}</select>`;
    else if (a.type === 'role') input = `<select class="input" id="${id}" data-mention="@&">${opts(roleOpts(), 'Choose a role')}</select>`;
    else if (a.type === 'channel') input = `<select class="input" id="${id}" data-mention="#">${opts(chanOpts(), 'Choose a channel')}</select>`;
    else if (a.type === 'boolean') input = `<select class="input" id="${id}" data-keep-order="1">${opts([['true', 'Yes'], ['false', 'No']], 'Not set')}</select>`;
    else input = `<input class="input" id="${id}" type="${a.type === 'integer' || a.type === 'number' ? 'number' : 'text'}">`;
    return `<div class="form-group wp-field">${label}${input}${hint}</div>`;
  }

  function select(cmd) {
    current = cmd;
    list.querySelectorAll('.wr-cmd').forEach(b => b.classList.toggle('active', b.dataset.path === cmd.path));
    const tabName = cmd.tab ? document.querySelector(`.sidebar-item[data-tab="${cmd.tab}"]`)?.textContent.trim() : null;
    let channelId = cmd.economy && econChannel ? econChannel : state.channelId;
    let mode = cmd.needsPublic ? 'public' : cmd.posts && state.mode === 'private' ? 'quiet' : state.mode;
    const modes = MODES.filter(([v]) => (cmd.needsPublic ? v === 'public' : !(cmd.posts && v === 'private')));
    main.innerHTML = `
      <div>
        <div class="section-title">${esc(data.prefix + cmd.path)}</div>
        <div class="section-desc">${esc(cmd.description)}</div>
        ${cmd.usage ? `<div class="form-hint wp-note" style="margin:6px 0 0"><code>${esc(cmd.usage)}</code></div>` : ''}
        ${cmd.perms.length ? `<div class="form-hint">Requires ${esc(cmd.perms.join(', '))}</div>` : ''}
      </div>
      ${tabName ? `<div class="info-banner">This command has its own controls. <button type="button" class="btn btn-secondary btn-sm" data-open>Open ${esc(tabName)}</button></div>` : ''}
      ${cmd.allowed ? '' : '<div class="ui-callout ui-callout-warn"><div class="ui-callout-title">Permission needed</div><div class="ui-callout-body">Your Discord permissions do not allow this command.</div></div>'}
      ${cmd.args.length ? `<div class="wp-form">${cmd.args.map(argHtml).join('')}</div>` : ''}
      <div class="form-group">
        <label class="form-label" for="wr-extra">${cmd.args.length ? 'More arguments' : 'Arguments'}</label>
        <textarea class="input" id="wr-extra" rows="2" maxlength="1800" placeholder="Optional"></textarea>
        <div class="form-hint">Type anything else you would put after the command in Discord.</div>
        <div class="wr-insert">
          <select class="input" data-insert="@" aria-label="Insert member">${opts(memberOpts(), 'Insert member…')}</select>
          <select class="input" data-insert="@&" aria-label="Insert role">${opts(roleOpts(), 'Insert role…')}</select>
          <select class="input" data-insert="#" aria-label="Insert channel">${opts(chanOpts(), 'Insert channel…')}</select>
        </div>
      </div>
      <div class="wp-form">
        <div class="form-group wp-field"><label class="form-label" for="wr-channel">Channel</label>
          <select class="input" id="wr-channel">${textChannels.map(c => `<option value="${esc(c.id)}" ${c.id === channelId ? 'selected' : ''}>#${esc(c.name)}</option>`).join('')}</select></div>
        <div class="form-group wp-field"><label class="form-label" for="wr-mode">Reply</label>
          <select class="input" id="wr-mode" data-keep-order="1">${modes.map(([v, l]) => `<option value="${v}" ${v === mode ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><div class="form-hint">${cmd.needsPublic ? 'This command needs buttons in Discord.' : '"Here, plus Discord posts" keeps replies here and still posts giveaways, polls and other announcements in Discord.'}</div></div>
        <div class="form-group wp-field wp-wide"><label class="form-label" for="wr-reply">Reply to a message</label>
          <input class="input" id="wr-reply" placeholder="Optional message link"></div>
      </div>
      <div class="ui-save-bar"><button type="button" class="btn btn-primary" id="wr-run" ${cmd.allowed && data.member ? '' : 'disabled'}>Run command</button><div class="wp-status" id="wr-status" role="status"></div></div>
      <div id="wr-out" aria-live="polite"></div>`;
    const $ = s => main.querySelector(s);
    const extra = $('#wr-extra');
    const open = $('[data-open]');
    if (open) open.onclick = () => switchTab(cmd.tab);
    main.querySelectorAll('[data-insert]').forEach(sel => {
      sel.onchange = () => {
        if (!sel.value) return;
        extra.value = `${extra.value.trim()} <${sel.dataset.insert}${sel.value}>`.trim();
        sel.value = '';
      };
    });
    $('#wr-channel').onchange = e => { channelId = state.channelId = e.target.value; };
    $('#wr-mode').onchange = e => { mode = e.target.value; if (!cmd.needsPublic) state.mode = mode; };
    const run = $('#wr-run');
    const status = $('#wr-status');
    const out = $('#wr-out');
    run.onclick = async () => {
      status.className = 'wp-status';
      status.textContent = '';
      const parts = [cmd.path];
      for (const [i, a] of cmd.args.entries()) {
        const el = $(`#wr-arg-${i}`);
        const v = el.value.trim();
        if (!v) {
          if (a.required) { status.className = 'wp-status wp-status-error'; status.textContent = `${a.name} is required.`; return; }
          continue;
        }
        parts.push(el.dataset.mention ? `<${el.dataset.mention}${v}>` : v);
      }
      if (extra.value.trim()) parts.push(extra.value.trim());
      if (mode === 'public' && !(await confirmAsync('Post in Discord?', 'Cassie will post this reply in the chosen channel.'))) return;
      run.disabled = true;
      run.textContent = 'Running…';
      out.innerHTML = '';
      const res = await api('/api/data/guild-command-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, command: parts.join(' '), channelId: channelId || undefined, mode, replyTo: $('#wr-reply').value.trim() || undefined }),
      });
      run.disabled = false;
      run.textContent = 'Run command';
      if (!res.ok) { status.className = 'wp-status wp-status-error'; status.innerHTML = discordText(errorText(res.error, 'Could not run that command.')); return; }
      const imgs = (res.images || []).map(u => `<img src="${esc(u)}" alt="">`).join('');
      const files = (res.files || []).map(f => `<div class="form-hint"><a href="${esc(f.url)}" download="${esc(f.name)}">Download ${esc(f.name)}</a></div>`).join('');
      const notes = [
        res.interactive && !res.link ? 'This reply has buttons that only work in Discord. Choose "Everything in Discord" to use them.' : '',
        res.pending ? 'Cassie is still working on this.' : '',
      ].filter(Boolean).map(n => `<div class="form-hint">${esc(n)}</div>`).join('');
      const link = res.link ? `<div class="form-hint"><a href="${esc(res.link)}" target="_blank" rel="noopener noreferrer">Open in Discord</a></div>` : '';
      out.innerHTML = `<div class="wp-reply">${discordText(res.reply)}${imgs ? `<div class="wp-images">${imgs}</div>` : ''}${files}${notes}${link}</div>`;
    };
  }

  drawList();
}
