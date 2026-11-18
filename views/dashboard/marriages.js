export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved } = ctx;
  const host = document.getElementById('marriages-content');
  if (!host) return;

  const res = await api(`/api/data/guild-marriages?guildId=${guildId}`);
  if (!res.ok) {
    showMsg('Failed to load marriage settings.', 'error');
    return;
  }

  const maxLimit = Number.isInteger(res.maxLimit) && res.maxLimit > 0 ? res.maxLimit : 100;
  const normalizeScope = value => value === 'server' ? 'server' : 'global';
  const normalizeLimit = value => {
    const limit = Number(value);
    return Number.isInteger(limit) && limit >= 1 && limit <= maxLimit ? limit : 1;
  };
  const plural = count => count === 1 ? 'spouse' : 'spouses';

  let saved = {
    scope: normalizeScope(res.settings?.scope),
    limit: normalizeLimit(res.settings?.limit),
  };

  function scopeName(scope) {
    return scope === 'server' ? 'Server-only' : 'Global';
  }

  function scopeHint(scope) {
    return scope === 'server'
      ? 'Only marriages created in this server are visible. Global marriages are preserved but hidden.'
      : 'Global marriages are visible in every server. Server-only marriages are preserved but hidden.';
  }

  function limitHint(scope, limit) {
    return scope === 'server'
      ? `New proposals are blocked when either person already has ${limit} ${plural(limit)} in this server. Existing over-limit marriages are kept.`
      : `This limit is saved and will apply if the server switches to server-only scope. Global marriages are unlimited.`;
  }

  function render() {
    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">Marriage Scope</div>
          <span class="badge ${saved.scope === 'server' ? 'badge-yellow' : 'badge-green'}">${esc(scopeName(saved.scope))}</span>
        </div>
        <div class="card-body">
          <div class="form-group">
            <label class="form-label" for="marriages-scope">Scope</label>
            <select class="input" id="marriages-scope" style="max-width:420px" data-tooltip="Choose whether marriages are shared globally or isolated to this server.">
              <option value="global" ${saved.scope === 'global' ? 'selected' : ''}>Global &mdash; shared across servers</option>
              <option value="server" ${saved.scope === 'server' ? 'selected' : ''}>Server-only &mdash; isolated to this server</option>
            </select>
            <div class="form-hint" id="marriages-scope-hint">${esc(scopeHint(saved.scope))}</div>
          </div>

          <div class="form-group">
            <label class="form-label" for="marriages-limit">Server-only limit</label>
            <div class="form-row" style="max-width:420px">
              <div class="form-group" style="flex:0 1 140px">
                <input type="number" class="input" id="marriages-limit" value="${saved.limit}" min="1" max="${maxLimit}" step="1" data-tooltip="Maximum number of spouses per user in server-only mode.">
              </div>
              <button class="btn btn-primary" id="marriages-save" data-tooltip="Save marriage settings.">Save</button>
            </div>
            <div class="form-hint" id="marriages-limit-hint">${esc(limitHint(saved.scope, saved.limit))}</div>
          </div>

          <div class="form-hint">The server-only limit must be a whole number from 1 to ${maxLimit}.</div>
        </div>
      </div>`;

    const scopeSelect = host.querySelector('#marriages-scope');
    const limitInput = host.querySelector('#marriages-limit');
    const saveButton = host.querySelector('#marriages-save');
    const scopeHintEl = host.querySelector('#marriages-scope-hint');
    const limitHintEl = host.querySelector('#marriages-limit-hint');

    function syncHints() {
      const scope = normalizeScope(scopeSelect.value);
      const limit = normalizeLimit(limitInput.value);
      scopeHintEl.textContent = scopeHint(scope);
      limitHintEl.textContent = limitHint(scope, limit);
    }

    scopeSelect.addEventListener('change', syncHints);
    limitInput.addEventListener('input', syncHints);
    limitInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') saveButton.click();
    });

    saveButton.addEventListener('click', async () => {
      const scope = normalizeScope(scopeSelect.value);
      const rawLimit = limitInput.value.trim();
      if (!/^\d+$/.test(rawLimit)) {
        toast(`Enter a whole number from 1 to ${maxLimit}.`, 'error');
        limitInput.focus();
        return;
      }
      const limit = Number(rawLimit);
      if (limit < 1 || limit > maxLimit) {
        toast(`Enter a whole number from 1 to ${maxLimit}.`, 'error');
        limitInput.focus();
        return;
      }
      if (scope === saved.scope && limit === saved.limit) {
        toast('No changes to save.');
        return;
      }

      saveButton.disabled = true;
      scopeSelect.disabled = true;
      limitInput.disabled = true;
      try {
        const update = await api('/api/data/guild-marriages-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, scope, limit }),
        });
        if (!update.ok) {
          toast(update.error || 'Failed to save marriage settings.', 'error');
          return;
        }
        saved = {
          scope: normalizeScope(update.settings?.scope),
          limit: normalizeLimit(update.settings?.limit),
        };
        render();
        showSaved();
      } finally {
        saveButton.disabled = false;
        scopeSelect.disabled = false;
        limitInput.disabled = false;
      }
    });
  }

  render();
}
