export async function init(ctx) {
  const { guildId, api, esc, toast, showMsg, showSaved, confirmAsync, emojiPickerAsync, channelPickerWithReloadAsync, saveToggle } = ctx;

  let starboards = [];
  let channels = [];
  let roles = [];
  let emojis = [];
  let defaultEmojiCache = null;
  let defaultEmojiPromise = null;

  const DEFAULT_EMOJIS = ['⭐', '✨', '🌟', '⚡', '💫', '🎉', '🔥', '💯', '👍', '❤️', '😂', '😭', '🤔', '😎', '👀'];

  function loadDefaultEmojis() {
    if (defaultEmojiCache) return Promise.resolve(defaultEmojiCache);
    if (!defaultEmojiPromise) {
      defaultEmojiPromise = fetch('/api/data/emoji-data')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (Array.isArray(data?.emojis) && data.emojis.length) return data.emojis;
          return DEFAULT_EMOJIS;
        })
        .catch(() => DEFAULT_EMOJIS)
        .then(list => {
          defaultEmojiCache = list;
          return list;
        });
    }
    return defaultEmojiPromise;
  }

  function emojiHtml(value) {
    if (!value) return '';
    const custom = String(value).match(/^([\w~]+):(\d+)$/);
    if (!custom) {
      const points = [...String(value)].map(ch => ch.codePointAt(0));
      if (points.length === 2 && points.every(cp => cp >= 0x1F1E6 && cp <= 0x1F1FF)) {
        const code = points.map(cp => String.fromCharCode(cp - 0x1F1E6 + 97)).join('');
        return `<img src="https://flagcdn.com/w40/${code}.png" alt="${esc(value)}" style="width:20px;height:15px;object-fit:cover;border-radius:2px;vertical-align:middle">`;
      }
      return esc(value);
    }
    const found = emojis.find(e => e.id === custom[2]);
    const ext = found?.animated ? 'gif' : 'png';
    return `<img src="https://cdn.discordapp.com/emojis/${custom[2]}.${ext}?size=24" alt="${esc(custom[1])}" style="width:20px;height:20px;vertical-align:middle">`;
  }

  function normalizeEmoji(input) {
    if (!input) return null;
    const custom = input.match(/^<?(a?):(\w+):(\d+)>?$/);
    if (custom) return `${custom[2]}:${custom[3]}`;
    return input;
  }

  function hexToInt(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    return Number.isFinite(n) ? n : null;
  }

  function intToHex(n) {
    return '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
  }

  function channelOptions(selected) {
    let h = '<option value="">Select channel...</option>';
    for (const ch of channels) {
      h += `<option value="${esc(ch.id)}" ${ch.id === selected ? 'selected' : ''}>#${esc(ch.name)}</option>`;
    }
    return h;
  }

  function roleOptions(selected) {
    let h = '<option value="">Select role...</option>';
    for (const r of roles) {
      h += `<option value="${esc(r.id)}" ${r.id === selected ? 'selected' : ''}>@${esc(r.name)}</option>`;
    }
    return h;
  }

  function targetLabel(type, id) {
    if (type === 'channel') {
      const ch = channels.find(c => c.id === id);
      return '#' + (ch ? ch.name : id);
    }
    if (type === 'role') {
      const r = roles.find(x => x.id === id);
      return '@' + (r ? r.name : id);
    }
    return id;
  }

  function bindMemberSearch(input, list) {
    function hideList() {
      list.style.display = 'none';
    }

    async function search() {
      const q = input.value.trim();
      const seq = (input._searchSeq || 0) + 1;
      input._searchSeq = seq;
      if (input._searchTimer) {
        clearTimeout(input._searchTimer);
        input._searchTimer = null;
      }
      if (q.length < 2) {
        list.innerHTML = '';
        hideList();
        return;
      }
      list.innerHTML = '<div class="ac-item" style="color:var(--text-2);cursor:default">Searching...</div>';
      list.style.display = 'block';
      input._searchTimer = setTimeout(async () => {
        const data = await api(`/api/data/guild-member-search?guildId=${guildId}&q=${encodeURIComponent(q)}`);
        if (seq !== input._searchSeq || input.value.trim() !== q) return;
        if (!data.ok || !data.members || data.members.length === 0) {
          list.innerHTML = '<div class="ac-item" style="color:var(--text-2);cursor:default">No members found</div>';
          list.style.display = 'block';
          return;
        }
        list.innerHTML = data.members.slice(0, 50).map((m) => {
          const username = m.username || m.displayName || m.id;
          const label = m.displayName && m.displayName !== username
            ? `${username} (${m.displayName})`
            : username;
          return `<div class="ac-item" data-id="${esc(m.id)}" data-label="${esc(label)}">${esc(label)}<span class="ac-id">${esc(m.id)}</span></div>`;
        }).join('');
        list.style.display = 'block';
      }, 300);
    }

    input.oninput = function () {
      delete input.dataset.memberId;
      search();
    };
    input.onfocus = function () {
      if (input.value.trim().length >= 2) search();
    };
    input.onblur = function () {
      setTimeout(hideList, 120);
    };
    list.onmousedown = function (e) {
      e.preventDefault();
    };
    list.onclick = function (e) {
      const item = e.target.closest('.ac-item[data-id]');
      if (!item) return;
      input.value = item.dataset.label;
      input.dataset.memberId = item.dataset.id;
      hideList();
    };
  }

  async function loadAll() {
    const [cfgRes, tgtRes] = await Promise.all([
      api(`/api/data/guild-config-bulk?guildId=${guildId}`),
      api(`/api/data/guild-targets?guildId=${guildId}`),
    ]);
    if (!cfgRes.ok) return false;
    starboards = (cfgRes.config || {}).starboards || [];
    const targets = tgtRes.ok ? tgtRes : {};
    channels = (targets.channels || []).filter(c => c.type === 'text' || c.type === 0 || c.type === 5);
    roles = targets.roles || [];
    emojis = targets.emojis || [];
    return true;
  }

  if (!(await loadAll())) {
    document.getElementById('starboard-list').innerHTML = '<div class="msg msg-error" style="margin-top:var(--sp-3)">Failed to load starboard config.</div>';
    return;
  }

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (!el) return;
    el.dataset.disabled = String(!on);
    el.classList.toggle('on', on);
  }

  function validThreshold(value) {
    return Number.isInteger(value) && value >= 1 && value <= 2147483647;
  }

  async function saveStarboard(sb, opts) {
    const body = {
      guildId,
      emoji: opts && opts.oldEmoji ? opts.oldEmoji : sb.emoji,
      config: {
        channelId: sb.channelId,
        // Leave a legacy invalid threshold untouched so other edits still save.
        threshold: validThreshold(sb.threshold) ? sb.threshold : undefined,
        selfStar: sb.selfStar,
        showAttachments: sb.showAttachments,
        showTimestamp: sb.showTimestamp,
        jumpUrl: sb.jumpUrl,
        color: sb.color,
      },
    };
    if (opts && opts.renameTo) {
      Object.assign(body, { action: 'rename', newEmoji: opts.renameTo });
    }
    const r = await api('/api/data/guild-starboard-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      if (r.starboard) Object.assign(sb, r.starboard);
      if (!opts?.deferFeedback) showSaved();
      return true;
    }
    if (!opts?.deferFeedback) toast(r.error || 'Failed to save.', 'error');
    return false;
  }

  window._addStarboard = async function () {
    const emojiRaw = await emojiPickerAsync(
      'Add Starboard',
      'Select the emoji users react with:',
      await loadDefaultEmojis(),
      emojis,
    );
    if (!emojiRaw) return;
    const emoji = normalizeEmoji(emojiRaw);
    if (starboards.some(sb => sb.emoji === emoji)) {
      toast('A starboard for that emoji already exists.', 'error');
      return;
    }
    const channelId = await channelPickerWithReloadAsync('Add Starboard', 'Select the channel where starred messages are posted:', guildId);
    if (!channelId) return;

    const r = await api('/api/data/guild-starboard-update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, emoji, action: 'create', config: { channelId, threshold: 1 } }),
    });
    if (r.ok) {
      toast('Starboard added.', 'success');
      await refresh();
    } else {
      toast(r.error || 'Failed to add starboard.', 'error');
    }
  };

  function renderStarboards() {
    const listEl = document.getElementById('starboard-list');
    if (!listEl) return;
    if (!starboards.length) {
      listEl.innerHTML = `<div class="empty-state compact">
        <div class="empty-title">No starboards yet</div>
        <div class="empty-desc">Add a starboard above, choose the reaction emoji, and pick where highlighted messages are posted.</div>
      </div>`;
      return;
    }
    listEl.innerHTML = starboards.map((sb, i) => `
      <div class="card" style="margin-bottom:var(--sp-4)">
        <div class="card-header" style="display:flex;align-items:center;justify-content:space-between;padding:var(--sp-3);border-bottom:1px solid var(--border)">
          <span class="feature-title" style="font-size:var(--text-lg)">${emojiHtml(sb.emoji)}</span>
          <button class="btn btn-sm btn-danger" data-sb-delete="${i}" data-tooltip="Delete this starboard; existing entries stop updating.">Delete</button>
        </div>
        <div class="card-body" style="padding:var(--sp-4)">
          <div class="form-row" style="gap:var(--sp-3);flex-wrap:wrap;margin-bottom:var(--sp-3)">
            <div class="form-group" style="flex:1;min-width:200px">
              <label class="form-label">Channel</label>
              <select class="input" data-sb-field="channelId" data-sb-idx="${i}" data-tooltip="Channel where starred messages are posted.">
                ${channelOptions(sb.channelId)}
              </select>
            </div>
            <div class="form-group" style="flex:0 0 150px">
              <label class="form-label">Emoji</label>
              <button type="button" class="btn btn-secondary" data-sb-emoji-pick="${i}" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:var(--sp-2)" data-tooltip="Reaction used to star a message; changing it renames this board.">
                <span style="font-size:var(--text-lg);line-height:1">${emojiHtml(sb.emoji)}</span>
                <span style="font-size:var(--text-xs);color:var(--text-2)">Change</span>
              </button>
            </div>
            <div class="form-group" style="flex:0 0 110px">
              <label class="form-label">Threshold</label>
              <input type="number" class="input" value="${sb.threshold ?? 1}" min="1" step="1" style="width:100%" data-sb-field="threshold" data-sb-idx="${i}" data-tooltip="Reactions required before a message is posted to the starboard.">
            </div>
          </div>
          <div class="form-row" style="gap:var(--sp-4);flex-wrap:wrap;align-items:center">
            <div class="form-label" style="display:flex;align-items:center;gap:var(--sp-2)">
              <div class="toggle" data-sb-bool="selfStar" data-sb-idx="${i}" data-disabled="${!sb.selfStar}" data-tooltip="Allow members to star their own messages."></div>
              Self Star
            </div>
            <div class="form-label" style="display:flex;align-items:center;gap:var(--sp-2)">
              <div class="toggle" data-sb-bool="showAttachments" data-sb-idx="${i}" data-disabled="${sb.showAttachments === false}" data-tooltip="Include images and file attachments in the starboard embed."></div>
              Show Attachments
            </div>
            <div class="form-label" style="display:flex;align-items:center;gap:var(--sp-2)">
              <div class="toggle" data-sb-bool="showTimestamp" data-sb-idx="${i}" data-disabled="${sb.showTimestamp === false}" data-tooltip="Show when the original message was sent."></div>
              Show Timestamp
            </div>
            <div class="form-label" style="display:flex;align-items:center;gap:var(--sp-2)">
              <div class="toggle" data-sb-bool="jumpUrl" data-sb-idx="${i}" data-disabled="${sb.jumpUrl === false}" data-tooltip="Include a link back to the original message."></div>
              Jump URL
            </div>
            <div style="display:flex;align-items:center;gap:var(--sp-2)">
              <span class="form-label">Color</span>
              <input type="color" value="${sb.color != null ? intToHex(sb.color) : '#ffac33'}" style="width:56px;height:30px;border:none;background:none;padding:0" data-sb-field="color" data-sb-idx="${i}" data-tooltip="Accent color for this starboard's embeds.">
            </div>
          </div>
          <div class="section-title" style="font-size:var(--text-sm);margin-top:var(--sp-4);margin-bottom:var(--sp-2)">Ignored Channels, Roles, and Members</div>
          <div class="pill-list" data-sb-ignores="${i}">
            ${(sb.ignored || []).map(ig => `<span class="pill">${esc(targetLabel(ig.targetType, ig.targetId))} <button class="pill-remove" data-sb-rm-ignore="${i}|${esc(ig.targetId)}|${esc(ig.targetType)}" aria-label="Remove ignore" data-tooltip="Remove this starboard ignore.">×</button></span>`).join('') || '<span style="color:var(--text-2);font-size:var(--text-sm)">No ignores</span>'}
          </div>
          <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-2);flex-wrap:wrap">
            <select class="input" data-sb-ig-type="${i}" style="width:120px" data-tooltip="Choose which kind of target to exclude from this starboard.">
              <option value="channel">Channel</option>
              <option value="role">Role</option>
              <option value="member">Member</option>
            </select>
            <select class="input" data-sb-ig-target="${i}" style="width:220px" data-tooltip="Target excluded from this starboard.">${channelOptions(null)}</select>
            <div class="autocomplete-wrap" data-sb-ig-member-wrap="${i}" style="display:none;width:220px">
              <input type="text" class="input" data-sb-ig-member-input="${i}" placeholder="Search members..." autocomplete="off" aria-label="Search members" data-tooltip="Search for the member to exclude.">
              <div class="autocomplete-list" data-sb-ig-member-list="${i}"></div>
            </div>
            <button class="btn btn-sm btn-secondary" data-sb-ig-add="${i}" data-tooltip="Add this target to the ignore list.">Add Ignore</button>
          </div>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-sb-ig-member-input]').forEach(input => {
      const list = listEl.querySelector(`[data-sb-ig-member-list="${input.dataset.sbIgMemberInput}"]`);
      if (list) bindMemberSearch(input, list);
    });

    listEl.querySelectorAll('[data-sb-delete]').forEach(btn => {
      btn.onclick = async function () {
        const i = Number(this.dataset.sbDelete);
        const sb = starboards[i];
        if (!(await confirmAsync('Delete Starboard', `Delete the <strong>${esc(sb.emoji)}</strong> starboard? Entries will no longer be updated.`))) return;
        const r = await api('/api/data/guild-starboard-update', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, emoji: sb.emoji, action: 'delete' }),
        });
        if (r.ok) { toast('Starboard deleted.', 'success'); await refresh(); } else toast(r.error || 'Failed.', 'error');
      };
    });

    listEl.querySelectorAll('[data-sb-emoji-pick]').forEach(btn => {
      btn.onclick = async function () {
        const i = Number(this.dataset.sbEmojiPick);
        const sb = starboards[i];
        const emojiRaw = await emojiPickerAsync(
          'Edit Starboard Emoji',
          'Select the emoji users react with:',
          await loadDefaultEmojis(),
          emojis,
        );
        if (!emojiRaw) return;
        const newEmoji = normalizeEmoji(emojiRaw.trim());
        if (!newEmoji || newEmoji === sb.emoji) return;
        const ok = await saveStarboard(sb, { oldEmoji: sb.emoji, renameTo: newEmoji });
        if (ok) await refresh();
      };
    });

    listEl.querySelectorAll('[data-sb-field]').forEach(inp => {
      inp.onchange = async function () {
        const i = Number(this.dataset.sbIdx);
        const field = this.dataset.sbField;
        const sb = starboards[i];
        const restore = () => {
          if (field === 'threshold') this.value = sb.threshold ?? 1;
          else if (field === 'color') this.value = sb.color != null ? intToHex(sb.color) : '#ffac33';
          else this.value = sb[field] || '';
        };
        let value = this.value;
        if (field === 'threshold') {
          value = Number(this.value);
          if (this.value.trim() === '' || !validThreshold(value)) {
            toast('Threshold must be a whole number of 1 or more.', 'error');
            restore();
            return;
          }
        } else if (field === 'color') {
          value = hexToInt(this.value);
        }
        // Save from a copy so a failed request leaves the stored state intact.
        const draft = { ...sb, [field]: value };
        if (await saveStarboard(draft)) Object.assign(sb, draft);
        else restore();
      };
    });

    listEl.querySelectorAll('[data-sb-bool]').forEach(t => {
      const i = Number(t.dataset.sbIdx);
      const key = t.dataset.sbBool;
      const sb = starboards[i];
      const enabled = key === 'selfStar' ? !!sb.selfStar : sb[key] !== false;
      t.dataset.disabled = String(!enabled);
      t.classList.toggle('on', enabled);
      t.onclick = async function () {
        const current = key === 'selfStar' ? !!sb.selfStar : sb[key] !== false;
        const next = !current;

        await saveToggle({
          el: this,
          next,
          request: async () => {
            const draft = { ...sb, [key]: next };
            const ok = await saveStarboard(draft, { deferFeedback: true });
            if (ok) Object.assign(sb, draft);
            return ok;
          },
        });
      };
    });

    listEl.querySelectorAll('[data-sb-ig-type]').forEach(sel => {
      sel.onchange = function () {
        const i = this.dataset.sbIgType;
        const targetSel = listEl.querySelector(`[data-sb-ig-target="${i}"]`);
        const memberWrap = listEl.querySelector(`[data-sb-ig-member-wrap="${i}"]`);
        const memberInput = listEl.querySelector(`[data-sb-ig-member-input="${i}"]`);
        const memberList = listEl.querySelector(`[data-sb-ig-member-list="${i}"]`);
        targetSel.innerHTML = '';
        targetSel.style.display = 'none';
        if (memberInput) {
          if (memberInput._searchTimer) {
            clearTimeout(memberInput._searchTimer);
            memberInput._searchTimer = null;
          }
          memberInput._searchSeq = (memberInput._searchSeq || 0) + 1;
          memberInput.value = '';
          delete memberInput.dataset.memberId;
        }
        if (memberList) {
          memberList.innerHTML = '';
          memberList.style.display = 'none';
        }
        if (this.value === 'member') {
          if (memberWrap) memberWrap.style.display = '';
          return;
        }
        if (memberWrap) memberWrap.style.display = 'none';
        targetSel.innerHTML = this.value === 'role' ? roleOptions(null) : channelOptions(null);
        targetSel.style.display = '';
      };
    });

    listEl.querySelectorAll('[data-sb-ig-add]').forEach(btn => {
      btn.onclick = async function () {
        const i = Number(this.dataset.sbIgAdd);
        const sb = starboards[i];
        const typeSel = listEl.querySelector(`[data-sb-ig-type="${i}"]`);
        const type = typeSel.value;
        let targetId = null;
        if (type === 'channel' || type === 'role') {
          targetId = listEl.querySelector(`[data-sb-ig-target="${i}"]`).value;
        } else {
          targetId = listEl.querySelector(`[data-sb-ig-member-input="${i}"]`)?.dataset.memberId || null;
        }
        if (!targetId) {
          toast(type === 'member' ? 'Select a member from the search results.' : 'Select a target.', 'error');
          return;
        }
        const r = await api('/api/data/guild-starboard-ignore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, emoji: sb.emoji, action: 'add', targetId, targetType: type }),
        });
        if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
      };
    });

    listEl.querySelectorAll('[data-sb-rm-ignore]').forEach(btn => {
      btn.onclick = async function () {
        const [i, targetId, targetType] = this.dataset.sbRmIgnore.split('|');
        const sb = starboards[Number(i)];
        const r = await api('/api/data/guild-starboard-ignore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId, emoji: sb.emoji, action: 'remove', targetId, targetType }),
        });
        if (r.ok) { showSaved(); await refresh(); } else toast(r.error || 'Failed.', 'error');
      };
    });
  }

  async function refresh() {
    if (!(await loadAll())) return;
    renderStarboards();
  }

  renderStarboards();
}
