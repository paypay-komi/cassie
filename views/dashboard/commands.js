export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast, showSaved, confirmAsync } = ctx;

  const data = await api(`/api/data/guild-commands?guildId=${guildId}`);
  if (!data.ok) { showMsg('Failed to load commands.'); return; }

  const cmdList = document.getElementById('cmd-list');

  // Build parent → children map
  const childrenByParent = {};
  const cmdById = {};
  for (const cmd of data.commands) {
    const pid = cmd.parentId || '__root__';
    if (!childrenByParent[pid]) childrenByParent[pid] = [];
    childrenByParent[pid].push(cmd);
    cmdById[cmd.id] = cmd;
  }

  // Sort children alphabetically
  for (const key in childrenByParent) {
    childrenByParent[key].sort((a, b) => a.name.localeCompare(b.name));
  }

  // Render a command node and all its descendants recursively
  function renderNode(cmd, depth) {
    const hasChildren = childrenByParent[cmd.id] && childrenByParent[cmd.id].length > 0;
    const isDisabled = cmd.disabled;
    const indent = depth * 20;

    let html = `
      <div class="command-row${hasChildren ? ' has-children' : ''} ${isDisabled ? ' disabled' : ''}" data-id="${cmd.id}" data-name="${esc(cmd.name).toLowerCase()}" style="--depth:${indent}px">
        ${hasChildren ? `<button class="cmd-expand" aria-label="Toggle ${esc(cmd.name)} subcommands" data-tooltip="Show or hide this command's subcommands." data-expanded="true"></button>` : '<span class="cmd-tree-connector"></span>'}
        <span class="cmd-name${hasChildren ? ' is-parent' : ' is-child'}">${esc(cmd.name)}</span>
        <span class="badge badge-yellow cmd-inherited" style="display:none"></span>
        <div class="toggle${isDisabled ? '' : ' on'}" data-id="${cmd.id}" data-disabled="${isDisabled}" onclick="window.toggleCmd(this, '${guildId}')" data-tooltip="Enable or disable ${esc(cmd.name)} for everyone in this server."></div>
      </div>`;

    if (hasChildren) {
      html += `<div class="cmd-children" style="display:block">`;
      for (const child of childrenByParent[cmd.id]) {
        html += renderNode(child, depth + 1);
      }
      html += '</div>';
    }
    return html;
  }

  let listHtml = '';
  const roots = childrenByParent['__root__'] || [];
  for (const root of roots) {
    listHtml += renderNode(root, 0);
  }

  if (!listHtml) {
    listHtml = '<div class="empty-state"><div class="empty-title">No commands found</div><div class="empty-desc">No commands match this filter. Try a different search or category.</div></div>';
  }

  cmdList.innerHTML = listHtml;

  function disabledAncestor(cmd) {
    const seen = new Set([cmd.id]);
    let parent = cmdById[cmd.parentId];
    while (parent && !seen.has(parent.id)) {
      if (parent.disabled) return parent;
      seen.add(parent.id);
      parent = cmdById[parent.parentId];
    }
    return null;
  }

  // Paint every row from cmdById, including restrictions inherited from a parent.
  function syncRows() {
    cmdList.querySelectorAll('.command-row').forEach(row => {
      const cmd = cmdById[row.dataset.id];
      if (!cmd) return;
      const toggle = row.querySelector('.toggle');
      toggle.dataset.disabled = String(cmd.disabled);
      toggle.classList.toggle('on', !cmd.disabled);

      const ancestor = disabledAncestor(cmd);
      const badge = row.querySelector('.cmd-inherited');
      if (ancestor) {
        badge.textContent = `Disabled by ${ancestor.name}`;
        badge.dataset.tooltip = `Unavailable because ${ancestor.name} is disabled. Re-enable ${ancestor.name} to use this command's own setting.`;
        badge.style.display = '';
      } else {
        badge.style.display = 'none';
      }
      row.classList.toggle('disabled', Boolean(cmd.disabled));
      // Fade only the name so the inherited badge stays readable.
      row.querySelector('.cmd-name').style.opacity = ancestor && !cmd.disabled ? '0.5' : '';
    });
  }
  syncRows();

  async function refetch() {
    const cmdData = await api(`/api/data/guild-commands?guildId=${guildId}`);
    if (!cmdData.ok) return false;
    for (const cmd of cmdData.commands) {
      if (cmdById[cmd.id]) cmdById[cmd.id].disabled = cmd.disabled;
    }
    syncRows();
    return true;
  }

  // Expand/collapse handlers - use event delegation on the list
  cmdList.addEventListener('click', (e) => {
    const btn = e.target.closest('.cmd-expand');
    if (!btn) return;
    const row = btn.closest('.command-row');
    const children = row?.nextElementSibling;
    if (!children || !children.classList.contains('cmd-children')) return;
    const expanded = btn.dataset.expanded === 'true';
    btn.dataset.expanded = String(!expanded);
    children.style.display = expanded ? 'none' : 'block';
  });

  // Toggle handler
  window.toggleCmd = async function(el, gId) {
    const cmdId = el.dataset.id;
    const cmd = cmdById[cmdId];
    if (!cmd) return;
    const newDisabled = !cmd.disabled;

    // Optimistic toggle
    cmd.disabled = newDisabled;
    syncRows();

    const res = await api('/api/data/guild-command-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId: gId, commandId: cmdId, disabled: newDisabled }),
    });
    if (res.ok) {
      showSaved();
    } else {
      cmd.disabled = !newDisabled;
      syncRows();
      toast(res.error || 'Failed to update command.', 'error');
    }

    // Always refetch to sync with server state
    await refetch();
  };

  async function setAll(disabled) {
    const confirmed = await confirmAsync(
      disabled ? 'Disable All Commands' : 'Enable All Commands',
      disabled
        ? 'Disable every command in this server? Members will only be able to use commands allowed by an override.'
        : 'Re-enable every command in this server? Overrides are kept.',
    );
    if (!confirmed) return;
    const buttons = [document.getElementById('cmd-enable-all'), document.getElementById('cmd-disable-all')];
    buttons.forEach(b => { b.disabled = true; });
    const res = await api('/api/data/guild-command-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, all: true, disabled }),
    });
    if (res.ok) {
      for (const cmd of Object.values(cmdById)) cmd.disabled = disabled;
      syncRows();
      toast(disabled ? 'All commands disabled.' : 'All commands enabled.', 'success');
    } else {
      toast(res.error || 'Failed to update commands.', 'error');
    }
    await refetch();
    buttons.forEach(b => { b.disabled = false; });
  }
  document.getElementById('cmd-enable-all').addEventListener('click', () => setAll(false));
  document.getElementById('cmd-disable-all').addEventListener('click', () => setAll(true));

  function setExpanded(row, expanded) {
    const btn = row?.querySelector('.cmd-expand');
    if (btn) btn.dataset.expanded = String(expanded);
  }

  // Search filter
  const searchInput = document.getElementById('cmd-search');
  searchInput.addEventListener('input', function() {
    const q = this.value.toLowerCase().trim();
    const rows = cmdList.querySelectorAll('.command-row');

    if (!q) {
      rows.forEach(r => { r.style.display = ''; r.classList.remove('search-match'); });
      cmdList.querySelectorAll('.cmd-children').forEach(c => {
        c.style.display = 'block';
        setExpanded(c.previousElementSibling, true);
      });
      return;
    }

    rows.forEach(row => { row.style.display = 'none'; row.classList.remove('search-match'); });
    rows.forEach(row => {
      if (!row.dataset.name.includes(q)) return;
      row.style.display = '';
      row.classList.add('search-match');
      // Ensure parent chain is visible
      let parent = row.parentElement;
      while (parent && parent !== cmdList) {
        if (parent.classList.contains('cmd-children')) {
          parent.style.display = 'block';
          const parentRow = parent.previousElementSibling;
          if (parentRow) {
            parentRow.style.display = '';
            parentRow.classList.add('search-match');
            setExpanded(parentRow, true);
          }
        }
        parent = parent.parentElement;
      }
    });

    // Hide children containers with no visible children
    cmdList.querySelectorAll('.cmd-children').forEach(children => {
      const visibleChildren = [...children.querySelectorAll('.command-row')].some(r => r.style.display !== 'none');
      if (!visibleChildren) {
        children.style.display = 'none';
        setExpanded(children.previousElementSibling, false);
      }
    });
  });

  // Expand/Collapse all buttons
  document.getElementById('cmd-expand-all').addEventListener('click', () => {
    cmdList.querySelectorAll('.cmd-expand').forEach(btn => {
      btn.dataset.expanded = 'true';
    });
    cmdList.querySelectorAll('.cmd-children').forEach(c => c.style.display = 'block');
  });
  document.getElementById('cmd-collapse-all').addEventListener('click', () => {
    cmdList.querySelectorAll('.cmd-expand').forEach(btn => {
      btn.dataset.expanded = 'false';
    });
    cmdList.querySelectorAll('.cmd-children').forEach(c => c.style.display = 'none');
  });
}
