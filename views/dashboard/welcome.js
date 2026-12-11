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
		const bulk = cfgRes.config || {};
		config =
			bulk.welcomeConfig ||
			(bulk.inviteConfig
				? {
						enabled: true,
						channelId: bulk.inviteConfig.channelId,
						message: bulk.inviteConfig.message,
					}
				: {});
		const targets = tgtRes.ok ? tgtRes : {};
		channels = (targets.channels || []).filter(
			(ch) => ch.type === "text" || ch.type === 0 || ch.type === 5,
		);
		return true;
	}

	if (!(await loadAll())) {
		document.getElementById("welcome-config").innerHTML =
			'<div class="msg msg-error">Failed to load welcome settings.</div>';
		return;
	}

	function setToggle(on) {
		const el = document.getElementById("welcome-enabled");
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
		const result = await api("/api/data/guild-welcome-update", {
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

	const host = document.getElementById("welcome-config");
	host.innerHTML = `
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Welcome Messages</div>
        <div class="toggle-desc">Send a message when a member joins.</div>
      </div>
      <div class="toggle" id="welcome-enabled" data-disabled="${config.enabled === false}" data-tooltip="Turn welcome messages on or off."></div>
    </div>
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Channel</div>
        <div class="toggle-desc">Where welcome messages are posted.</div>
      </div>
      <select class="input" id="welcome-channel" style="width:260px" data-tooltip="Channel for welcome messages; None disables them.">${channelOptions(config.channelId)}</select>
    </div>
    <div class="toggle-row">
      <div class="toggle-info">
        <div class="toggle-label">Message</div>
        <div class="toggle-desc">Use {user}, {user.tag}, {guild}, {inviter}, {invites}, {code}</div>
      </div>
      <textarea class="input" id="welcome-message" rows="3" style="width:100%;max-width:520px;resize:vertical" placeholder="Welcome {user} to {guild}!" data-tooltip="Available tokens: {user}, {user.tag}, {guild}, {inviter}, {invites}, {code}.">${esc(config.message || "")}</textarea>
    </div>`;

	setToggle(config.enabled !== false);

	host.querySelector("#welcome-enabled").onclick = async function () {
		const next = config.enabled === false;
		await saveConfig({ enabled: next });
		setToggle(config.enabled !== false);
	};
	host.querySelector("#welcome-channel").onchange = function () {
		saveConfig({ channelId: this.value || null });
	};
	host.querySelector("#welcome-message").onchange = function () {
		saveConfig({ message: this.value });
	};
}
