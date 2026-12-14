export async function init(ctx) {
  const { guildId, api, esc, showMsg } = ctx;
  const box = document.getElementById("burrowlog-list");
  const data = await api(`/api/data/utility-audit?guildId=${guildId}`);
  if (!data.ok) {
    showMsg(data.error || "The burrow log didn't open.");
    return;
  }
  const entries = data.entries || [];
  if (!entries.length) {
    box.innerHTML = '<div class="card"><div class="card-body">The burrow log is still a blank patch of clover.</div></div>';
    return;
  }
  box.innerHTML = `<div class="card"><div class="card-body">${entries.map((entry) => {
    const when = esc(new Date(entry.createdAt).toLocaleString());
    const who = esc(entry.userId);
    const action = esc(entry.action);
    const detail = entry.detail ? `<div class="muted">${esc(entry.detail)}</div>` : "";
    return `<div class="row" style="margin-bottom:12px"><div><strong>${action}</strong> · ${who}<div class="muted">${when}</div>${detail}</div></div>`;
  }).join("")}</div></div>`;
}
