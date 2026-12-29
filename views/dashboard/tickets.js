import { mountPanels } from './panels.js';

export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved, confirmAsync, emojiPickerAsync } = ctx;
  const panelsEl = document.getElementById('ticket-panels');
  const setupBtn = document.getElementById('ticket-setup-btn');
  const STYLE_NAMES = { 1: 'Primary', 2: 'Secondary', 3: 'Success', 4: 'Danger' };
  const EMOJI_CHOICES = ['🎟️', '🎫', '🛠️', '❓', '💬', '📩'];

  const MAX_OPEN = 100;
  const MAX_QUESTIONS = 5;
  const MAX_QUESTION_LENGTH = 45;

  let panels = [];
  let forms = [];
  const formOptionByPanel = {};
  let channels = [];
  let categories = [];
  let roles = [];
  let emojis = [];
  let editingPanelId = null;
  let editingOption = null;

  function channelLabel(channelId) {
    const channel = channels.find(item => item.id === channelId);
    return channel ? `#${channel.name}` : `#${channelId}`;
  }

  function categoryLabel(channelId) {
    const channel = categories.find(item => item.id === channelId);
    return channel ? channel.name : channelId;
  }

  function roleLabel(roleId) {
    const role = roles.find(item => item.id === roleId);
    return role ? `@${role.name}` : `@${roleId}`;
  }

  function textChannelOptions(selected) {
    let html = '<option value="">Select a text channel...</option>';
    for (const channel of channels) {
      html += `<option value="${esc(channel.id)}" ${channel.id === selected ? 'selected' : ''}>#${esc(channel.name)}</option>`;
    }
    return html;
  }

  function categoryOptions(selected) {
    let html = '<option value="">No category</option>';
    for (const category of categories) {
      html += `<option value="${esc(category.id)}" ${category.id === selected ? 'selected' : ''}>${esc(category.name)}</option>`;
    }
    return html;
  }

  function styleOptions(selected) {
    return [1, 2, 3, 4].map(style => `<option value="${style}" ${style === selected ? 'selected' : ''}>${STYLE_NAMES[style]}</option>`).join('');
  }

  function supportRoleChecklist(selected) {
    if (!roles.length) {
      return '<div class="inline-empty">No roles found. Refresh the page or check the bot permissions.</div>';
    }
    const selectedSet = new Set(selected || []);
    return `<div style="max-height:160px;overflow:auto;border:1px solid var(--border);border-radius:var(--radius-sm);padding:var(--sp-2);display:grid;gap:var(--sp-1)">
      ${roles.map(role => `<label style="display:flex;gap:var(--sp-2);align-items:center;padding:2px 0">
        <input type="checkbox" data-option-role value="${esc(role.id)}" ${selectedSet.has(role.id) ? 'checked' : ''}>
        <span>@${esc(role.name)}</span>
      </label>`).join('')}
    </div>`;
  }

  function supportRoleList(roleIds) {
    if (!roleIds.length) return 'No support roles';
    return roleIds.map(roleLabel).join(', ');
  }

  function panelSupportRoles(panel) {
    return [...new Set((panel.options || []).flatMap(option => option.supportRoles || []))];
  }

  function panelSummary(panel) {
    const supportRoles = panelSupportRoles(panel);
    return `
      <div class="config-grid">
        <div class="config-item" tabindex="0" data-tooltip="Channel where this panel's ticket button message is posted.">
          <label>Channel</label>
          <span>${panel.channelId ? esc(channelLabel(panel.channelId)) : 'Not posted'}</span>
        </div>
        <div class="config-item" tabindex="0" data-tooltip="Category where tickets opened from this panel are created.">
          <label>Category</label>
          <span>${panel.categoryId ? esc(categoryLabel(panel.categoryId)) : 'Not set'}</span>
        </div>
        <div class="config-item" tabindex="0" data-tooltip="Stored ticket-open mode for this panel.">
          <label>Mode</label>
          <span>${esc(panel.mode || 'channel')}</span>
        </div>
        <div class="config-item" tabindex="0" data-tooltip="Maximum open tickets per user recorded for this panel.">
          <label>Max Open</label>
          <span>${panel.maxOpen > 0 ? esc(String(panel.maxOpen)) : 'Unlimited'}</span>
        </div>
        <div class="config-item" tabindex="0" data-tooltip="Roles that can view and respond to tickets opened from this panel.">
          <label>Support Roles</label>
          <span>${supportRoles.length ? esc(supportRoleList(supportRoles)) : 'Not set'}</span>
        </div>
      </div>`;
  }

  function panelEditor(panel) {
    return `
      <div class="card" style="margin-top:var(--sp-3);border:1px solid var(--border)">
        <div class="card-body">
          <div class="section-title" style="font-size:var(--text-sm);margin-bottom:var(--sp-3)">Edit Panel</div>
          <div class="form-row" style="gap:var(--sp-3);flex-wrap:wrap;align-items:flex-end">
            <div class="form-group" style="flex:1;min-width:200px">
              <label class="form-label">Panel name</label>
              <input class="input" data-panel-name value="${esc(panel.name || '')}" maxlength="100" data-tooltip="Name shown in the Discord ticket panel title.">
            </div>
            <div class="form-group" style="flex:1;min-width:200px">
              <label class="form-label">Panel channel</label>
              <select class="input" data-panel-channel data-tooltip="Text channel where the ticket panel message is posted.">${textChannelOptions(panel.channelId)}</select>
            </div>
            <div class="form-group" style="flex:1;min-width:180px">
              <label class="form-label">Ticket category</label>
              <select class="input" data-panel-category data-tooltip="Category where tickets opened from this panel are created.">${categoryOptions(panel.categoryId)}</select>
            </div>
            <div class="form-group" style="flex:0 0 120px">
              <label class="form-label">Max open</label>
              <input class="input" type="number" data-panel-max value="${esc(String(panel.maxOpen ?? 1))}" min="0" max="${MAX_OPEN}" data-tooltip="Maximum open tickets per user. Use 0 for unlimited.">
            </div>
          </div>
          <div class="form-hint">Max open 0 means unlimited. Changing the panel channel posts the panel in the new channel and removes the old message. Changing the category applies it to every option and moves the panel channel into that category.</div>
          <div class="form-row" style="margin-top:var(--sp-3)">
            <button class="btn btn-primary btn-sm" data-panel-save="${esc(panel.id)}">Save Panel</button>
            <button class="btn btn-ghost btn-sm" data-panel-cancel="${esc(panel.id)}">Cancel</button>
          </div>
        </div>
      </div>`;
  }

  function optionRow(panel, option, optionCount) {
    const supportRoles = option.supportRoles || [];
    return `
      <div class="item">
        <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
          <span style="font-size:var(--text-lg)">${esc(option.emoji || '')}</span>
          <strong>${esc(option.label || option.name || 'Unnamed option')}</strong>
          ${optionCount === 1 ? `<span class="badge" data-tooltip="Discord button style for this option.">${esc(STYLE_NAMES[option.style] || 'Primary')}</span>` : ''}
          <span style="color:var(--text-2);font-size:var(--text-sm)">${esc(supportRoleList(supportRoles))}</span>
          <button class="btn btn-sm btn-ghost" data-option-edit data-panel-id="${esc(panel.id)}" data-option-id="${esc(option.id)}" data-tooltip="Edit this option's label, emoji, style, or support roles.">Edit</button>
          <button class="btn btn-sm btn-ghost del-btn" data-option-remove data-panel-id="${esc(panel.id)}" data-option-id="${esc(option.id)}" ${optionCount <= 1 ? 'disabled' : ''} data-tooltip="${optionCount <= 1 ? 'Keep at least one ticket option configured.' : 'Remove this option from the panel.'}">Remove</button>
        </div>
      </div>`;
  }

  function optionEditor(panel, option) {
    const selectedRoles = option ? option.supportRoles || [] : panelSupportRoles(panel);
    // Style only applies when the panel shows a single button.
    const optionCount = (panel.options || []).length + (option ? 0 : 1);
    return `
      <div class="card" data-option-editor data-panel-id="${esc(panel.id)}" data-option-id="${option ? esc(option.id) : ''}" style="margin-top:var(--sp-3);border:1px solid var(--border)">
        <div class="card-body">
          <div class="section-title" style="font-size:var(--text-sm);margin-bottom:var(--sp-3)">${option ? 'Edit Option' : 'New Option'}</div>
          <div class="form-row" style="gap:var(--sp-3);flex-wrap:wrap;align-items:flex-end">
            <div class="form-group" style="flex:1;min-width:200px">
              <label class="form-label">Label</label>
              <input class="input" data-option-label value="${esc(option ? option.label || '' : '')}" maxlength="100" placeholder="e.g. General support" data-tooltip="Text shown on the ticket button or select option.">
            </div>
            <div class="form-group" style="flex:0 0 220px">
              <label class="form-label">Emoji</label>
              <div class="form-row" style="gap:var(--sp-2)">
                <input class="input" data-option-emoji value="${esc(option ? option.emoji || '' : '🎟️')}" maxlength="100" placeholder="🎟️" data-tooltip="Optional emoji shown with this ticket option.">
                <button type="button" class="btn btn-secondary btn-sm" data-option-emoji-pick>Pick</button>
              </div>
            </div>
            ${optionCount <= 1 ? `<div class="form-group" style="flex:0 0 140px">
              <label class="form-label">Style</label>
              <select class="input" data-option-style data-tooltip="Discord button color for this option.">${styleOptions(option ? option.style : 1)}</select>
            </div>` : ''}
          </div>
          ${optionCount > 1 ? '<div class="form-hint">Panels with several options use a dropdown menu, so button style is not used.</div>' : ''}
          <div class="form-group">
            <label class="form-label">Support roles</label>
            ${supportRoleChecklist(selectedRoles)}
            <div class="form-hint">These roles can view and respond to tickets opened from this option. Leave empty to rely on Discord permissions.</div>
          </div>
          <div class="form-row" style="margin-top:var(--sp-3)">
            <button class="btn btn-primary btn-sm" data-option-save>Save Option</button>
            <button class="btn btn-ghost btn-sm" data-option-cancel>Cancel</button>
          </div>
        </div>
      </div>`;
  }

  function optionsSection(panel) {
    const options = panel.options || [];
    const editorOpen = editingOption && editingOption.panelId === panel.id;
    const editing = editorOpen
      ? options.find(option => option.id === editingOption.optionId) || null
      : null;

    return `
      <div class="form-row" style="justify-content:space-between;align-items:center;margin-top:var(--sp-4);margin-bottom:var(--sp-2)">
        <div class="section-title" style="font-size:var(--text-sm)">Options</div>
        <button class="btn btn-secondary btn-sm" data-option-add="${esc(panel.id)}" data-tooltip="Add another ticket option to this panel.">Add Option</button>
      </div>
      <div>
        ${options.length ? options.map(option => optionRow(panel, option, options.length)).join('') : '<div class="inline-empty">No options configured.</div>'}
      </div>
      ${editorOpen ? optionEditor(panel, editing) : ''}`;
  }

  function formOption(panel) {
    const options = panel.options || [];
    return options.find(option => option.id === formOptionByPanel[panel.id]) || options[0] || null;
  }

  function formFields(option) {
    const form = option?.formId ? forms.find(item => item.id === option.formId) : null;
    return form?.fields || [];
  }

  function formSection(panel) {
    const option = formOption(panel);
    if (!option) return '';
    const options = panel.options || [];
    const fields = formFields(option);
    const full = fields.length >= MAX_QUESTIONS;
    return `
      <div data-form-section data-panel-id="${esc(panel.id)}" data-option-id="${esc(option.id)}">
        <div class="form-row" style="justify-content:space-between;align-items:center;margin-top:var(--sp-4);margin-bottom:var(--sp-2);gap:var(--sp-2);flex-wrap:wrap">
          <div class="section-title" style="font-size:var(--text-sm)">Form Questions (${fields.length}/${MAX_QUESTIONS})</div>
          ${options.length > 1 ? `<select class="input" data-form-option style="width:220px" aria-label="Ticket option for these questions" data-tooltip="Choose which ticket option these questions belong to.">
            ${options.map(item => `<option value="${esc(item.id)}" ${item.id === option.id ? 'selected' : ''}>${esc(item.label || item.name)}</option>`).join('')}
          </select>` : ''}
        </div>
        <div class="form-hint" style="margin-bottom:var(--sp-2)">Members answer these questions when opening a ${esc(option.label || option.name)} ticket.</div>
        ${fields.length ? fields.map((field, index) => `
          <div class="item" data-form-field="${esc(field.id)}">
            <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
              <span style="color:var(--text-2)">${index + 1}.</span>
              <input class="input" data-form-label value="${esc(field.label)}" maxlength="${MAX_QUESTION_LENGTH}" style="flex:1;min-width:200px" aria-label="Question ${index + 1}">
              <label style="display:flex;gap:var(--sp-1);align-items:center"><input type="checkbox" data-form-required ${field.required ? 'checked' : ''}> Required</label>
              <button class="btn btn-sm btn-ghost del-btn" data-form-remove data-tooltip="Remove this question.">Remove</button>
            </div>
          </div>`).join('') : '<div class="inline-empty">No questions. Tickets open immediately.</div>'}
        ${full ? `<div class="form-hint" style="margin-top:var(--sp-2)">A ticket form can have at most ${MAX_QUESTIONS} questions.</div>` : `
        <div class="form-row" style="gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-top:var(--sp-2)">
          <input class="input" data-form-new maxlength="${MAX_QUESTION_LENGTH}" placeholder="e.g. What do you need help with?" style="flex:1;min-width:200px" aria-label="New question">
          <label style="display:flex;gap:var(--sp-1);align-items:center"><input type="checkbox" data-form-new-required checked> Required</label>
          <button class="btn btn-secondary btn-sm" data-form-add>Add Question</button>
        </div>`}
      </div>`;
  }

  async function formAction(section, payload) {
    const result = await api('/api/data/guild-tickets-form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, panelId: section.dataset.panelId, optionId: section.dataset.optionId, ...payload }),
    });
    if (!result.ok) {
      toast(result.error || 'Failed to save form question.', 'error');
      return false;
    }
    showSaved();
    await refresh();
    return true;
  }

  function wireForms() {
    panelsEl.querySelectorAll('[data-form-section]').forEach(section => {
      const picker = section.querySelector('[data-form-option]');
      if (picker) {
        picker.onchange = () => {
          formOptionByPanel[section.dataset.panelId] = picker.value;
          render();
        };
      }

      const addBtn = section.querySelector('[data-form-add]');
      if (addBtn) {
        const input = section.querySelector('[data-form-new]');
        addBtn.onclick = async () => {
          const question = input.value.trim();
          if (!question) { toast('Enter a question.', 'error'); input.focus(); return; }
          addBtn.disabled = true;
          const ok = await formAction(section, {
            action: 'add',
            question,
            required: section.querySelector('[data-form-new-required]').checked,
          });
          if (!ok) addBtn.disabled = false;
        };
        input.onkeydown = event => { if (event.key === 'Enter') addBtn.click(); };
      }

      section.querySelectorAll('[data-form-field]').forEach(row => {
        const fieldId = row.dataset.formField;
        const label = row.querySelector('[data-form-label]');
        const required = row.querySelector('[data-form-required]');
        label.onchange = async () => {
          const question = label.value.trim();
          if (!question) {
            toast('Enter a question.', 'error');
            label.value = label.defaultValue;
            return;
          }
          if (!(await formAction(section, { action: 'update', fieldId, question }))) label.value = label.defaultValue;
        };
        required.onchange = async () => {
          if (!(await formAction(section, { action: 'update', fieldId, required: required.checked }))) required.checked = !required.checked;
        };
        row.querySelector('[data-form-remove]').onclick = async () => {
          if (!(await confirmAsync('Remove Question', `Remove <strong>${esc(label.defaultValue)}</strong> from this ticket form?`))) return;
          await formAction(section, { action: 'remove', fieldId });
        };
      });
    });
  }

  function panelCard(panel) {
    const editingPanel = editingPanelId === panel.id;
    return `
      <div class="feature-card" style="margin-bottom:var(--sp-4)">
        <div class="feature-header">
          <span class="feature-title">${esc(panel.name || 'Unnamed Panel')}</span>
          ${editingPanel ? '' : `<button class="btn btn-sm btn-ghost" data-panel-edit="${esc(panel.id)}" data-tooltip="Edit this panel's name, channel, category, or open limit.">Edit Panel</button>`}
        </div>
        <div class="feature-body">
          ${editingPanel ? panelEditor(panel) : panelSummary(panel)}
          ${optionsSection(panel)}
          ${formSection(panel)}
        </div>
      </div>`;
  }

  function render() {
    if (!panelsEl) return;
    if (!panels.length) {
      panelsEl.innerHTML = `<div class="card"><div class="empty-state compact">
        <div class="empty-title">No ticket panels yet</div>
        <div class="empty-desc">Click Set Up Tickets to create the category, support role, panel channel, and panel message automatically.</div>
      </div></div>`;
      return;
    }

    panelsEl.innerHTML = panels.map(panelCard).join('');
    wireForms();

    panelsEl.querySelectorAll('[data-panel-edit]').forEach(button => {
      button.onclick = () => {
        editingPanelId = button.dataset.panelEdit;
        editingOption = null;
        render();
      };
    });

    panelsEl.querySelectorAll('[data-panel-cancel]').forEach(button => {
      button.onclick = () => {
        editingPanelId = null;
        render();
      };
    });

    panelsEl.querySelectorAll('[data-panel-save]').forEach(button => {
      button.onclick = async () => {
        const card = button.closest('.feature-card');
        const panelId = button.dataset.panelSave;
        const name = card.querySelector('[data-panel-name]').value.trim();
        const channelId = card.querySelector('[data-panel-channel]').value;
        const categoryId = card.querySelector('[data-panel-category]').value || null;
        const maxOpen = Number.parseInt(card.querySelector('[data-panel-max]').value, 10);

        if (!name) { toast('Enter a panel name.', 'error'); return; }
        if (!channelId) { toast('Select a panel channel.', 'error'); return; }
        if (!Number.isFinite(maxOpen) || maxOpen < 0 || maxOpen > MAX_OPEN) {
          toast(`Max open must be between 0 and ${MAX_OPEN}.`, 'error');
          return;
        }

        button.disabled = true;
        const result = await api('/api/data/guild-tickets-panel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, panelId, name, channelId, categoryId, maxOpen }),
        });
        button.disabled = false;

        if (!result.ok) {
          toast(result.error || 'Failed to save ticket panel.', 'error');
          return;
        }
        editingPanelId = null;
        if (result.warning) {
          toast(result.warning, 'error');
        } else if (result.oldPanelRemoved === false) {
          toast('Saved, but the old panel message could not be removed. Delete it manually.', 'error');
        } else {
          showSaved();
        }
        await refresh();
      };
    });

    panelsEl.querySelectorAll('[data-option-add]').forEach(button => {
      button.onclick = () => {
        editingPanelId = null;
        editingOption = { panelId: button.dataset.optionAdd, optionId: null };
        render();
        const input = panelsEl.querySelector('[data-option-editor] [data-option-label]');
        if (input) input.focus();
      };
    });

    panelsEl.querySelectorAll('[data-option-edit]').forEach(button => {
      button.onclick = () => {
        editingPanelId = null;
        editingOption = { panelId: button.dataset.panelId, optionId: button.dataset.optionId };
        render();
        const input = panelsEl.querySelector('[data-option-editor] [data-option-label]');
        if (input) {
          input.focus();
          input.select();
        }
      };
    });

    panelsEl.querySelectorAll('[data-option-remove]').forEach(button => {
      button.onclick = async () => {
        const option = (panels.find(panel => panel.id === button.dataset.panelId)?.options || [])
          .find(item => item.id === button.dataset.optionId);
        if (!option) return;
        if (!(await confirmAsync('Remove Option', `Remove the <strong>${esc(option.label)}</strong> option? The Discord panel will update immediately.`))) return;

        button.disabled = true;
        const result = await api('/api/data/guild-tickets-option', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guildId,
            panelId: button.dataset.panelId,
            action: 'remove',
            optionId: button.dataset.optionId,
          }),
        });
        button.disabled = false;

        if (!result.ok) {
          toast(result.error || 'Failed to remove ticket option.', 'error');
          return;
        }
        editingOption = null;
        if (result.warning) toast(result.warning, 'error');
        else showSaved();
        await refresh();
      };
    });

    panelsEl.querySelectorAll('[data-option-cancel]').forEach(button => {
      button.onclick = () => {
        editingOption = null;
        render();
      };
    });

    panelsEl.querySelectorAll('[data-option-emoji-pick]').forEach(button => {
      button.onclick = async () => {
        const editor = button.closest('[data-option-editor]');
        const input = editor.querySelector('[data-option-emoji]');
        const picked = await emojiPickerAsync(
          'Ticket Option Emoji',
          'Choose the emoji shown on this ticket option.',
          EMOJI_CHOICES,
          emojis,
        );
        if (picked) input.value = picked;
      };
    });

    panelsEl.querySelectorAll('[data-option-save]').forEach(button => {
      button.onclick = async () => {
        const editor = button.closest('[data-option-editor]');
        const panelId = editor.dataset.panelId;
        const optionId = editor.dataset.optionId || null;
        const label = editor.querySelector('[data-option-label]').value.trim();
        const emoji = editor.querySelector('[data-option-emoji]').value.trim();
        const styleSelect = editor.querySelector('[data-option-style]');
        const style = styleSelect ? Number.parseInt(styleSelect.value, 10) : undefined;
        const supportRoles = [...editor.querySelectorAll('[data-option-role]:checked')].map(input => input.value);

        if (!label) { toast('Enter an option label.', 'error'); return; }

        button.disabled = true;
        const result = await api('/api/data/guild-tickets-option', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guildId,
            panelId,
            action: optionId ? 'update' : 'add',
            ...(optionId ? { optionId } : {}),
            label,
            emoji,
            style,
            supportRoles,
          }),
        });
        button.disabled = false;

        if (!result.ok) {
          toast(result.error || 'Failed to save ticket option.', 'error');
          return;
        }
        editingOption = null;
        if (result.warning) toast(result.warning, 'error');
        else showSaved();
        await refresh();
      };
    });
  }

  async function load() {
    const [cfgRes, targetsRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) {
      panelsEl.innerHTML = '<div class="msg msg-error" style="margin-top:var(--sp-3)">Failed to load ticket config.</div>';
      return false;
    }

    const cfg = cfgRes.config || {};
    panels = cfg.ticketPanels || [];
    forms = cfg.ticketForms || [];
    const targets = targetsRes.ok ? targetsRes : {};
    channels = (targets.channels || []).filter(channel => channel.type === 'text' || channel.type === 0);
    categories = (targets.channels || []).filter(channel => channel.type === 'category' || channel.type === 4);
    roles = targets.roles || [];
    emojis = targets.emojis || [];

    if (editingPanelId && !panels.some(panel => panel.id === editingPanelId)) editingPanelId = null;
    if (editingOption && !panels.some(panel => panel.id === editingOption.panelId)) editingOption = null;
    return true;
  }

  async function refresh() {
    if (!(await load())) return;
    render();
  }

  if (setupBtn) {
    setupBtn.onclick = async () => {
      setupBtn.disabled = true;
      setupBtn.textContent = 'Setting up...';
      try {
        const result = await api('/api/data/guild-tickets-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId }),
        });
        if (!result.ok) {
          toast(result.error || 'Ticket setup failed.', 'error');
          return;
        }
        editingPanelId = null;
        editingOption = null;
        toast('Ticket panel is ready.');
        await refresh();
      } catch (err) {
        toast('Ticket setup failed.', 'error');
      } finally {
        setupBtn.disabled = false;
        setupBtn.textContent = 'Set Up Tickets';
      }
    };
  }

  await refresh();
  mountPanels(ctx, document.getElementById('ticket-manage'), 'tickets');
}
