// AI-assisted: Verification & Alt Guard dashboard. Web verification,
// alt-account review, VPN/proxy classification, exemptions and data deletion.
import {
  field,
  check,
  num,
  area,
  select,
  callout,
  pill,
  group,
  saveBar,
  bindSubtabs,
  bindToggles,
  applyVisibility,
} from './altUi.js';

export async function init(ctx) {
  const { guildId, api, esc, toast, confirmAsync } = ctx;

  bindSubtabs();

  const GUIDE_KEY = 'altguard-guide-hidden';
  const guide = document.getElementById('altguard-guide');
  if (guide) {
    try {
      if (localStorage.getItem(GUIDE_KEY) === '1') guide.style.display = 'none';
    } catch (err) { void err; }
    const hideBtn = document.getElementById('altguard-guide-hide');
    if (hideBtn) {
      hideBtn.onclick = () => {
        try {
          localStorage.setItem(GUIDE_KEY, '1');
        } catch (err) { void err; }
        guide.style.display = 'none';
      };
    }
  }
  const altLink = document.getElementById('ag-open-altdetect');
  if (altLink) altLink.onclick = e => { e.preventDefault(); ctx.switchTab('altdetect'); };

  const DEFAULTS = {
    enabled: false,
    verificationEnabled: false,
    verifyDmEnabled: true,
    verifyButtonLabel: 'Verify',
    verifyLinkTtlMinutes: 30,
    verificationRequired: false,
    unverifiedAction: 'none',
    unverifiedGraceDays: 3,
    vpnDetectionEnabled: false,
    ipProvider: 'local',
    vpnEnforcementMode: 'monitor',
    vpnAction: 'warn',
    vpnTimeoutSeconds: 3600,
    vpnMaxAttempts: 3,
    unknownPolicy: 'allow',
    vpnConfidenceMin: 70,
    vpnNotifyUser: true,
    vpnRetryTtlMinutes: 30,
    altDetectionEnabled: false,
    altSensitivity: 'medium',
    altMinAccounts: 2,
    altConfidenceMin: 70,
    altAutoAction: 'none',
    altAutoActionDuration: null,
    subnetMatching: false,
    altNotifyUser: true,
  };
  let cfg = { ...DEFAULTS };
  let exemptions = [];
  let flags = [];

  const targets = await api(`/api/data/guild-targets?guildId=${guildId}`);
  const channels = (targets.ok ? targets.channels || [] : []).filter(c => c.type === 0 || c.type === 5);
  const roles = targets.ok ? targets.roles || [] : [];
  const members = targets.ok ? targets.members || [] : [];

  const roleName = id => { const r = roles.find(x => x.id === id); return r ? '@' + r.name : id; };
  const memberName = id => { const m = members.find(x => x.id === id); return m ? (m.displayName || m.username) : id; };
  const channelName = id => { const c = channels.find(x => x.id === id); return c ? '#' + c.name : id; };

  async function act(payload) {
    try {
      const r = await api('/api/data/guild-altguard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, ...payload }),
      });
      if (!r.ok) { toast(r.error || 'Failed.', 'error'); return null; }
      return r;
    } catch (err) {
      toast(err.message || 'Request failed.', 'error');
      return null;
    }
  }

  async function load() {
    try {
      const bulk = await api(`/api/data/guild-config-bulk?guildId=${guildId}`);
      if (!bulk.ok) return false;
      const stored = bulk.config?.altGuardConfig || {
        // Matches the server-side seed for a config that does not exist yet.
        altDetectionEnabled: Boolean(bulk.config?.altDetectionConfig?.enabled),
      };
      const defaults = bulk.altGuardDefaults || {};
      cfg = { ...DEFAULTS, ...stored };
      for (const key of [
        'verifyPanelMessage',
        'verifyButtonLabel',
        'verifyDmMessage',
        'altNotifyMessage',
        'vpnNotifyMessage',
      ]) {
        if (!String(cfg[key] || '').trim()) {
          cfg[key] = defaults[key] || '';
        }
      }
      exemptions = (cfg.exemptions || []).slice();
      flags = (bulk.config?.altFlags || []).slice();
      return true;
    } catch {
      return false;
    }
  }

  async function reload() {
    await load();
    render();
  }

  async function saveCurrent() {
    const payload = { action: 'save' };
    document.querySelectorAll('[data-field]').forEach(el => {
      const key = el.dataset.field;
      if (el.type === 'number') payload[key] = el.value === '' ? null : Number(el.value);
      else payload[key] = el.value;
    });
    document.querySelectorAll('.toggle[data-toggle]').forEach(el => {
      payload[el.dataset.toggle] = el.classList.contains('on');
    });
    return act(payload);
  }

  function panelError(saved) {
    const panel = saved?.panel;
    if (!panel || panel.ok) return null;
    return panel.error || 'could not update the panel';
  }

  async function saveAll() {
    const r = await saveCurrent();
    if (!r) return;
    const failed = panelError(r);
    if (failed) toast(`Settings saved, but the verification panel failed: ${failed}`, 'error');
    else toast('Settings saved.');
    await reload();
  }

  function saveButton(label) {
    return saveBar(label);
  }

  const roleOptions = selected => {
    const list = ['<option value="">None</option>'];
    let found = !selected;
    roles.forEach(r => {
      if (r.id === selected) found = true;
      list.push(`<option value="${esc(r.id)}" ${selected === r.id ? 'selected' : ''}>@${esc(r.name)}</option>`);
    });
    if (!found) list.push(`<option value="${esc(selected)}" selected>Unknown role (${esc(selected)})</option>`);
    return list.join('');
  };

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

  function renderStatus() {
    const host = document.getElementById('ag-status');
    if (!host) return;
    const verificationOn = Boolean(cfg.enabled && cfg.verificationEnabled);
    const panelReady = Boolean(cfg.verifyChannelId && cfg.verifyRoleId);
    const panelPosted = Boolean(cfg.verifyPanelMessageId);
    let next;
    if (!cfg.enabled) {
      next = 'Turn on the master switch in Verification to start using these features.';
    } else if (!cfg.verificationEnabled) {
      next = 'Enable member verification so the panel and join DMs can work.';
    } else if (!panelReady) {
      next = 'Use Auto set up everything, or choose a panel channel and verified role, then save.';
    } else if (!panelPosted) {
      next = 'Post the verification panel so members can click the Verify button.';
    } else {
      next = 'Verification is live. Optional: add DMs, required verification, VPN checks, or Alt Detection.';
    }
    const vpn = !cfg.vpnDetectionEnabled
      ? { text: 'Off', note: 'No VPN checks are running.' }
      : {
        text: cfg.vpnEnforcementMode === 'enforce' ? 'Enforce' : cfg.vpnEnforcementMode === 'off' ? 'Off' : 'Monitor',
        note: cfg.vpnEnforcementMode === 'enforce'
          ? 'Detected members can be actioned.'
          : cfg.vpnEnforcementMode === 'off'
            ? 'Checks run, but no action is taken.'
            : 'Detected members are only observed.',
      };

    host.innerHTML = `
      <div class="ui-status-grid">
        <div class="ui-status-card">
          <div class="ui-status-label">Master switch</div>
          <div class="ui-status-value">${cfg.enabled ? 'On' : 'Off'}</div>
          <div class="ui-status-note">${cfg.enabled ? 'Alt Guard is allowed to run.' : 'Nothing runs while this is off.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">Member verification</div>
          <div class="ui-status-value">${verificationOn ? 'Live' : 'Not live'}</div>
          <div class="ui-status-note">${verificationOn ? 'Members can verify from the panel or a join DM.' : 'The panel will not grant roles yet.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">Verification panel</div>
          <div class="ui-status-value">${panelPosted ? 'Posted' : panelReady ? 'Ready' : 'Needs setup'}</div>
          <div class="ui-status-note">${panelPosted
            ? `In ${esc(cfg.verifyChannelId ? channelName(cfg.verifyChannelId) : 'the selected channel')}.`
            : panelReady ? 'Save, then post or update the panel.' : 'Pick a channel and verified role first.'}</div>
        </div>
        <div class="ui-status-card">
          <div class="ui-status-label">VPN / proxy checks</div>
          <div class="ui-status-value">${vpn.text}</div>
          <div class="ui-status-note">${vpn.note}</div>
        </div>
      </div>
      <div class="ui-callout ui-callout-${verificationOn && panelPosted ? 'success' : 'info'}">
        <div class="ui-callout-title">${verificationOn && panelPosted ? 'You are set up' : 'Next step'}</div>
        <div class="ui-callout-body">${next}</div>
        <div class="ui-status-actions">
          ${verificationOn && panelReady && !panelPosted ? '<button type="button" class="btn btn-primary btn-sm" data-panel-post>Post verification panel</button>' : ''}
          <button type="button" class="btn btn-secondary btn-sm" data-goto-group="altguard" data-goto-subtab="${verificationOn && panelPosted ? 'vpn' : 'setup'}">${verificationOn && panelPosted ? 'VPN settings' : 'Go to setup'}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-goto-group="altguard" data-goto-subtab="review">Review &amp; data</button>
        </div>
      </div>`;
  }

  function renderGeneral() {
    const el = document.getElementById('ag-general');
    if (!el) return;
    const panelStatus = cfg.verifyPanelMessageId
      ? pill('Panel posted', 'green')
      : pill('Not posted yet', 'yellow');
    el.innerHTML = `
      ${group('Automatic setup', 'Create the access role and verification channel without leaving the dashboard. Existing configured items are updated instead of duplicated.', `
        <div class="ui-save-bar" style="margin-bottom:var(--sp-3)">
          <button type="button" class="btn btn-secondary btn-sm" data-setup-role>Create verified role</button>
          <button type="button" class="btn btn-secondary btn-sm" data-setup-channel>Create verify channel</button>
          <button type="button" class="btn btn-primary btn-sm" data-setup-all>Auto set up everything</button>
        </div>
        ${callout('This changes server access', 'Auto setup denies View Channels for @everyone. Unverified members will only see the verify channel. Any roles or channel overrides that already allow View Channels still apply.', 'warn')}
      `)}
      ${group('Master switches', 'Both switches must be on before verification can grant roles.', `
        ${check('enabled', 'Enable verification and alt-guard', cfg.enabled, 'Master switch for verification, VPN checks, and legacy alt-guard tools.')}
        ${check('verificationEnabled', 'Enable member verification', cfg.verificationEnabled, 'Allows the panel and join DMs to verify members and assign roles.')}
        ${callout('Nothing is enforced yet', 'This is just setup. Members will not be checked or actioned until the switches above are on.', 'warn', { showWhen: 'enabled:false' })}
      `)}
      ${group('Where members verify', 'The panel is a normal Discord message with a button. Members can also run <code>c.verify</code>.', `
        <div class="ui-grid-2">
          ${field('Panel channel', `<select class="input" data-field="verifyChannelId">${channelOptions(cfg.verifyChannelId)}</select>`, 'The persistent “Verify” panel is posted here.')}
          ${field('Verified role', `<select class="input" data-field="verifyRoleId">${roleOptions(cfg.verifyRoleId)}</select>`, 'Given to a member after they verify.')}
          ${field('Unverified role (optional)', `<select class="input" data-field="unverifiedRoleId">${roleOptions(cfg.unverifiedRoleId)}</select>`, 'Kept until the member verifies. Useful for locking channels.')}
          ${field('Link lifetime (minutes)', num('verifyLinkTtlMinutes', cfg.verifyLinkTtlMinutes, 5, 1440, 30), 'How long a personal verification link stays valid.')}
        </div>
        ${(!cfg.verifyChannelId || !cfg.verifyRoleId)
          ? callout('Finish the basics first', 'Choose a panel channel and verified role. Without them the panel cannot grant access.', 'warn')
          : ''}
      `)}
      ${group(`Panel message ${panelStatus}`, 'This is the text members see above the Verify button.', `
        ${field('Panel message', area('verifyPanelMessage', cfg.verifyPanelMessage, 'Leave empty for the default panel text.'), 'Clear this field to use the built-in default.')}
        ${field('Button label', `<input class="input" type="text" data-field="verifyButtonLabel" maxlength="80" value="${esc(cfg.verifyButtonLabel || '')}" placeholder="Verify">`, 'Short and clear works best. Leave empty to use “Verify”.')}
        <div class="ui-save-bar">
          <button class="btn btn-secondary btn-sm" data-panel-post>Post / update panel</button>
          <span class="ui-save-note">${cfg.verifyPanelMessageId ? 'Updates the existing panel message.' : 'Saves, then posts a new panel in the selected channel.'}</span>
        </div>
      `)}
      ${saveButton('Save verification settings')}`;

    const runSetup = async action => {
      if (action === 'setup-all') {
        const ok = confirmAsync
          ? await confirmAsync(
            'Set up verification',
            'This creates the role and channel, denies View Channels for @everyone, enables verification, and posts the panel. Unverified members will only see the verify channel. Continue?',
            'Set up',
          )
          : true;
        if (!ok) return;
      }
      // Setup reads the stored config, so persist the current selections first.
      const saved = await saveCurrent();
      if (!saved) return;
      const r = await act({ action });
      if (!r) {
        await reload();
        return;
      }
      const failed = action === 'setup-all' ? null : panelError(saved);
      if (failed) toast(`Verification panel failed: ${failed}`, 'error');
      const message = action === 'setup-role'
        ? 'Verified role is ready.'
        : action === 'setup-channel'
          ? 'Verify channel is ready.'
          : 'Verification setup is complete.';
      toast(message);
      if (r.warnings?.length) toast(String(r.warnings[0]), 'error');
      await reload();
    };
    document.querySelector('[data-setup-role]')?.addEventListener('click', () => runSetup('setup-role'));
    document.querySelector('[data-setup-channel]')?.addEventListener('click', () => runSetup('setup-channel'));
    document.querySelector('[data-setup-all]')?.addEventListener('click', () => runSetup('setup-all'));
  }

  function renderAccess() {
    const el = document.getElementById('ag-access');
    if (!el) return;
    el.innerHTML = `
      ${group('Guide new members', 'Optional. A join DM is the easiest way to get people verified quickly.', `
        ${check('verifyDmEnabled', 'DM members a verification link when they join', cfg.verifyDmEnabled, 'Requires the master switch and member verification to be on.')}
        <div data-show-when="verifyDmEnabled">
          ${field('Direct-message text', area('verifyDmMessage', cfg.verifyDmMessage, 'Placeholders: {guild} {link}'), 'Clear this field to use the built-in default.')}
        </div>
      `)}
      ${group('Require verification', 'Use this only if you want new members who never verify to be warned or kicked after a grace period.', `
        ${check('verificationRequired', 'Require verification to keep access', cfg.verificationRequired, 'Applies to members who join after this is saved. Existing members, staff, and exemptions are left alone.')}
        <div data-show-when="verificationRequired">
          <div class="ui-grid-2">
            ${field('If not verified', select('unverifiedAction', [['none', 'Do nothing'], ['warn', 'Warn'], ['kick', 'Kick after grace period']], cfg.unverifiedAction), '“Warn” sends a DM with a verification link; “Kick” removes the member.')}
            ${field('Grace period (days)', num('unverifiedGraceDays', cfg.unverifiedGraceDays, 0, 365, 3), 'Days after joining before the action runs. 0 runs it right after joining.')}
          </div>
          ${callout('Kicking is permanent until they rejoin', 'Use a grace period and keep the unverified role so members can still see the verification channel.', 'warn', { showWhen: 'unverifiedAction:kick' })}
        </div>
        ${callout('Recommended starting point', 'Leave this off at first. Add DMs and the unverified role, then turn on required verification once you know the flow works.', 'info', { showWhen: 'verificationRequired:false' })}
      `)}
      ${saveButton('Save new member settings')}`;
  }

  function renderVpn() {
    const el = document.getElementById('ag-vpn');
    if (!el) return;
    el.innerHTML = `
      <input type="hidden" data-field="ipProvider" value="local">
      ${group('VPN / proxy / Tor checks', 'Runs on the bot host with built-in lists and ASN checks. No third-party API keys are used.', `
        ${check('vpnDetectionEnabled', 'Enable VPN / proxy / Tor detection', cfg.vpnDetectionEnabled, 'Turn this on to classify connections during verification.')}
      `)}
      ${callout('Nothing is punished while this is off', 'No VPN checks or actions run until detection is enabled.', 'info', { showWhen: 'vpnDetectionEnabled:false' })}
      <div data-show-when="vpnDetectionEnabled">
        ${group('What to do when a VPN is found', 'Monitor is the safest way to learn your false-positive rate before enforcing.', `
          <div class="ui-grid-2">
            ${field('Enforcement mode', select('vpnEnforcementMode', [['off', 'Off'], ['monitor', 'Monitor only'], ['enforce', 'Enforce']], cfg.vpnEnforcementMode), 'Monitor records results; Enforce applies the action below.')}
            ${field('Minimum confidence', num('vpnConfidenceMin', cfg.vpnConfidenceMin, 0, 100, 70), 'Results below this are treated as unknown, not as a VPN.')}
            ${field('If still detected after retries', select('vpnAction', [['warn', 'Warn'], ['require_verification', 'Require verification'], ['timeout', 'Timeout'], ['kick', 'Kick'], ['ban', 'Ban']], cfg.vpnAction), 'Only runs in Enforce mode.')}
            <div data-show-when="vpnAction:timeout">
              ${field('Timeout duration (seconds)', num('vpnTimeoutSeconds', cfg.vpnTimeoutSeconds, 1, 2419200, 3600), 'One hour is 3600 seconds.')}
            </div>
            ${field('Retry attempts', num('vpnMaxAttempts', cfg.vpnMaxAttempts, 1, 20, 3), 'Give members a chance to turn off the VPN first.')}
            ${field('Retry window (minutes)', num('vpnRetryTtlMinutes', cfg.vpnRetryTtlMinutes, 5, 1440, 30), 'Failed attempts reset after this long without another attempt. The retry link sent to members lasts this long too.')}
            ${field('Unknown / provider error', select('unknownPolicy', [['allow', 'Allow (never punish)'], ['hold', 'Hold verification'], ['flag', 'Flag for review']], cfg.unknownPolicy), 'Unknown results should usually be allowed.')}
          </div>
          ${callout('Enforcement can affect real members', 'Use Monitor first and review the results. VPN false positives happen on shared networks, mobile carriers, and some workplaces.', 'danger', { showWhen: 'vpnEnforcementMode:enforce' })}
          ${check('vpnNotifyUser', 'Tell the member what happened', cfg.vpnNotifyUser, 'Sends the message below when an action is taken.')}
          <div data-show-when="vpnNotifyUser">
            ${field('Member notification', area('vpnNotifyMessage', cfg.vpnNotifyMessage, 'Placeholders: {guild} {link}'), 'Clear this field to use the built-in default.')}
          </div>
        `)}
      </div>
      ${saveButton('Save VPN settings')}`;
  }

  function renderData() {
    const el = document.getElementById('ag-data');
    if (!el) return;
    el.innerHTML = `
      ${group('Logging & data', 'Raw IPs are never logged. Verification records, flags, and IP hashes are kept until you delete them.', `
        <div class="ui-grid-2">
          ${field('Moderator log channel', `<select class="input" data-field="modLogChannelId">${channelOptions(cfg.modLogChannelId)}</select>`, 'Optional. Used for legacy actions and alerts.')}
        </div>
        <div class="automod-inline-note">Cross-server matching and confidence rules are managed in the <a href="#altdetect" id="ag-data-open-altdetect">Alt Detection</a> tab.</div>
      `)}
      ${group('Verification-time alt checks', 'These same-server checks run when a member verifies and create the flags in the review list above. They are separate from Alt Detection’s confidence rules.', `
        ${check('altDetectionEnabled', 'Flag matching accounts during verification', cfg.altDetectionEnabled, 'Follows the Alt Detection master switch when that switch is turned on or off. You can change it here independently.')}
        <div data-show-when="altDetectionEnabled">
          <div class="ui-grid-2">
            ${field('Sensitivity', select('altSensitivity', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], cfg.altSensitivity), 'Low needs one extra matching account. Medium and High behave the same.')}
            ${field('Minimum accounts', num('altMinAccounts', cfg.altMinAccounts, 2, 50, 2), 'Total matching accounts, including the member verifying.')}
            ${field('Minimum confidence', num('altConfidenceMin', cfg.altConfidenceMin, 0, 100, 70), 'Matches below this score are not flagged.')}
            ${field('Automatic action', select('altAutoAction', [['none', 'None (review only)'], ['warn', 'Warn'], ['timeout', 'Timeout'], ['kick', 'Kick'], ['ban', 'Ban']], cfg.altAutoAction), 'Runs immediately when a flag is created, without moderator review.')}
            <div data-show-when="altAutoAction:timeout">
              ${field('Timeout duration (seconds)', num('altAutoActionDuration', cfg.altAutoActionDuration, 1, 2419200, 3600), 'One hour is 3600 seconds.')}
            </div>
          </div>
          ${check('subnetMatching', 'Also match the same subnet', cfg.subnetMatching, 'Weaker evidence that can flag households and shared networks.')}
          ${check('altNotifyUser', 'Tell the member they were flagged', cfg.altNotifyUser, 'Sends the message below when a flag is created.')}
          <div data-show-when="altNotifyUser">
            ${field('Member notification', area('altNotifyMessage', cfg.altNotifyMessage, 'Placeholders: {guild}'), 'Clear this field to use the built-in default.')}
          </div>
        </div>
      `)}
      ${saveButton('Save logging and alt check settings')}`;
    const link = document.getElementById('ag-data-open-altdetect');
    if (link) link.onclick = e => { e.preventDefault(); ctx.switchTab('altdetect'); };
  }

  function renderExemptions() {
    const el = document.getElementById('ag-exemptions');
    if (!el) return;
    const roleOpts = roles.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('');
    const userOpts = members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)} (${esc(m.id)})</option>`).join('');
    const list = exemptions.map(e => {
      const label = e.targetType === 'role' ? roleName(e.targetId) : memberName(e.targetId);
      const type = e.targetType === 'role' ? 'Role' : 'User';
      return `<div class="toggle-row" style="border-bottom:1px solid var(--border);padding:var(--sp-2) 0">
        <div class="toggle-info">
          <div class="toggle-label">${pill(type, e.targetType === 'role' ? 'blue' : 'neutral')} ${esc(label)}</div>
          <div class="toggle-desc">Skips verification and VPN checks.</div>
        </div>
        <button class="btn btn-danger btn-sm" data-type="${esc(e.targetType)}" data-id="${esc(e.targetId)}">Remove</button>
      </div>`;
    }).join('') || '<div class="ui-empty">No exemptions yet.</div>';

    el.innerHTML = `
      ${callout('Use this for trusted people, not for convenience', 'Exempted users and roles skip verification and VPN checks entirely. Keep the list small and review it regularly.', 'warn')}
      <div class="ui-grid-2" style="margin-bottom:var(--sp-3)">
        ${field('Exempt a role or user', `
          <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
            <select class="input" id="ag-exempt-type" style="width:110px">
              <option value="role">Role</option>
              <option value="user">User</option>
            </select>
            <select class="input" id="ag-exempt-role" style="flex:1;min-width:180px">${roleOpts}</select>
            <select class="input" id="ag-exempt-user" style="flex:1;min-width:220px;display:none">${userOpts}</select>
          </div>`, 'Roles are best for staff. Users are best for one-off cases.')}
        <div style="display:flex;align-items:flex-end;padding-bottom:var(--sp-3)">
          <button class="btn btn-secondary btn-sm" id="ag-exempt-add">Add exemption</button>
        </div>
      </div>
      <div>${list}</div>`;

    const typeSel = document.getElementById('ag-exempt-type');
    const roleSel = document.getElementById('ag-exempt-role');
    const userSel = document.getElementById('ag-exempt-user');
    typeSel?.addEventListener('change', () => {
      const isUser = typeSel.value === 'user';
      roleSel.style.display = isUser ? 'none' : '';
      userSel.style.display = isUser ? '' : 'none';
    });
    document.getElementById('ag-exempt-add')?.addEventListener('click', async () => {
      const targetType = typeSel.value;
      const targetId = targetType === 'user' ? userSel.value : roleSel.value;
      if (!targetId) { toast('Pick one first.', 'error'); return; }
      const r = await act({ action: 'exempt-add', targetType, targetId });
      if (r) { toast('Exemption added.'); await reload(); }
    });
    el.querySelectorAll('button[data-type]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await act({ action: 'exempt-remove', targetType: btn.dataset.type, targetId: btn.dataset.id });
        if (r) { toast('Exemption removed.'); await reload(); }
      });
    });
  }

  const statusTone = status => status === 'pending' ? 'yellow'
    : status === 'actioned' ? 'red'
    : status === 'dismissed' ? 'neutral'
    : status === 'reviewed' ? 'green'
    : 'neutral';

  function renderReview() {
    const el = document.getElementById('ag-review');
    if (!el) return;
    if (!flags.length) {
      el.innerHTML = '<div class="ui-empty">No legacy alternate-account flags. New detections appear in Alt Detection.</div>';
      return;
    }
    const pending = flags.filter(f => f.status === 'pending');
    const others = flags.filter(f => f.status !== 'pending');
    const card = (f, actionable) => {
      const matched = (f.matchedUserIds || []).map(id => esc(memberName(id))).join(', ') || '—';
      const created = f.createdAt ? new Date(f.createdAt).toLocaleString() : '—';
      return `<div class="ui-detection">
        <div class="ui-detection-head">
          <div>
            <div class="ui-detection-title">${esc(memberName(f.userId))} ${pill(esc(f.status), statusTone(f.status))}</div>
            <div class="ui-detection-meta">
              Matched accounts: ${matched}<br>
              Accounts on this hash: ${esc(f.accountCount ?? '—')} &middot; Confidence: ${esc(f.confidence ?? '—')}<br>
              Type: ${esc(f.matchType || 'exact')} &middot; Detected: ${esc(created)}
              ${Array.isArray(f.evidenceBreakdown) && f.evidenceBreakdown.length
                ? `<br><span class="muted">Why: ${esc(f.evidenceBreakdown.map(e => `${e.label || e.type} (${e.weight})`).join(' · '))}</span>`
                : ''}
            </div>
          </div>
        </div>
        ${actionable ? `<div class="ui-detection-actions">
          <button class="btn btn-secondary btn-sm" data-flag="${esc(f.id)}" data-status="reviewed">Mark reviewed</button>
          <button class="btn btn-danger btn-sm" data-flag="${esc(f.id)}" data-status="dismissed">Dismiss</button>
          <select class="input" data-flag-act="${esc(f.id)}" style="width:170px">
            <option value="">Apply action…</option>
            <option value="warn">Warn</option>
            <option value="timeout">Timeout</option>
            <option value="kick">Kick</option>
            <option value="ban">Ban</option>
          </select>
        </div>` : ''}
      </div>`;
    };
    el.innerHTML = `
      ${pending.length ? `<div class="ui-group-title" style="margin-bottom:var(--sp-2)">Pending review (${pending.length})</div>` : ''}
      ${pending.map(f => card(f, true)).join('')}
      ${others.length ? `<div class="ui-group-title" style="margin:var(--sp-4) 0 var(--sp-2)">Reviewed</div>` : ''}
      ${others.map(f => card(f, false)).join('')}`;
    el.querySelectorAll('button[data-flag]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await act({ action: 'flag-review', flagId: btn.dataset.flag, status: btn.dataset.status });
        if (r) { toast('Flag updated.'); await reload(); }
      });
    });
    el.querySelectorAll('select[data-flag-act]').forEach(sel => {
      sel.addEventListener('change', async () => {
        const action = sel.value;
        if (!action) return;
        sel.value = '';
        const ok = confirmAsync
          ? await confirmAsync('Apply action', `Apply "${action}" to this member? This is a manual confirmation.`, 'Apply')
          : confirm(`Apply "${action}" to this member?`);
        if (!ok) return;
        const r = await act({ action: 'flag-action', flagId: sel.dataset.flagAct, punishment: action });
        if (r) { toast('Action applied.'); await reload(); }
      });
    });
  }

  function renderPurge() {
    const el = document.getElementById('ag-purge');
    if (!el) return;
    el.innerHTML = `
      ${callout('This cannot be undone', 'Deleting data removes verification records, keyed hashes, and flags. It does not change your configuration.', 'danger')}
      <div class="ui-grid-2" style="margin-bottom:var(--sp-4)">
        <div class="ui-field">
          <span class="ui-field-label">Delete one user’s data</span>
          <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap">
            <input class="input" id="ag-purge-user" list="ag-purge-users" placeholder="User ID" style="flex:1;min-width:220px">
            <datalist id="ag-purge-users">${members.map(m => `<option value="${esc(m.id)}">${esc(m.displayName || m.username)}</option>`).join('')}</datalist>
            <button class="btn btn-danger btn-sm" id="ag-purge-user-btn">Delete user data</button>
          </div>
          <span class="ui-field-hint">Use this for privacy requests or a confirmed false positive.</span>
        </div>
        <div class="ui-field">
          <span class="ui-field-label">Delete all server data</span>
          <button class="btn btn-danger btn-sm" id="ag-purge-guild-btn">Delete all stored data</button>
          <span class="ui-field-hint">Keeps your settings; removes verification records, hashes, and flags for everyone.</span>
        </div>
      </div>`;
    document.getElementById('ag-purge-user-btn')?.addEventListener('click', async () => {
      const userId = document.getElementById('ag-purge-user')?.value.trim();
      if (!userId) { toast('Enter a user ID.', 'error'); return; }
      const ok = confirmAsync
        ? await confirmAsync('Delete user data', 'Delete all verification and IP-association data for this user?', 'Delete')
        : confirm('Delete all verification and IP-association data for this user?');
      if (!ok) return;
      const r = await act({ action: 'purge-user', userId });
      if (r) { toast('User data deleted.'); await reload(); }
    });
    document.getElementById('ag-purge-guild-btn')?.addEventListener('click', async () => {
      const ok = confirmAsync
        ? await confirmAsync('Delete server data', 'Delete ALL stored verification/IP/flag data for this server? This cannot be undone.', 'Delete everything')
        : confirm('Delete ALL stored verification/IP/flag data for this server? This cannot be undone.');
      if (!ok) return;
      const r = await act({ action: 'purge-guild' });
      if (r) { toast('Server data deleted.'); await reload(); }
    });
  }

  function render() {
    renderStatus();
    renderGeneral();
    renderAccess();
    renderVpn();
    renderData();
    renderExemptions();
    renderReview();
    renderPurge();
    bindToggles();
    applyVisibility();
    document.querySelectorAll('[data-save]').forEach(btn => btn.addEventListener('click', saveAll));
    document.querySelectorAll('[data-panel-post]').forEach(btn => btn.addEventListener('click', async () => {
      const saved = await saveCurrent();
      if (!saved) return;
      const posted = await act({ action: 'panel-post' });
      if (posted) { toast('Verification panel posted.'); await reload(); }
    }));
  }

  if (!(await load())) {
    toast('Failed to load verification settings.', 'error');
    return;
  }
  render();
}
