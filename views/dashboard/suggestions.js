export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved } = ctx;
  const [data, targets] = await Promise.all([
    api(`/api/data/guild-suggestions?guildId=${encodeURIComponent(guildId)}`),
    api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
  ]);
  if (!data.ok) {
    document.getElementById("suggest-config").textContent = "Failed to load suggestions.";
    return;
  }
  let config = data.config || { enabled: false, channelId: null };
  const channels = (targets.ok ? targets.channels || [] : []).filter((ch) => ch.type === 0 || ch.type === 5 || ch.type === "text");

  async function save(patch) {
    config = { ...config, ...patch };
    const result = await api("/api/data/guild-suggestions-update", {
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
    const options = ['<option value="">Select a channel...</option>']
      .concat(channels.map((ch) => `<option value="${esc(ch.id)}" ${config.channelId === ch.id ? "selected" : ""}>#${esc(ch.name)}</option>`))
      .join("");
    document.getElementById("suggest-config").innerHTML = `
      <div class="toggle-row">
        <div class="toggle-info"><div class="toggle-label">Enable suggestions</div><div class="toggle-desc">Needs a channel.</div></div>
        <div class="toggle ${config.enabled ? "on" : ""}" id="sug-on"></div>
      </div>
      <div class="automod-field" style="margin-top:var(--sp-3)"><label>Channel</label><select class="input" id="sug-channel">${options}</select></div>`;
    document.getElementById("sug-on").onclick = () => save({ enabled: !config.enabled });
    document.getElementById("sug-channel").onchange = function () { save({ channelId: this.value || null }); };
    const recent = data.recent || [];
    document.getElementById("suggest-recent").innerHTML = recent.length
      ? recent.map((row) => `<div class="item"><strong>#${row.number}</strong> ${esc(row.status)} — ${esc(row.content.slice(0, 140))}</div>`).join("")
      : '<div class="automod-list-empty">None yet.</div>';
  }
  render();
}
