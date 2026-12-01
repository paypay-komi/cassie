// AI-assisted: Alt Detection dashboard. Cross-server relationship evidence,
// confidence rules, exemptions, review queue, and account lookup.
export async function init(ctx) {
  const { guildId, api, esc, toast, confirmAsync, inputAsync } = ctx;

  let cfg = {};
  let detections = [];
  let bans = [];
  let stats = {};
  let lookupResult = null;
  let lookupUserId = null;
  let detectionOffset = 0;
  let detectionTotal = 0;
  let detectionLimit = 25;
  let hasMoreDetections = false;

  async function act(payload) {
    try {
      const r = await api('/api/data/guild-altdetect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, ...payload }),
      });
      if (!r.ok) {
        toast(r.error || 'Failed.', 'error');
        return null;
      }
      return r;
    } catch (err) {
      toast(err.message || 'Request failed.', 'error');
      return null;
    }
  }

  async function load({ append = false } = {}) {
    const offset = append ? detectionOffset : 0;
    const r = await act({
      action: 'load',
      detectionOffset: offset,
      detectionLimit,
    });
    if (!r) return false;
    cfg = r.config || {};
    const page = r.detections || [];
    detections = append ? detections.concat(page) : page;
    detectionOffset = offset + page.length;
    detectionTotal = r.detectionTotal || 0;
    hasMoreDetections = Boolean(r.hasMore);
    bans = r.bans || [];
    stats = r.stats || {};
    return true;
  }

  async function reload() {
    if (await load()) render();
  }

  async function loadMore() {
    if (!hasMoreDetections) return;
    if (await load({ append: true })) renderDetections();
  }

  const field = (label, inner, hint = '') => `
    <div style="display:block;margin-bottom:var(--sp-3)">
      <span style="display:block;font-weight:600;margin-bottom:4px">${label}</span>
      ${inner}
      ${hint ? `<span style="display:block;color:var(--text-muted);font-size:12px;margin-top:4px">${hint}</span>` : ''}
    </div>`;

  const check = (name, label, checked, desc = '') => `
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">${label}</div>
        ${desc ? `<div class="toggle-desc">${desc}</div>` : ''}
      </div>
      <div class="toggle ${checked ? 'on' : ''}" data-toggle="${name}" data-tooltip="${esc(label)}"></div>
    </div>`;

  const num = (name, value, min, max, fallback) => `
    <input class="input" type="number" data-field="${name}" min="${min}" max="${max}" value="${value ?? fallback}">`;

  const select = (name, options, selected) => `
    <select class="input" data-field="${name}">
      ${options.map(([v, l]) => `<option value="${v}" ${String(selected) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}
    </select>`;

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : [])
    .filter(c => c.type === 0 || c.type === 5)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const channelOptions = selected => {
    const list = ['<option value="">None</option>'];
    let found = !selected;
    channels.forEach(c => {
      if (c.id === selected) found = true;
      list.push(`<option value="${esc(c.id)}" ${selected === c.id ? 'selected' : ''}>#${esc(c.name)}</option>`);
    });
    if (!found) list.push(`<option value="${esc(selected)}" selected>Unknown channel (${esc(selected)})</option>`);
    return list.join('');
  };

  const label = n => (n >= 80 ? 'high' : n >= 50 ? 'medium' : 'low');
  const fmt = value => {
    if (!value) return '-';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString();
  };

  function collectConfig() {
    const payload = { action: 'save' };
    document.querySelectorAll('[data-field]').forEach(el => {
      const key = el.dataset.field;
      if (el.type === 'number') payload[key] = el.value === '' ? null : Number(el.value);
      else payload[key] = el.value;
    });
    document.querySelectorAll('.toggle[data-toggle]').forEach(el => {
      payload[el.dataset.toggle] = el.classList.contains('on');
    });
    return payload;
  }

  async function saveConfig() {
    const r = await act(collectConfig());
    if (!r) {
      await reload();
      return;
    }
    cfg = r.config || cfg;
    toast('Alt detection settings saved.');
    render();
  }

  function renderOverview() {
    const host = document.getElementById('ad-overview');
    if (!host) return;
    host.innerHTML = `
      <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <div class="card" style="flex:1;min-width:140px"><div class="card-body">
          <div class="section-desc">Pending review</div>
          <div style="font-size:28px;font-weight:700">${stats.pending || 0}</div>
        </div></div>
        <div class="card" style="flex:1;min-width:140px"><div class="card-body">
          <div class="section-desc">Active bans tracked</div>
          <div style="font-size:28px;font-weight:700">${stats.activeBans || 0}</div>
        </div></div>
        <div class="card" style="flex:1;min-width:140px"><div class="card-body">
          <div class="section-desc">Detections</div>
          <div style="font-size:28px;font-weight:700">${stats.detections ?? detectionTotal}</div>
        </div></div>
      </div>
      ${check('enabled', 'Enable alt detection', cfg.enabled, 'Master switch for detection, scans, and evidence recording.')}
      ${check('globalIpMatchingEnabled', 'Use global IP hash for matching', cfg.globalIpMatchingEnabled, 'Opt-in. The global hash is always collected at verification, but only matched across servers when this is on.')}
      ${check('autoEnforceEnabled', 'Enable automatic enforcement', cfg.autoEnforceEnabled, 'Off by default. Rules still decide whether an action is review-gated.')}
      ${check('requireReview', 'Require review by default', cfg.requireReview, 'Rules can override this.')}
      ${check('banChecksEnabled', 'Scan when a member is banned', cfg.banChecksEnabled, 'Runs a relationship scan from the banned account.')}
      ${check('checkExistingMembersOnBan', 'Check existing members on ban', cfg.checkExistingMembersOnBan, 'When off, ban scans skip current members and new joins are checked against active bans instead.')}
      ${check('notifyEnabled', 'Send moderator notifications', cfg.notifyEnabled)}
      ${check('logDetections', 'Write detections to the log channel', cfg.logDetections)}
      <div style="margin-top:var(--sp-4)"><button class="btn btn-primary" id="ad-save-overview">Save overview</button></div>`;
    document.getElementById('ad-save-overview').onclick = saveConfig;
  }

  function renderSignals() {
    const host = document.getElementById('ad-signals');
    if (!host) return;
    host.innerHTML = `
      ${check('guildIpEnabled', 'Use same-server IP evidence', cfg.guildIpEnabled, 'Guild-scoped verification hash.')}
      ${check('globalIpEnabled', 'Use global IP evidence', cfg.globalIpEnabled, 'Requires global matching in Overview.')}
      ${check('subnetEnabled', 'Use subnet evidence', cfg.subnetEnabled)}
      ${check('sharedServerEnabled', 'Use shared-server evidence', cfg.sharedServerEnabled)}
      ${check('joinTimingEnabled', 'Use join-timing evidence', cfg.joinTimingEnabled)}
      ${check('banPatternEnabled', 'Use ban-pattern evidence', cfg.banPatternEnabled)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);margin-top:var(--sp-3)">
        ${field('Guild IP weight', num('guildIpWeight', cfg.guildIpWeight, 0, 100, 90), 'Same-server verification IP.')}
        ${field('Global IP weight', num('globalIpWeight', cfg.globalIpWeight, 0, 100, 70), 'Cross-server hash match.')}
        ${field('Subnet weight', num('subnetWeight', cfg.subnetWeight, 0, 100, 60))}
        ${field('Shared server weight', num('sharedServerWeight', cfg.sharedServerWeight, 0, 100, 25))}
        ${field('Join timing weight', num('joinTimingWeight', cfg.joinTimingWeight, 0, 100, 20))}
        ${field('Ban pattern weight', num('banPatternWeight', cfg.banPatternWeight, 0, 100, 40))}
        ${field('Minimum confidence', num('minConfidence', cfg.minConfidence, 0, 100, 50), 'Direct detections below this are not created.')}
        ${field('Indirect minimum confidence', num('indirectMinConfidence', cfg.indirectMinConfidence, 0, 100, 50), 'Multi-hop detections use this threshold.')}
        ${field('Ban trigger depth', num('banTriggerDepth', cfg.banTriggerDepth, -1, 25, -1), '-1 = use the max path setting.')}
        ${field('Max path hops', num('maxPathHops', cfg.maxPathHops, -1, 25, 4), '-1 = unlimited (bounded by account cap).')}
        ${field('Max relationships per node', num('maxRelationshipsPerNode', cfg.maxRelationshipsPerNode, 1, 5000, 500), 'Safety cap per graph node.')}
        ${field('Shared servers minimum', num('sharedServersMin', cfg.sharedServersMin, 1, 100, 2), 'Other servers both accounts must share.')}
        ${field('Retro scan depth', num('retroDepth', cfg.retroDepth, -1, 25, 2), '-1 = unlimited.')}
        ${field('Retro batch size', num('retroBatchSize', cfg.retroBatchSize, 1, 500, 50), 'Active bans per queued retro page.')}
        ${field('Max accounts per check', num('maxAccountsPerCheck', cfg.maxAccountsPerCheck, 1, 1000, 100))}
        ${field('Max accounts per investigation', num('maxAccountsPerInvestigation', cfg.maxAccountsPerInvestigation, 1, 1000, 25))}
        ${field('Detection retention (days)', num('detectionRetentionDays', cfg.detectionRetentionDays, 1, 3650, 365))}
        ${field('Global hash retention (days)', num('globalHashRetentionDays', cfg.globalHashRetentionDays, 1, 3650, 365))}
        ${field('Cooldown (minutes)', num('cooldownMinutes', cfg.cooldownMinutes, 0, 10080, 60), 'Suppress repeat notifications/enforcement for a detection.')}
        ${field('Notify channel', `<select class="input" data-field="notifyChannelId">${channelOptions(cfg.notifyChannelId)}</select>`, 'Where review buttons are posted. Falls back to the log channel, then the legacy mod-log channel.')}
        ${field('Log channel', `<select class="input" data-field="logChannelId">${channelOptions(cfg.logChannelId)}</select>`, 'Optional buttonless copy for audit logging.')}
      </div>
      ${check('useGlobalIpForConfidence', 'Use global IP evidence in confidence', cfg.useGlobalIpForConfidence, 'When off, the hash is collected but not used for scoring.')}
      ${check('allowIndirectDetection', 'Allow indirect (multi-hop) detection', cfg.allowIndirectDetection)}
      ${check('allowIndirectNotification', 'Allow indirect notifications', cfg.allowIndirectNotification)}
      ${check('allowIndirectEnforcement', 'Allow indirect enforcement', cfg.allowIndirectEnforcement, 'Off by default. Multi-hop rules also need their own indirect toggle.')}
      ${check('allowGlobalIpAlone', 'Allow global IP alone to trigger enforcement', cfg.allowGlobalIpAlone, 'High risk. Leave off unless you understand the false-positive rate.')}
      ${check('allowWeakAlone', 'Allow weak-only evidence to trigger enforcement', cfg.allowWeakAlone, 'Off by default. Individual rules can also opt in.')}
      ${check('retrospectiveEnabled', 'Enable retrospective scans', cfg.retrospectiveEnabled)}
      <div style="margin-top:var(--sp-4);display:flex;gap:var(--sp-2);flex-wrap:wrap">
        <button class="btn btn-primary" id="ad-save-signals">Save signals</button>
        <button class="btn btn-secondary" id="ad-retro-scan">Run retrospective scan</button>
      </div>`;
    document.getElementById('ad-save-signals').onclick = saveConfig;
    const retro = document.getElementById('ad-retro-scan');
    if (retro) retro.onclick = async () => {
      const r = await act({ action: 'retro-scan' });
      if (r) toast(r.queued ? 'Retrospective scan queued.' : 'A scan is already queued for this hour.');
    };
  }

  function renderRules() {
    const host = document.getElementById('ad-rules');
    if (!host) return;
    const actions = [['none', 'None'], ['log', 'Log only'], ['notify', 'Notify'], ['warn', 'Warn'], ['timeout', 'Timeout'], ['kick', 'Kick'], ['ban', 'Ban']];
    const rows = (cfg.rules || []).map(rule => `
      <div class="card" style="margin-bottom:var(--sp-3)" data-rule-id="${esc(rule.id)}">
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--sp-3)">
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Min confidence</span>
              <input class="input" type="number" data-rule-field="minConfidence" min="0" max="100" value="${rule.minConfidence}"></div>
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Max confidence</span>
              <input class="input" type="number" data-rule-field="maxConfidence" min="0" max="100" value="${rule.maxConfidence}"></div>
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Action</span>
              <select class="input" data-rule-field="ruleAction">
                ${actions.map(([v, l]) => `<option value="${v}" ${rule.action === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select></div>
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Timeout minutes</span>
              <input class="input" type="number" data-rule-field="durationMinutes" min="1" max="40320" value="${rule.durationMinutes ?? ''}"></div>
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Delete after days</span>
              <input class="input" type="number" data-rule-field="deleteAfterDays" min="1" max="3650" value="${rule.deleteAfterDays ?? ''}"></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);margin-top:var(--sp-3)">
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Reason</span>
              <textarea class="input" rows="2" data-rule-field="reason" maxlength="500" placeholder="Leave blank for the default reason">${esc(rule.reason || '')}</textarea>
              <span style="display:block;color:var(--text-muted);font-size:12px;margin-top:4px">Used as the moderation reason. Placeholders: {confidence}, {bannedUserId}, {guild}.</span></div>
            <div><span style="display:block;font-weight:600;margin-bottom:4px">Message</span>
              <textarea class="input" rows="2" data-rule-field="message" maxlength="1000" placeholder="Leave blank for the default message">${esc(rule.message || '')}</textarea>
              <span style="display:block;color:var(--text-muted);font-size:12px;margin-top:4px">Moderator-facing note stored with the rule. Placeholders: {confidence}, {guild}.</span></div>
          </div>
          <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;margin-top:var(--sp-3)">
            ${[['requireReview', 'Review required'], ['allowIndirect', 'Allow indirect'], ['allowWeakAlone', 'Allow weak-only'], ['notify', 'Notify'], ['log', 'Log'], ['enabled', 'Enabled']].map(([key, l]) => `
              <div class="toggle-row" style="min-width:150px">
                <div class="toggle-info"><div class="toggle-label">${l}</div></div>
                <div class="toggle ${rule[key] ? 'on' : ''}" data-rule-toggle="${key}"></div>
              </div>`).join('')}
          </div>
          <div style="margin-top:var(--sp-3);display:flex;gap:var(--sp-2)">
            <button class="btn btn-primary btn-sm" data-rule-save>Save rule</button>
            <button class="btn btn-danger btn-sm" data-rule-remove>Remove</button>
          </div>
        </div>
      </div>`).join('');
    host.innerHTML = (rows || '<div class="section-desc">No rules yet.</div>') + '<div style="margin-top:var(--sp-3)"><button class="btn btn-secondary" id="ad-add-rule">Add confidence rule</button></div>';
    host.querySelectorAll('.toggle[data-rule-toggle]').forEach(t => {
      t.onclick = () => t.classList.toggle('on');
    });
    host.querySelectorAll('[data-rule-save]').forEach(btn => {
      btn.onclick = async () => {
        const row = btn.closest('[data-rule-id]');
        const payload = { action: 'rule-save', ruleId: row.dataset.ruleId };
        row.querySelectorAll('[data-rule-field]').forEach(el => {
          payload[el.dataset.ruleField] = el.type === 'number'
            ? (el.value === '' ? null : Number(el.value))
            : el.value;
        });
        row.querySelectorAll('.toggle[data-rule-toggle]').forEach(el => {
          payload[el.dataset.ruleToggle] = el.classList.contains('on');
        });
        const r = await act(payload);
        if (r) { toast('Rule saved.'); await reload(); }
        else { await reload(); }
      };
    });
    host.querySelectorAll('[data-rule-remove]').forEach(btn => {
      btn.onclick = async () => {
        const row = btn.closest('[data-rule-id]');
        const r = await act({ action: 'rule-remove', ruleId: row.dataset.ruleId });
        if (r) { toast('Rule removed.'); await reload(); }
        else { await reload(); }
      };
    });
    const addRule = document.getElementById('ad-add-rule');
    if (addRule) addRule.onclick = async () => {
      if (typeof inputAsync !== 'function') return;
      const minRaw = await inputAsync('Add confidence rule', 'Minimum confidence (0-100)', '85', '');
      if (minRaw === null || minRaw === undefined || minRaw === '') return;
      const maxRaw = await inputAsync('Add confidence rule', 'Maximum confidence (0-100)', '100', '100');
      if (maxRaw === null || maxRaw === undefined) return;
      const min = Math.max(0, Math.min(100, Number(minRaw)));
      const max = Math.max(min, Math.min(100, Number(maxRaw)));
      if (!Number.isFinite(min) || !Number.isFinite(max)) { toast('Enter numbers from 0 to 100.', 'error'); return; }
      const r = await act({
        action: 'rule-save',
        minConfidence: min,
        maxConfidence: max,
        ruleAction: 'notify',
        notify: true,
        log: true,
        requireReview: true,
        allowIndirect: false,
        allowWeakAlone: false,
        enabled: true,
      });
      if (r) { toast('Rule added.'); await reload(); }
      else { await reload(); }
    };
  }

  function renderExemptions() {
    const host = document.getElementById('ad-exemptions');
    if (!host) return;
    const scopes = [['all', 'All scopes'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['confirmed', 'Confirmed']];
    const list = (cfg.exemptions || []).map(ex => `
      <div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0">
        <div class="toggle-info">
          <div class="toggle-label">${esc(ex.targetType)}: ${esc(ex.targetId)}</div>
          <div class="toggle-desc">Scope: ${esc(ex.scope || 'all')}${ex.note ? ` - ${esc(ex.note)}` : ''}</div>
        </div>
        <button class="btn btn-danger btn-sm" data-exempt-remove="${esc(ex.id)}">Remove</button>
      </div>`).join('');
    host.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--sp-3);margin-bottom:var(--sp-4)">
        <div><span style="display:block;font-weight:600;margin-bottom:4px">Target type</span>
          <select class="input" id="ad-exempt-type"><option value="user">User</option><option value="role">Role</option></select></div>
        <div><span style="display:block;font-weight:600;margin-bottom:4px">Target ID</span>
          <input class="input" type="text" id="ad-exempt-id" placeholder="User or role ID"></div>
        <div><span style="display:block;font-weight:600;margin-bottom:4px">Scope</span>
          <select class="input" id="ad-exempt-scope">${scopes.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
        <div><span style="display:block;font-weight:600;margin-bottom:4px">Note</span>
          <input class="input" type="text" id="ad-exempt-note" maxlength="300" placeholder="Optional"></div>
      </div>
      <button class="btn btn-secondary" id="ad-exempt-add">Add exemption</button>
      <div style="margin-top:var(--sp-4)">${list || '<div class="section-desc">No exemptions.</div>'}</div>`;
    document.getElementById('ad-exempt-add').onclick = async () => {
      const r = await act({
        action: 'exempt-add',
        targetType: document.getElementById('ad-exempt-type').value,
        targetId: document.getElementById('ad-exempt-id').value.trim(),
        scope: document.getElementById('ad-exempt-scope').value,
        note: document.getElementById('ad-exempt-note').value.trim(),
      });
      if (r) { toast('Exemption added.'); await reload(); }
      else { await reload(); }
    };
    host.querySelectorAll('[data-exempt-remove]').forEach(btn => {
      btn.onclick = async () => {
        const r = await act({ action: 'exempt-remove', exemptionId: btn.dataset.exemptRemove });
        if (r) { toast('Exemption removed.'); await reload(); }
        else { await reload(); }
      };
    });
  }

  function renderDetections() {
    const host = document.getElementById('ad-detections');
    if (!host) return;
    const rows = detections.map(d => `
      <div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0;align-items:flex-start">
        <div class="toggle-info">
          <div class="toggle-label">${esc(d.targetUserId)} <span class="badge">${d.confidence} ${label(d.confidence)}</span></div>
          <div class="toggle-desc">
            Banned: ${esc(d.bannedUserId)} | hops: ${d.hops ?? 0} | status: ${esc(d.status)} | ${fmt(d.createdAt)}
          </div>
          ${(d.types || []).length ? `<div class="toggle-desc">${esc((d.types || []).join(', '))}</div>` : ''}
        </div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;justify-content:flex-end">
          <button class="btn btn-secondary btn-sm" data-detect-review="${esc(d.id)}" data-review-status="reviewed" ${d.status === 'actioning' ? 'disabled' : ''}>Review</button>
          <button class="btn btn-danger btn-sm" data-detect-review="${esc(d.id)}" data-review-status="dismissed" ${d.status === 'actioning' ? 'disabled' : ''}>Dismiss</button>
          <button class="btn btn-sm btn-ghost" data-detect-exempt="${esc(d.id)}" ${d.status === 'actioning' ? 'disabled' : ''}>Exempt</button>
          <button class="btn btn-sm btn-danger" data-detect-enforce="${esc(d.id)}" ${d.status === 'actioning' || d.status === 'actioned' ? 'disabled' : ''}>Enforce</button>
        </div>
      </div>`).join('');
    const footer = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);flex-wrap:wrap;margin-top:var(--sp-3)">
        <div class="section-desc">Showing ${detections.length} of ${detectionTotal} detection${detectionTotal === 1 ? '' : 's'}.</div>
        ${hasMoreDetections ? '<button class="btn btn-secondary" id="ad-load-more">Load more</button>' : ''}
      </div>`;
    host.innerHTML = (rows || '<div class="section-desc">No detections yet.</div>') + footer;
    host.querySelectorAll('[data-detect-review]').forEach(btn => {
      btn.onclick = async () => {
        const r = await act({ action: 'detection-review', detectionId: btn.dataset.detectReview, status: btn.dataset.reviewStatus });
        if (r) { toast('Detection updated.'); await reload(); }
        else { await reload(); }
      };
    });
    host.querySelectorAll('[data-detect-exempt]').forEach(btn => {
      btn.onclick = async () => {
        const r = await act({ action: 'detection-exempt', detectionId: btn.dataset.detectExempt });
        if (r) { toast('User exempted.'); await reload(); }
        else { await reload(); }
      };
    });
    host.querySelectorAll('[data-detect-enforce]').forEach(btn => {
      btn.onclick = async () => {
        if (confirmAsync) {
          const ok = await confirmAsync('Enforce detection', 'Apply the matching punitive rule to this account? This is a manual moderator confirmation.', 'Enforce');
          if (!ok) return;
        }
        const r = await act({ action: 'detection-enforce', detectionId: btn.dataset.detectEnforce });
        if (r) { toast(`Applied ${r.applied}.`); await reload(); }
        else { await reload(); }
      };
    });
    const more = document.getElementById('ad-load-more');
    if (more) more.onclick = loadMore;
  }

  function renderLookup() {
    const host = document.getElementById('ad-lookup');
    if (!host) return;
    host.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <input class="input" type="text" id="ad-lookup-user" placeholder="User ID" style="flex:1;min-width:220px" value="${esc(lookupUserId || '')}">
        <button class="btn btn-primary" id="ad-lookup-btn">Look up</button>
        <button class="btn btn-danger" id="ad-purge-btn">Purge user data</button>
      </div>
      <div id="ad-lookup-result"></div>`;
    document.getElementById('ad-lookup-btn').onclick = async () => {
      const userId = document.getElementById('ad-lookup-user').value.trim();
      if (!userId) return;
      const r = await act({ action: 'lookup', userId });
      if (!r) return;
      lookupResult = r;
      lookupUserId = userId;
      renderLookupResult();
    };
    document.getElementById('ad-purge-btn').onclick = async () => {
      const userId = document.getElementById('ad-lookup-user').value.trim();
      if (!userId) return;
      const ok = confirmAsync
        ? await confirmAsync('Purge user data', `Delete stored global hashes, IP associations, IP-derived evidence, observations, and account metadata for ${userId}? Review history is kept.`)
        : window.confirm('Delete stored data for this user?');
      if (!ok) return;
      const r = await act({ action: 'purge-user', userId });
      if (r) {
        toast('User data purged.');
        lookupResult = null;
        lookupUserId = null;
        renderLookup();
        await reload();
      }
    };
    renderLookupResult();
  }

  function renderLookupResult() {
    const host = document.getElementById('ad-lookup-result');
    if (!host) return;
    if (!lookupResult) {
      host.innerHTML = '<div class="section-desc">No lookup yet.</div>';
      return;
    }
    const r = lookupResult;
    const account = r.account
      ? `<div class="toggle-desc">First seen: ${fmt(r.account.firstSeenAt)} | Last seen: ${fmt(r.account.lastSeenAt)} | Observations: ${r.account.observationCount ?? 0}</div>`
      : '<div class="section-desc">No account metadata.</div>';
    const rel = (r.relationships || []).map(x => {
      const other = String(x.userAId) === String(lookupUserId) ? x.userBId : x.userAId;
      return `<div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0">
        <div class="toggle-info">
          <div class="toggle-label">${esc(other)} <span class="badge">${x.confidence}</span></div>
          <div class="toggle-desc">${esc((x.types || []).join(', ') || 'no evidence types')} | ${fmt(x.lastSeenAt)}</div>
        </div>
      </div>`;
    }).join('');
    const banList = (r.bans || []).map(b => `<div class="toggle-desc">Banned ${fmt(b.bannedAt)}${b.reason ? ` - ${esc(b.reason)}` : ''}</div>`).join('');
    const detectList = (r.detections || []).map(d => `<div class="toggle-desc">${esc(d.status)} | ${d.confidence} ${label(d.confidence)} | ${fmt(d.createdAt)}</div>`).join('');
    const obsList = (r.observations || []).map(o => `<div class="toggle-desc">${esc(o.type)} | ${fmt(o.observedAt)}</div>`).join('');
    host.innerHTML = `
      <div class="card"><div class="card-body">
        ${account}
        <div style="margin-top:var(--sp-4)"><strong>Relationships</strong>${rel || '<div class="section-desc">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Bans in this server</strong>${banList || '<div class="section-desc">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Detections in this server</strong>${detectList || '<div class="section-desc">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Observations in this server</strong>${obsList || '<div class="section-desc">None.</div>'}</div>
      </div></div>`;
  }

  function render() {
    renderOverview();
    renderSignals();
    renderRules();
    renderExemptions();
    renderDetections();
    renderLookup();
    document.querySelectorAll('.toggle[data-toggle]').forEach(t => {
      t.onclick = () => t.classList.toggle('on');
    });
    const link = document.getElementById('ad-open-verification');
    if (link) link.onclick = e => { e.preventDefault(); ctx.switchTab('altguard'); };
  }

  if (!(await load())) {
    toast('Failed to load alt detection settings.', 'error');
    return;
  }
  render();
}
