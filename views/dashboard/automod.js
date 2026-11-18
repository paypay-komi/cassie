// AI-assisted: guided automod dashboard with honest filter availability,
// multiple actions, per-filter overrides, warnings, and strike explanations.
export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync } = ctx;

  const CORE_FILTERS = ['keyword', 'caps', 'invites', 'links', 'massmention', 'spam', 'crosschannel', 'gore'];
  const ADVANCED_FILTERS = ['emoji', 'images', 'malicious', 'musicfiles', 'nicknames', 'nsfw', 'repetition', 'spoilers', 'walloftext'];
  const ACTION_ORDER = ['warn', 'timeout', 'kick', 'ban'];
  const ACTION_LABELS = { warn: 'Warn', timeout: 'Timeout', kick: 'Kick', ban: 'Ban' };
  const GUIDE_KEY = `cassie:automod-guide-hidden:${guildId}`;

  const FILTER_INFO = {
    keyword: {
      title: 'Keyword filter',
      summary: 'Blocks messages containing words or phrases you add to the blocked list.',
      detects: 'Case-insensitive matches anywhere in the message. Whitelisted words are removed before matching, so you can exempt phrases that contain a blocked word.',
      misses: 'Leetspeak, intentional misspellings, images, and words split across messages.',
      tune: 'Start with a small list. Add false positives to the whitelist instead of removing a useful blocked word.',
      example: 'Blocked word "badword" catches "BadWord" but a whitelist entry "class" prevents "class" from matching "ass".'
    },
    caps: {
      title: 'Caps filter',
      summary: 'Catches shouting: messages that are mostly uppercase.',
      detects: 'Messages with at least the minimum number of letters and at least 70% uppercase letters.',
      misses: 'Short acronyms, mixed-case shouting, and messages with no letters.',
      tune: 'Raise the minimum to reduce false positives from short acronyms. Lower it to catch shorter shouts.',
      example: 'With a minimum of 10 letters, "THIS IS TOO LOUD" triggers; "LOL" does not.'
    },
    invites: {
      title: 'Invite filter',
      summary: 'Catches Discord server invite links.',
      detects: 'discord.gg, discord.com/invite, and discordapp.com/invite links.',
      misses: 'Shortened links and invite links embedded in images or custom domains.',
      tune: 'Keep this enabled in public servers. There are no thresholds to tune.',
      example: '"Join discord.gg/example" triggers this filter.'
    },
    links: {
      title: 'Links filter',
      summary: 'Blocks links unless their domain is on the allowlist.',
      detects: 'http, https, and www links anywhere in the message.',
      misses: 'Obfuscated links, links inside attachments, and domains that only appear in embeds.',
      tune: 'Add trusted domains such as youtube.com or your own site. An empty allowlist blocks every link.',
      example: 'With an empty allowlist, "https://example.com" triggers. Add "example.com" to allow it.'
    },
    massmention: {
      title: 'Mass mention filter',
      summary: 'Catches messages that mention many users or roles at once.',
      detects: 'User and role mentions, including <@id>, <@!id>, and <@&id>.',
      misses: 'Mentions spread across several messages, and plain text names.',
      tune: 'Use a threshold of 5 or higher for most servers. Lower it only if your community is small and mentions are rare.',
      example: 'A threshold of 5 triggers on a message with five or more mentions.'
    },
    spam: {
      title: 'Spam filter',
      summary: 'Catches the same member sending too many messages in one channel too quickly.',
      detects: 'Message count from one member in one channel inside the configured window.',
      misses: 'Spam spread across multiple channels (use the crosschannel filter) and slow spam.',
      tune: 'Use a short window such as 5 seconds and a count of 5. Raise the count if normal chat is being caught.',
      example: 'Threshold 5 with a 5 second window triggers on the fifth message in that window.'
    },
    crosschannel: {
      title: 'Crosschannel filter',
      summary: 'Catches rapid channel hopping above the allowed hop count.',
      detects: 'Distinct channel changes by one member inside the window. It triggers when the member exceeds the allowed hop count, deletes the tracked messages, and applies the configured actions.',
      misses: 'Spam in one channel (use the spam filter), slow channel hopping, and members who are exempt.',
      tune: 'Allowing 3 hops in 4 seconds is a safe default. Raise the window if legitimate users switch channels quickly.',
      example: 'With 3 allowed hops in 4 seconds, posting in #general, #memes, #off-topic, then #chat triggers on the fourth channel.'
    },
    gore: {
      title: 'Gore filter',
      summary: 'Scans image attachments and linked images with a local AI model and flags graphic violence or gore.',
      detects: 'PNG, JPEG, WebP, and GIF attachments, plus image links and image embeds. The detector returns a gore confidence score and compares it with your threshold.',
      misses: 'Images behind webpage content, files over 10 MB, private-network links, and graphic content the model does not recognize. It is not a CSAM scanner.',
      tune: 'Start at 85%. Lower it to catch more graphic images at the cost of more false positives. Raise it if safe images are being deleted.',
      example: 'At 85%, an image scored 92% is deleted and logged; an image scored 60% is left alone.'
    }
  };

  let am = { enabled: false };
  let filters = [];
  let regexes = [];
  let exemptions = [];
  let strikes = [];
  let channels = [];
  let roles = [];

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (!el) return;
    el.dataset.disabled = String(!on);
    el.classList.toggle('on', on);
  }

  function channelOptions(selected) {
    let h = '<option value="">None</option>';
    for (const ch of channels) {
      h += `<option value="${esc(ch.id)}" ${ch.id === selected ? 'selected' : ''}>#${esc(ch.name)}</option>`;
    }
    return h;
  }

  function roleOptions(selected, emptyLabel = 'Select role...') {
    let h = `<option value="">${esc(emptyLabel)}</option>`;
    for (const r of roles) {
      h += `<option value="${esc(r.id)}" ${r.id === selected ? 'selected' : ''}>@${esc(r.name)}</option>`;
    }
    return h;
  }

  function normalizeActions(actions, legacy) {
    let list = Array.isArray(actions) ? actions.slice() : [];
    if (!list.length && legacy && legacy !== 'delete') list = [legacy];
    list = list.map(a => String(a || '').toLowerCase()).filter(a => ACTION_ORDER.includes(a));
    if (list.includes('ban')) list = list.filter(a => a === 'warn' || a === 'ban');
    else if (list.includes('kick')) list = list.filter(a => a === 'warn' || a === 'kick');
    return ACTION_ORDER.filter(a => list.includes(a));
  }

  function configActions() {
    return normalizeActions(am.punishments, am.punishment);
  }

  function filterActions(f) {
    return f?.punishmentsOverride
      ? normalizeActions(f.punishments)
      : configActions();
  }

  function filterDelete(f) {
    if (f?.deleteMessage === true || f?.deleteMessage === false) return f.deleteMessage;
    return am.deleteMessage !== false;
  }

  function actionChecks(scope, selected, disabled) {
    const dataAttr = scope === 'config' ? 'data-am-action' : 'data-filter-action';
    return ACTION_ORDER.map(action => `
      <label class="automod-check">
        <input type="checkbox" ${dataAttr}="${action}" ${selected.includes(action) ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
        <span>${esc(ACTION_LABELS[action])}</span>
      </label>`).join('');
  }

  function selectedIn(container, selector) {
    return [...container.querySelectorAll(selector)]
      .filter(input => input.checked)
      .map(input => input.dataset.amAction || input.dataset.filterAction);
  }

  function enforceActionRules(container, selector, changed) {
    const boxes = [...container.querySelectorAll(selector)];
    const byAction = Object.fromEntries(boxes.map(box => [
      box.dataset.amAction || box.dataset.filterAction,
      box
    ]));
    if (byAction[changed]?.checked) {
      if (changed === 'ban') {
        if (byAction.kick) byAction.kick.checked = false;
        if (byAction.timeout) byAction.timeout.checked = false;
      } else if (changed === 'kick') {
        if (byAction.ban) byAction.ban.checked = false;
        if (byAction.timeout) byAction.timeout.checked = false;
      } else if (changed === 'timeout') {
        if (byAction.ban) byAction.ban.checked = false;
        if (byAction.kick) byAction.kick.checked = false;
      }
    }
    return selectedIn(container, selector);
  }

  function guideHidden() {
    try { return localStorage.getItem(GUIDE_KEY) === '1'; } catch { return false; }
  }

  function setGuideHidden(hidden) {
    try { localStorage.setItem(GUIDE_KEY, hidden ? '1' : '0'); } catch { /* storage can be unavailable */ }
    renderGuide();
  }

  async function loadAll() {
    const [cfgRes, tgtRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) return false;
    const cfg = cfgRes.config || {};
    am = cfg.automodConfig || null;
    if (!am) {
      const ensured = await api('/api/data/guild-automod-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, config: {} }),
      });
      if (!ensured.ok) return false;
      am = ensured.config || { enabled: false };
    }
    if (!Array.isArray(am.punishments)) am.punishments = [];
    if (am.deleteMessage === undefined) am.deleteMessage = true;
    filters = (am.filters || []).map(f => ({
      ...f,
      punishments: Array.isArray(f.punishments) ? f.punishments : [],
      punishmentsOverride: Boolean(f.punishmentsOverride),
    }));
    regexes = am.regexes || [];
    exemptions = am.exemptions || [];
    strikes = am.strikeConfig || [];
    const targets = tgtRes.ok ? tgtRes : {};
    channels = (targets.channels || []).filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
    roles = targets.roles || [];
    return true;
  }

  if (!(await loadAll())) {
    showMsg('Failed to load automod config.');
    return;
  }

  async function saveConfig(patch) {
    const r = await api('/api/data/guild-automod-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (r.ok) {
      Object.assign(am, patch);
      if (r.config) Object.assign(am, r.config);
      showSaved();
      return true;
    }
    toast(r.error || 'Failed to save.', 'error');
    return false;
  }

  window._toggleAutomod = async (key, el) => {
    if (key !== 'enabled') return;
    const ok = await saveConfig({ enabled: !am.enabled });
    if (ok) renderAll();
    else setToggle('toggle-automod', am.enabled);
  };

  function renderGuide() {
    const el = document.getElementById('automod-guide');
    if (!el) return;
    if (guideHidden()) {
      el.innerHTML = `
        <div class="card" style="margin-bottom:var(--sp-6)">
          <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);flex-wrap:wrap">
            <div>
              <div class="automod-guide-title">Automod setup guide is hidden</div>
              <div class="automod-help">Reopen it whenever you want the setup checklist and filter explanations.</div>
            </div>
            <button class="btn btn-sm btn-secondary" id="automod-guide-show">Show guide</button>
          </div>
        </div>`;
      el.querySelector('#automod-guide-show').onclick = () => setGuideHidden(false);
      return;
    }

    el.innerHTML = `
      <div class="card automod-guide">
        <div class="automod-guide-head">
          <div>
            <div class="automod-guide-title">How Automod works</div>
            <div class="automod-guide-desc">Content filters stop at the first match; crosschannel is tracked separately. Cassie logs the trigger, deletes when enabled, and applies the configured actions. Strike thresholds can add one extra action.</div>
          </div>
          <button class="btn btn-sm btn-ghost" id="automod-guide-hide">Hide guide</button>
        </div>
        <div class="automod-guide-steps">
          <div class="automod-guide-step"><strong>1. Turn it on</strong><span>Enable Automod and choose a log channel so moderation actions are visible.</span></div>
          <div class="automod-guide-step"><strong>2. Add filters</strong><span>Start with invites, links, mass mentions, and crosschannel. Add keyword or caps only after tuning.</span></div>
          <div class="automod-guide-step"><strong>3. Pick actions</strong><span>Actions stack: Warn plus Timeout is valid. Ban replaces Kick and Timeout. Deletion is a separate toggle.</span></div>
          <div class="automod-guide-step"><strong>4. Exempt staff</strong><span>Administrators and Manage Messages are ignored. Add role or channel exemptions for other trusted members.</span></div>
          <div class="automod-guide-step"><strong>5. Optional strikes</strong><span>Strikes add an action at thresholds. Max strikes bans by default unless a threshold defines a different action.</span></div>
        </div>
        <div class="automod-inline-note">Changes save automatically. Crosschannel reads its config with a short cache, so it can take up to 10 seconds to apply. Other filters use fresh config on the next message.</div>
      </div>`;
    el.querySelector('#automod-guide-hide').onclick = () => setGuideHidden(true);
  }

  function renderWarnings() {
    const el = document.getElementById('automod-warnings');
    const badge = document.getElementById('automod-master-badge');
    const desc = document.getElementById('automod-master-desc');
    if (!el) return;

    const active = filters.filter(f => f.enabled && CORE_FILTERS.includes(f.type));
    if (badge) {
      badge.className = `badge badge-${am.enabled ? 'green' : 'red'}`;
      badge.textContent = am.enabled ? 'Active' : 'Paused';
    }
    if (desc) {
      desc.textContent = am.enabled
        ? `${active.length} filter${active.length === 1 ? '' : 's'} enabled${am.logChannelId ? '' : '; no log channel set'}.`
        : 'Automod is paused. No filters run until the master switch is on.';
    }

    const warnings = [];
    if (!am.enabled) warnings.push(['danger', 'Automod is paused. Enable it before configuring filters, or the saved rules will not run.']);
    if (am.enabled && active.length === 0) warnings.push(['', 'Automod is enabled, but no filters are enabled. Add at least one filter to protect the server.']);
    if (am.enabled && !am.logChannelId) warnings.push(['', 'No log channel is selected. Automod actions will happen without a moderation log.']);
    const timeoutFilters = active.filter(f => {
      if (!filterActions(f).includes('timeout')) return false;
      const duration = f.punishmentsOverride ? (f.punishmentDuration ?? am.punishmentDuration) : am.punishmentDuration;
      return !duration;
    });
    if (timeoutFilters.length) warnings.push(['info', `Timeout has no duration for ${timeoutFilters.map(f => f.type).join(', ')}. Cassie will use the 1 hour default.`]);

    for (const f of active) {
      const info = FILTER_INFO[f.type];
      if (f.type === 'keyword' && !(f.blacklisted || []).length) warnings.push(['', 'The keyword filter is enabled but has no blocked words.']);
      if (f.type === 'links' && !(f.whitelisted || []).length) warnings.push(['', 'The links filter is enabled with an empty allowlist. Every link will trigger it.']);
      if (info && ['caps', 'massmention', 'spam'].includes(f.type) && !f.threshold) warnings.push(['info', `${info.title} is using its default threshold.`]);
    }

    if (active.some(f => f.type === 'gore')) warnings.push(['info', 'The gore filter scans attachments and linked images locally. The detector must be running or image checks are skipped.']);
    if (am.strikesEnabled && strikes.length === 0) warnings.push(['info', `Strike tracking is on with no thresholds. Members will be banned at ${am.maxStrikes || 5} strikes.`]);
    if (am.strikesEnabled && strikes.some(s => s.strikes > (am.maxStrikes || 5))) warnings.push(['', 'One or more strike thresholds are above Max strikes and will never run because the max-strike ban happens first.']);
    if (filters.some(f => ADVANCED_FILTERS.includes(f.type))) warnings.push(['danger', 'One or more legacy advanced filters are saved but have no backend implementation. They are listed at the bottom for removal.']);

    el.innerHTML = warnings.length
      ? `<div class="automod-warnings">${warnings.map(([tone, text]) => `<div class="automod-warning ${tone}">${esc(text)}</div>`).join('')}</div>`
      : '';
  }

  function renderConfig() {
    const el = document.getElementById('automod-config');
    if (!el) return;
    const actions = configActions();
    el.innerHTML = `
      <div class="automod-config-block">
        <div class="automod-config-block-title">Log channel</div>
        <div class="automod-config-block-desc">Automod detections and actions are sent here. Pick a private staff channel.</div>
        <select class="input" id="am-log" style="width:min(100%, 320px)" data-tooltip="Channel where automod actions are logged.">
          ${channelOptions(am.logChannelId)}
        </select>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Default actions</div>
        <div class="automod-config-block-desc">These actions apply when a filter does not set its own. Warn can combine with Timeout, Kick, or Ban. Ban replaces Kick and Timeout.</div>
        <div class="automod-check-row">${actionChecks('config', actions, false)}</div>
        <div class="automod-field" style="max-width:240px;margin-top:var(--sp-3)">
          <label for="am-punish-duration">Timeout duration (seconds)</label>
          <input type="number" class="input" id="am-punish-duration" min="0" max="2419200" step="60"
            value="${am.punishmentDuration || 0}" placeholder="3600"
            data-tooltip="Timeout length in seconds. 0 uses the 1 hour default.">
        </div>
        <div class="automod-help">Timeout is applied only when Timeout is selected and the member can be timed out.</div>
      </div>

      <div class="automod-config-block">
        <div class="toggle-row">
          <div class="toggle-info">
            <div class="toggle-label">Delete offending message</div>
            <div class="toggle-desc">Delete is separate from member actions. It can be overridden per filter.</div>
          </div>
          <div class="toggle" id="am-delete" data-disabled="${!am.deleteMessage}" data-tooltip="Delete the triggering message independently of the member punishment."></div>
        </div>
        <div class="automod-help">Crosschannel deletes its tracked messages only when deletion is on. Deleting does not undo a warn, timeout, kick, or ban.</div>
      </div>

      <div class="automod-config-block">
        <div class="toggle-row">
          <div class="toggle-info">
            <div class="toggle-label">Strike system</div>
            <div class="toggle-desc">Track repeat violations and add an escalation action at thresholds.</div>
          </div>
          <div class="toggle" id="am-strikes-enabled" data-disabled="${!am.strikesEnabled}" data-tooltip="Track strikes for automod violations and apply escalation thresholds."></div>
        </div>
        <div class="automod-filter-grid">
          <div class="automod-field">
            <label for="am-max-strikes">Max strikes</label>
            <input type="number" class="input" id="am-max-strikes" min="1" max="50" value="${am.maxStrikes || 5}" data-tooltip="At this strike count the member is banned unless a threshold defines another action.">
          </div>
          <div class="automod-field">
            <label for="am-decay">Strike decay (hours)</label>
            <input type="number" class="input" id="am-decay" min="0" max="8760" value="${am.strikeDecayHours ?? 168}" data-tooltip="Hours without a new strike before active strikes reset. 0 disables decay.">
          </div>
        </div>
        <div class="automod-help">Strike actions stack with the filter's actions. Max strikes acts as a fallback ban when no threshold matches.</div>
      </div>`;

    setToggle('am-delete', am.deleteMessage);
    setToggle('am-strikes-enabled', am.strikesEnabled);

    el.querySelector('#am-log').onchange = function () { saveConfig({ logChannelId: this.value || null }).then(renderAll); };
    el.querySelectorAll('[data-am-action]').forEach(box => {
      box.onchange = async function () {
        const selected = enforceActionRules(el, '[data-am-action]', this.dataset.amAction);
        await saveConfig({ punishments: selected });
        renderAll();
      };
    });
    el.querySelector('#am-punish-duration').onchange = function () {
      saveConfig({ punishmentDuration: Number(this.value) || 0 }).then(renderAll);
    };
    el.querySelector('#am-delete').onclick = async function () {
      await saveConfig({ deleteMessage: !am.deleteMessage });
      renderAll();
    };
    el.querySelector('#am-strikes-enabled').onclick = async function () {
      await saveConfig({ strikesEnabled: !am.strikesEnabled });
      renderAll();
    };
    el.querySelector('#am-max-strikes').onchange = function () {
      saveConfig({ maxStrikes: Number(this.value) || 5 }).then(renderAll);
    };
    el.querySelector('#am-decay').onchange = function () {
      saveConfig({ strikeDecayHours: Number(this.value) || 0 }).then(renderAll);
    };
  }

  const openFilterDetails = new Set();

  async function filterAction(payload) {
    const r = await api('/api/data/guild-automod-filters', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); }
    else {
      toast(r.error || 'Failed.', 'error');
      await refresh();
    }
  }

  function renderFilterCard(f) {
    const info = FILTER_INFO[f.type] || { title: f.type, summary: '', detects: '', misses: '', tune: '', example: '' };
    const isCross = f.type === 'crosschannel';
    const isKeyword = f.type === 'keyword';
    const isLinks = f.type === 'links';
    const isSpam = f.type === 'spam';
    const isCaps = f.type === 'caps';
    const isMass = f.type === 'massmention';
    const isGore = f.type === 'gore';
    const useDefault = !f.punishmentsOverride;
    const actions = filterActions(f);
    const deleteMode = f.deleteMessage === true ? 'on' : f.deleteMessage === false ? 'off' : 'inherit';
    const inheritedDelete = am.deleteMessage !== false ? 'Delete' : 'Keep';

    return `
      <div class="automod-filter-card" data-filter-card="${esc(f.type)}">
        <div class="automod-filter-head">
          <div style="min-width:0">
            <div class="automod-filter-title">${esc(info.title)}</div>
            <div class="automod-filter-summary">${esc(info.summary)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:var(--sp-2)">
            <span class="badge badge-${f.enabled ? 'green' : 'red'}">${f.enabled ? 'Enabled' : 'Disabled'}</span>
            <div class="toggle${f.enabled ? ' on' : ''}" data-filter-toggle="${esc(f.type)}" data-disabled="${!f.enabled}" data-tooltip="Enable or disable the ${esc(f.type)} filter."></div>
          </div>
        </div>

        <div class="automod-badge-row">
          <span class="badge badge-blue">${isCross ? 'Channel hopping' : isGore ? 'Image attachment' : 'Message content'}</span>
          ${isCross ? '<span class="badge badge-yellow">Deletes tracked messages</span>' : ''}
          ${f.type === 'keyword' ? '<span class="badge badge-yellow">Needs blocked words</span>' : ''}
          ${isGore ? '<span class="badge badge-yellow">Local AI image scan</span>' : ''}
          ${isLinks && !(f.whitelisted || []).length ? '<span class="badge badge-yellow">Empty allowlist: all links trigger</span>' : ''}
        </div>

        <div class="automod-filter-grid">
          ${(isCaps || isMass || isSpam || isCross || isGore) ? `
            <div class="automod-field">
              <label>${isCross ? 'Allowed channel hops' : isCaps ? 'Minimum letters' : isGore ? 'Gore confidence threshold (%)' : 'Message count'}</label>
              <input type="number" class="input" data-filter-threshold="${esc(f.type)}" value="${f.threshold ?? ''}" min="${isGore ? 50 : isCaps || isMass || isSpam ? 2 : 1}" max="${isCross ? 50 : isCaps ? 1000 : isGore ? 99 : 100}" data-tooltip="${isCross ? 'The filter triggers when this many channel hops are exceeded inside the window.' : isGore ? 'Images scored at or above this confidence are deleted and logged.' : 'Value that triggers this filter.'}">
            </div>` : ''}
          ${(isSpam || isCross) ? `
            <div class="automod-field">
              <label>Window (seconds)</label>
              <input type="number" class="input" data-filter-window="${esc(f.type)}" value="${f.window ?? (isCross ? 4 : 5)}" min="1" max="300" data-tooltip="Time window used to count messages or channel changes.">
            </div>` : ''}
          ${isCross ? `
            <div class="automod-field">
              <label>Offender role</label>
              <select class="input" data-filter-role="${esc(f.type)}" data-tooltip="Optional role added to members caught by this filter.">${roleOptions(f.offenderRoleId, 'None')}</select>
            </div>
            <div class="automod-field">
              <label>Log attachments</label>
              <select class="input" data-filter-attachments="${esc(f.type)}" data-tooltip="Include capped attachments in deleted-message logs.">
                <option value="1" ${f.logAttachments !== false ? 'selected' : ''}>Yes</option>
                <option value="0" ${f.logAttachments === false ? 'selected' : ''}>No</option>
              </select>
            </div>` : ''}
          ${isKeyword ? `
            <div class="automod-field automod-field-wide">
              <label>Blocked words or phrases (comma separated)</label>
              <input class="input" data-filter-black="${esc(f.type)}" value="${esc((f.blacklisted || []).join(', '))}" data-tooltip="Words that trigger this filter.">
            </div>
            <div class="automod-field automod-field-wide">
              <label>Whitelisted words (comma separated)</label>
              <input class="input" data-filter-white="${esc(f.type)}" value="${esc((f.whitelisted || []).join(', '))}" data-tooltip="Words removed before checking the blocked list.">
            </div>` : ''}
          ${isLinks ? `
            <div class="automod-field automod-field-wide">
              <label>Allowed domains (comma separated)</label>
              <input class="input" data-filter-white="${esc(f.type)}" value="${esc((f.whitelisted || []).join(', '))}" data-tooltip="Domains that are allowed. Leave empty to block every link.">
            </div>` : ''}
        </div>

        <details class="automod-details" data-filter-details="${esc(f.type)}" ${openFilterDetails.has(f.type) ? 'open' : ''}>
          <summary>How this filter works</summary>
          <div class="automod-details-body">
            <div><strong>Detects:</strong> ${esc(info.detects)}</div>
            <div><strong>Does not detect:</strong> ${esc(info.misses)}</div>
            <div><strong>How to tune it:</strong> ${esc(info.tune)}</div>
            <div><strong>Example:</strong> ${esc(info.example)}</div>
          </div>
        </details>

        <div class="automod-actions-row">
          <div>
            <label class="automod-check" style="margin-bottom:var(--sp-2)">
              <input type="checkbox" data-filter-default="${esc(f.type)}" ${useDefault ? 'checked' : ''}>
              <span>Use server default actions</span>
            </label>
            <div class="automod-check-row">${actionChecks('filter', actions, useDefault)}</div>
          </div>
          <div class="automod-field" style="min-width:180px;max-width:240px">
            <label>Timeout duration (custom actions only)</label>
            <input type="number" class="input" data-filter-duration="${esc(f.type)}" value="${useDefault ? '' : (f.punishmentDuration ?? '')}" min="0" max="2419200" placeholder="${am.punishmentDuration || 3600}" data-tooltip="Overrides the server timeout duration for this filter. Only used with custom actions." ${useDefault ? 'disabled' : ''}>
          </div>
          <div class="automod-field" style="min-width:180px;max-width:240px">
            <label>Message deletion</label>
            <select class="input" data-filter-delete="${esc(f.type)}" data-tooltip="Use the server default, always delete, or never delete for this filter.">
              <option value="inherit" ${deleteMode === 'inherit' ? 'selected' : ''}>Use server default (${esc(inheritedDelete)})</option>
              <option value="on" ${deleteMode === 'on' ? 'selected' : ''}>Always delete</option>
              <option value="off" ${deleteMode === 'off' ? 'selected' : ''}>Never delete</option>
            </select>
          </div>
          <button class="btn btn-sm btn-ghost del-btn" data-filter-remove="${esc(f.type)}" data-tooltip="Remove this filter and its settings.">Remove</button>
        </div>

        <div class="automod-help" style="margin-top:var(--sp-2)">
          ${useDefault
            ? `Inheriting: ${configActions().map(a => ACTION_LABELS[a]).join(' + ') || 'no member action'} · ${am.deleteMessage ? 'Delete' : 'Keep'} message.`
            : `Custom actions: ${actions.map(a => ACTION_LABELS[a]).join(' + ') || 'no member action'} · ${filterDelete(f) ? 'Delete' : 'Keep'} message.`}
        </div>
        ${isCross ? '<div class="automod-help">Crosschannel also adds the optional offender role after the message actions. Ban and kick skip the role.</div>' : ''}
      </div>`;
  }

  function renderFilters() {
    const el = document.getElementById('automod-filters');
    if (!el) return;

    el.querySelectorAll('[data-filter-details]').forEach(details => {
      const type = details.dataset.filterDetails;
      if (details.open) openFilterDetails.add(type);
      else openFilterDetails.delete(type);
    });

    const coreFilters = filters.filter(f => CORE_FILTERS.includes(f.type));
    const usedTypes = new Set(coreFilters.map(f => f.type));
    const available = CORE_FILTERS.filter(t => !usedTypes.has(t));
    let html = '';
    if (available.length) {
      html += `<div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-4);flex-wrap:wrap">
        <select class="input" id="amf-new" style="width:200px" data-tooltip="Choose a fully implemented message filter to add.">
          ${available.map(t => `<option value="${esc(t)}">${esc(FILTER_INFO[t]?.title || t)}</option>`).join('')}
        </select>
        <button class="btn btn-secondary btn-sm" id="amf-add" data-tooltip="Add the selected filter.">Add Filter</button>
        <span class="automod-help">Keyword filters start disabled until you add words.</span>
      </div>`;
    }
    if (!coreFilters.length) {
      html += '<div class="automod-list-empty">No filters configured. Add one above to start filtering messages.</div>';
    }
    html += coreFilters.map(renderFilterCard).join('');
    el.innerHTML = html;

    const addBtn = el.querySelector('#amf-add');
    if (addBtn) {
      addBtn.onclick = () => {
        const type = el.querySelector('#amf-new').value;
        filterAction({
          action: 'add',
          type,
          enabled: type !== 'keyword',
          ...(type === 'keyword' ? { blacklisted: [] } : {}),
        });
      };
    }

    el.querySelectorAll('[data-filter-toggle]').forEach(t => {
      t.onclick = async function () {
        const type = this.dataset.filterToggle;
        const f = filters.find(x => x.type === type);
        if (!f) return;
        if (type === 'keyword' && !f.enabled && !(f.blacklisted || []).length) {
          toast('Add at least one blocked keyword before enabling this filter.', 'error');
          return;
        }
        await filterAction({ action: 'toggle', type, enabled: !f.enabled });
      };
    });

    el.querySelectorAll('[data-filter-threshold]').forEach(inp => {
      inp.onchange = function () {
        if (this.value === '') return;
        filterAction({ action: 'add', type: this.dataset.filterThreshold, threshold: Number(this.value) });
      };
    });
    el.querySelectorAll('[data-filter-window]').forEach(inp => {
      inp.onchange = function () {
        if (this.value === '') return;
        filterAction({ action: 'add', type: this.dataset.filterWindow, window: Number(this.value) });
      };
    });
    el.querySelectorAll('[data-filter-role]').forEach(sel => {
      sel.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.filterRole, offenderRoleId: this.value || null });
      };
    });
    el.querySelectorAll('[data-filter-attachments]').forEach(sel => {
      sel.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.filterAttachments, logAttachments: this.value === '1' });
      };
    });
    el.querySelectorAll('[data-filter-black]').forEach(inp => {
      inp.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.filterBlack, blacklisted: this.value.split(',').map(s => s.trim()).filter(Boolean) });
      };
    });
    el.querySelectorAll('[data-filter-white]').forEach(inp => {
      inp.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.filterWhite, whitelisted: this.value.split(',').map(s => s.trim()).filter(Boolean) });
      };
    });
    el.querySelectorAll('[data-filter-duration]').forEach(inp => {
      inp.onchange = function () {
        const value = this.value === '' ? null : Number(this.value);
        filterAction({ action: 'add', type: this.dataset.filterDuration, punishmentDuration: value });
      };
    });
    el.querySelectorAll('[data-filter-delete]').forEach(sel => {
      sel.onchange = function () {
        const value = this.value === 'inherit' ? null : this.value === 'on';
        filterAction({ action: 'add', type: this.dataset.filterDelete, deleteMessage: value });
      };
    });
    el.querySelectorAll('[data-filter-default]').forEach(box => {
      box.onchange = function () {
        const type = this.dataset.filterDefault;
        const f = filters.find(x => x.type === type);
        if (!f) return;
        if (this.checked) {
          filterAction({ action: 'add', type, punishmentsOverride: false });
        } else {
          filterAction({ action: 'add', type, punishmentsOverride: true, punishments: filterActions(f) });
        }
      };
    });
    el.querySelectorAll('[data-filter-card]').forEach(card => {
      card.querySelectorAll('[data-filter-action]').forEach(box => {
        box.onchange = function () {
          const selected = enforceActionRules(card, '[data-filter-action]', this.dataset.filterAction);
          filterAction({
            action: 'add',
            type: card.dataset.filterCard,
            punishmentsOverride: true,
            punishments: selected,
          });
        };
      });
    });
    el.querySelectorAll('[data-filter-remove]').forEach(btn => {
      btn.onclick = async function () {
        const type = this.dataset.filterRemove;
        if (!(await confirmAsync('Remove Filter', `Remove the <strong>${esc(type)}</strong> filter?`))) return;
        openFilterDetails.delete(type);
        filterAction({ action: 'remove', type });
      };
    });
  }

  async function regexAction(payload) {
    const r = await api('/api/data/guild-automod-regex', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function renderRegex() {
    const el = document.getElementById('automod-regex');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap">
        <input class="input" id="amrx-name" maxlength="60" placeholder="Rule name" style="width:150px" data-tooltip="A short label to identify this regex rule.">
        <input class="input" id="amrx-pattern" maxlength="500" placeholder="Regex pattern" style="flex:1;min-width:200px" data-tooltip="JavaScript regular expression tested against message content.">
        <button class="btn btn-secondary btn-sm" id="amrx-add" data-tooltip="Add this custom pattern to automod.">Add Regex</button>
      </div>
      <div class="automod-help" style="margin-bottom:var(--sp-3)">Regex rules use the server default actions and deletion setting. They do not have per-rule actions.</div>
      ${!regexes.length ? '<div class="automod-list-empty">No custom regex rules. Add a pattern above only if the built-in filters cannot express the rule.</div>' : ''}
      ${regexes.map(r => `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;align-items:center">
            <strong style="min-width:100px">${esc(r.name)}</strong>
            <code style="flex:1;min-width:200px">${esc(r.pattern)}</code>
            <span class="badge badge-${r.enabled ? 'green' : 'red'}">${r.enabled ? 'Enabled' : 'Disabled'}</span>
            <button class="btn btn-sm btn-ghost" data-rx-toggle="${esc(r.name)}" data-rx-enabled="${r.enabled ? 1 : 0}" data-tooltip="Enable or disable this regex rule.">${r.enabled ? 'Disable' : 'Enable'}</button>
            <button class="btn btn-sm btn-ghost del-btn" data-rx-remove="${esc(r.name)}" data-tooltip="Remove this regex rule.">Remove</button>
          </div>
        </div>`).join('')}`;

    el.querySelector('#amrx-add').onclick = () => {
      const name = el.querySelector('#amrx-name').value.trim();
      const pattern = el.querySelector('#amrx-pattern').value.trim();
      if (!name || !pattern) { toast('Name and pattern are required.', 'error'); return; }
      try { new RegExp(pattern); } catch { toast('Invalid regex pattern.', 'error'); return; }
      regexAction({ action: 'add', name, pattern });
    };
    el.querySelectorAll('[data-rx-toggle]').forEach(btn => {
      btn.onclick = function () {
        regexAction({ action: 'toggle', name: this.dataset.rxToggle, enabled: this.dataset.rxEnabled !== '1' });
      };
    });
    el.querySelectorAll('[data-rx-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Regex', `Remove regex rule <strong>${esc(this.dataset.rxRemove)}</strong>?`))) return;
        regexAction({ action: 'remove', name: this.dataset.rxRemove });
      };
    });
  }

  async function exemptionAction(payload) {
    const r = await api('/api/data/guild-automod-exemption', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function targetLabel(e) {
    if (e.targetType === 'channel') {
      const ch = channels.find(c => c.id === e.targetId);
      return '#' + (ch ? ch.name : e.targetId);
    }
    if (e.targetType === 'user') return e.targetId;
    const r = roles.find(x => x.id === e.targetId);
    return '@' + (r ? r.name : e.targetId);
  }

  function renderExemptions() {
    const el = document.getElementById('automod-exemptions');
    if (!el) return;
    el.innerHTML = `
      <div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap">
        <select class="input" id="amex-type" style="width:120px" data-tooltip="Choose whether this exemption applies to a role, channel, or user.">
          <option value="role">Role</option>
          <option value="channel">Channel</option>
          <option value="user">User ID</option>
        </select>
        <select class="input" id="amex-role" style="width:220px" data-tooltip="Role that bypasses all automod filters.">${roleOptions()}</select>
        <select class="input" id="amex-channel" style="width:220px;display:none" data-tooltip="Channel where automod filters are skipped.">${channelOptions()}</select>
        <input class="input" id="amex-user" style="width:220px;display:none" placeholder="User ID" data-tooltip="User ID that bypasses all automod filters.">
        <button class="btn btn-secondary btn-sm" id="amex-add" data-tooltip="Roles, channels, and users added here bypass automod filters.">Add Exemption</button>
      </div>
      ${!exemptions.length ? '<div class="automod-list-empty">No exemptions. Roles, channels, and users added here bypass automod filters.</div>' : ''}
      ${exemptions.map(e => `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
            <strong>${esc(targetLabel(e))}</strong>
            <span class="badge badge-blue">${esc(e.targetType)}</span>
            <button class="btn btn-sm btn-ghost del-btn" data-ex-remove="${esc(e.targetId)}" data-ex-type="${esc(e.targetType)}" style="margin-left:auto" data-tooltip="Remove this automod exemption.">Remove</button>
          </div>
        </div>`).join('')}`;

    const typeSelect = el.querySelector('#amex-type');
    const roleSelect = el.querySelector('#amex-role');
    const channelSelect = el.querySelector('#amex-channel');
    const userInput = el.querySelector('#amex-user');
    typeSelect.onchange = function () {
      const type = this.value;
      roleSelect.style.display = type === 'role' ? '' : 'none';
      channelSelect.style.display = type === 'channel' ? '' : 'none';
      userInput.style.display = type === 'user' ? '' : 'none';
    };
    el.querySelector('#amex-add').onclick = () => {
      const type = typeSelect.value;
      const targetId = type === 'role' ? roleSelect.value : type === 'channel' ? channelSelect.value : userInput.value.trim();
      if (!targetId) { toast('Select or enter a target first.', 'error'); return; }
      exemptionAction({ action: 'add', targetId, targetType: type });
    };
    el.querySelectorAll('[data-ex-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Exemption', 'Remove this exemption?'))) return;
        exemptionAction({ action: 'remove', targetId: this.dataset.exRemove, targetType: this.dataset.exType });
      };
    });
  }

  async function strikeAction(payload) {
    const r = await api('/api/data/guild-automod-strikes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function renderStrikes() {
    const el = document.getElementById('automod-strikes');
    if (!el) return;
    el.innerHTML = `
      ${!am.strikesEnabled ? '<div class="automod-warning info" style="margin-bottom:var(--sp-3)">Strike tracking is off. Thresholds below are saved but will not run.</div>' : ''}
      <div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap">
        <input type="number" class="input" id="ams-strikes" placeholder="Strikes" min="1" max="50" style="width:90px" data-tooltip="Strike count that triggers this escalation.">
        <select class="input" id="ams-action" style="width:120px" data-tooltip="Action added when this strike count is reached.">${ACTION_ORDER.map(a => `<option value="${a}" ${a === 'timeout' ? 'selected' : ''}>${esc(ACTION_LABELS[a])}</option>`).join('')}</select>
        <input type="number" class="input" id="ams-duration" placeholder="Timeout seconds" min="0" max="2419200" style="width:150px" data-tooltip="Timeout duration for this threshold. Leave blank to inherit.">
        <button class="btn btn-secondary btn-sm" id="ams-add" data-tooltip="Add this strike threshold.">Add Escalation</button>
      </div>
      <div class="automod-help" style="margin-bottom:var(--sp-3)">At a matching strike count, the threshold action is added to the filter's actions. At max strikes, a ban is applied unless a threshold defines another action.</div>
      ${!strikes.length ? '<div class="automod-list-empty">No strike escalation configured. Add thresholds to escalate repeat violations.</div>' : ''}
      ${strikes.slice().sort((a, b) => a.strikes - b.strikes).map(s => {
        const supported = ACTION_ORDER.includes(s.action);
        return `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
            <strong>${s.strikes} strike${s.strikes === 1 ? '' : 's'}</strong>
            <span class="badge badge-${supported ? 'red' : 'yellow'}">${esc(s.action)}${supported ? '' : ' (unsupported)'}</span>
            ${s.action === 'timeout' && s.duration ? `<span style="color:var(--text-2)">${s.duration}s</span>` : ''}
            <button class="btn btn-sm btn-ghost del-btn" data-st-remove="${s.strikes}" style="margin-left:auto" data-tooltip="Remove this strike escalation.">Remove</button>
          </div>
        </div>`;
      }).join('')}`;

    const strikeActionSelect = el.querySelector('#ams-action');
    const strikeDuration = el.querySelector('#ams-duration');
    const syncStrikeDuration = () => {
      const isTimeout = strikeActionSelect.value === 'timeout';
      strikeDuration.disabled = !isTimeout;
      if (!isTimeout) strikeDuration.value = '';
    };
    strikeActionSelect.onchange = syncStrikeDuration;
    syncStrikeDuration();

    el.querySelector('#ams-add').onclick = () => {
      const count = parseInt(el.querySelector('#ams-strikes').value, 10);
      const action = strikeActionSelect.value;
      const durRaw = strikeDuration.value;
      if (!count || count < 1) { toast('Enter a strike count.', 'error'); return; }
      strikeAction({ action: 'add', strikes: count, strikeAction: action, duration: durRaw === '' ? null : Number(durRaw) });
    };
    el.querySelectorAll('[data-st-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Escalation', `Remove the escalation at <strong>${this.dataset.stRemove}</strong> strikes?`))) return;
        strikeAction({ action: 'remove', strikes: Number(this.dataset.stRemove) });
      };
    });
  }

  function renderAdvanced() {
    const el = document.getElementById('automod-advanced');
    if (!el) return;
    const saved = filters.filter(f => ADVANCED_FILTERS.includes(f.type));
    el.innerHTML = `
      <div class="automod-help" style="margin-bottom:var(--sp-3)">These filters are intentionally hidden from the add menu because the backend does not implement them yet. They cannot be enabled from this dashboard.</div>
      <div class="automod-advanced-list">
        ${ADVANCED_FILTERS.map(type => `<span class="automod-advanced-item">${esc(type)} <span>not available</span></span>`).join('')}
      </div>
      ${saved.length ? `
        <div style="margin-top:var(--sp-4)">
          <div class="automod-config-block-title">Saved legacy filters</div>
          ${saved.map(f => `
            <div class="item">
              <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap">
                <strong>${esc(f.type)}</strong>
                <span class="badge badge-yellow">saved but inactive</span>
                <button class="btn btn-sm btn-ghost del-btn" data-advanced-remove="${esc(f.type)}" style="margin-left:auto" data-tooltip="Remove this unsupported legacy filter.">Remove</button>
              </div>
            </div>`).join('')}
        </div>` : ''}`;

    el.querySelectorAll('[data-advanced-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Filter', `Remove the unsupported <strong>${esc(this.dataset.advancedRemove)}</strong> filter?`))) return;
        filterAction({ action: 'remove', type: this.dataset.advancedRemove });
      };
    });
  }

  async function refresh() {
    if (!(await loadAll())) return;
    renderAll();
  }

  function renderAll() {
    setToggle('toggle-automod', am.enabled);
    renderWarnings();
    renderGuide();
    renderConfig();
    renderFilters();
    renderRegex();
    renderExemptions();
    renderStrikes();
    renderAdvanced();
  }

  renderAll();
}
