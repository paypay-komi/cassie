export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved } = ctx;
  const [data, targets] = await Promise.all([
    api(`/api/data/guild-confessions?guildId=${encodeURIComponent(guildId)}`),
    api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
  ]);
  if (!data.ok) {
    document.getElementById("confess-config").textContent = "Failed to load confessions.";
    return;
  }
  let config = data.config || { enabled: false, channelId: null, logChannelId: null };
  const channels = (targets.ok ? targets.channels || [] : []).filter((ch) => ch.type === 0 || ch.type === 5 || ch.type === "text");

  function options(selected, blank) {
    return [`<option value="">${blank}</option>`]
      .concat(channels.map((ch) => `<option value="${esc(ch.id)}" ${selected === ch.id ? "selected" : ""}>#${esc(ch.name)}</option>`))
      .join("");
  }

  async function save(patch) {
    config = { ...config, ...patch };
    const result = await api("/api/data/guild-confessions-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guildId, config }),
    });
    if (!result.ok) { toast(result.error || "Couldn't save.", "error"); return; }
    config = result.config;
    showSaved();
    render();
  }

  function render() {
    document.getElementById("confess-config").innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info"><div class="toggle-label">Enable confessions</div><div class="toggle-desc">Cassie posts them. She tries to delete the command so the author stays off the public message.</div></div>
        <div class="toggle ${config.enabled ? "on" : ""}" id="cf-on"></div>
      </div>
      <div class="automod-filter-grid" style="margin-top:var(--sp-3)">
        <div class="automod-field"><label>Public channel</label><select class="input" id="cf-channel">${options(config.channelId, "Select a channel...")}</select></div>
        <div class="automod-field"><label>Moderator log</label><select class="input" id="cf-log">${options(config.logChannelId, "Don't log authors")}</select></div>
      </div>`;
    document.getElementById("cf-on").onclick = () => save({ enabled: !config.enabled });
    document.getElementById("cf-channel").onchange = function () { save({ channelId: this.value || null }); };
    document.getElementById("cf-log").onchange = function () { save({ logChannelId: this.value || null }); };
  }
  render();
}
