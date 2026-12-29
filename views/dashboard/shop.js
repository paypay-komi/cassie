// Mirrors the bot's default: half the price, or unsellable below 2.
function defaultSellPrice(price) {
  const n = Number(price);
  if (price === "" || !Number.isFinite(n) || n < 0) return "";
  return n < 2 ? 0 : Math.floor(n / 2);
}

export async function init(ctx) {
  const { guildId, api, esc, toast, showSaved } = ctx;
  const shopUrl = `/api/data/guild-shop?guildId=${encodeURIComponent(guildId)}`;
  const [data, targets] = await Promise.all([
    api(shopUrl),
    api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
  ]);
  if (!data.ok) {
    document.getElementById("shop-items").innerHTML = '<div class="msg msg-error">Failed to load the shop.</div>';
    return;
  }
  let items = data.items || [];
  const roles = targets.ok ? (targets.roles || []) : [];
  if (!targets.ok) toast("Couldn't load roles. Shop items can still be saved without one.", "error");
  const formHost = document.getElementById("shop-form");
  let editing = null;

  function roleName(id) {
    const role = roles.find((r) => r.id === id);
    return role ? `@${role.name}` : `Unknown role (${id})`;
  }

  function roleOptions(selected) {
    const options = ['<option value="">No role</option>'];
    const pickable = roles.filter((role) => role.id !== guildId && !role.managed);
    for (const role of pickable) {
      options.push(`<option value="${esc(role.id)}"${role.id === selected ? " selected" : ""}>@${esc(role.name)}</option>`);
    }
    // Keep a stored role that is no longer pickable so editing doesn't drop it.
    if (selected && !pickable.some((role) => role.id === selected)) {
      options.push(`<option value="${esc(selected)}" selected>${esc(roleName(selected))}</option>`);
    }
    return options.join("");
  }

  function form(item = null) {
    editing = item;
    const host = formHost;
    const title = document.getElementById("shop-form-title");
    if (title) title.textContent = item ? `Edit ${item.name}` : "Add an item";
    const price = item ? item.price : 100;
    const sell = item ? (item.sellPrice ?? 0) : defaultSellPrice(price);
    host.innerHTML = `
      <div class="automod-filter-grid">
        <div class="automod-field"><label for="shop-name">Name</label><input class="input" id="shop-name" maxlength="40" value="${esc(item?.name || "")}"></div>
        <div class="automod-field"><label for="shop-price">Price</label><input class="input" id="shop-price" type="number" min="0" value="${esc(price)}"></div>
        <div class="automod-field"><label for="shop-sell">Sell price (0 = cannot sell)</label><input class="input" id="shop-sell" type="number" min="0" value="${esc(sell)}" placeholder="Half the price"></div>
        <div class="automod-field"><label for="shop-stock">Stock (blank = unlimited)</label><input class="input" id="shop-stock" type="number" min="0" value="${esc(item?.stock ?? "")}"></div>
        <div class="automod-field"><label for="shop-max">Max owned (blank = unlimited)</label><input class="input" id="shop-max" type="number" min="0" value="${esc(item?.maxOwn ?? "")}"></div>
        <div class="automod-field"><label for="shop-role">Role to grant on use</label><select class="input" id="shop-role" style="width:100%">${roleOptions(item?.roleId || "")}</select></div>
      </div>
      <div class="automod-field" style="margin-top:var(--sp-3)"><label for="shop-desc">Description</label><input class="input" id="shop-desc" maxlength="200" value="${esc(item?.description || "")}"></div>
      <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-3)">
        <button class="btn btn-primary" id="shop-save" type="button">${item ? "Save changes" : "Save item"}</button>
        ${item ? '<button class="btn btn-secondary" id="shop-cancel" type="button">Cancel</button>' : ""}
      </div>`;

    const priceInput = host.querySelector("#shop-price");
    const sellInput = host.querySelector("#shop-sell");
    // New items follow the price until the sell price is edited by hand.
    let sellCustom = Boolean(item);
    priceInput.oninput = () => {
      if (!sellCustom) sellInput.value = defaultSellPrice(priceInput.value);
    };
    sellInput.oninput = () => { sellCustom = true; };
    const cancel = host.querySelector("#shop-cancel");
    if (cancel) cancel.onclick = () => form();

    const save = host.querySelector("#shop-save");
    save.onclick = async () => {
      const body = {
        guildId,
        action: "save",
        ...(item ? { id: item.id } : {}),
        item: {
          name: host.querySelector("#shop-name").value,
          price: priceInput.value,
          sellPrice: sellInput.value === "" ? defaultSellPrice(priceInput.value) : sellInput.value,
          stock: host.querySelector("#shop-stock").value,
          maxOwn: host.querySelector("#shop-max").value,
          roleId: host.querySelector("#shop-role").value,
          description: host.querySelector("#shop-desc").value,
          enabled: item ? item.enabled : true,
        },
      };
      save.disabled = true;
      const result = await api("/api/data/guild-shop-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      save.disabled = false;
      if (!result.ok) { toast(result.error || "Couldn't save.", "error"); return; }
      showSaved();
      const fresh = await api(shopUrl);
      if (fresh.ok) {
        items = fresh.items || [];
      } else {
        toast("Saved, but couldn't refresh the shop list.", "error");
        if (result.item) items = [...items.filter((i) => i.id !== result.item.id), result.item];
      }
      if (item) form();
      render();
    };
  }

  function details(item) {
    const parts = [
      `Stock: ${item.stock ?? "unlimited"}`,
      `Max owned: ${item.maxOwn ?? "unlimited"}`,
    ];
    if (item.roleId) parts.push(`Role: ${roleName(item.roleId)}`);
    return esc(parts.join(" · "));
  }

  function render() {
    const host = document.getElementById("shop-items");
    if (!items.length) {
      host.innerHTML = '<div class="automod-list-empty">No items yet.</div>';
      return;
    }
    host.innerHTML = items.map((item) => `
      <div class="item" style="display:flex;gap:var(--sp-3);justify-content:space-between;align-items:center;flex-wrap:wrap">
        <div style="min-width:0">
          <div><strong>${esc(item.name)}</strong> — ${item.price}${item.sellPrice == null ? "" : ` / sell ${item.sellPrice}`}${item.enabled ? "" : " · hidden"}</div>
          ${item.description ? `<div class="form-hint">${esc(item.description)}</div>` : ""}
          <div class="form-hint">${details(item)}</div>
        </div>
        <div style="display:flex;gap:var(--sp-2)">
          <button class="btn btn-sm btn-secondary" type="button" data-edit="${esc(item.id)}">Edit</button>
          <!-- Same destructive token as tags/starboard/echo list removes -->
          <button class="btn btn-sm btn-danger" type="button" data-id="${esc(item.id)}">Remove</button>
        </div>
      </div>`).join("");
    host.querySelectorAll("button[data-edit]").forEach((btn) => {
      btn.onclick = () => {
        const item = items.find((i) => i.id === btn.dataset.edit);
        if (!item) return;
        form(item);
        formHost.scrollIntoView({ behavior: "smooth", block: "center" });
        formHost.querySelector("#shop-name").focus({ preventScroll: true });
      };
    });
    host.querySelectorAll("button[data-id]").forEach((btn) => {
      btn.onclick = async () => {
        const result = await api("/api/data/guild-shop-update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guildId, action: "delete", id: btn.dataset.id }),
        });
        if (!result.ok) { toast(result.error || "Couldn't remove.", "error"); return; }
        items = items.filter((item) => item.id !== btn.dataset.id);
        if (editing?.id === btn.dataset.id) form();
        render();
      };
    });
  }

  form();
  render();
}
