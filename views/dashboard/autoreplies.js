export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved } = ctx;
  let data = await api(`/api/data/guild-autoreplies?guildId=${encodeURIComponent(guildId)}`);
  if (!data.ok) {
    document.getElementById("ar-list").textContent = "Failed to load auto replies.";
    return;
  }

  async function reload() {
    data = await api(`/api/data/guild-autoreplies?guildId=${encodeURIComponent(guildId)}`);
    render();
  }

  function render() {
    const rows = data.rows || [];
    document.getElementById("ar-list").innerHTML = rows.length ? rows.map((row) => `
      <div class="item" style="display:flex;gap:var(--sp-3);justify-content:space-between;align-items:center">
        <span><strong>${esc(row.trigger)}</strong> (${esc(row.matchMode)})${row.enabled ? "" : " · off"} → ${esc(row.response.slice(0, 80))}</span>
        <span>
          <!-- Secondary for toggle; danger matches tags/starboard/echo Remove/Delete -->
          <button class="btn btn-sm btn-secondary" type="button" data-toggle="${esc(row.id)}">${row.enabled ? "Disable" : "Enable"}</button>
          <button class="btn btn-sm btn-danger" type="button" data-del="${esc(row.id)}">Remove</button>
        </span>
      </div>`).join("") : '<div class="automod-list-empty">No auto replies yet.</div>';
    document.querySelectorAll("[data-del]").forEach((btn) => {
      btn.onclick = async () => {
        const result = await api("/api/data/guild-autoreplies-update", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guildId, action: "delete", id: btn.dataset.del }),
        });
        if (!result.ok) { toast(result.error || "Couldn't remove.", "error"); return; }
        await reload();
      };
    });
    document.querySelectorAll("[data-toggle]").forEach((btn) => {
      btn.onclick = async () => {
        const result = await api("/api/data/guild-autoreplies-update", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guildId, action: "toggle", id: btn.dataset.toggle }),
        });
        if (!result.ok) { toast(result.error || "Couldn't update.", "error"); return; }
        showSaved();
        await reload();
      };
    });
  }

  document.getElementById("ar-form").innerHTML = `
    <div class="automod-filter-grid">
      <div class="automod-field"><label>Trigger</label><input class="input" id="ar-trigger" maxlength="80"></div>
      <div class="automod-field"><label>Match</label>
        <select class="input" id="ar-mode"><option value="contains">Contains</option><option value="exact">Exact</option><option value="starts">Starts with</option></select>
      </div>
    </div>
    <div class="automod-field" style="margin-top:var(--sp-3)"><label>Response</label><input class="input" id="ar-response" maxlength="500"></div>
    <button class="btn btn-primary" id="ar-add" type="button" style="margin-top:var(--sp-3)">Add reply</button>`;
  document.getElementById("ar-add").onclick = async () => {
    const result = await api("/api/data/guild-autoreplies-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        guildId,
        action: "add",
        trigger: document.getElementById("ar-trigger").value,
        response: document.getElementById("ar-response").value,
        matchMode: document.getElementById("ar-mode").value,
      }),
    });
    if (!result.ok) { toast(result.error || "Couldn't add.", "error"); return; }
    showSaved();
    await reload();
  };
  render();
}
