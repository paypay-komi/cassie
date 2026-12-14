export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved } = ctx;
  const data = await api(`/api/data/guild-shop?guildId=${encodeURIComponent(guildId)}`);
  if (!data.ok) {
    document.getElementById("shop-items").innerHTML = '<div class="msg msg-error">Failed to load the shop.</div>';
    return;
  }
  let items = data.items || [];

  function form(host) {
    host.innerHTML = `
      <div class="automod-filter-grid">
        <div class="automod-field"><label>Name</label><input class="input" id="shop-name" maxlength="40"></div>
        <div class="automod-field"><label>Price</label><input class="input" id="shop-price" type="number" min="0" value="100"></div>
        <div class="automod-field"><label>Sell price (0 = cannot sell)</label><input class="input" id="shop-sell" type="number" min="0" value="50"></div>
        <div class="automod-field"><label>Stock (blank = unlimited)</label><input class="input" id="shop-stock" type="number" min="0"></div>
        <div class="automod-field"><label>Max owned (blank = unlimited)</label><input class="input" id="shop-max" type="number" min="0"></div>
        <div class="automod-field"><label>Role id to grant on use</label><input class="input" id="shop-role" inputmode="numeric"></div>
      </div>
      <div class="automod-field" style="margin-top:var(--sp-3)"><label>Description</label><input class="input" id="shop-desc" maxlength="200"></div>
      <button class="btn btn-primary" id="shop-save" style="margin-top:var(--sp-3)" type="button">Save item</button>`;
    host.querySelector("#shop-save").onclick = async () => {
      const body = {
        guildId,
        action: "save",
        item: {
          name: host.querySelector("#shop-name").value,
          price: host.querySelector("#shop-price").value,
          sellPrice: host.querySelector("#shop-sell").value,
          stock: host.querySelector("#shop-stock").value,
          maxOwn: host.querySelector("#shop-max").value,
          roleId: host.querySelector("#shop-role").value,
          description: host.querySelector("#shop-desc").value,
          enabled: true,
        },
      };
      const result = await api("/api/data/guild-shop-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!result.ok) { toast(result.error || "Couldn't save.", "error"); return; }
      showSaved();
      const fresh = await api(`/api/data/guild-shop?guildId=${encodeURIComponent(guildId)}`);
      items = fresh.items || [];
      render();
    };
  }

  function render() {
    const host = document.getElementById("shop-items");
    if (!items.length) {
      host.innerHTML = '<div class="automod-list-empty">No items yet.</div>';
      return;
    }
    host.innerHTML = items.map((item) => `
      <div class="item" style="display:flex;gap:var(--sp-3);justify-content:space-between;align-items:center">
        <span><strong>${esc(item.name)}</strong> — ${item.price}${item.sellPrice == null ? "" : ` / sell ${item.sellPrice}`}${item.enabled ? "" : " · hidden"}</span>
        <!-- Same destructive token as tags/starboard/echo list removes -->
        <button class="btn btn-sm btn-danger" type="button" data-id="${esc(item.id)}">Remove</button>
      </div>`).join("");
    host.querySelectorAll("button[data-id]").forEach((btn) => {
      btn.onclick = async () => {
        const result = await api("/api/data/guild-shop-update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guildId, action: "delete", id: btn.dataset.id }),
        });
        if (!result.ok) { toast(result.error || "Couldn't remove.", "error"); return; }
        items = items.filter((item) => item.id !== btn.dataset.id);
        render();
      };
    });
  }

  form(document.getElementById("shop-form"));
  render();
}
