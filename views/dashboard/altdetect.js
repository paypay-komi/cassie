// AI-assisted: Alt Detection dashboard. Cross-server relationship evidence,
// confidence rules, exemptions, review queue, and account lookup.
import {
  field,
  check,
  num,
  callout,
  pill,
  group,
  saveBar,
  bindSubtabs,
  bindToggles,
  applyVisibility,
  setToggle,
  showSubtab,
} from './altUi.js';

export async function init(ctx) {
  const { guildId, api, esc, toast, confirmAsync, inputAsync, showProfileModal } = ctx;

  bindSubtabs();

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
  let statusFilter = 'all';
  // Resolved Discord profiles for banned / non-member IDs (Counting-style bulk fetch).
  let userMap = {};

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

  async function resolveUsers(ids) {
    const needed = [...new Set((ids || []).map(String).filter(Boolean))].filter(
      (id) => !userMap[id],
    );
    for (let i = 0; i < needed.length; i += 50) {
      const chunk = needed.slice(i, i + 50);
      const res = await api('/api/data/guild-users-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, userIds: chunk }),
      });
      if (res?.ok && res.users) Object.assign(userMap, res.users);
    }
  }

  function collectVisibleUserIds() {
    const ids = [];
    for (const b of bans || []) {
      ids.push(b.userId);
      for (const l of b.linkedAccounts || []) ids.push(l.userId);
    }
    for (const d of detections || []) {
      ids.push(d.targetUserId, d.bannedUserId, ...(d.pathUserIds || []));
    }
    for (const ex of cfg.exemptions || []) {
      if (ex.targetType === 'user') ids.push(ex.targetId);
    }
    if (lookupUserId) ids.push(lookupUserId);
    if (lookupResult) {
      for (const x of lookupResult.relationships || []) {
        ids.push(x.userAId, x.userBId);
      }
      for (const d of lookupResult.detections || []) {
        ids.push(d.targetUserId, d.bannedUserId, ...(d.pathUserIds || []));
      }
    }
    return ids;
  }

  let loadSeq = 0;

  async function load({ append = false } = {}) {
    const offset = append ? detectionOffset : 0;
    const seq = ++loadSeq;
    const r = await act({
      action: 'load',
      detectionOffset: offset,
      detectionLimit,
      detectionStatus: statusFilter,
    });
    if (!r) return false;
    // Drop responses superseded by a newer load, e.g. a quick filter change.
    if (seq !== loadSeq) return false;
    cfg = r.config || {};
    const page = r.detections || [];
    detections = append ? detections.concat(page) : page;
    detectionOffset = offset + page.length;
    detectionTotal = r.detectionTotal || 0;
    hasMoreDetections = Boolean(r.hasMore);
    bans = r.bans || [];
    stats = r.stats || {};
    await resolveUsers(collectVisibleUserIds());
    return true;
  }

  async function reload() {
    if (await load()) render();
  }

  async function loadMore() {
    if (!hasMoreDetections) return;
    if (await load({ append: true })) renderDetections();
  }

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : [])
    .filter(c => c.type === 0 || c.type === 5)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];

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

  const memberName = id => {
    const key = String(id || '');
    const u = userMap[key];
    if (u) return u.member?.nickname || u.globalName || u.username || key;
    const m = members.find(x => x.id === key);
    return m ? (m.displayName || m.username) : key;
  };
  const roleName = id => {
    const r = roles.find(x => x.id === id);
    return r ? '@' + r.name : id;
  };

  // Same profile open as Counting leaderboard, plus a Discord app/web profile link.
  function userChip(userId) {
    const id = String(userId || '');
    if (!id) return '—';
    const name = esc(memberName(id));
    const discordHref = `https://discord.com/users/${encodeURIComponent(id)}`;
    return `<span class="ad-user-chip" style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;vertical-align:middle">
      <a href="#" class="user-link" data-user-id="${esc(id)}" title="Open profile">${name}</a>
      <a href="${discordHref}" target="_blank" rel="noopener noreferrer" class="muted" style="font-size:var(--text-xs);text-decoration:underline" title="Open in Discord">Discord</a>
    </span>`;
  }

  function userPath(ids) {
    return (ids || []).map((id) => userChip(id)).join(' <span class="muted">→</span> ');
  }

  function bindUserLinks(root) {
    if (!root) return;
    root.querySelectorAll('.user-link[data-user-id]').forEach((link) => {
      if (link.dataset.bound === '1') return;
      link.dataset.bound = '1';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        if (typeof showProfileModal === 'function') {
          showProfileModal(link.dataset.userId, guildId);
        }
      });
    });
  }

  const label = n => (n >= 80 ? 'high' : n >= 50 ? 'medium' : 'low');
  const fmt = value => {
    if (!value) return '-';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString();
  };
  const statusTone = status => status === 'pending' || status === 'notified' ? 'yellow'
    : status === 'actioned' ? 'red'
    : status === 'exempt' ? 'blue'
    : status === 'reviewed' ? 'green'
    : 'neutral';
  const statusLabel = status => String(status || 'unknown')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());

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
    const sync = r.banSync;
    if (sync && !sync.error && (sync.imported || sync.queued)) {
      toast(`Saved. Backfilled ${sync.imported || 0} Discord ban${sync.imported === 1 ? '' : 's'}, queued ${sync.queued || 0} scan${sync.queued === 1 ? '' : 's'}.`);
    } else if (sync?.error) {
      toast(`Saved, but ban backfill failed: ${sync.error}`, 'error');
    } else {
      toast('Alt detection settings saved.');
    }
    render();
  }

  function ruleFor(confidence) {
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
    return rules.find(rule => rule.enabled !== false && confidence >= rule.minConfidence && confidence <= rule.maxConfidence) || null;
  }

  function actionLabel(action) {
    return ({
      none: 'None',
      log: 'Log only',
      notify: 'Notify',
      warn: 'Warn',
      timeout: 'Timeout',
      kick: 'Kick',
      ban: 'Ban',
    })[action] || action || 'Notify';
  }

  function bandName(min, max) {
    const lo = Number(min) || 0;
    const hi = Number(max) || 0;
    const labelText = lo >= 90 ? 'Very high' : lo >= 70 ? 'High' : lo >= 50 ? 'Medium' : 'Low';
    return `${labelText} confidence (${lo}–${hi}%)`;
  }

  function renderStatus() {
    const host = document.getElementById('ad-status');
    if (!host) return;
    const ruleCount = (cfg.rules || []).length;
    const punitive = (cfg.rules || []).filter(r => r.enabled !== false && ['warn', 'timeout', 'kick', 'ban'].includes(r.action)).length;
    const pending = stats.pending || 0;
    let next;
    if (!cfg.enabled) {
      next = 'Turn on alt detection in Setup. Nothing is scanned or recorded until the master switch is on.';
    } else if (cfg.autoEnforceEnabled) {
      next = 'Automatic enforcement is on. Review the rules and start with very high confidence bands to reduce false positives.';
    } else if (!cfg.globalIpMatchingEnabled) {
      next = 'Detection is on, but global matching is off. This is the safest starting point; review signals and rules next.';
    } else {
      next = 'Detection and global matching are on. Rules can notify you, but automatic enforcement is still off.';
    }
    host.innerHTML = `
      <div class="ui-status-grid">
        <div class="ui-status-card">
          <div class="ui-status-label">Detection</div>
          <div class="ui-status-value">${cfg.enabled ? 'On' : 'Off'}</div>
          <div class="ui-status-note">${cfg.enabled ? 'Scans and evidence recording are allowed.' : 'Nothing is scanned or recorded.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">Global matching</div>
          <div class="ui-status-value">${cfg.globalIpMatchingEnabled ? 'On' : 'Off'}</div>
          <div class="ui-status-note">${cfg.globalIpMatchingEnabled ? 'Cross-server IP evidence is used.' : 'Same-server evidence only.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">Enforcement</div>
          <div class="ui-status-value">${cfg.autoEnforceEnabled ? 'Automatic' : 'Review only'}</div>
          <div class="ui-status-note">${cfg.autoEnforceEnabled ? `${punitive} punitive rule${punitive === 1 ? '' : 's'} configured.` : 'Moderators approve any action.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">Pending review</div>
          <div class="ui-status-value">${pending}</div>
          <div class="ui-status-note">${ruleCount} confidence rule${ruleCount === 1 ? '' : 's'} configured.</div>
        </div>
      </div>
      <div class="ui-callout ui-callout-${cfg.autoEnforceEnabled ? 'warn' : 'info'}">
        <div class="ui-callout-title">${cfg.autoEnforceEnabled ? 'Automatic actions are enabled' : 'Next step'}</div>
        <div class="ui-callout-body">${next}</div>
        <div class="ui-status-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-goto-group="altdetect" data-goto-subtab="setup">Setup</button>
          <button type="button" class="btn btn-ghost btn-sm" data-goto-group="altdetect" data-goto-subtab="rules">Rules</button>
          <button type="button" class="btn btn-ghost btn-sm" data-goto-group="altdetect" data-goto-subtab="review">Review queue</button>
        </div>
      </div>`;
  }

  function renderOverview() {
    const host = document.getElementById('ad-overview');
    if (!host) return;
    host.innerHTML = `
      ${group('Main behavior', 'These switches decide whether detection runs and whether actions need a moderator.', `
        ${check('enabled', 'Enable alt detection', cfg.enabled, 'Master switch for detection, scans, and evidence recording.')}
        ${check('requireReview', 'Require review by default', cfg.requireReview, 'New confidence rules start with this review setting. Each existing rule keeps its own Require review switch, which decides whether that rule can act automatically.')}
        ${check('autoEnforceEnabled', 'Enable automatic enforcement', cfg.autoEnforceEnabled, 'Dangerous. Punitive rules with Require review off can act on their own; keep rule review on unless you have tested the rules.')}
        ${callout('Review-only is the recommended mode', 'Detections are recorded and moderators decide what happens. Turn on automatic enforcement only after reviewing false positives.', 'success', { showWhen: 'autoEnforceEnabled:false' })}
        ${callout('Members can be actioned automatically', 'If a punitive rule matches, the bot will act without waiting for a moderator. Review every rule before saving.', 'danger', { showWhen: 'autoEnforceEnabled:true' })}
      `)}
      ${group('Global IP matching', 'The global hash is always collected at verification. This switch decides whether it can be used across servers.', `
        ${check('globalIpMatchingEnabled', 'Use global IP hash for matching', cfg.globalIpMatchingEnabled, 'Opt-in. Leave off until verification is live and you understand the false-positive rate.')}
        <div data-show-when="globalIpMatchingEnabled">
          ${check('useGlobalIpForConfidence', 'Use global IP evidence in confidence scoring', cfg.useGlobalIpForConfidence, 'When off, the hash is collected but not used for scoring.')}
        </div>
        ${callout('Global matching is off', 'Only same-server verification hashes and other local signals are used. This is a good default for new servers.', 'info', { showWhen: 'globalIpMatchingEnabled:false' })}
      `)}
      ${group('Ban tracking', 'Bans are used as starting points to discover related accounts.', `
        ${check('banChecksEnabled', 'Scan when a member is banned', cfg.banChecksEnabled, 'Runs a relationship scan from the banned account. Turning this on (with Alt Detection enabled) imports Discord’s current ban list automatically.')}
        <div data-show-when="banChecksEnabled">
          ${check('checkExistingMembersOnBan', 'Check existing members on ban', cfg.checkExistingMembersOnBan, 'When off, ban scans skip current members and new joins are checked against active bans instead.')}
        </div>
        ${callout('Always recorded', 'Every Discord ban is stored while Cassie is online — even if scanning is off. Turning ban scanning on backfills Discord’s ban list and queues scans. Use Import if she was offline.', 'info')}
        <div class="ui-save-bar">
          <button type="button" class="btn btn-secondary btn-sm" id="ad-sync-bans">Import Discord bans</button>
        </div>
      `)}
      ${group('Notifications', 'Tell moderators where to look. Nothing is sent to members here.', `
        ${check('notifyEnabled', 'Send moderator notifications', cfg.notifyEnabled, 'Posts review alerts to the notify channel.')}
        ${check('logDetections', 'Write detections to the log channel', cfg.logDetections, 'Keeps a buttonless copy for audit history.')}
        <div class="ui-grid-2" style="margin-top:var(--sp-3)">
          ${field('Notify channel', `<select class="input" data-field="notifyChannelId">${channelOptions(cfg.notifyChannelId)}</select>`, 'Where review alerts are posted. Falls back to the log channel, then the legacy mod-log channel.')}
          ${field('Log channel', `<select class="input" data-field="logChannelId">${channelOptions(cfg.logChannelId)}</select>`, 'Optional buttonless copy for audit logging.')}
        </div>
      `)}
      ${group('Safe starting preset', 'Sets the switches to review-only. It does not change your rules.', `
        <button type="button" class="btn btn-secondary btn-sm" id="ad-safe-preset">Apply review-only preset</button>
        <div class="ui-field-hint" style="margin-top:6px">Detection on, automatic enforcement off, review required, global matching off. Review the Rules tab separately.</div>
      `)}
      ${saveBar('Save setup')}`;

    const preset = document.getElementById('ad-safe-preset');
    if (preset) preset.onclick = () => {
      setToggle('enabled', true);
      setToggle('autoEnforceEnabled', false);
      setToggle('requireReview', true);
      setToggle('globalIpMatchingEnabled', false);
      setToggle('allowIndirectEnforcement', false);
      setToggle('allowGlobalIpAlone', false);
      setToggle('allowWeakAlone', false);
      applyVisibility();
      toast('Safe preset applied. Review your rules, then save.');
    };
    const syncBans = document.getElementById('ad-sync-bans');
    if (syncBans) syncBans.onclick = async () => {
      const r = await act({ action: 'sync-discord-bans', queueScans: true });
      if (!r) return;
      toast(`Imported ${r.imported || 0} ban${r.imported === 1 ? '' : 's'} (${r.existing || 0} already tracked, ${r.queued || 0} scans queued).`);
      await reload();
      showSubtab('altdetect', 'review');
    };
  }

  const EVIDENCE_LABELS = {
    guild_ip: 'Same-server IP',
    global_ip: 'Cross-server IP',
    subnet: 'Subnet',
    device_fp: 'Device fingerprint',
    browser_fp: 'Browser hints',
    soft_fp: 'Locale / display',
    tls_fp: 'TLS fingerprint',
    asn_fp: 'ASN',
    behavior_fp: 'Verify behavior',
    household: 'Household package',
    invite_path: 'Invite path',
    shared_server: 'Shared servers',
    join_timing: 'Join timing',
    ban_pattern: 'Ban pattern',
    manual: 'Manual',
  };
  function evidenceLabel(type) {
    return EVIDENCE_LABELS[type] || type;
  }

  function signalRow(name, weightName, labelText, desc, weightHint) {
    return `<div class="ui-signal">
      <div>${check(name, labelText, cfg[name], desc)}</div>
      <label class="ui-signal-weight">
        <span class="ui-signal-weight-label">Weight</span>
        ${num(weightName, cfg[weightName], 0, 100, 50)}
        <span class="ui-field-hint">${weightHint}</span>
      </label>
    </div>`;
  }

  function renderSignals() {
    const host = document.getElementById('ad-signals');
    if (!host) return;
    host.innerHTML = `
      ${callout('Signals are clues, not proof', 'A single weak signal should not get someone banned. Weights stack into a confidence score, and rules decide what happens at each score.', 'info')}
      ${group('Evidence signals', 'Turn a signal off to ignore it completely. Set its weight to 0 to keep the evidence without letting it affect confidence.', `
        ${signalRow('guildIpEnabled', 'guildIpWeight', 'Same-server verification IP', 'Strongest local signal. Matches keyed hashes created during verification in this server.', 'Default 90.')}
        ${signalRow('globalIpEnabled', 'globalIpWeight', 'Cross-server verification IP', 'Only used when global matching is on in Setup. Same person verified in another server.', 'Default 70.')}
        ${signalRow('subnetEnabled', 'subnetWeight', 'Same subnet / network', 'Catches shared households and offices, but also creates false positives. Treat it as supporting evidence.', 'Default 60.')}
        ${signalRow('deviceFpEnabled', 'deviceFpWeight', 'Device fingerprint', 'Hashed canvas / WebGL / audio / hardware / WebGPU / WebRTC digests from the verify page. Strong when two accounts share a browser profile.', 'Default 75.')}
        ${signalRow('browserFpEnabled', 'browserFpWeight', 'Browser / Client Hints', 'Hashed browser family, platform, and Client Hints. Mid-strength corroboration.', 'Default 45.')}
        ${signalRow('softFpEnabled', 'softFpWeight', 'Locale / display buckets', 'Timezone, language, and coarse screen size. Weak alone; useful stacked with IP or device.', 'Default 25.')}
        ${signalRow('tlsFpEnabled', 'tlsFpWeight', 'TLS fingerprint (JA3/JA4)', 'Hashed TLS fingerprint from reverse-proxy headers (x-ja4, cf-ja4, …). Needs proxy support.', 'Default 55.')}
        ${signalRow('asnFpEnabled', 'asnFpWeight', 'Same ASN', 'Hashed autonomous-system id from local ASN lookup. Helps when VPN exits share a provider.', 'Default 35.')}
        ${signalRow('behaviorFpEnabled', 'behaviorFpWeight', 'Verify-page behavior', 'Hashed interaction timing on the verify page (not keylogging). Separates headless clients.', 'Default 30.')}
        ${signalRow('householdEnabled', 'householdWeight', 'Household package', 'IP/subnet + locale packaged together when device does not match. Caps shared-Wi‑Fi confidence.', 'Default 65.')}
        ${signalRow('invitePathEnabled', 'invitePathWeight', 'Shared invite path', 'Two accounts joined this server with the same tracked invite.', 'Default 30.')}
        ${field('Young-account boost', num('accountAgeBoost', cfg.accountAgeBoost, 0, 30, 8), 'Extra confidence when both matched accounts are newer than the age cap (days).')}
        ${field('Young-account age cap (days)', num('accountAgeDaysMax', cfg.accountAgeDaysMax, 1, 90, 7), 'Accounts older than this do not get the young-account boost.')}
        ${check('accountAgeEnabled', 'Enable young-account boost', cfg.accountAgeEnabled !== false, 'Only boosts existing evidence — never flags alone.')}
        ${signalRow('sharedServerEnabled', 'sharedServerWeight', 'Shared servers', 'Two accounts appear in the same other servers. Weak on its own.', 'Default 25.')}
        ${signalRow('joinTimingEnabled', 'joinTimingWeight', 'Join timing', 'An account joined shortly after a ban or another account. Weak on its own.', 'Default 20.')}
        ${signalRow('banPatternEnabled', 'banPatternWeight', 'Ban pattern', 'The account matches the pattern of previously banned accounts.', 'Default 40.')}
        ${callout('Global matching is off', 'Cross-server IP rows are recorded but not used for matching until you turn on global matching in Setup.', 'warn', { showWhen: 'globalIpMatchingEnabled:false' })}
      `)}
      ${group('Confidence thresholds', 'Detections below the minimum are ignored. Scores at or above the minimum are added to the review queue even when no rule covers them.', `
        <div class="ui-grid-2">
          ${field('Minimum confidence', num('minConfidence', cfg.minConfidence, 0, 100, 50), 'Direct detections below this are not created.')}
          ${field('Indirect minimum confidence', num('indirectMinConfidence', cfg.indirectMinConfidence, 0, 100, 50), 'Multi-hop detections use this separate threshold.')}
          ${field('Shared servers minimum', num('sharedServersMin', cfg.sharedServersMin, 1, 100, 2), 'Other servers both accounts must share before this signal counts.')}
          ${field('Cooldown (minutes)', num('cooldownMinutes', cfg.cooldownMinutes, 0, 10080, 60), 'Suppress repeat notifications and enforcement for the same detection.')}
        </div>
      `)}
      ${group('Indirect and weak evidence', 'These settings allow the graph to walk from one account to another and to act on weaker evidence.', `
        ${check('allowIndirectDetection', 'Allow indirect (multi-hop) detection', cfg.allowIndirectDetection, 'Can connect A → B → C using shared evidence.')}
        <div data-show-when="allowIndirectDetection">
          ${check('allowIndirectNotification', 'Allow indirect notifications', cfg.allowIndirectNotification, 'Notify moderators when the link is indirect.')}
          ${check('allowIndirectEnforcement', 'Allow indirect enforcement', cfg.allowIndirectEnforcement, 'Off by default. Multi-hop rules also need their own indirect toggle.')}
        </div>
        ${callout('High-risk options', 'These allow a single global IP or weak-only evidence to trigger enforcement. Leave off unless you have measured the false-positive rate.', 'danger')}
        ${check('allowGlobalIpAlone', 'Allow global IP alone to trigger enforcement', cfg.allowGlobalIpAlone, 'High risk. Leave off unless you understand the false-positive rate.')}
        ${check('allowWeakAlone', 'Allow weak-only evidence to trigger enforcement', cfg.allowWeakAlone, 'Off by default. Individual rules can also opt in.')}
      `)}
      ${group('Retrospective scans', 'Scan existing bans and members. Usually only needed after changing signal weights.', `
        ${check('retrospectiveEnabled', 'Enable retrospective scans', cfg.retrospectiveEnabled, 'Shows the Run scan button and allows queued backfills.')}
        <div class="ui-grid-2" data-show-when="retrospectiveEnabled">
          ${field('Retro scan depth', num('retroDepth', cfg.retroDepth, -1, 25, 2), '-1 = unlimited.')}
          ${field('Retro batch size', num('retroBatchSize', cfg.retroBatchSize, 1, 500, 50), 'Active bans per queued page.')}
        </div>
        <div class="ui-save-bar" data-show-when="retrospectiveEnabled">
          <button type="button" class="btn btn-secondary btn-sm" id="ad-retro-scan">Run retrospective scan</button>
          <span class="ui-save-note">Queues one scan per hour.</span>
        </div>
      `)}
      <details class="ui-group">
        <summary class="ui-group-title" style="cursor:pointer">Advanced graph limits</summary>
        <div class="ui-group-desc" style="margin-top:var(--sp-2)">These caps protect performance. The defaults work for most servers.</div>
        <div class="ui-grid-2" style="margin-top:var(--sp-3)">
          ${field('Ban trigger depth', num('banTriggerDepth', cfg.banTriggerDepth, -1, 25, -1), '-1 = use the max path setting.')}
          ${field('Max path hops', num('maxPathHops', cfg.maxPathHops, -1, 25, 4), '-1 = unlimited (bounded by account cap).')}
          ${field('Max relationships per node', num('maxRelationshipsPerNode', cfg.maxRelationshipsPerNode, 1, 5000, 500), 'Safety cap per graph node.')}
          ${field('Max accounts per check', num('maxAccountsPerCheck', cfg.maxAccountsPerCheck, 1, 1000, 100))}
          ${field('Max accounts per investigation', num('maxAccountsPerInvestigation', cfg.maxAccountsPerInvestigation, 1, 1000, 25))}
        </div>
      </details>
      ${saveBar('Save signals')}`;

    const retro = document.getElementById('ad-retro-scan');
    if (retro) retro.onclick = async () => {
      const saved = await act(collectConfig());
      if (!saved) { await reload(); return; }
      const r = await act({ action: 'retro-scan' });
      if (r) toast(r.queued ? 'Retrospective scan queued.' : 'A scan is already queued for this hour.');
      await reload();
    };
  }

  function renderRules() {
    const host = document.getElementById('ad-rules');
    if (!host) return;
    const actions = [['none', 'None'], ['log', 'Log only'], ['notify', 'Notify'], ['warn', 'Warn'], ['timeout', 'Timeout'], ['kick', 'Kick'], ['ban', 'Ban']];
    const rows = (cfg.rules || []).map(rule => {
      const punitive = ['warn', 'timeout', 'kick', 'ban'].includes(rule.action);
      const cardClass = rule.enabled === false || rule.action === 'none'
        ? 'is-off'
        : punitive ? 'is-punitive' : 'is-notify';
      return `<div class="card ui-rule-card ${cardClass}" style="margin-bottom:var(--sp-3)" data-rule-id="${esc(rule.id)}">
        <div class="card-body">
          <div class="ui-rule-head">
            <div>
              <div class="ui-rule-title">${bandName(rule.minConfidence, rule.maxConfidence)}</div>
              <div class="ui-rule-sub">Scores in this range use this rule.</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${pill(actionLabel(rule.action), punitive ? 'red' : rule.action === 'notify' ? 'blue' : 'neutral')}
              ${pill(rule.requireReview ? 'Review required' : 'No review gate', rule.requireReview ? 'yellow' : 'red')}
              ${pill(rule.enabled === false ? 'Disabled' : 'Enabled', rule.enabled === false ? 'neutral' : 'green')}
            </div>
          </div>
          <div class="ui-grid-2">
            ${field('Minimum confidence', `<input class="input" type="number" data-rule-field="minConfidence" min="0" max="100" value="${rule.minConfidence}">`)}
            ${field('Maximum confidence', `<input class="input" type="number" data-rule-field="maxConfidence" min="0" max="100" value="${rule.maxConfidence}">`)}
            ${field('Action', `<select class="input" data-rule-field="ruleAction">
              ${actions.map(([v, l]) => `<option value="${v}" ${rule.action === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>`, 'Punitive actions require automatic enforcement in Setup, unless you enforce manually.')}
            <div data-show-when="ruleAction:timeout">
              ${field('Timeout minutes', `<input class="input" type="number" data-rule-field="durationMinutes" min="1" max="40320" value="${rule.durationMinutes ?? ''}">`, 'Blank uses 60 minutes.')}
            </div>
          </div>
          <div class="ui-grid-2" style="margin-top:var(--sp-3)">
            ${field('Reason', `<textarea class="input" rows="2" data-rule-field="reason" maxlength="500" placeholder="Leave blank for the default reason">${esc(rule.reason || '')}</textarea>`, 'Used as the moderation reason. Placeholders: {confidence}, {bannedUserId}, {guild}.')}
            ${field('Message', `<textarea class="input" rows="2" data-rule-field="message" maxlength="1000" placeholder="Leave blank for the default message">${esc(rule.message || '')}</textarea>`, 'Moderator-facing note stored with the rule. Placeholders: {confidence}, {guild}.')}
          </div>
          <div class="ui-grid-2" style="margin-top:var(--sp-3)">
            ${check('notify', 'Notify moderators', rule.notify, 'Send this detection to the notify channel.', { rule: true })}
            ${check('log', 'Write to log channel', rule.log, 'Keep an audit copy.', { rule: true })}
            ${check('requireReview', 'Require review', rule.requireReview, 'A moderator must approve before any action.', { rule: true })}
            ${check('allowIndirect', 'Allow indirect evidence', rule.allowIndirect, 'This rule can act on multi-hop links.', { rule: true })}
            ${check('allowWeakAlone', 'Allow weak-only evidence', rule.allowWeakAlone, 'This rule can act when only weak signals match.', { rule: true })}
            ${check('enabled', 'Rule enabled', rule.enabled !== false, 'Disable to keep the rule without using it.', { rule: true })}
          </div>
          <div class="ui-detection-actions">
            <button class="btn btn-primary btn-sm" data-rule-save>Save rule</button>
            <button class="btn btn-danger btn-sm" data-rule-remove>Remove</button>
          </div>
        </div>
      </div>`;
    }).join('');
    host.innerHTML = `
      ${callout('Rules decide what happens by score', 'Default rules only notify. A punitive action still needs automatic enforcement in Setup, or a moderator clicking Enforce in the review queue.', 'info')}
      ${rows || '<div class="ui-empty">No rules yet. Add one below.</div>'}
      <div class="ui-save-bar">
        <button class="btn btn-secondary" id="ad-add-rule">Add confidence rule</button>
      </div>
      ${group('Which rule would apply?', 'Test a score before you save. This only reads the rules currently loaded on this page.', `
        <div style="display:flex;gap:var(--sp-2);align-items:flex-end;flex-wrap:wrap">
          <label class="ui-field" style="margin:0;width:150px">
            <span class="ui-field-label">Confidence score</span>
            <input class="input" type="number" id="ad-sim-score" min="0" max="100" value="75">
          </label>
          <button type="button" class="btn btn-secondary btn-sm" id="ad-sim-run">Check</button>
        </div>
        <div id="ad-sim-result" class="ui-field-hint" style="margin-top:var(--sp-2)"></div>
      `)}`;

    host.querySelectorAll('[data-rule-id]').forEach(row => {
      row.querySelectorAll('.toggle[data-rule-toggle]').forEach(t => {
        const flip = () => {
          t.classList.toggle('on');
          t.setAttribute('aria-checked', t.classList.contains('on') ? 'true' : 'false');
          applyVisibility(row);
        };
        t.onclick = flip;
        t.addEventListener('keydown', e => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            flip();
          }
        });
      });
    });
    applyVisibility(host);

    host.querySelectorAll('[data-rule-save]').forEach(btn => {
      btn.onclick = async () => {
        const row = btn.closest('[data-rule-id]');
        const payload = { action: 'rule-save', ruleId: row.dataset.ruleId };
        row.querySelectorAll('[data-rule-field]').forEach(el => {
          payload[el.dataset.ruleField] = el.type === 'number'
            ? (el.value === '' ? null : Number(el.value))
            : el.value;
        });
        if (payload.minConfidence === null || payload.maxConfidence === null) {
          toast('Enter both a minimum and a maximum confidence.', 'error');
          return;
        }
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
        const ok = confirmAsync
          ? await confirmAsync('Remove rule', 'Remove this confidence rule? Detections in its range will use another rule or no rule.', 'Remove')
          : confirm('Remove this confidence rule?');
        if (!ok) return;
        const r = await act({ action: 'rule-remove', ruleId: row.dataset.ruleId });
        if (r) { toast('Rule removed.'); await reload(); }
        else { await reload(); }
      };
    });
    const addRule = document.getElementById('ad-add-rule');
    if (addRule) addRule.onclick = async () => {
      if (typeof inputAsync !== 'function') return;
      const minRaw = await inputAsync('Add confidence rule', 'Minimum confidence (0-100)', '85', '85');
      if (minRaw === null || minRaw === undefined || minRaw === '') return;
      const maxRaw = await inputAsync('Add confidence rule', 'Maximum confidence (0-100)', '100', '100');
      if (maxRaw === null || maxRaw === undefined) return;
      if (!String(minRaw).trim()) return;
      const min = Math.round(Math.max(0, Math.min(100, Number(minRaw))));
      const max = String(maxRaw).trim() === ''
        ? null
        : Math.round(Math.max(min, Math.min(100, Number(maxRaw))));
      if (!Number.isFinite(min) || (max !== null && !Number.isFinite(max))) { toast('Enter numbers from 0 to 100.', 'error'); return; }
      if ((cfg.rules || []).some(rule => rule.minConfidence === min)) {
        toast(`A rule already starts at ${min}%. Edit that rule or pick another minimum.`, 'error');
        return;
      }
      const r = await act({
        action: 'rule-save',
        minConfidence: min,
        maxConfidence: max,
        ruleAction: 'notify',
        notify: true,
        log: true,
        requireReview: cfg.requireReview !== false,
        allowIndirect: false,
        allowWeakAlone: false,
        enabled: true,
      });
      if (r) { toast('Rule added.'); await reload(); }
      else { await reload(); }
    };
    const sim = document.getElementById('ad-sim-run');
    if (sim) sim.onclick = () => {
      const score = Math.max(0, Math.min(100, Number(document.getElementById('ad-sim-score')?.value) || 0));
      const rule = ruleFor(score);
      const out = document.getElementById('ad-sim-result');
      if (!out) return;
      const minimum = Number(cfg.minConfidence) || 0;
      if (score < minimum) {
        out.textContent = `${score}% is below the ${minimum}% minimum confidence, so no direct detection is created.`;
        return;
      }
      out.textContent = rule
        ? `A score of ${score}% uses “${bandName(rule.minConfidence, rule.maxConfidence)}” and the action “${actionLabel(rule.action)}”.`
        : `No enabled rule covers ${score}%. A detection is still added to the review queue, but no rule action applies.`;
    };
  }

  function renderExemptions() {
    const host = document.getElementById('ad-exemptions');
    if (!host) return;
    const scopes = [['all', 'All confidence bands'], ['low', 'Low only (0–49%)'], ['medium', 'Medium only (50–79%)'], ['high', 'High only (80–100%)'], ['confirmed', 'Confirmed only (100% or manual evidence)']];
    const roleOpts = roles.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('');
    const userOpts = members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)} (${esc(m.id)})</option>`).join('');
    const list = (cfg.exemptions || []).map(ex => {
      const labelHtml = ex.targetType === 'role'
        ? esc(roleName(ex.targetId))
        : userChip(ex.targetId);
      return `<div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0">
        <div class="toggle-info">
          <div class="toggle-label">${pill(ex.targetType === 'role' ? 'Role' : 'User', ex.targetType === 'role' ? 'blue' : 'neutral')} ${labelHtml}</div>
          <div class="toggle-desc">Scope: ${esc(ex.scope || 'all')}${ex.note ? ` - ${esc(ex.note)}` : ''}</div>
        </div>
        <button class="btn btn-danger btn-sm" data-exempt-remove="${esc(ex.id)}">Remove</button>
      </div>`;
    }).join('');
    host.innerHTML = `
      ${callout('Alt detection only', 'These exemptions do not change verification or VPN checks. Use the Verification tab for those.', 'info')}
      <div class="ui-grid-2" style="margin-bottom:var(--sp-3)">
        ${field('Target type', `<select class="input" id="ad-exempt-type"><option value="user">User</option><option value="role">Role</option></select>`)}
        <div class="ui-field">
          <span class="ui-field-label">Target</span>
          <div id="ad-exempt-user-wrap">
            <select class="input" id="ad-exempt-user" aria-label="Member">${userOpts || '<option value="">No members loaded</option>'}</select>
            <input class="input" type="text" id="ad-exempt-user-id" inputmode="numeric" maxlength="20" placeholder="Or enter a user ID" aria-label="User ID" style="margin-top:var(--sp-2)">
            <span class="ui-field-hint">A typed user ID is used instead of the selected member.</span>
          </div>
          <select class="input" id="ad-exempt-role" aria-label="Role" style="display:none">${roleOpts || '<option value="">No roles loaded</option>'}</select>
        </div>
        ${field('Scope', `<select class="input" id="ad-exempt-scope">${scopes.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`, 'Use “All” unless you only want to suppress one confidence band.')}
        ${field('Note', `<input class="input" type="text" id="ad-exempt-note" maxlength="300" placeholder="Optional context for other moderators">`)}
      </div>
      <button class="btn btn-secondary" id="ad-exempt-add">Add exemption</button>
      <div style="margin-top:var(--sp-4)">${list || '<div class="ui-empty">No exemptions.</div>'}</div>`;
    bindUserLinks(host);

    const type = document.getElementById('ad-exempt-type');
    const user = document.getElementById('ad-exempt-user');
    const userWrap = document.getElementById('ad-exempt-user-wrap');
    const userIdInput = document.getElementById('ad-exempt-user-id');
    const role = document.getElementById('ad-exempt-role');
    type?.addEventListener('change', () => {
      const isRole = type.value === 'role';
      userWrap.style.display = isRole ? 'none' : '';
      role.style.display = isRole ? '' : 'none';
    });
    document.getElementById('ad-exempt-add').onclick = async () => {
      const targetType = type.value;
      const typedId = userIdInput.value.trim();
      if (targetType === 'user' && typedId && !/^\d{17,20}$/.test(typedId)) {
        toast('Enter a valid Discord user ID (17–20 digits).', 'error');
        return;
      }
      const targetId = targetType === 'role' ? role.value : (typedId || user.value);
      if (!targetId) { toast('Pick a target first.', 'error'); return; }
      const r = await act({
        action: 'exempt-add',
        targetType,
        targetId,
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
    const statuses = [
      ['all', 'All statuses'],
      ['pending', 'Pending'],
      ['notified', 'Notified'],
      ['reviewed', 'Reviewed'],
      ['dismissed', 'Dismissed'],
      ['exempt', 'Exempt'],
      ['actioned', 'Actioned'],
    ];
    // The server already filters by status.
    const visible = detections;
    const rows = visible.map(d => {
      const rule = ruleFor(d.confidence);
      const punitive = rule && ['warn', 'timeout', 'kick', 'ban'].includes(rule.action);
      const locked = d.status === 'actioning' || d.status === 'actioned';
      // Mirrors ACTIONABLE_STATUS in lib/alt/enforcer.js.
      const enforceable = ['pending', 'notified', 'reviewed'].includes(d.status);
      const enforceTitle = !punitive
        ? 'No punitive rule matches this confidence'
        : enforceable
          ? `Apply ${actionLabel(rule.action)} using the matching rule`
          : 'Only pending, notified, or reviewed detections can be enforced';
      return `<div class="ui-detection">
        <div class="ui-detection-head">
          <div>
            <div class="ui-detection-title">${userChip(d.targetUserId)} ${pill(`${d.confidence}% ${label(d.confidence)}`, d.confidence >= 80 ? 'red' : d.confidence >= 50 ? 'yellow' : 'neutral')} ${pill(statusLabel(d.status), statusTone(d.status))}</div>
            <div class="ui-detection-meta">
              Banned account: ${d.bannedUserId ? userChip(d.bannedUserId) : 'not linked'} &middot; hops: ${d.hops ?? 0} &middot; ${fmt(d.createdAt)}<br>
              ${Array.isArray(d.pathUserIds) && d.pathUserIds.length
                ? `Linked path: ${userPath(d.pathUserIds)}<br>`
                : ''}
              ${rule ? `Matched rule: ${esc(bandName(rule.minConfidence, rule.maxConfidence))} → ${esc(actionLabel(rule.action))}` : 'No enabled rule matches this score.'}
              ${(rule ? rule.requireReview : cfg.requireReview) !== false ? ' · Review required' : ' · No review gate'}
            </div>
            ${(d.types || []).length ? `<div class="ui-detection-meta">Evidence: ${esc((d.types || []).map(t => evidenceLabel(t)).join(' · '))}</div>` : ''}
            ${Array.isArray(d.evidenceBreakdown) && d.evidenceBreakdown.length
              ? `<div class="ui-detection-meta">Why: ${esc(d.evidenceBreakdown.map(e => `${e.label || e.type} (${e.weight})`).join(' · '))}</div>`
              : ''}
          </div>
        </div>
        <div class="ui-detection-actions">
          <button class="btn btn-secondary btn-sm" data-detect-review="${esc(d.id)}" data-review-status="reviewed" ${locked ? 'disabled' : ''}>Mark reviewed</button>
          <button class="btn btn-ghost btn-sm" data-detect-review="${esc(d.id)}" data-review-status="dismissed" ${locked ? 'disabled' : ''}>Dismiss</button>
          <button class="btn btn-ghost btn-sm" data-detect-exempt="${esc(d.id)}" ${locked ? 'disabled' : ''}>Exempt user</button>
          <button class="btn btn-danger btn-sm" data-detect-enforce="${esc(d.id)}" ${!enforceable || !punitive ? 'disabled' : ''} title="${enforceTitle}">${punitive ? `Enforce (${actionLabel(rule.action)})` : 'No punitive rule'}</button>
        </div>
      </div>`;
    }).join('');
    const footer = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);flex-wrap:wrap;margin-top:var(--sp-3)">
        <div class="section-desc">Showing ${visible.length} of ${detectionTotal} ${statusFilter === 'all' ? '' : `${esc(statusFilter)} `}detection${detectionTotal === 1 ? '' : 's'}.</div>
        ${hasMoreDetections ? '<button class="btn btn-secondary" id="ad-load-more">Load more</button>' : ''}
      </div>`;
    host.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:var(--sp-3);flex-wrap:wrap;align-items:flex-end;margin-bottom:var(--sp-3)">
        <div class="ui-field" style="margin:0;max-width:220px">
          <span class="ui-field-label">Filter</span>
          <select class="input" id="ad-status-filter">${statuses.map(([v, l]) => `<option value="${v}" ${statusFilter === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="section-desc">${stats.pending || 0} pending review</div>
      </div>
      ${rows || `<div class="ui-empty">No detections with this status. ${statusFilter !== 'all' ? 'Try “All statuses”.' : 'Detections will appear here after ban tracking or a scan.'}</div>`}
      ${footer}`;
    document.getElementById('ad-status-filter')?.addEventListener('change', async e => {
      const previous = statusFilter;
      statusFilter = e.target.value;
      const pending = load();
      const seq = loadSeq;
      const loaded = await pending;
      if (seq !== loadSeq) return;
      if (!loaded) statusFilter = previous;
      renderDetections();
    });
    host.querySelectorAll('[data-detect-review]').forEach(btn => {
      btn.onclick = async () => {
        const r = await act({ action: 'detection-review', detectionId: btn.dataset.detectReview, status: btn.dataset.reviewStatus });
        if (r) { toast('Detection updated.'); await reload(); }
        else { await reload(); }
      };
    });
    host.querySelectorAll('[data-detect-exempt]').forEach(btn => {
      btn.onclick = async () => {
        const ok = confirmAsync
          ? await confirmAsync('Exempt user', 'Stop detecting this user and mark this detection exempt?', 'Exempt')
          : confirm('Exempt this user?');
        if (!ok) return;
        const r = await act({ action: 'detection-exempt', detectionId: btn.dataset.detectExempt });
        if (r) { toast('User exempted.'); await reload(); }
        else { await reload(); }
      };
    });
    host.querySelectorAll('[data-detect-enforce]').forEach(btn => {
      btn.onclick = async () => {
        const ok = confirmAsync
          ? await confirmAsync('Enforce detection', 'Apply the matching punitive rule to this account? This is a manual moderator confirmation.', 'Enforce')
          : confirm('Apply the matching punitive rule to this account?');
        if (!ok) return;
        const r = await act({ action: 'detection-enforce', detectionId: btn.dataset.detectEnforce });
        if (r) { toast(`Applied ${r.applied}.`); await reload(); }
        else { await reload(); }
      };
    });
    const more = document.getElementById('ad-load-more');
    if (more) more.onclick = loadMore;
    bindUserLinks(host);
  }

  function linkedRoleLabel(role) {
    if (role === 'linked_alt') return 'linked alt';
    if (role === 'seed_ban') return 'seed ban';
    if (role === 'path') return 'on path';
    return 'related';
  }

  function renderBans() {
    const host = document.getElementById('ad-bans');
    if (!host) return;
    const rows = (bans || []).map(b => {
      const links = Array.isArray(b.linkedAccounts) ? b.linkedAccounts : [];
      const linkLines = links.length
        ? links.map(l => {
            const conf = l.confidence != null ? `${l.confidence}%` : '';
            const types = (l.types || []).map(t => evidenceLabel(t)).filter(Boolean).join(', ');
            return `<div class="ui-detection-meta" style="margin-top:4px">
              ${userChip(l.userId)}
              ${pill(linkedRoleLabel(l.role), l.role === 'linked_alt' || l.role === 'seed_ban' ? 'red' : 'neutral')}
              ${conf ? pill(conf, (l.confidence || 0) >= 80 ? 'red' : (l.confidence || 0) >= 50 ? 'yellow' : 'neutral') : ''}
              ${types ? `<span class="muted"> · ${esc(types)}</span>` : ''}
            </div>`;
          }).join('')
        : '<div class="ui-detection-meta" style="margin-top:4px">No linked accounts found yet for this ban.</div>';
      return `<div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0;align-items:flex-start">
      <div class="toggle-info" style="flex:1;min-width:0">
        <div class="toggle-label">${userChip(b.userId)}</div>
        <div class="toggle-desc">Banned ${fmt(b.bannedAt)}${b.reason ? ` - ${esc(b.reason)}` : ''}</div>
        <div style="margin-top:var(--sp-2)"><strong>Linked accounts</strong>${linkLines}</div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-ban-lookup="${esc(b.userId)}">Look up</button>
    </div>`;
    }).join('');
    host.innerHTML = rows || '<div class="ui-empty">No active bans tracked. Ban a member while ban scanning is on to create one.</div>';
    bindUserLinks(host);
    host.querySelectorAll('[data-ban-lookup]').forEach(btn => {
      btn.onclick = async () => {
        const userId = btn.dataset.banLookup;
        lookupUserId = userId;
        lookupResult = null;
        renderLookup();
        showSubtab('altdetect', 'tools');
        // Actually fetch — previously this only switched tabs with an empty result.
        const r = await act({ action: 'lookup', userId });
        if (!r) return;
        lookupResult = r;
        lookupUserId = userId;
        await resolveUsers(collectVisibleUserIds());
        renderLookupResult();
      };
    });
  }

  function renderLookup() {
    const host = document.getElementById('ad-lookup');
    if (!host) return;
    host.innerHTML = `
      ${callout('Privacy', 'Only derived evidence is shown. The stored global hash itself is never displayed.', 'info')}
      <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-bottom:var(--sp-4)">
        <input class="input" type="text" id="ad-lookup-user" list="ad-lookup-users" placeholder="User ID" style="flex:1;min-width:220px" value="${esc(lookupUserId || '')}">
        <datalist id="ad-lookup-users">${members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)}</option>`).join('')}</datalist>
        <button class="btn btn-primary" id="ad-lookup-btn">Look up</button>
        <button class="btn btn-danger" id="ad-purge-btn">Purge user data</button>
      </div>
      <div id="ad-lookup-result"></div>`;
    document.getElementById('ad-lookup-btn').onclick = async () => {
      const userId = document.getElementById('ad-lookup-user').value.trim();
      if (!userId) { toast('Enter a user ID.', 'error'); return; }
      const r = await act({ action: 'lookup', userId });
      if (!r) return;
      lookupResult = r;
      lookupUserId = userId;
      await resolveUsers(collectVisibleUserIds());
      renderLookupResult();
    };
    document.getElementById('ad-purge-btn').onclick = async () => {
      const userId = document.getElementById('ad-lookup-user').value.trim();
      if (!userId) { toast('Enter a user ID.', 'error'); return; }
      const ok = confirmAsync
        ? await confirmAsync('Purge user data', `Delete stored global hashes, IP associations, IP-derived evidence, observations, and account metadata for ${userId}? Review history is kept.`, 'Purge')
        : confirm('Delete stored data for this user?');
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
      host.innerHTML = '<div class="ui-empty">No lookup yet. Search for a user to see linked accounts, bans, and detections.</div>';
      return;
    }
    const r = lookupResult;
    const account = r.account
      ? `<div class="ui-detection-meta">First seen: ${fmt(r.account.firstSeenAt)} &middot; Last seen: ${fmt(r.account.lastSeenAt)} &middot; Observations: ${r.account.observationCount ?? 0}</div>`
      : '<div class="ui-empty">No account metadata.</div>';
    const rel = (r.relationships || []).map(x => {
      const other = String(x.userAId) === String(lookupUserId) ? x.userBId : x.userAId;
      return `<div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0">
        <div class="toggle-info">
          <div class="toggle-label">${userChip(other)} ${pill(`${x.confidence}% ${label(x.confidence)}`, x.confidence >= 80 ? 'red' : x.confidence >= 50 ? 'yellow' : 'neutral')}</div>
          <div class="toggle-desc">${esc((x.types || []).map(t => evidenceLabel(t)).join(', ') || 'No evidence types')} &middot; ${fmt(x.lastSeenAt)}</div>
        </div>
      </div>`;
    }).join('');
    const banList = (r.bans || []).map(b => `<div class="ui-detection-meta">Banned ${fmt(b.bannedAt)}${b.reason ? ` - ${esc(b.reason)}` : ''}</div>`).join('');
    const detectList = (r.detections || []).map(d => {
      const other = String(d.targetUserId) === String(lookupUserId) ? d.bannedUserId : d.targetUserId;
      const path = Array.isArray(d.pathUserIds) && d.pathUserIds.length
        ? ` · path ${userPath(d.pathUserIds)}`
        : '';
      return `<div class="ui-detection-meta">${pill(statusLabel(d.status), statusTone(d.status))} ${d.confidence}% ${label(d.confidence)} · linked ${userChip(other)}${path} · ${fmt(d.createdAt)}</div>`;
    }).join('');
    const obsList = (r.observations || []).map(o => `<div class="ui-detection-meta">${esc(o.type)} &middot; ${fmt(o.observedAt)}</div>`).join('');
    host.innerHTML = `
      <div class="card"><div class="card-body">
        <div class="ui-detection-meta" style="margin-bottom:var(--sp-2)">Looking up ${userChip(lookupUserId)}</div>
        ${account}
        <div style="margin-top:var(--sp-4)"><strong>Linked accounts (relationships)</strong>${rel || '<div class="ui-empty">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Bans in this server</strong>${banList || '<div class="ui-empty">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Detections in this server</strong>${detectList || '<div class="ui-empty">None.</div>'}</div>
        <div style="margin-top:var(--sp-4)"><strong>Observations in this server</strong>${obsList || '<div class="ui-empty">None.</div>'}</div>
      </div></div>`;
    bindUserLinks(host);
  }

  function render() {
    renderStatus();
    renderOverview();
    renderSignals();
    renderRules();
    renderExemptions();
    renderDetections();
    renderBans();
    renderLookup();
    bindToggles();
    applyVisibility();
    document.querySelectorAll('[data-save]').forEach(btn => btn.addEventListener('click', saveConfig));
    const link = document.getElementById('ad-open-verification');
    if (link) link.onclick = e => { e.preventDefault(); ctx.switchTab('altguard'); };
  }

  if (!(await load())) return;
  render();
}
