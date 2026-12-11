export async function init(ctx) {
	const { guildId, api, esc, toast, showSaved } = ctx;

	let config = {};
	let channels = [];

	async function loadAll() {
		const [cfgRes, tgtRes] = await Promise.all([
			api(`/api/data/guild-config-bulk?guildId=${encodeURIComponent(guildId)}`),
			api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
		]);
		if (!cfgRes.ok) return false;
		config = (cfgRes.config || {}).goodbyeConfig || {};
		const targets = tgtRes.ok ? tgtRes : {};
		channels = (targets.channels || []).filter(
			(ch) => ch.type === "text" || ch.type === 0 || ch.type === 5,
		);
		return true;
	}

	if (!(await loadAll())) {
		document.getElementById("goodbye-config").innerHTML =
			'<div class="msg msg-error">Failed to load goodbye settings.</div>';
		return;
	}

	function setToggle(on) {
		const el = document.getElementById("goodbye-enabled");
		if (!el) return;
		el.dataset.disabled = String(!on);
		el.classList.toggle("on", on);
	}

	function channelOptions(selected) {
		let html = '<option value="">None</option>';
		for (const channel of channels) {
			html += `<option value="${esc(channel.id)}" ${channel.id === selected ? "selected" : ""}>#${esc(channel.name)}</option>`;
		}
		return html;
	}

	async function saveConfig(patch) {
		const result = await api("/api/data/guild-goodbye-update", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ guildId, config: patch }),
		});
		if (!result.ok) {
			toast(result.error || "Failed to save.", "error");
			return false;
		}
		Object.assign(config, result.config || patch);
		showSaved();
		return true;
	}

	const host = document.getElementById("goodbye-config");
	host.innerHTML = `
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Goodbye Messages</div>
        <div class="toggle-desc">Send a message when a member leaves.</div>
      </div>
      <div class="toggle" id="goodbye-enabled" data-disabled="${config.enabled === false}" data-tooltip="Turn goodbye messages on or off."></div>
    </div>
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Channel</div>
        <div class="toggle-desc">Where goodbye messages are posted.</div>
      </div>
      <select class="input" id="goodbye-channel" style="width:260px" data-tooltip="Channel for goodbye messages; None disables them.">${channelOptions(config.channelId)}</select>
    </div>
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Message</div>
        <div class="toggle-desc">Use {user}, {user.tag}, {guild}, {memberCount}</div>
      </div>
      <textarea class="input" id="goodbye-message" rows="3" style="width:100%;max-width:520px;resize:vertical" placeholder="Goodbye {user.tag}!" data-tooltip="Available tokens: {user}, {user.tag}, {guild}, {memberCount}.">${esc(config.message || "")}</textarea>
    </div>`;

	setToggle(config.enabled !== false);

	host.querySelector("#goodbye-enabled").onclick = async function () {
		const next = config.enabled === false;
		await saveConfig({ enabled: next });
		setToggle(config.enabled !== false);
	};
	host.querySelector("#goodbye-channel").onchange = function () {
		saveConfig({ channelId: this.value || null });
	};
	host.querySelector("#goodbye-message").onchange = function () {
		saveConfig({ message: this.value });
	};
}
