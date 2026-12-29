export async function init(ctx) {
  const {
    guildId, api, esc, toast, showMsg, showSaved, confirmAsync, setToggle,
  } = ctx;

  const panel = document.getElementById('boost-panel');
  const tabs = document.getElementById('boost-tabs');
  if (!panel || !tabs) return;

  let data = null;
  let targets = { channels: [], roles: [], members: [] };
  let activeTab = 'general';
  let selectedTemplate = 'start';
  const selectConfigs = new Map();
  const statusTimers = new Map();

  const EVENT_LABELS = {
    start: 'Boost start',
    resume: 'Boost resume',
    milestone: 'Milestone',
    role_grant: 'Role granted',
    role_remove: 'Role removed',
  };

  function eventLabel(eventType) {
    return EVENT_LABELS[eventType] || eventType;
  }

  function channelSelectOptions() {
    return [
      { value: '', label: 'None' },
      ...targets.channels.map((channel) => ({ value: channel.id, label: `#${channel.name}` })),
    ];
  }

  function roleSelectOptions() {
    return [
      { value: '', label: 'No role' },
      ...targets.roles.map((role) => ({ value: role.id, label: `@${role.name}` })),
    ];
  }

  function searchableSelect(id, options, selected, placeholder, width) {
    selectConfigs.set(id, { options });
    const selectedValue = selected == null ? '' : selected;
    const current = options.find((option) => option.value === selectedValue);
    return `<div class="autocomplete-wrap" data-search-select="${esc(id)}" style="width:${width || '260px'}">
      <input class="input" id="${esc(id)}-search" type="text" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${esc(id)}-list" value="${esc(current ? current.label : '')}" placeholder="${esc(placeholder || 'Search...')}">
      <input type="hidden" id="${esc(id)}" value="${esc(selectedValue)}">
      <div class="autocomplete-list" id="${esc(id)}-list" role="listbox"></div>
    </div>`;
  }

  function flashSaved(id) {
    const element = document.getElementById(id);
    if (!element) return;
    element.classList.add('show');
    clearTimeout(statusTimers.get(id));
    statusTimers.set(id, setTimeout(() => {
      element.classList.remove('show');
      statusTimers.delete(id);
    }, 1800));
  }

  function initSearchSelects() {
    panel.querySelectorAll('[data-search-select]').forEach((wrapper) => {
      const id = wrapper.dataset.searchSelect;
      const config = selectConfigs.get(id);
      if (!config) return;
      const input = wrapper.querySelector('input[type="text"]');
      const hidden = wrapper.querySelector('input[type="hidden"]');
      const list = wrapper.querySelector('.autocomplete-list');
      let activeIndex = 0;
      let matches = [];

      function currentLabel() {
        const current = config.options.find((option) => option.value === hidden.value);
        return current ? current.label : '';
      }

      function renderList(query) {
        const needle = String(query || '').trim().toLowerCase();
        matches = config.options.filter((option) => {
          if (!needle) return true;
          return option.label.toLowerCase().includes(needle) || String(option.value).toLowerCase().startsWith(needle);
        });
        activeIndex = Math.min(activeIndex, Math.max(0, matches.length - 1));
        list.innerHTML = matches.length
          ? matches.map((option, index) => `<div class="ac-item${index === activeIndex ? ' active' : ''}" data-value="${esc(option.value)}" role="option">${esc(option.label)}</div>`).join('')
          : '<div class="ac-item" style="cursor:default;color:var(--text-2)">No matches</div>';
      }

      function open() {
        list.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
        renderList('');
      }

      function close() {
        list.style.display = 'none';
        input.setAttribute('aria-expanded', 'false');
      }

      function choose(option) {
        hidden.value = option.value;
        input.value = option.label;
        close();
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
      }

      input.addEventListener('focus', () => {
        open();
        input.select();
      });
      input.addEventListener('input', () => {
        activeIndex = 0;
        list.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
        renderList(input.value);
      });
      input.addEventListener('blur', () => {
        setTimeout(() => {
          close();
          input.value = currentLabel();
        }, 120);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (list.style.display !== 'block') open();
          if (!matches.length) return;
          activeIndex = (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
          renderList(input.value);
          return;
        }
        if (event.key === 'Enter') {
          if (list.style.display !== 'block') return;
          event.preventDefault();
          if (matches[activeIndex]) choose(matches[activeIndex]);
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
          input.value = currentLabel();
        }
      });
      list.addEventListener('mousedown', (event) => {
        const item = event.target.closest('.ac-item[data-value]');
        if (!item) return;
        event.preventDefault();
        const option = config.options.find((entry) => entry.value === item.dataset.value);
        if (option) choose(option);
      });
    });
  }

  function roleName(roleId) {
    const role = targets.roles.find((item) => item.id === roleId);
    return role ? `@${role.name}` : roleId;
  }

  function memberName(userId) {
    const member = targets.members.find((item) => item.id === userId);
    return member ? member.displayName || member.username : userId;
  }

  function badge(text, kind) {
    return `<span class="badge badge-${kind || 'blue'}">${esc(text)}</span>`;
  }

  function stat(label, value) {
    return `<div class="card" style="flex:1;min-width:130px"><div class="card-body"><div class="form-hint">${esc(label)}</div><div style="font-size:var(--text-xl);font-weight:700">${esc(String(value ?? 0))}</div></div></div>`;
  }

  async function loadAll() {
    const [boostRes, targetRes] = await Promise.all([
      api(`/api/data/guild-boost?guildId=${encodeURIComponent(guildId)}`),
      api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
    ]);
    if (!boostRes.ok) return false;
    data = boostRes;
    targets = targetRes.ok ? targetRes : { channels: [], roles: [], members: [] };
    const byName = (left, right) => String(left.name || '').localeCompare(String(right.name || ''), undefined, { sensitivity: 'base', numeric: true });
    const byMemberName = (left, right) => String(left.displayName || left.username || '').localeCompare(String(right.displayName || right.username || ''), undefined, { sensitivity: 'base', numeric: true });
    targets.channels = (targets.channels || [])
      .filter((channel) => channel.type === 0 || channel.type === 5)
      .sort(byName);
    targets.roles = (targets.roles || []).slice().sort(byName);
    targets.members = (targets.members || []).slice().sort(byMemberName);
    if (!data.templates.some((template) => template.eventType === selectedTemplate)) {
      selectedTemplate = data.templates[0]?.eventType || 'start';
    }
    return true;
  }

  async function post(action, payload, { quiet = false } = {}) {
    const res = await api('/api/data/guild-boost-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, action, ...(payload || {}) }),
    });
    if (!res.ok) toast(res.error || 'Failed to save boost settings.', 'error');
    else if (!quiet) showSaved();
    return res;
  }

  // Maintenance runs can be skipped or partly fail even when the request works.
  async function runMaintenance(button, action, payload, describe) {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const res = await post(action, payload, { quiet: true });
      if (!res.ok) return;
      const result = res.result || {};
      const errors = [...(result.errors || []), ...(result.retry?.errors || [])];
      if (result.notificationResult?.error) errors.push(result.notificationResult.error);
      const detail = errors.slice(0, 3).map(String).join('; ');
      const more = errors.length > 3 ? ` (+${errors.length - 3} more)` : '';
      if (result.skipped) {
        const reason = result.reason === 'not_tracked'
          ? 'this member is not boosting.'
          : 'turn on the boost system and tracking first.';
        const retried = result.retry?.retried ? ` Retried ${result.retry.retried} grants.` : '';
        toast(`Skipped: ${reason}${retried}${errors.length ? ` Errors: ${detail}${more}` : ''}`, 'error');
      } else if (errors.length) {
        toast(`${describe(result)} Finished with errors: ${detail}${more}`, 'error');
      } else {
        toast(describe(result), 'success');
      }
      await refresh();
    } finally {
      button.disabled = false;
    }
  }

  function bindMaintenance(prefix) {
    const runs = [
      ['reconcile', (r) => `Reconciled ${r.processed ?? 0} members.`],
      ['sweep', (r) => `Swept ${r.processed ?? 0} members${r.retry?.retried ? `, retried ${r.retry.retried} grants` : ''}.`],
      ['retry', (r) => `Retried ${r.retried ?? 0} grants.`],
    ];
    for (const [action, describe] of runs) {
      const button = panel.querySelector(`#${prefix}-${action}`);
      button.onclick = () => runMaintenance(button, action, null, describe);
    }
  }

  async function refresh() {
    if (await loadAll()) {
      render();
      return true;
    }
    showMsg('Failed to refresh boost settings.');
    return false;
  }

  async function saveConfig(patch, statusId) {
    const res = await post('config', {
      patch,
      version: data?.config?.version,
    });
    if (res.ok) {
      const refreshed = await refresh();
      if (refreshed && statusId) flashSaved(statusId);
    } else {
      render();
    }
    return res.ok;
  }

  async function saveRule(ruleId, patch) {
    const res = await post('rule_update', { ruleId, patch });
    if (res.ok) {
      const refreshed = await refresh();
      if (refreshed) flashSaved(`rule-saved-${ruleId}`);
    }
    return res.ok;
  }

  function setActiveTab(tab) {
    activeTab = tab;
    for (const button of tabs.querySelectorAll('[data-boost-tab]')) {
      const active = button.dataset.boostTab === tab;
      button.classList.toggle('btn-primary', active);
      button.classList.toggle('btn-secondary', !active);
    }
    render();
  }

  function toggleRow(id, label, description, on, key) {
    return `<div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">${esc(label)}</div>
        <div class="toggle-desc">${esc(description)}</div>
        <span class="save-indicator" id="${esc(id)}-saved">Saved</span>
      </div>
      <div class="toggle ${on ? 'on' : ''}" id="${esc(id)}" data-config-toggle="${esc(key)}" data-disabled="${!on}"></div>
    </div>`;
  }

  function renderGeneral() {
    const config = data.config;
    const health = data.health || {};
    const last = config.lastReconciledAt
      ? new Date(config.lastReconciledAt).toLocaleString()
      : 'Never';
    panel.innerHTML = `
      <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;margin-bottom:var(--sp-4)">
        ${stat('Tracked members', health.tracked)}
        ${stat('Active boosters', health.active)}
        ${stat('Needs reconcile', health.needsReconcile)}
        ${stat('Failed grants', health.failedGrants)}
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">System</div></div>
        <div class="card"><div class="card-body">
          ${toggleRow('boost-enabled', 'Boost system', 'Track boosts, send notifications, and apply role rewards.', config.enabled !== false, 'enabled')}
          ${toggleRow('boost-tracking', 'Tracking', 'Record boost starts, stops, streaks, and grace periods.', config.trackingEnabled !== false, 'trackingEnabled')}
          ${toggleRow('boost-notifications', 'Notifications', 'Send Components V2 boost messages.', config.notificationsEnabled !== false, 'notificationsEnabled')}
          ${toggleRow('boost-rewards', 'Role rewards', 'Grant and remove configured reward roles.', config.rewardsEnabled !== false, 'rewardsEnabled')}
          ${toggleRow('boost-milestones', 'Milestones', 'Grant milestone roles at configured tenure thresholds.', config.milestonesEnabled !== false, 'milestonesEnabled')}
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Channels</div></div>
        <div class="card"><div class="card-body">
          <div class="toggle-row">
            <div class="toggle-info">
              <div class="toggle-label">Notification channel</div>
              <div class="toggle-desc">Where boost start, resume, milestone, and role messages are posted.</div>
            </div>
            <div style="display:flex;align-items:center;gap:var(--sp-2);max-width:100%">
              ${searchableSelect('boost-channel', channelSelectOptions(), config.channelId, 'Search channels...', '260px')}
              <span class="save-indicator" id="boost-channel-saved">Saved</span>
            </div>
          </div>
          <div class="toggle-row">
            <div class="toggle-info">
              <div class="toggle-label">Admin channel</div>
              <div class="toggle-desc">Optional channel for reconciliation and reward errors.</div>
            </div>
            <div style="display:flex;align-items:center;gap:var(--sp-2);max-width:100%">
              ${searchableSelect('boost-admin-channel', channelSelectOptions(), config.adminChannelId, 'Search channels...', '260px')}
              <span class="save-indicator" id="boost-admin-channel-saved">Saved</span>
            </div>
          </div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Streak behavior</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            <div class="form-group" style="max-width:220px">
              <label class="form-label" for="boost-grace">Grace period (days)</label>
              <div style="display:flex;align-items:center;gap:var(--sp-2)">
                <input class="input" id="boost-grace" type="number" min="0" max="${data.meta.maxGraceDays}" value="${esc(config.streakGraceDays)}" style="flex:1">
                <span class="save-indicator" id="boost-grace-saved">Saved</span>
              </div>
              <div class="form-hint">Time a member can stop boosting without losing their streak. Default 1 day.</div>
            </div>
            <div class="form-group" style="max-width:240px">
              <label class="form-label" for="boost-mode">Notification mode</label>
              <div style="display:flex;align-items:center;gap:var(--sp-2)">
                <select class="input" id="boost-mode" style="flex:1">
                  <option value="combined" ${config.notificationMode === 'combined' ? 'selected' : ''}>Combine rewards with start/resume</option>
                  <option value="separate" ${config.notificationMode === 'separate' ? 'selected' : ''}>Separate messages</option>
                </select>
                <span class="save-indicator" id="boost-mode-saved">Saved</span>
              </div>
              <div class="form-hint">Combined mode puts granted role lines into the start or resume message.</div>
            </div>
          </div>
          <div class="form-hint" style="margin-top:var(--sp-3)">Last reconcile: ${esc(last)}${config.lastReconcileError ? ` - ${esc(config.lastReconcileError)}` : ''}</div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Maintenance</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            <button class="btn btn-secondary" id="boost-reconcile">Reconcile now</button>
            <button class="btn btn-secondary" id="boost-sweep">Sweep cache</button>
            <button class="btn btn-secondary" id="boost-retry">Retry failed roles</button>
          </div>
          <div class="form-hint" style="margin-top:var(--sp-2)">Reconcile fetches all members. Sweep uses cached boosters and retries failures.</div>
        </div></div>
      </div>`;

    panel.querySelectorAll('[data-config-toggle]').forEach((element) => {
      element.onclick = async () => {
        const key = element.dataset.configToggle;
        const next = data.config[key] === false;
        setToggle(element.id, next);
        await saveConfig({ [key]: next }, `${element.id}-saved`);
      };
    });
    panel.querySelector('#boost-channel').onchange = function () {
      saveConfig({ channelId: this.value || null }, 'boost-channel-saved');
    };
    panel.querySelector('#boost-admin-channel').onchange = function () {
      saveConfig({ adminChannelId: this.value || null }, 'boost-admin-channel-saved');
    };
    panel.querySelector('#boost-grace').onchange = function () {
      const days = Number(this.value);
      if (!Number.isInteger(days) || days < 0 || days > data.meta.maxGraceDays) {
        toast(`Grace period must be 0-${data.meta.maxGraceDays} days.`, 'error');
        render();
        return;
      }
      saveConfig({ streakGraceDays: days }, 'boost-grace-saved');
    };
    panel.querySelector('#boost-mode').onchange = function () {
      saveConfig({ notificationMode: this.value }, 'boost-mode-saved');
    };
    bindMaintenance('boost');
  }

  function renderMessages() {
    const template = data.templates.find((item) => item.eventType === selectedTemplate) || data.templates[0];
    if (!template) {
      panel.innerHTML = '<div class="inline-empty">No boost templates found.</div>';
      return;
    }
    const placeholders = (data.meta.placeholders || [])
      .map((item) => `<code tabindex="0" data-tooltip="${esc(item.description)}">{${esc(item.name)}}</code>`)
      .join(' ');
    panel.innerHTML = `
      <div class="section">
        <div class="section-header"><div class="section-title">Templates</div></div>
        <div class="card"><div class="card-body">
          <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-bottom:var(--sp-3)">
            ${data.templates.map((item) => `<button class="btn btn-sm ${item.eventType === template.eventType ? 'btn-primary' : 'btn-secondary'}" data-template-event="${esc(item.eventType)}">${esc(eventLabel(item.eventType))}${item.enabled === false ? ' (off)' : ''}</button>`).join('')}
          </div>
          ${toggleRow('template-enabled', 'Template enabled', 'When off, this event is not posted.', template.enabled !== false, 'templateEnabled')}
          <div class="form-group">
            <label class="form-label" for="template-title">Title</label>
            <input class="input" id="template-title" value="${esc(template.title || '')}" maxlength="256">
          </div>
          <div class="form-group">
            <label class="form-label" for="template-body">Body</label>
            <textarea class="input" id="template-body" style="width:100%;min-height:180px">${esc(template.body || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group" style="flex:1;min-width:220px">
              <label class="form-label" for="template-footer">Footer</label>
              <input class="input" id="template-footer" value="${esc(template.footer || '')}" maxlength="1024">
            </div>
            <div class="form-group" style="flex:0 1 140px">
              <label class="form-label" for="template-color">Color</label>
              <input class="input" id="template-color" value="${esc(template.color || '')}" placeholder="#f47fff">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group" style="flex:1;min-width:220px">
              <label class="form-label" for="template-thumbnail">Thumbnail URL</label>
              <input class="input" id="template-thumbnail" value="${esc(template.thumbnailUrl || '')}">
            </div>
            <div class="form-group" style="flex:1;min-width:220px">
              <label class="form-label" for="template-image">Image URL</label>
              <input class="input" id="template-image" value="${esc(template.imageUrl || '')}">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group" style="flex:0 1 180px">
              <label class="form-label" for="template-mention">Mention</label>
              <select class="input" id="template-mention">
                <option value="none" ${template.mentionMode === 'none' ? 'selected' : ''}>None</option>
                <option value="user" ${template.mentionMode === 'user' ? 'selected' : ''}>Booster</option>
              </select>
            </div>
            <div class="form-group" style="flex:1;min-width:220px">
              <label class="form-label">Footer separator</label>
              <div style="display:flex;align-items:center;gap:var(--sp-2)">
                <div class="toggle ${template.showSeparator !== false ? 'on' : ''}" id="template-separator" data-disabled="${template.showSeparator === false}"></div>
                <span class="save-indicator" id="template-separator-saved">Saved</span>
              </div>
            </div>
          </div>
          <div class="form-row" style="margin-top:var(--sp-3)">
            <button class="btn btn-primary" id="template-save">Save message</button>
            <span class="save-indicator" id="template-saved">Saved</span>
            <button class="btn btn-secondary" id="template-test">Send test</button>
            <button class="btn btn-danger" id="template-reset">Reset template</button>
          </div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Placeholders</div></div>
        <div class="card"><div class="card-body"><div class="pill-list">${placeholders}</div></div></div>
      </div>`;

    panel.querySelectorAll('[data-template-event]').forEach((button) => {
      button.onclick = () => {
        selectedTemplate = button.dataset.templateEvent;
        render();
      };
    });
    // Save only the toggle so unsaved text edits stay in the form.
    function bindTemplateToggle(id, key) {
      const element = panel.querySelector(`#${id}`);
      element.onclick = async () => {
        if (element.dataset.saving === 'true') return;
        element.dataset.saving = 'true';
        const previous = template[key] !== false;
        const next = !previous;
        setToggle(id, next);
        const res = await post('template', {
          eventType: template.eventType,
          patch: { [key]: next },
        });
        delete element.dataset.saving;
        if (!res.ok) {
          setToggle(id, previous);
          return;
        }
        template[key] = res.template?.[key] ?? next;
        setToggle(id, template[key] !== false);
        if (key === 'enabled') {
          const tab = panel.querySelector(`[data-template-event="${template.eventType}"]`);
          if (tab) tab.textContent = `${eventLabel(template.eventType)}${template.enabled === false ? ' (off)' : ''}`;
        }
        flashSaved(`${id}-saved`);
        // Template writes bump the config version; refresh it without re-rendering.
        const fresh = await api(`/api/data/guild-boost?guildId=${encodeURIComponent(guildId)}`);
        if (fresh.ok && fresh.config) data.config = fresh.config;
      };
    }
    bindTemplateToggle('template-enabled', 'enabled');
    bindTemplateToggle('template-separator', 'showSeparator');
    panel.querySelector('#template-save').onclick = async () => {
      const patch = {
        title: panel.querySelector('#template-title').value,
        body: panel.querySelector('#template-body').value,
        footer: panel.querySelector('#template-footer').value,
        color: panel.querySelector('#template-color').value || null,
        thumbnailUrl: panel.querySelector('#template-thumbnail').value || null,
        imageUrl: panel.querySelector('#template-image').value || null,
        mentionMode: panel.querySelector('#template-mention').value,
      };
      const res = await post('template', {
        eventType: template.eventType,
        patch,
      });
      if (res.ok) {
        const refreshed = await refresh();
        if (refreshed) flashSaved('template-saved');
      }
    };
    panel.querySelector('#template-test').onclick = async () => {
      const res = await post('test', { eventType: template.eventType });
      if (res.ok) toast('Test message sent.', 'success');
    };
    panel.querySelector('#template-reset').onclick = async () => {
      if (!(await confirmAsync('Reset template', `Reset the <strong>${esc(eventLabel(template.eventType))}</strong> template to its default?`))) return;
      const res = await post('template_reset', { eventType: template.eventType });
      if (res.ok) {
        toast('Template reset.', 'success');
        await refresh();
      }
    };
  }

  function renderRewards() {
    const activeRules = data.rules.filter((rule) => rule.type === 'ACTIVE');
    const milestoneRules = data.rules.filter((rule) => rule.type === 'MILESTONE');
    const ruleCard = (rule) => {
      const milestone = rule.type === 'MILESTONE';
      return `<div class="item" data-rule="${esc(rule.id)}">
        <div class="item-row" style="justify-content:space-between;gap:var(--sp-3);align-items:flex-start">
          <div>
            <div class="item-title">${milestone ? `${esc(rule.thresholdDays)}-day milestone` : 'Active booster role'} &mdash; ${esc(roleName(rule.roleId))}</div>
            <div class="form-hint">${esc(rule.label || 'No label')} &middot; ${badge(rule.enabled ? 'Enabled' : 'Disabled', rule.enabled ? 'green' : 'red')} ${rule.retentionPolicy === 'remove' ? badge('Remove on end', 'yellow') : badge('Keep', 'blue')}</div>
          </div>
          <button class="btn btn-sm btn-danger" data-rule-delete="${esc(rule.id)}">Delete</button>
        </div>
        <div class="form-row" style="margin-top:var(--sp-2)">
          <div class="form-group" style="flex:0 1 150px">
            <label class="form-label">Retention</label>
            <select class="input" data-rule-field="retentionPolicy" data-rule-id="${esc(rule.id)}">
              <option value="keep" ${rule.retentionPolicy === 'keep' ? 'selected' : ''}>Keep</option>
              <option value="remove" ${rule.retentionPolicy === 'remove' ? 'selected' : ''}>Remove</option>
            </select>
          </div>
          ${milestone ? `<div class="form-group" style="flex:0 1 150px">
            <label class="form-label">Stack policy</label>
            <select class="input" data-rule-field="stackPolicy" data-rule-id="${esc(rule.id)}">
              <option value="stack" ${rule.stackPolicy === 'stack' ? 'selected' : ''}>Stack</option>
              <option value="replace" ${rule.stackPolicy === 'replace' ? 'selected' : ''}>Replace lower</option>
            </select>
          </div>
          <div class="form-group" style="flex:0 1 130px">
            <label class="form-label">Threshold (days)</label>
            <input class="input" type="number" min="1" max="${data.meta.maxThresholdDays}" value="${esc(rule.thresholdDays)}" data-rule-field="thresholdDays" data-rule-id="${esc(rule.id)}">
          </div>` : ''}
          <div class="form-group" style="flex:1;min-width:180px">
            <label class="form-label">Label</label>
            <input class="input" value="${esc(rule.label || '')}" data-rule-field="label" data-rule-id="${esc(rule.id)}">
          </div>
        </div>
        <div class="form-row" style="margin-top:var(--sp-2);align-items:center">
          <label style="display:flex;gap:var(--sp-2);align-items:center"><input type="checkbox" data-rule-field="enabled" data-rule-id="${esc(rule.id)}" ${rule.enabled ? 'checked' : ''}> Enabled</label>
          <label style="display:flex;gap:var(--sp-2);align-items:center"><input type="checkbox" data-rule-field="reEarn" data-rule-id="${esc(rule.id)}" ${rule.reEarn ? 'checked' : ''}> Re-earn</label>
          <label style="display:flex;gap:var(--sp-2);align-items:center"><input type="checkbox" data-rule-field="notifyGrant" data-rule-id="${esc(rule.id)}" ${rule.notifyGrant ? 'checked' : ''}> Notify grant</label>
          <label style="display:flex;gap:var(--sp-2);align-items:center"><input type="checkbox" data-rule-field="notifyRemove" data-rule-id="${esc(rule.id)}" ${rule.notifyRemove ? 'checked' : ''}> Notify removal</label>
          <span class="save-indicator" id="rule-saved-${esc(rule.id)}" style="margin-left:auto">Saved</span>
        </div>
      </div>`;
    };

    panel.innerHTML = `
      <div class="section">
        <div class="section-header"><div class="section-title">Add active booster role</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            ${searchableSelect('new-active-role', roleSelectOptions(), null, 'Search roles...', '240px')}
            <input class="input" id="new-active-label" placeholder="Label (optional)" style="flex:1;min-width:200px">
            <button class="btn btn-primary" id="new-active-add">Add active role</button>
          </div>
          <div class="form-hint">Active roles are granted while a member is boosting and removed on stop when retention is set to Remove.</div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Add milestone</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            <input class="input" id="new-milestone-days" type="number" min="1" max="${data.meta.maxThresholdDays}" placeholder="Days" style="width:100px">
            ${searchableSelect('new-milestone-role', roleSelectOptions(), null, 'Search roles...', '220px')}
            <select class="input" id="new-milestone-stack" style="width:150px">
              <option value="stack">Stack roles</option>
              <option value="replace">Replace lower</option>
            </select>
            <select class="input" id="new-milestone-retention" style="width:150px">
              <option value="keep">Keep on end</option>
              <option value="remove">Remove on end</option>
            </select>
            <label style="display:flex;gap:var(--sp-2);align-items:center"><input type="checkbox" id="new-milestone-reearn" checked> Re-earn</label>
            <button class="btn btn-primary" id="new-milestone-add">Add milestone</button>
          </div>
          <div class="form-hint">Milestones are granted when continuous tenure reaches the threshold. No retroactive awards are made for time before tracking began.</div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Active booster roles</div></div>
        <div class="card"><div class="card-body">${activeRules.length ? activeRules.map(ruleCard).join('') : '<div class="inline-empty">No active booster role rules.</div>'}</div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Milestones</div></div>
        <div class="card"><div class="card-body">${milestoneRules.length ? milestoneRules.map(ruleCard).join('') : '<div class="inline-empty">No milestone rules.</div>'}</div></div>
      </div>`;

    panel.querySelector('#new-active-add').onclick = async () => {
      const roleId = panel.querySelector('#new-active-role').value;
      if (!roleId) return toast('Select a role.', 'error');
      const res = await post('rule_add', {
        rule: {
          type: 'ACTIVE',
          roleId,
          thresholdDays: 0,
          label: panel.querySelector('#new-active-label').value.trim() || 'Active booster reward',
          stackPolicy: 'stack',
          retentionPolicy: 'remove',
          reEarn: true,
          notifyGrant: true,
          notifyRemove: true,
          enabled: true,
          priority: 0,
        },
      });
      if (res.ok) {
        toast('Active booster role added.', 'success');
        await refresh();
      }
    };
    panel.querySelector('#new-milestone-add').onclick = async () => {
      const thresholdDays = Number(panel.querySelector('#new-milestone-days').value);
      const roleId = panel.querySelector('#new-milestone-role').value;
      if (!Number.isInteger(thresholdDays) || thresholdDays < 1) return toast('Enter a valid milestone day count.', 'error');
      if (!roleId) return toast('Select a role.', 'error');
      const res = await post('rule_add', {
        rule: {
          type: 'MILESTONE',
          roleId,
          thresholdDays,
          label: `${thresholdDays}-day milestone`,
          stackPolicy: panel.querySelector('#new-milestone-stack').value,
          retentionPolicy: panel.querySelector('#new-milestone-retention').value,
          reEarn: panel.querySelector('#new-milestone-reearn').checked,
          notifyGrant: true,
          notifyRemove: true,
          enabled: true,
          priority: 0,
        },
      });
      if (res.ok) {
        toast('Milestone rule added.', 'success');
        await refresh();
      }
    };
    panel.querySelectorAll('[data-rule-field]').forEach((input) => {
      const eventName = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'blur';
      input.addEventListener(eventName, async () => {
        const ruleId = input.dataset.ruleId;
        const field = input.dataset.ruleField;
        let value = input.type === 'checkbox' ? input.checked : input.value;
        if (field === 'thresholdDays') value = Number(value);
        if (field === 'label' && !String(value).trim()) value = null;
        await saveRule(ruleId, { [field]: value });
      });
    });
    panel.querySelectorAll('[data-rule-delete]').forEach((button) => {
      button.onclick = async () => {
        const ruleId = button.dataset.ruleDelete;
        if (!(await confirmAsync('Delete rule', 'Delete this reward rule? Existing roles will not be removed.'))) return;
        const res = await post('rule_delete', { ruleId });
        if (res.ok) {
          toast('Rule deleted.', 'success');
          await refresh();
        }
      };
    });
  }

  function renderMembers() {
    const health = data.health || {};
    const tracked = data.tracked || [];
    const errors = health.errors || [];
    panel.innerHTML = `
      <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;margin-bottom:var(--sp-4)">
        ${stat('Tracked', health.tracked)}
        ${stat('Active', health.active)}
        ${stat('Needs reconcile', health.needsReconcile)}
        ${stat('Failed grants', health.failedGrants)}
        ${stat('Failed removals', health.failedRemoves)}
        ${stat('Pending awards', health.pendingAwards)}
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Maintenance</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            <button class="btn btn-secondary" id="members-reconcile">Reconcile all</button>
            <button class="btn btn-secondary" id="members-sweep">Sweep</button>
            <button class="btn btn-secondary" id="members-retry">Retry failed roles</button>
          </div>
          <div class="form-hint" style="margin-top:var(--sp-2)">Reconcile fetches every member. Sweep uses cached boosters and retries failed grants.</div>
          <div class="form-row" style="margin-top:var(--sp-3)">
            ${searchableSelect('members-sync-user', targets.members.map((m) => ({ value: m.id, label: m.displayName || m.username || m.id })), '', 'Search members...', '260px')}
            <button class="btn btn-secondary" id="members-sync-one">Sync member</button>
          </div>
          <div class="form-hint" style="margin-top:var(--sp-2)">Check one member's boost state, even if they are not tracked yet.</div>
        </div></div>
      </div>
      ${errors.length ? `<div class="section"><div class="section-header"><div class="section-title">Recent errors</div></div><div class="card"><div class="card-body">${errors.map((item) => `<div class="item"><div class="item-title">${esc(memberName(item.userId))}</div><div class="form-hint">${esc(item.lastError)}${item.needsReconcile ? ' - needs reconcile' : ''}</div></div>`).join('')}</div></div></div>` : ''}
      <div class="section">
        <div class="section-header"><div class="section-title">Tracked members</div></div>
        <div class="card"><div class="card-body">
          ${tracked.length ? tracked.map((state) => {
            const grace = state.graceUntil && new Date(state.graceUntil) > new Date();
            const status = state.isBoosting ? badge('Boosting', 'green') : grace ? badge('Grace', 'yellow') : badge('Inactive', 'red');
            return `<div class="item">
              <div class="item-row" style="justify-content:space-between;gap:var(--sp-3)">
                <div><div class="item-title">${esc(memberName(state.userId))}</div><div class="form-hint">${status} &middot; ${esc(state.streak)} days current &middot; ${esc(state.longestStreak)} longest &middot; ${esc(state.totalBoosts)} boosts${state.needsReconcile ? ' - needs reconcile' : ''}</div></div>
                <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
                  ${state.lastError ? badge('Error', 'red') : ''}
                  <button class="btn btn-sm btn-secondary" data-member-sync="${esc(state.userId)}">Sync</button>
                  <button class="btn btn-sm btn-danger" data-member-reset="${esc(state.userId)}">Reset streak</button>
                </div>
              </div>
              ${state.lastError ? `<div class="form-hint" style="margin-top:4px">${esc(state.lastError)}</div>` : ''}
            </div>`;
          }).join('') : '<div class="inline-empty">No members are tracked yet.</div>'}
        </div></div>
      </div>`;
    bindMaintenance('members');
    const syncOne = (button, userId) => runMaintenance(button, 'sync', { userId }, (r) =>
      `Synced ${memberName(userId)}. Current streak: ${r.state?.streak ?? 0} days.`);
    const pickerButton = panel.querySelector('#members-sync-one');
    pickerButton.onclick = () => {
      const userId = panel.querySelector('#members-sync-user').value;
      if (!userId) return toast('Select a member.', 'error');
      syncOne(pickerButton, userId);
    };
    panel.querySelectorAll('[data-member-sync]').forEach((button) => {
      button.onclick = () => syncOne(button, button.dataset.memberSync);
    });
    panel.querySelectorAll('[data-member-reset]').forEach((button) => {
      button.onclick = async () => {
        const userId = button.dataset.memberReset;
        const name = memberName(userId);
        if (!(await confirmAsync('Reset streak', `Clear <strong>${esc(name)}</strong>'s current and longest streak?`, 'Existing role grants are not changed.'))) return;
        await runMaintenance(button, 'streak_reset', { userId }, (r) =>
          `Reset ${name}'s streak.${r.redetected ? ' Their active boost was re-detected.' : ''}`);
      };
    });
  }

  function renderAdvanced() {
    const config = data.config;
    panel.innerHTML = `
      <div class="section">
        <div class="section-header"><div class="section-title">Reset</div></div>
        <div class="card"><div class="card-body">
          <div class="form-row">
            <button class="btn btn-danger" data-reset="settings">Reset settings</button>
            <button class="btn btn-danger" data-reset="messages">Reset messages</button>
            <button class="btn btn-danger" data-reset="rewards">Reset rewards</button>
            <button class="btn btn-danger" data-reset="all">Reset everything</button>
          </div>
          <div class="form-hint" style="margin-top:var(--sp-2)">Resetting rewards deletes rules and the legacy role link but does not remove roles already granted. Resetting everything also clears channels.</div>
        </div></div>
      </div>
      <div class="section">
        <div class="section-header"><div class="section-title">Diagnostics</div></div>
        <div class="card"><div class="card-body">
          <div class="form-hint">Config version: <code>${esc(config.version)}</code></div>
          <div class="form-hint">Max rules: <code>${esc(data.meta.maxRules)}</code></div>
          <div class="form-hint">Max grace: <code>${esc(data.meta.maxGraceDays)} days</code></div>
          <div class="form-hint">Max milestone: <code>${esc(data.meta.maxThresholdDays)} days</code></div>
          <div class="form-hint">Raw packet detection: <code>GUILD_MEMBER_UPDATE.premium_since</code> plus reconciliation.</div>
          ${config.lastReconcileError ? `<div class="form-hint" style="color:var(--red)">Last reconcile error: ${esc(config.lastReconcileError)}</div>` : ''}
        </div></div>
      </div>`;
    panel.querySelectorAll('[data-reset]').forEach((button) => {
      button.onclick = async () => {
        const scope = button.dataset.reset;
        const hint = scope === 'rewards' || scope === 'all'
          ? 'Existing role grants will not be removed.'
          : '';
        if (!(await confirmAsync('Reset boost data', `Reset <strong>${esc(scope)}</strong> boost data?`, hint))) return;
        const res = await post('reset', { scope });
        if (res.ok) {
          toast('Boost data reset.', 'success');
          await refresh();
        }
      };
    });
  }

  function render() {
    if (!data) return;
    selectConfigs.clear();
    for (const button of tabs.querySelectorAll('[data-boost-tab]')) {
      const active = button.dataset.boostTab === activeTab;
      button.classList.toggle('btn-primary', active);
      button.classList.toggle('btn-secondary', !active);
    }
    if (activeTab === 'messages') renderMessages();
    else if (activeTab === 'rewards') renderRewards();
    else if (activeTab === 'members') renderMembers();
    else if (activeTab === 'advanced') renderAdvanced();
    else renderGeneral();
    initSearchSelects();
  }

  tabs.querySelectorAll('[data-boost-tab]').forEach((button) => {
    button.onclick = () => setActiveTab(button.dataset.boostTab);
  });

  if (!(await loadAll())) {
    showMsg('Failed to load boost settings.');
    return;
  }
  setActiveTab('general');
}
