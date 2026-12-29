// AI-assisted: guided automod dashboard with honest filter availability,
// multiple actions, per-filter overrides, warnings, and strike explanations.
export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync, emojiPickerAsync } = ctx;

  const CORE_FILTERS = ['keyword', 'caps', 'invites', 'links', 'massmention', 'mentions', 'spam', 'crosschannel', 'gore', 'aiimage', 'accountage', 'noavatar', 'nojoinmessage', 'reactions'];
  const ADVANCED_FILTERS = ['emoji', 'images', 'malicious', 'musicfiles', 'nicknames', 'nsfw', 'repetition', 'spoilers', 'walloftext'];
  // Join filters have no channel to post a notice in.
  const JOIN_FILTERS = ['accountage', 'noavatar', 'nojoinmessage'];
  const MENTION_LIMITS = { protectedRoleIds: 10, allowedRoleIds: 20 };
  const ACTION_ORDER = ['warn', 'timeout', 'kick', 'ban'];
  const ACTION_LABELS = { warn: 'Warn', timeout: 'Timeout', kick: 'Kick', ban: 'Ban' };
  const GUIDE_KEY = `cassie:automod-guide-hidden:${guildId}`;

  let emojis = [];
  let defaultEmojiCache = null;
  let defaultEmojiPromise = null;

  function loadDefaultEmojis() {
    if (defaultEmojiCache) return Promise.resolve(defaultEmojiCache);
    if (!defaultEmojiPromise) {
      defaultEmojiPromise = fetch('/api/data/emoji-data')
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          const list = Array.isArray(data?.emojis) && data.emojis.length ? data.emojis : [];
          defaultEmojiCache = list;
          return list;
        })
        .catch(() => {
          defaultEmojiCache = [];
          return [];
        });
    }
    return defaultEmojiPromise;
  }

  function flagImageHtml(emoji) {
    const points = [...String(emoji || '')].map(ch => ch.codePointAt(0));
    if (points.length !== 2) return '';
    if (!points.every(cp => cp >= 0x1F1E6 && cp <= 0x1F1FF)) return '';
    const code = points.map(cp => String.fromCharCode(cp - 0x1F1E6 + 97)).join('');
    return `<img src="https://flagcdn.com/w40/${code}.png" alt="${esc(emoji)}" style="width:20px;height:15px;object-fit:cover;border-radius:2px;vertical-align:middle">`;
  }

  function reactionChipHtml(value) {
    const raw = String(value || '');
    const custom = raw.match(/^<(a?):([^:>]+):(\d+)>$/);
    if (custom) {
      const ext = custom[1] ? 'gif' : 'png';
      return `<img src="https://cdn.discordapp.com/emojis/${custom[3]}.${ext}?size=24" alt="${esc(custom[2])}" style="width:18px;height:18px;vertical-align:middle">`;
    }
    return flagImageHtml(raw) || esc(raw);
  }

  function formatDurationShort(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!value) return '';
    const units = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]];
    const parts = [];
    let left = value;
    for (const [label, size] of units) {
      const amount = Math.floor(left / size);
      if (amount) {
        parts.push(`${amount}${label}`);
        left -= amount * size;
      }
    }
    return parts.join(' ');
  }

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
    mentions: {
      title: 'Protected mentions filter',
      summary: 'Blocks messages that mention protected roles unless the sender has an allowed role.',
      detects: 'Mentions of the protected roles, blocked by a native Discord AutoMod rule.',
      misses: 'Plain text role names and mentions by members with an allowed role. Discord also exempts administrators and members with Manage Server.',
      tune: 'Protect roles such as @Staff, then add the roles that may mention them. Up to 10 protected and 20 allowed roles.',
      example: 'With @Staff protected and @Helper allowed, a member without @Helper cannot mention @Staff.'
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
    },
    aiimage: {
      title: 'AI image filter',
      summary: 'Flags images that look AI-generated or AI-edited, using embedded generator metadata and optional detector services.',
      detects: 'Metadata tags such as Stable Diffusion, ComfyUI, AUTOMATIC1111, NovelAI, Midjourney, DALL-E, FLUX, and C2PA trainedAlgorithmicMedia. If configured, it also queries Sightengine (pixel-based, best accuracy), the bundled local ONNX detector (SMOGY, npm run ai-image-detector), or an Ollama model.',
      misses: 'Screenshots and re-saved images that strip metadata, and generators with no signature. Without a detector or Sightengine configured, detection relies on metadata only.',
      tune: 'Start at 80%. Metadata hits score 99% and common generator tags score 85%. For real accuracy set SIGHTENGINE_API_USER / SIGHTENGINE_API_SECRET (free tier), run the bundled local detector (SMOGY via AI_IMAGE_DETECTOR_URL), or set AI_IMAGE_OLLAMA_MODEL.',
      example: 'A raw Stable Diffusion export with a parameters chunk is deleted at 99%; an untagged screenshot is left alone unless Sightengine or a detector is configured.'
    },
    accountage: {
      title: 'Account age filter',
      summary: 'Removes newly created accounts that join the server before they reach the minimum age.',
      detects: 'Each new member\'s Discord account creation date when they join. Accounts younger than the configured number of days trigger the filter.',
      misses: 'Old accounts used for raids, accounts that joined before the filter was enabled, and members who are exempt.',
      tune: 'Start with 7 days and use Kick or Ban as the action. Raising the minimum blocks more throwaway accounts but can catch legitimate new users.',
      example: 'With a 7 day minimum, an account created 2 days ago is kicked as soon as it joins; an account created 30 days ago is left alone.'
    },
    noavatar: {
      title: 'No profile picture filter',
      summary: 'Flags new members who have not uploaded a custom profile picture.',
      detects: 'The avatar field on the member\'s Discord account when they join. Discord shows one of its default avatars when no custom image is set.',
      misses: 'Members who uploaded any custom image, members who joined before the filter was enabled, and exempt members.',
      tune: 'Use this with account age for raid-prone servers. Turn off "Match default avatars" if you only want to ignore Discord\'s built-in avatars.',
      example: 'A freshly created account with the default Discord avatar is caught on join; an account with any uploaded avatar is left alone.'
    },
    nojoinmessage: {
      title: 'No message after joining filter',
      summary: 'Punishes new members who do not send a message within the configured time after joining.',
      detects: 'A durable check scheduled when the member joins. Any message in the server cancels the check.',
      misses: 'Members who send a message anywhere before the timer expires, members who leave, and exempt members.',
      tune: 'Start with 1 hour. Use a longer window for quiet communities and a shorter window for raid waves.',
      example: 'With a 1 hour window, a member who never speaks is checked after one hour; one message cancels the check.'
    },
    reactions: {
      title: 'Banned reactions filter',
      summary: 'Removes banned emoji reactions and punishes the member who adds them.',
      detects: 'Reactions added to any message. Match by the emoji itself (🔞), a custom emoji name (poop), its ID, or the <:name:id> / :name: form.',
      misses: 'Reactions added before the filter was enabled, emoji picker aliases that differ from the emoji name, and members who are exempt.',
      tune: 'Add the exact emoji or custom emoji ID you want blocked. Enable "Remove reaction" so the bot can strip it; the member still gets the configured actions.',
      example: 'With 🔞 on the list, a member reacting with 🔞 has the reaction removed and receives the configured warning/timeout.'
    }
  };

  let am = { enabled: false };
  let filters = [];
  let regexes = [];
  let exemptions = [];
  let strikes = [];
  let channels = [];
  let roles = [];
  let roleOverrides = [];
  let inactivity = null;
  let inactivityExemptions = [];
  let inactivityScans = [];
  let jailConfig = null;

  const INACTIVITY_DEFAULTS = {
    enabled: false,
    thresholdDays: 14,
    scanIntervalDays: 7,
    banDeleteSeconds: 604800,
    exemptStaff: true,
    actionNotify: false,
    actionJail: false,
    actionKick: false,
    actionBan: false,
    logDisabled: false,
    logChannelId: null,
    notifyTemplate: null,
    ignoreChannelIds: [],
  };

  function inact() {
    return {
      ...INACTIVITY_DEFAULTS,
      ...(inactivity || {}),
      ignoreChannelIds: inactivity?.ignoreChannelIds || [],
    };
  }

  function fmtDate(value) {
    if (!value) return '—';
    try { return new Date(value).toLocaleString(); } catch { return '—'; }
  }

  // Snap a number input to its declared min/max so 0/negative values never stick.
  function clampInput(el, fallback) {
    const min = Number(el.min);
    const max = Number(el.max);
    let v = String(el.value).trim() === '' ? fallback : Math.floor(Number(el.value));
    if (!Number.isFinite(v)) v = fallback;
    if (Number.isFinite(min)) v = Math.max(min, v);
    if (Number.isFinite(max)) v = Math.min(max, v);
    el.value = v;
    return v;
  }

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

  const LOG_DISABLED = '__off__';

  // Log routing: '' = server default, '__off__' = do not log, else a channel id.
  function logChannelOptions(selected, disabled) {
    let h = `<option value="" ${!disabled && !selected ? 'selected' : ''}>Server default</option>`;
    h += `<option value="${LOG_DISABLED}" ${disabled ? 'selected' : ''}>Don't log</option>`;
    for (const ch of channels) {
      h += `<option value="${esc(ch.id)}" ${!disabled && selected === ch.id ? 'selected' : ''}>#${esc(ch.name)}</option>`;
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

  const OVERRIDE_MODES = {
    exempt: 'Exempt (bypass)',
    only: 'Only this role',
    allow: 'Allowed domains',
  };

  function overrideModes(scopeKey) {
    return scopeKey === 'links' ? ['exempt', 'only', 'allow'] : ['exempt', 'only'];
  }

  function roleLabel(id) {
    const r = roles.find(x => x.id === id);
    return r ? '@' + r.name : id;
  }

  function overridesFor(scopeKey) {
    return roleOverrides.filter(o => o.filterType === scopeKey);
  }

  function renderRoleOverrides(scopeKey) {
    const modes = overrideModes(scopeKey);
    const rows = overridesFor(scopeKey).map(r => `
      <div class="automod-override-row" style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-top:var(--sp-2)">
        <span class="badge badge-blue">${esc(OVERRIDE_MODES[r.mode] || r.mode)}</span>
        <strong style="min-width:110px">${esc(roleLabel(r.roleId))}</strong>
        ${r.mode === 'allow' ? `<input class="input" style="flex:1;min-width:160px" data-override-values="${esc(scopeKey)}" data-override-role="${esc(r.roleId)}" value="${esc((r.values || []).join(', '))}" placeholder="allowed domains" data-tooltip="Domains this role may post, comma separated.">` : ''}
        <button class="btn btn-sm btn-ghost del-btn" data-override-remove="${esc(scopeKey)}" data-override-role="${esc(r.roleId)}" data-override-mode="${esc(r.mode)}" data-tooltip="Remove this role override.">Remove</button>
      </div>`).join('');
    return `
      <div class="automod-overrides" data-override-scope="${esc(scopeKey)}" style="margin-top:var(--sp-3)">
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <label style="margin:0;font-weight:600">Role overrides</label>
          <select class="input" data-override-new-mode style="width:170px" data-tooltip="How the role changes this filter.">${modes.map(m => `<option value="${m}">${esc(OVERRIDE_MODES[m])}</option>`).join('')}</select>
          <select class="input" data-override-new-role style="width:170px" data-tooltip="Role this override applies to.">${roleOptions('', 'Select role...')}</select>
          ${scopeKey === 'links' ? '<input class="input" data-override-new-values style="flex:1;min-width:150px" placeholder="domains (Allowed domains mode)" data-tooltip="Only used by the Allowed domains mode.">' : ''}
          <button class="btn btn-secondary btn-sm" data-override-add data-tooltip="Add this role override.">Add</button>
        </div>
        ${rows || '<div class="automod-list-empty" style="margin-top:var(--sp-2)">No role overrides. Everyone is subject to this filter.</div>'}
      </div>`;
  }

  async function roleOverrideAction(payload) {
    const r = await api('/api/data/guild-automod-role-overrides', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function wireRoleOverrides(container) {
    container.querySelectorAll('[data-override-add]').forEach(btn => {
      btn.onclick = function () {
        const scope = this.closest('.automod-overrides');
        if (!scope) return;
        const mode = scope.querySelector('[data-override-new-mode]').value;
        const roleId = scope.querySelector('[data-override-new-role]').value;
        const valuesEl = scope.querySelector('[data-override-new-values]');
        if (!roleId) { toast('Select a role.', 'error'); return; }
        if (mode === 'allow' && (!valuesEl || !valuesEl.value.trim())) {
          toast('Add at least one domain for the Allowed domains mode.', 'error');
          return;
        }
        const payload = { action: 'set', filterType: scope.dataset.overrideScope, roleId, mode };
        if (mode === 'allow') payload.values = valuesEl.value.split(',').map(s => s.trim()).filter(Boolean);
        roleOverrideAction(payload);
      };
    });
    container.querySelectorAll('[data-override-remove]').forEach(btn => {
      btn.onclick = function () {
        roleOverrideAction({
          action: 'remove',
          filterType: this.dataset.overrideRemove,
          roleId: this.dataset.overrideRole,
          mode: this.dataset.overrideMode,
        });
      };
    });
    container.querySelectorAll('[data-override-values]').forEach(inp => {
      inp.onchange = function () {
        roleOverrideAction({
          action: 'set',
          filterType: this.dataset.overrideValues,
          roleId: this.dataset.overrideRole,
          mode: 'allow',
          values: this.value.split(',').map(s => s.trim()).filter(Boolean),
        });
      };
    });
  }

  const NOTIFY_PINGS = [['none', 'No ping'], ['user', 'Offender'], ['role', 'Role'], ['here', '@here'], ['everyone', '@everyone']];

  function notifyPingOptions(selected) {
    return NOTIFY_PINGS.map(([value, label]) => `<option value="${value}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
  }

  function renderTriggerNotice(f) {
    const channelNotice = !JOIN_FILTERS.includes(f.type);
    const on = (channelNotice && f.notifyEnabled) || f.dmEnabled;
    return `
      <details class="automod-details" data-notice-details="${esc(f.type)}" ${openNoticeDetails.has(f.type) ? 'open' : ''}>
        <summary>${channelNotice ? 'Notices' : 'Direct message'}${on ? ' (on)' : ''}</summary>
        <div class="automod-details-body">
          ${channelNotice ? `
          <div class="automod-help" style="margin-bottom:var(--sp-2)">${f.type === 'crosschannel' ? 'Optionally replace the default crosschannel message with your own notice.' : 'Optionally post a message in the channel when this filter triggers.'}</div>
          <label class="automod-check" style="margin-bottom:var(--sp-2)">
            <input type="checkbox" data-notify-enabled="${esc(f.type)}" ${f.notifyEnabled ? 'checked' : ''}>
            <span>Send a notice in the channel</span>
          </label>
          <div class="automod-field automod-field-wide">
            <label>Message text</label>
            <input class="input" data-notify-message="${esc(f.type)}" maxlength="1000" value="${esc(f.notifyMessage || '')}" placeholder="e.g. {user}, no links here." data-tooltip="Placeholders: {user}, {channel}, {reason}.">
          </div>
          <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-2)">
            <div class="automod-field">
              <label>Ping</label>
              <select class="input" data-notify-ping="${esc(f.type)}" data-tooltip="Who to ping with the notice.">${notifyPingOptions(f.notifyPing || 'none')}</select>
            </div>
            <div class="automod-field">
              <label>Ping role (when Ping = Role)</label>
              <select class="input" data-notify-role="${esc(f.type)}" data-tooltip="Role to ping when Ping is set to Role.">${roleOptions(f.notifyRoleId, 'None')}</select>
            </div>
            <div class="automod-field">
              <label>Auto-delete after</label>
              <input type="text" class="input" data-notify-delete="${esc(f.type)}" value="${esc(formatDurationShort(f.notifyDeleteAfter))}" placeholder="0 = keep" data-tooltip="Delete the notice after this duration. Accepts seconds or units like 30s, 5m, 1h. Leave blank to keep it.">
            </div>
          </div>
          <label class="automod-check" style="margin-top:var(--sp-2)">
            <input type="checkbox" data-notify-ondelete="${esc(f.type)}" ${f.notifyOnlyOnDelete ? 'checked' : ''}>
            <span>Only send when the message is deleted</span>
          </label>
          <div style="border-top:1px solid var(--border);margin:var(--sp-3) 0"></div>` : ''}
          <label class="automod-check" style="margin-bottom:var(--sp-2)">
            <input type="checkbox" data-dm-enabled="${esc(f.type)}" ${f.dmEnabled ? 'checked' : ''}>
            <span>DM the offender before actions run</span>
          </label>
          <div class="automod-field automod-field-wide">
            <label>DM text</label>
            <input class="input" data-dm-message="${esc(f.type)}" maxlength="2000" value="${esc(f.dmMessage || '')}" placeholder="Automod in {guild}: {reason}. Action taken: {action}." data-tooltip="Placeholders: {guild}, {channel}, {reason}, {action}. Leave blank for the default message.">
          </div>
          <div class="automod-help" style="margin-top:var(--sp-1)">The DM is best-effort and is sent immediately before the configured actions. Discord may block it if the member has DMs closed.</div>
        </div>
      </details>`;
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
    roleOverrides = am.roleOverrides || [];
    inactivity = cfg.inactivityConfig || null;
    inactivityExemptions = inactivity?.exemptions || [];
    inactivityScans = cfg.inactivityScans || [];
    jailConfig = cfg.jailConfig || null;
    const targets = tgtRes.ok ? tgtRes : {};
    channels = (targets.channels || []).filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
    roles = targets.roles || [];
    emojis = targets.emojis || [];
    return true;
  }

  if (!(await loadAll())) {
    const badge = document.getElementById('automod-master-badge');
    if (badge) {
      badge.className = 'badge badge-red';
      badge.textContent = 'Unavailable';
      badge.removeAttribute('aria-busy');
    }
    const desc = document.getElementById('automod-master-desc');
    if (desc) desc.textContent = 'Could not load automod status.';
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
      if (r.warning) toast(r.warning, 'error');
      else showSaved();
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
    const hasLogChannel = Boolean(am.logChannelId)
      || filters.some(f => f.logChannelId)
      || regexes.some(r => r.logChannelId);
    if (badge) {
      badge.className = `badge badge-${am.enabled ? 'green' : 'red'}`;
      badge.textContent = am.enabled ? 'Active' : 'Paused';
      badge.removeAttribute('aria-busy');
    }
    const masterToggle = document.getElementById('toggle-automod');
    if (masterToggle) masterToggle.hidden = false;
    if (desc) {
      desc.textContent = am.enabled
        ? `${active.length} filter${active.length === 1 ? '' : 's'} enabled${hasLogChannel ? '' : '; no log channel set'}.`
        : 'Automod is paused. No filters run until the master switch is on.';
    }

    const warnings = [];
    if (!am.enabled) warnings.push(['danger', 'Automod is paused. Enable it before configuring filters, or the saved rules will not run.']);
    if (am.enabled && active.length === 0) warnings.push(['', 'Automod is enabled, but no filters are enabled. Add at least one filter to protect the server.']);
    if (am.enabled && !hasLogChannel) warnings.push(['', 'No log channel is selected. Automod actions will happen without a moderation log unless a filter sets its own channel.']);
    const timeoutFilters = active.filter(f => {
      if (f.type === 'mentions' || !filterActions(f).includes('timeout')) return false;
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

    for (const type of ['accountage', 'noavatar', 'nojoinmessage']) {
      const joinFilter = active.find(f => f.type === type);
      if (!joinFilter) continue;
      const acts = filterActions(joinFilter);
      if (!acts.includes('kick') && !acts.includes('ban')) {
        warnings.push(['info', `The ${FILTER_INFO[type]?.title || type} filter is enabled but does not kick or ban.`]);
      }
    }
    const noAvatar = active.find(f => f.type === 'noavatar');
    if (noAvatar && noAvatar.matchDefaultAvatar === false) {
      warnings.push(['danger', 'The no-profile-picture filter is set to ignore default avatars. Discord only reports a default avatar when no custom image is set, so this filter will not trigger.']);
    }
    if (active.some(f => f.type === 'gore')) warnings.push(['info', 'The gore filter scans attachments and linked images locally. The detector must be running or image checks are skipped.']);
    if (active.some(f => f.type === 'aiimage')) warnings.push(['info', 'The AI image filter reads generator metadata by default. For real accuracy set SIGHTENGINE_API_USER / SIGHTENGINE_API_SECRET (free tier) or run npm run ai-image-detector (local SMOGY).']);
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
        <div class="automod-config-block-desc">Automod detections and actions are sent here by default. Each filter and regex rule can choose its own channel or turn logging off entirely.</div>
        <select class="input" id="am-log" style="width:min(100%, 320px)" data-tooltip="Channel where automod actions are logged.">
          ${channelOptions(am.logChannelId)}
        </select>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Default actions</div>
        <div class="automod-config-block-desc">These actions apply when a filter does not set its own. Warn can combine with Timeout, Kick, or Ban. Ban replaces Kick and Timeout.</div>
        <div class="automod-check-row">${actionChecks('config', actions, false)}</div>
        <div class="automod-field" style="max-width:240px;margin-top:var(--sp-3)">
          <label for="am-punish-duration">Timeout duration</label>
          <input type="text" class="input" id="am-punish-duration"
            value="${esc(formatDurationShort(am.punishmentDuration) || '0')}" placeholder="1h 30m"
            data-tooltip="Accepts seconds or units such as 30m, 2h, 1d, or 1h 30m. 0 uses the 1 hour default.">
        </div>
        <div class="automod-help">Timeout accepts seconds or units like 30m, 2h, and 1d. It is applied only when Timeout is selected and the member can be timed out.</div>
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
      saveConfig({ punishmentDuration: this.value.trim() }).then(renderAll);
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
      saveConfig({ maxStrikes: clampInput(this, am.maxStrikes || 5) }).then(renderAll);
    };
    el.querySelector('#am-decay').onchange = function () {
      saveConfig({ strikeDecayHours: clampInput(this, am.strikeDecayHours ?? 168) }).then(renderAll);
    };
  }

  const openFilterDetails = new Set();
  const openNoticeDetails = new Set();

  async function filterAction(payload) {
    const r = await api('/api/data/guild-automod-filters', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) {
      if (r.warning) toast(r.warning, 'error');
      else showSaved();
      await refresh();
    }
    else {
      toast(r.error || 'Failed.', 'error');
      await refresh();
    }
  }

  function renderFilterInfo(f, info) {
    return `
        <details class="automod-details" data-filter-details="${esc(f.type)}" ${openFilterDetails.has(f.type) ? 'open' : ''}>
          <summary>How this filter works</summary>
          <div class="automod-details-body">
            <div><strong>Detects:</strong> ${esc(info.detects)}</div>
            <div><strong>Does not detect:</strong> ${esc(info.misses)}</div>
            <div><strong>How to tune it:</strong> ${esc(info.tune)}</div>
            <div><strong>Example:</strong> ${esc(info.example)}</div>
          </div>
        </details>`;
  }

  function renderMentionRoles(f, key, label, help) {
    const ids = f[key] || [];
    const limit = MENTION_LIMITS[key];
    const choices = roles.filter(r => !ids.includes(r.id));
    return `
      <div class="automod-field automod-field-wide">
        <label>${esc(label)} (${ids.length}/${limit})</label>
        <div class="automod-help" style="margin-bottom:var(--sp-1)">${esc(help)}</div>
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <select class="input" data-mention-select="${key}" style="width:min(100%, 240px)" aria-label="${esc(label)}" ${ids.length >= limit ? 'disabled' : ''}>
            <option value="">Select role...</option>
            ${choices.map(r => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-secondary btn-sm" data-mention-add="${key}" ${ids.length >= limit ? 'disabled' : ''}>Add</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:var(--sp-2)">
          ${ids.length ? ids.map(id => `
            <span class="badge badge-blue" style="display:inline-flex;align-items:center;gap:6px">
              ${esc(roleLabel(id))}
              <button type="button" class="btn btn-sm btn-ghost" data-mention-remove="${key}" data-role="${esc(id)}" style="padding:0 4px;min-width:0" aria-label="Remove ${esc(roleLabel(id))}" data-tooltip="Remove this role.">x</button>
            </span>`).join('') : '<span class="automod-help" style="margin:0">No roles added.</span>'}
        </div>
      </div>`;
  }

  // Mentions run as a native Discord AutoMod rule, which only supports roles and alerts.
  function renderMentionsCard(f, info) {
    return `
      <div class="automod-filter-card" data-filter-card="mentions">
        <div class="automod-filter-head">
          <div style="min-width:0">
            <div class="automod-filter-title">${esc(info.title)}</div>
            <div class="automod-filter-summary">${esc(info.summary)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:var(--sp-2)">
            <span class="badge badge-${f.enabled ? 'green' : 'red'}">${f.enabled ? 'Enabled' : 'Disabled'}</span>
            <div class="toggle${f.enabled ? ' on' : ''}" data-filter-toggle="mentions" data-disabled="${!f.enabled}" data-tooltip="Enable or disable protected mentions."></div>
          </div>
        </div>
        <div class="automod-badge-row">
          <span class="badge badge-blue">Discord AutoMod</span>
          <span class="badge badge-${f.nativeRuleId ? 'green' : 'yellow'}">${f.nativeRuleId ? 'Rule linked' : 'Rule not created'}</span>
        </div>
        <div class="automod-filter-grid">
          ${renderMentionRoles(f, 'protectedRoleIds', 'Protected roles', 'Messages mentioning these roles are blocked.')}
          ${renderMentionRoles(f, 'allowedRoleIds', 'Allowed roles', 'Members with these roles can still mention protected roles.')}
        </div>
        ${renderFilterInfo(f, info)}
        <div class="automod-actions-row">
          <div class="automod-field" style="min-width:180px;max-width:240px">
            <label>Log channel</label>
            <select class="input" data-filter-log="mentions" data-tooltip="Where Discord AutoMod posts alerts for blocked mentions.">
              ${logChannelOptions(f.logChannelId, f.logDisabled)}
            </select>
          </div>
          <button class="btn btn-sm btn-ghost del-btn" data-filter-remove="mentions" data-tooltip="Remove this filter and its settings.">Remove</button>
        </div>
        <div class="automod-help" style="margin-top:var(--sp-2)">Discord blocks the message before it is sent. Enabling this filter also turns on Automod. Cassie needs the Manage Server permission.</div>
      </div>`;
  }

  function renderFilterCard(f) {
    const info = FILTER_INFO[f.type] || { title: f.type, summary: '', detects: '', misses: '', tune: '', example: '' };
    if (f.type === 'mentions') return renderMentionsCard(f, info);
    const isCross = f.type === 'crosschannel';
    const isKeyword = f.type === 'keyword';
    const isLinks = f.type === 'links';
    const isSpam = f.type === 'spam';
    const isCaps = f.type === 'caps';
    const isMass = f.type === 'massmention';
    const isGore = f.type === 'gore';
    const isAiImage = f.type === 'aiimage';
    const isImageScan = isGore || isAiImage;
    const isAccountAge = f.type === 'accountage';
    const isNoAvatar = f.type === 'noavatar';
    const isNoJoinMessage = f.type === 'nojoinmessage';
    const isJoinCheck = isAccountAge || isNoAvatar || isNoJoinMessage;
    const joinCheckText = isNoJoinMessage
      ? 'checked after join, no message deletion'
      : 'checked on join, no message deletion';
    const isReactions = f.type === 'reactions';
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
          <span class="badge badge-blue">${isCross ? 'Channel hopping' : isImageScan ? 'Image attachment' : isJoinCheck ? 'Member join' : isReactions ? 'Message reaction' : 'Message content'}</span>
          ${isCross ? '<span class="badge badge-yellow">Deletes tracked messages</span>' : ''}
          ${(isAccountAge || isNoAvatar) ? '<span class="badge badge-yellow">Checked on join</span>' : ''}
          ${isNoJoinMessage ? '<span class="badge badge-yellow">Checked after join</span>' : ''}
          ${isNoAvatar && f.matchDefaultAvatar !== false ? '<span class="badge badge-yellow">Default avatars included</span>' : ''}
          ${f.type === 'keyword' ? '<span class="badge badge-yellow">Needs blocked words</span>' : ''}
          ${isReactions ? '<span class="badge badge-yellow">Needs banned reactions</span>' : ''}
          ${isGore ? '<span class="badge badge-yellow">Local AI image scan</span>' : ''}
          ${isAiImage ? '<span class="badge badge-yellow">AI-generation check</span>' : ''}
          ${isLinks && !(f.whitelisted || []).length ? '<span class="badge badge-yellow">Empty allowlist: all links trigger</span>' : ''}
        </div>

        <div class="automod-filter-grid">
          ${(isCaps || isMass || isSpam || isCross || isImageScan || isAccountAge) ? `
            <div class="automod-field">
              <label>${isCross ? 'Allowed channel hops' : isCaps ? 'Minimum letters' : isGore ? 'Gore confidence threshold (%)' : isAiImage ? 'AI-image confidence threshold (%)' : isAccountAge ? 'Minimum account age (days)' : 'Message count'}</label>
              <input type="number" class="input" data-filter-threshold="${esc(f.type)}" value="${f.threshold ?? ''}" min="${isImageScan ? 50 : isAccountAge ? 1 : isCaps || isMass || isSpam ? 2 : 1}" max="${isAccountAge ? 3650 : isCross ? 50 : isCaps ? 1000 : isImageScan ? 99 : 100}" data-tooltip="${isCross ? 'The filter triggers when this many channel hops are exceeded inside the window.' : isGore ? 'Images scored at or above this confidence are deleted and logged.' : isAiImage ? 'Images scored at or above this confidence are deleted and logged.' : isAccountAge ? 'New members whose account is younger than this many days are punished on join.' : 'Value that triggers this filter.'}">
            </div>` : ''}
          ${(isSpam || isCross) ? `
            <div class="automod-field">
              <label>Window</label>
              <input type="text" class="input" data-filter-window="${esc(f.type)}" value="${esc(formatDurationShort(f.window ?? (isCross ? 4 : 5)))}" placeholder="${isCross ? '4s' : '5s'}" data-tooltip="Time window used to count messages or channel changes. Accepts seconds or units like 30s, 5m.">
            </div>` : ''}
          ${isNoJoinMessage ? `
            <div class="automod-field">
              <label>Wait time after joining</label>
              <input type="text" class="input" data-filter-window="${esc(f.type)}" value="${esc(formatDurationShort(f.window ?? 3600))}" placeholder="1h" data-tooltip="How long the member has to send a message after joining. Accepts seconds or units like 30m, 1h, 1d.">
            </div>` : ''}
          ${isNoAvatar ? `
            <div class="automod-field automod-field-wide">
              <label class="automod-check" style="margin-bottom:0">
                <input type="checkbox" data-filter-default-avatar="${esc(f.type)}" ${f.matchDefaultAvatar !== false ? 'checked' : ''}>
                <span>Match Discord default avatars</span>
              </label>
              <div class="automod-help" style="margin-top:var(--sp-1)">Discord shows a default avatar when no custom image is set. Turn this off to ignore those default avatars.</div>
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
          ${isReactions ? `
            <div class="automod-field automod-field-wide">
              <label>Banned reactions</label>
              <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;align-items:center">
                <button type="button" class="btn btn-secondary btn-sm" data-filter-reactions-pick="${esc(f.type)}" data-tooltip="Pick one or more reaction emojis to block.">Add reactions</button>
                <span class="automod-help" style="margin:0">${(f.blacklisted || []).length ? 'Select more or remove below.' : 'No reactions selected yet.'}</span>
              </div>
              ${(f.blacklisted || []).length ? `
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:var(--sp-2)">
                  ${(f.blacklisted || []).map((emoji, idx) => `
                    <span class="badge badge-blue" style="display:inline-flex;align-items:center;gap:6px">
                      ${reactionChipHtml(emoji)}
                      <button type="button" class="btn btn-sm btn-ghost" data-filter-reaction-remove="${esc(f.type)}" data-index="${idx}" style="padding:0 4px;min-width:0" data-tooltip="Remove this banned reaction.">x</button>
                    </span>`).join('')}
                </div>` : ''}
            </div>` : ''}
          ${isLinks ? `
            <div class="automod-field automod-field-wide">
              <label>Allowed domains (comma separated)</label>
              <input class="input" data-filter-white="${esc(f.type)}" value="${esc((f.whitelisted || []).join(', '))}" data-tooltip="Domains that are allowed. Leave empty to block every link.">
            </div>` : ''}
        </div>

        ${renderRoleOverrides(f.type)}

        ${renderTriggerNotice(f)}

        ${renderFilterInfo(f, info)}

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
            <input type="text" class="input" data-filter-duration="${esc(f.type)}" value="${useDefault ? '' : esc(formatDurationShort(f.punishmentDuration))}" placeholder="${esc(formatDurationShort(am.punishmentDuration) || '1h')}" data-tooltip="Accepts seconds or units such as 30m, 2h, 1d, or 1h 30m. Overrides the server timeout duration for this filter." ${useDefault ? 'disabled' : ''}>
          </div>
          ${isJoinCheck ? '' : `
          <div class="automod-field" style="min-width:180px;max-width:240px">
            <label>${isReactions ? 'Remove reaction' : 'Message deletion'}</label>
            <select class="input" data-filter-delete="${esc(f.type)}" data-tooltip="${isReactions ? 'Whether to remove the banned reaction (needs Manage Messages).' : 'Use the server default, always delete, or never delete for this filter.'}">
              <option value="inherit" ${deleteMode === 'inherit' ? 'selected' : ''}>Use server default (${esc(inheritedDelete)})</option>
              <option value="on" ${deleteMode === 'on' ? 'selected' : ''}>Always delete</option>
              <option value="off" ${deleteMode === 'off' ? 'selected' : ''}>Never delete</option>
            </select>
          </div>`}
          <div class="automod-field" style="min-width:180px;max-width:240px">
            <label>Log channel</label>
            <select class="input" data-filter-log="${esc(f.type)}" data-tooltip="Where this filter's moderation log is sent. Server default uses the main log channel; Don't log disables logging for this filter.">
              ${logChannelOptions(f.logChannelId, f.logDisabled)}
            </select>
          </div>
          <button class="btn btn-sm btn-ghost del-btn" data-filter-remove="${esc(f.type)}" data-tooltip="Remove this filter and its settings.">Remove</button>
        </div>

        <div class="automod-help" style="margin-top:var(--sp-2)">
          ${useDefault
            ? `Inheriting: ${configActions().map(a => ACTION_LABELS[a]).join(' + ') || 'no member action'} · ${isJoinCheck ? joinCheckText : `${am.deleteMessage ? 'Delete' : 'Keep'} message`}.`
            : `Custom actions: ${actions.map(a => ACTION_LABELS[a]).join(' + ') || 'no member action'} · ${isJoinCheck ? joinCheckText : `${filterDelete(f) ? 'Delete' : 'Keep'} message`}.`}
        </div>
        ${isCross ? '<div class="automod-help">Crosschannel also adds the optional offender role after the message actions. Ban and kick skip the role.</div>' : ''}
        ${isAccountAge ? '<div class="automod-help">Account age is checked when a member joins. Existing members are not affected, and no message is deleted.</div>' : ''}
        ${isNoAvatar ? '<div class="automod-help">Checked when a member joins. Discord only reports a default avatar when no custom profile picture is set.</div>' : ''}
        ${isNoJoinMessage ? '<div class="automod-help">The check is saved when the member joins. Any message in the server cancels it; members who leave are ignored.</div>' : ''}
        ${isReactions ? '<div class="automod-help">Banned reactions are checked when a member adds a reaction. With removal on, the bot removes that reaction; the member still receives the configured actions.</div>' : ''}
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

    el.querySelectorAll('[data-notice-details]').forEach(details => {
      const type = details.dataset.noticeDetails;
      if (details.open) openNoticeDetails.add(type);
      else openNoticeDetails.delete(type);
    });

    // Order by the canonical filter list so cards never reshuffle after a save.
    const coreFilters = CORE_FILTERS
      .map(type => filters.find(f => f.type === type))
      .filter(Boolean);
    const usedTypes = new Set(coreFilters.map(f => f.type));
    const available = CORE_FILTERS.filter(t => !usedTypes.has(t));
    let html = '';
    if (available.length) {
      html += `<div style="display:flex;gap:var(--sp-2);align-items:center;margin-bottom:var(--sp-4);flex-wrap:wrap">
        <select class="input" id="amf-new" style="width:200px" data-tooltip="Choose a fully implemented message filter to add.">
          ${available.map(t => `<option value="${esc(t)}">${esc(FILTER_INFO[t]?.title || t)}</option>`).join('')}
        </select>
        <button class="btn btn-secondary btn-sm" id="amf-add" data-tooltip="Add the selected filter.">Add Filter</button>
        <span class="automod-help">Keyword, banned-reaction, and protected-mention filters start disabled until you add entries.</span>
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
          enabled: !['keyword', 'reactions', 'mentions'].includes(type),
          ...(type === 'keyword' || type === 'reactions' ? { blacklisted: [] } : {}),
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
        if (type === 'reactions' && !f.enabled && !(f.blacklisted || []).length) {
          toast('Add at least one banned reaction before enabling this filter.', 'error');
          return;
        }
        if (type === 'mentions' && !f.enabled && !(f.protectedRoleIds || []).length) {
          toast('Add at least one protected role before enabling this filter.', 'error');
          return;
        }
        await filterAction({ action: 'toggle', type, enabled: !f.enabled });
      };
    });

    el.querySelectorAll('[data-mention-add]').forEach(btn => {
      btn.onclick = function () {
        const key = this.dataset.mentionAdd;
        const f = filters.find(x => x.type === 'mentions');
        const roleId = el.querySelector(`[data-mention-select="${key}"]`).value;
        if (!f || !roleId) { toast('Select a role.', 'error'); return; }
        const next = [...new Set([...(f[key] || []), roleId])];
        const payload = { action: 'add', type: 'mentions', [key]: next };
        // Same as `automod mention add`: protecting a role turns the filter on.
        if (key === 'protectedRoleIds') payload.enabled = true;
        filterAction(payload);
      };
    });
    el.querySelectorAll('[data-mention-remove]').forEach(btn => {
      btn.onclick = function () {
        const key = this.dataset.mentionRemove;
        const f = filters.find(x => x.type === 'mentions');
        if (!f) return;
        const next = (f[key] || []).filter(id => id !== this.dataset.role);
        const payload = { action: 'add', type: 'mentions', [key]: next };
        if (key === 'protectedRoleIds' && !next.length) payload.enabled = false;
        filterAction(payload);
      };
    });

    el.querySelectorAll('[data-filter-threshold]').forEach(inp => {
      inp.onchange = function () {
        if (this.value === '') { this.value = this.defaultValue; return; }
        const threshold = clampInput(this, Number(this.min) || 1);
        filterAction({ action: 'add', type: this.dataset.filterThreshold, threshold });
      };
    });
    el.querySelectorAll('[data-filter-window]').forEach(inp => {
      inp.onchange = function () {
        if (this.value.trim() === '') return;
        filterAction({ action: 'add', type: this.dataset.filterWindow, window: this.value.trim() });
      };
    });
    el.querySelectorAll('[data-filter-default-avatar]').forEach(box => {
      box.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.filterDefaultAvatar, matchDefaultAvatar: this.checked });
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
    el.querySelectorAll('[data-filter-reactions-pick]').forEach(btn => {
      btn.onclick = async function () {
        const type = this.dataset.filterReactionsPick;
        const f = filters.find(x => x.type === type);
        const picked = await emojiPickerAsync(
          'Banned reactions',
          'Choose one or more reaction emojis to block.',
          await loadDefaultEmojis(),
          emojis,
          { multiple: true, selected: f?.blacklisted || [] },
        );
        if (!picked) return;
        filterAction({ action: 'add', type, blacklisted: picked });
      };
    });
    el.querySelectorAll('[data-filter-reaction-remove]').forEach(btn => {
      btn.onclick = function () {
        const type = this.dataset.filterReactionRemove;
        const f = filters.find(x => x.type === type);
        if (!f) return;
        const next = [...(f.blacklisted || [])];
        next.splice(Number(this.dataset.index), 1);
        filterAction({ action: 'add', type, blacklisted: next });
      };
    });
    el.querySelectorAll('[data-filter-duration]').forEach(inp => {
      inp.onchange = function () {
        const value = this.value.trim() || null;
        filterAction({ action: 'add', type: this.dataset.filterDuration, punishmentDuration: value });
      };
    });
    el.querySelectorAll('[data-filter-delete]').forEach(sel => {
      sel.onchange = function () {
        const value = this.value === 'inherit' ? null : this.value === 'on';
        filterAction({ action: 'add', type: this.dataset.filterDelete, deleteMessage: value });
      };
    });
    el.querySelectorAll('[data-filter-log]').forEach(sel => {
      sel.onchange = function () {
        const value = this.value;
        if (value === LOG_DISABLED) {
          filterAction({ action: 'add', type: this.dataset.filterLog, logDisabled: true, logChannelId: null });
        } else {
          filterAction({ action: 'add', type: this.dataset.filterLog, logDisabled: false, logChannelId: value || null });
        }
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

    el.querySelectorAll('[data-notify-enabled]').forEach(box => {
      box.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.notifyEnabled, notifyEnabled: this.checked });
      };
    });
    el.querySelectorAll('[data-notify-message]').forEach(inp => {
      inp.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.notifyMessage, notifyMessage: this.value.trim() || null });
      };
    });
    el.querySelectorAll('[data-notify-ping]').forEach(sel => {
      sel.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.notifyPing, notifyPing: this.value });
      };
    });
    el.querySelectorAll('[data-notify-role]').forEach(sel => {
      sel.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.notifyRole, notifyRoleId: this.value || null });
      };
    });
    el.querySelectorAll('[data-notify-delete]').forEach(inp => {
      inp.onchange = function () {
        const value = this.value.trim();
        filterAction({ action: 'add', type: this.dataset.notifyDelete, notifyDeleteAfter: value === '' ? null : value });
      };
    });
    el.querySelectorAll('[data-notify-ondelete]').forEach(box => {
      box.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.notifyOndelete, notifyOnlyOnDelete: this.checked });
      };
    });
    el.querySelectorAll('[data-dm-enabled]').forEach(box => {
      box.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.dmEnabled, dmEnabled: this.checked });
      };
    });
    el.querySelectorAll('[data-dm-message]').forEach(inp => {
      inp.onchange = function () {
        filterAction({ action: 'add', type: this.dataset.dmMessage, dmMessage: this.value.trim() || null });
      };
    });

    wireRoleOverrides(el);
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
      <div class="automod-help" style="margin-bottom:var(--sp-3)">Regex rules use the server default actions and deletion setting. They do not have per-rule actions, but each rule can choose its own log channel or turn logging off.</div>
      ${!regexes.length ? '<div class="automod-list-empty">No custom regex rules. Add a pattern above only if the built-in filters cannot express the rule.</div>' : ''}
      ${regexes.map(r => `
        <div class="item">
          <div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;align-items:center">
            <strong style="min-width:100px">${esc(r.name)}</strong>
            <code style="flex:1;min-width:200px">${esc(r.pattern)}</code>
            <span class="badge badge-${r.enabled ? 'green' : 'red'}">${r.enabled ? 'Enabled' : 'Disabled'}</span>
            <select class="input" data-rx-log="${esc(r.name)}" style="width:170px" data-tooltip="Where this rule's moderation log is sent. Server default uses the main log channel; Don't log disables logging for this rule.">${logChannelOptions(r.logChannelId, r.logDisabled)}</select>
            <button class="btn btn-sm btn-ghost" data-rx-toggle="${esc(r.name)}" data-rx-enabled="${r.enabled ? 1 : 0}" data-tooltip="Enable or disable this regex rule.">${r.enabled ? 'Disable' : 'Enable'}</button>
            <button class="btn btn-sm btn-ghost del-btn" data-rx-remove="${esc(r.name)}" data-tooltip="Remove this regex rule.">Remove</button>
          </div>
          ${renderRoleOverrides('regex:' + r.name)}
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
    el.querySelectorAll('[data-rx-log]').forEach(sel => {
      sel.onchange = function () {
        const value = this.value;
        if (value === LOG_DISABLED) {
          regexAction({ action: 'update', name: this.dataset.rxLog, logDisabled: true, logChannelId: null });
        } else {
          regexAction({ action: 'update', name: this.dataset.rxLog, logDisabled: false, logChannelId: value || null });
        }
      };
    });
    el.querySelectorAll('[data-rx-remove]').forEach(btn => {
      btn.onclick = async function () {
        if (!(await confirmAsync('Remove Regex', `Remove regex rule <strong>${esc(this.dataset.rxRemove)}</strong>?`))) return;
        regexAction({ action: 'remove', name: this.dataset.rxRemove });
      };
    });

    wireRoleOverrides(el);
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
        <input type="text" class="input" id="ams-duration" placeholder="Timeout 1h 30m" style="width:150px" data-tooltip="Accepts seconds or units such as 30m, 2h, 1d, or 1h 30m. Leave blank to inherit.">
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
            ${s.action === 'timeout' && s.duration ? `<span style="color:var(--text-2)">${esc(formatDurationShort(s.duration))}</span>` : ''}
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
      const countInput = el.querySelector('#ams-strikes');
      if (countInput.value.trim() === '') { toast('Enter a strike count.', 'error'); countInput.focus(); return; }
      const count = clampInput(countInput, 1);
      const action = strikeActionSelect.value;
      const durRaw = strikeDuration.value;
      strikeAction({ action: 'add', strikes: count, strikeAction: action, duration: durRaw.trim() || null });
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

  async function inactivitySave(patch) {
    const r = await api('/api/data/guild-automod-inactivity', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, config: patch }),
    });
    if (r.ok) {
      inactivity = r.config || inactivity;
      showSaved();
      await refresh();
    } else {
      toast(r.error || 'Failed.', 'error');
      await refresh();
    }
  }

  async function inactivityExemption(payload) {
    const r = await api('/api/data/guild-automod-inactivity-exemption', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, ...payload }),
    });
    if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
  }

  function inactivityScan(action, extra = {}) {
    return api('/api/data/guild-automod-inactivity-scan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, action, ...extra }),
    });
  }

  function renderInactivity() {
    const el = document.getElementById('automod-inactivity');
    if (!el) return;
    const cfg = inact();
    const a = { notify: !!cfg.actionNotify, jail: !!cfg.actionJail, kick: !!cfg.actionKick, ban: !!cfg.actionBan };
    const jailRoleEntry = jailConfig?.roleId ? roles.find(r => r.id === jailConfig.roleId) : null;
    const jailRoleLabel = jailConfig?.roleId ? (jailRoleEntry ? '@' + jailRoleEntry.name : jailConfig.roleId) : null;
    const lastScan = inactivityScans[0] || null;
    const ignore = cfg.ignoreChannelIds || [];
    const channelName = id => { const c = channels.find(x => x.id === id); return c ? '#' + c.name : id; };
    const roleName = id => { const r = roles.find(x => x.id === id); return r ? '@' + r.name : id; };

    el.innerHTML = `
      <div class="automod-config-block">
        <div class="toggle-row">
          <div class="toggle-info">
            <div class="toggle-label">Monitor member inactivity</div>
            <div class="toggle-desc">Track members with no qualifying message or voice activity. Runs independently of the Automod master switch.</div>
          </div>
          <div class="toggle" id="inact-enabled" data-disabled="${!cfg.enabled}" data-tooltip="Track inactivity for this server."></div>
        </div>
        <div class="automod-filter-grid">
          <div class="automod-field">
            <label for="inact-threshold">Inactivity threshold (days)</label>
            <input type="number" class="input" id="inact-threshold" min="1" max="3650" value="${cfg.thresholdDays}" data-tooltip="Members inactive for at least this many days qualify.">
          </div>
          <div class="automod-field">
            <label for="inact-exempt-staff">Exempt staff</label>
            <select class="input" id="inact-exempt-staff" data-tooltip="Skip the server owner, administrators, and members with Manage Messages.">
              <option value="1" ${cfg.exemptStaff ? 'selected' : ''}>Yes — skip staff</option>
              <option value="0" ${!cfg.exemptStaff ? 'selected' : ''}>No — staff can be purged</option>
            </select>
          </div>
        </div>
      </div>

      <div class="automod-config-block">
        <div class="toggle-row">
          <div class="toggle-info">
            <div class="toggle-label">Automatic purge</div>
            <div class="toggle-desc">Run a scan automatically on a schedule. Leave off to run scans manually only.</div>
          </div>
          <div class="toggle" id="inact-auto" data-disabled="${!cfg.autoPurgeEnabled}" data-tooltip="Automatically run scans every N days."></div>
        </div>
        <div class="automod-filter-grid">
          <div class="automod-field">
            <label for="inact-interval">Scan frequency (days)</label>
            <input type="number" class="input" id="inact-interval" min="1" max="90" value="${cfg.scanIntervalDays}" data-tooltip="Days between automatic scans.">
          </div>
        </div>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Enforcement action</div>
        <div class="automod-config-block-desc">Choose what happens to inactive members. Actions stack; Ban supersedes Kick and Jail.</div>
        <div class="automod-check-row">
          <label class="automod-check"><input type="checkbox" data-inact-action="notify" ${a.notify ? 'checked' : ''}><span>Notify (staff report + DM)</span></label>
          <label class="automod-check"><input type="checkbox" data-inact-action="jail" ${a.jail ? 'checked' : ''}><span>Jail</span></label>
          <label class="automod-check"><input type="checkbox" data-inact-action="kick" ${a.kick ? 'checked' : ''}><span>Kick</span></label>
          <label class="automod-check"><input type="checkbox" data-inact-action="ban" ${a.ban ? 'checked' : ''}><span>Ban</span></label>
        </div>
        <div class="automod-filter-grid" style="margin-top:var(--sp-3)">
          <div class="automod-field">
            <label>Jail role</label>
            <div class="automod-help">${jailRoleLabel ? esc(jailRoleLabel) : 'No jail role set — configure it in the Moderation tab.'}<br>Roles are stripped on jail and restored on release.</div>
          </div>
          <div class="automod-field">
            <label for="inact-ban-delete">Ban message deletion</label>
            <input type="text" class="input" id="inact-ban-delete" value="${esc(formatDurationShort(cfg.banDeleteSeconds))}" placeholder="7d" data-tooltip="Message history to delete when banning. Accepts seconds or units like 1h, 7d. Leave blank to keep messages. Discord maximum is 7 days.">
          </div>
        </div>
        <div class="automod-field automod-field-wide" style="margin-top:var(--sp-3)">
          <label for="inact-notify-template">Notify message (DM)</label>
          <input class="input" id="inact-notify-template" maxlength="1000" value="${esc(cfg.notifyTemplate || '')}" placeholder="(default message)" data-tooltip="Placeholders: {user}, {guild}, {days}, {threshold}.">
        </div>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Logging</div>
        <div class="automod-config-block-desc">Where inactivity scans and actions are logged. Independent of the enforcement action.</div>
        <select class="input" id="inact-log" style="width:min(100%,320px)" data-tooltip="Server default uses the main automod log channel.">${logChannelOptions(cfg.logChannelId, cfg.logDisabled)}</select>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Ignored channels</div>
        <div class="automod-config-block-desc">Messages in these channels and their threads do not count as activity.</div>
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <select class="input" id="inact-ignore-select" style="width:220px">${channelOptions()}</select>
          <button class="btn btn-secondary btn-sm" id="inact-ignore-add">Add channel</button>
        </div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-2)">
          ${ignore.length
            ? ignore.map(id => `<span class="badge badge-blue" style="display:inline-flex;align-items:center;gap:6px">${esc(channelName(id))}<button class="btn btn-sm btn-ghost" data-inact-ignore-remove="${esc(id)}" style="padding:0 4px;min-width:0" data-tooltip="Stop ignoring this channel.">×</button></span>`).join('')
            : '<span class="automod-help">No ignored channels. Every message counts.</span>'}
        </div>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Exemptions</div>
        <div class="automod-config-block-desc">Roles and members that are never purged.</div>
        <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <select class="input" id="inact-ex-type" style="width:120px"><option value="role">Role</option><option value="user">User ID</option></select>
          <select class="input" id="inact-ex-role" style="width:220px">${roleOptions()}</select>
          <input class="input" id="inact-ex-user" style="width:220px;display:none" placeholder="User ID">
          <button class="btn btn-secondary btn-sm" id="inact-ex-add">Add exemption</button>
        </div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-2)">
          ${inactivityExemptions.length
            ? inactivityExemptions.map(e => `<span class="badge badge-blue" style="display:inline-flex;align-items:center;gap:6px">${esc(e.targetType === 'role' ? roleName(e.targetId) : e.targetId)}<button class="btn btn-sm btn-ghost" data-inact-ex-remove="${esc(e.targetId)}" data-inact-ex-type="${esc(e.targetType)}" style="padding:0 4px;min-width:0">×</button></span>`).join('')
            : '<span class="automod-help">No exemptions.</span>'}
        </div>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Monitoring</div>
        <div class="automod-filter-grid">
          <div class="automod-field"><label>Last scan</label><div class="automod-help">${lastScan ? `${esc(fmtDate(lastScan.startedAt))} (${esc(lastScan.status)})` : 'Never run'}</div></div>
          <div class="automod-field"><label>Next scan</label><div class="automod-help">${cfg.autoPurgeEnabled ? esc(fmtDate(cfg.nextScanAt)) : 'Automatic purge is off'}</div></div>
          <div class="automod-field"><label>Inactive (last scan)</label><div class="automod-help">${lastScan ? lastScan.totalInactive : '—'}</div></div>
          <div class="automod-field"><label>Jailed / Kicked / Banned</label><div class="automod-help">${lastScan ? `${lastScan.jailed} / ${lastScan.kicked} / ${lastScan.banned}` : '—'}</div></div>
        </div>
      </div>

      <div class="automod-config-block">
        <div class="automod-config-block-title">Manual controls</div>
        <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="inact-preview">Preview inactive members</button>
          <button class="btn btn-sm btn-ghost del-btn" id="inact-run">Run purge now</button>
          <button class="btn btn-sm btn-ghost" id="inact-history">View history</button>
        </div>
        <div id="inact-output" style="margin-top:var(--sp-3)"></div>
        <div style="margin-top:var(--sp-3);display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap">
          <input class="input" id="inact-release-user" placeholder="User ID to release from jail" style="width:260px">
          <button class="btn btn-sm btn-ghost" id="inact-release">Release</button>
        </div>
      </div>`;

    setToggle('inact-enabled', cfg.enabled);
    setToggle('inact-auto', cfg.autoPurgeEnabled);

    el.querySelector('#inact-enabled').onclick = () => inactivitySave({ enabled: !cfg.enabled });
    el.querySelector('#inact-auto').onclick = () => inactivitySave({ autoPurgeEnabled: !cfg.autoPurgeEnabled });
    el.querySelector('#inact-threshold').onchange = function () { inactivitySave({ thresholdDays: clampInput(this, cfg.thresholdDays) }); };
    el.querySelector('#inact-interval').onchange = function () { inactivitySave({ scanIntervalDays: clampInput(this, cfg.scanIntervalDays) }); };
    el.querySelector('#inact-exempt-staff').onchange = function () { inactivitySave({ exemptStaff: this.value === '1' }); };
    el.querySelector('#inact-ban-delete').onchange = function () {
      const value = this.value.trim();
      inactivitySave({ banDeleteSeconds: value === '' ? 0 : value });
    };
    el.querySelector('#inact-notify-template').onchange = function () { inactivitySave({ notifyTemplate: this.value.trim() || null }); };
    el.querySelector('#inact-log').onchange = function () {
      const value = this.value;
      if (value === LOG_DISABLED) inactivitySave({ logDisabled: true, logChannelId: null });
      else inactivitySave({ logDisabled: false, logChannelId: value || null });
    };
    el.querySelectorAll('[data-inact-action]').forEach(box => {
      box.onchange = function () {
        const key = 'action' + this.dataset.inactAction[0].toUpperCase() + this.dataset.inactAction.slice(1);
        inactivitySave({ [key]: this.checked });
      };
    });
    el.querySelector('#inact-ignore-add').onclick = () => {
      const id = el.querySelector('#inact-ignore-select').value;
      if (!id) { toast('Select a channel.', 'error'); return; }
      inactivitySave({ ignoreChannelIds: [...new Set([...ignore, id])] });
    };
    el.querySelectorAll('[data-inact-ignore-remove]').forEach(btn => {
      btn.onclick = () => inactivitySave({ ignoreChannelIds: ignore.filter(x => x !== btn.dataset.inactIgnoreRemove) });
    });

    const exType = el.querySelector('#inact-ex-type');
    const exRole = el.querySelector('#inact-ex-role');
    const exUser = el.querySelector('#inact-ex-user');
    exType.onchange = function () {
      exRole.style.display = this.value === 'role' ? '' : 'none';
      exUser.style.display = this.value === 'user' ? '' : 'none';
    };
    el.querySelector('#inact-ex-add').onclick = () => {
      const type = exType.value;
      const targetId = type === 'role' ? exRole.value : exUser.value.trim();
      if (!targetId) { toast('Select or enter a target.', 'error'); return; }
      inactivityExemption({ action: 'add', targetId, targetType: type });
    };
    el.querySelectorAll('[data-inact-ex-remove]').forEach(btn => {
      btn.onclick = () => inactivityExemption({ action: 'remove', targetId: btn.dataset.inactExRemove, targetType: btn.dataset.inactExType });
    });

    const out = el.querySelector('#inact-output');
    el.querySelector('#inact-preview').onclick = async function () {
      out.innerHTML = '<div class="automod-help">Scanning…</div>';
      const r = await inactivityScan('preview');
      if (!r.ok) { out.innerHTML = `<div class="msg msg-error">${esc(r.error || 'Preview failed.')}</div>`; return; }
      if (!r.members.length) { out.innerHTML = '<div class="automod-help">No inactive members qualify right now.</div>'; return; }
      out.innerHTML = `<div class="automod-help" style="margin-bottom:var(--sp-2)">${r.members.length} inactive member(s). Actions: ${esc((r.actions || []).join(', ') || 'none')}.</div>`
        + r.members.map(m => `<div class="item"><div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;align-items:center"><strong>${esc(m.tag)}</strong><span class="badge badge-yellow">${m.inactiveDays ?? '?'}d</span><span style="color:var(--text-2)">last active ${esc(fmtDate(m.lastActiveAt))}</span></div></div>`).join('');
    };
    el.querySelector('#inact-run').onclick = async function () {
      out.innerHTML = '<div class="automod-help">Scanning…</div>';
      const preview = await inactivityScan('preview');
      if (!preview.ok) { out.innerHTML = `<div class="msg msg-error">${esc(preview.error || 'Preview failed.')}</div>`; return; }
      const count = preview.members.length;
      const actionList = (preview.actions || []).join(', ') || 'no actions';
      if (!count) { out.innerHTML = '<div class="automod-help">No inactive members qualify. Nothing to purge.</div>'; return; }
      out.innerHTML = `<div class="automod-help">${count} inactive member(s) would be affected by: ${esc(actionList)}.</div>`;
      if (!(await confirmAsync('Run inactivity purge', `<strong>${count}</strong> member(s) will be affected by: <strong>${esc(actionList)}</strong>.<br>This can kick or ban members. Continue?`))) return;
      out.innerHTML = '<div class="automod-help">Running purge…</div>';
      const r = await inactivityScan('run');
      // Refresh re-renders this panel, so write the result afterwards.
      await refresh();
      const result = document.getElementById('inact-output') || out;
      if (!r.ok) { result.innerHTML = `<div class="msg msg-error">${esc(r.error || 'Purge failed.')}</div>`; return; }
      const c = r.counts || {};
      const summary = ['notified', 'jailed', 'kicked', 'banned', 'failed'].map(k => `${c[k] || 0} ${k}`).join(', ');
      result.innerHTML = `<div class="msg ${c.failed ? 'msg-error' : 'msg-success'}">Purge complete: ${esc(summary)}.</div>`;
    };
    el.querySelector('#inact-history').onclick = async function () {
      out.innerHTML = '<div class="automod-help">Loading…</div>';
      const r = await inactivityScan('history');
      if (!r.ok) { out.innerHTML = `<div class="msg msg-error">${esc(r.error || 'Failed.')}</div>`; return; }
      if (!r.scans.length) { out.innerHTML = '<div class="automod-help">No scans yet.</div>'; return; }
      out.innerHTML = r.scans.map(s => `<div class="item"><div style="display:flex;gap:var(--sp-3);flex-wrap:wrap;align-items:center"><strong>${esc(fmtDate(s.startedAt))}</strong><span class="badge badge-blue">${esc(s.trigger)}</span><span class="badge badge-${s.status === 'completed' ? 'green' : s.status === 'failed' ? 'red' : 'yellow'}">${esc(s.status)}</span><span style="color:var(--text-2)">${s.totalInactive} inactive · ${s.jailed} jailed · ${s.kicked} kicked · ${s.banned} banned${s.failed ? ` · ${s.failed} failed` : ''}</span></div></div>`).join('');
    };
    el.querySelector('#inact-release').onclick = async function () {
      const userId = el.querySelector('#inact-release-user').value.trim();
      if (!/^\d{17,20}$/.test(userId)) { toast('Enter a valid user ID.', 'error'); return; }
      const r = await inactivityScan('release', { userId });
      if (!r.ok) { toast(r.error || 'Release failed.', 'error'); return; }
      showSaved();
      out.innerHTML = `<div class="msg msg-success">Released ${esc(userId)} (restored ${(r.restored || []).length} role(s)).</div>`;
    };
  }

  async function refresh() {
    const scrollY = window.scrollY;
    if (!(await loadAll())) return;
    renderAll();
    window.scrollTo(0, scrollY);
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
    renderInactivity();
    renderAdvanced();
  }

  renderAll();
}
