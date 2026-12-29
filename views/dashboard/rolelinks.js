export async function init(ctx) {
	const { guildId, api, esc, toast, showSaved, confirmAsync } = ctx;

	let roles = [];
	let links = [];
	let targetRoleId = "";

	function roleColor(role) {
		const color = String(role?.color || "").trim();
		if (!color || color === "#000000" || color === "#000001") {
			return "#9aa0a6";
		}
		return color;
	}

	function findRole(id) {
		return roles.find((role) => role.id === id);
	}

	function roleColored(id) {
		const role = findRole(id);
		if (!role) return `@${esc(id)}`;
		return `<span style="color:${esc(roleColor(role))}">@${esc(role.name)}</span>`;
	}

	function rawRoleName(id) {
		const role = findRole(id);
		return role ? role.name : id;
	}

	function setTargetDisplay() {
		const label = document.getElementById("rl-target-toggle-text");
		if (label) {
			label.innerHTML = targetRoleId
				? roleColored(targetRoleId)
				: "Select a target role...";
		}
	}

	function setTargetPanel(open) {
		const panel = document.getElementById("rl-target-panel");
		if (!panel) return;
		panel.style.display = open ? "block" : "none";
	}

	function setSourcePanel(open) {
		const panel = document.getElementById("rl-source-panel");
		if (!panel) return;
		panel.style.display = open ? "block" : "none";
	}

	function renderTargetList() {
		const list = document.getElementById("rl-target-list");
		const query = document
			.getElementById("rl-target-search")
			.value.trim()
			.toLowerCase();
		list.innerHTML =
			roles
				.filter((role) => !query || role.name.toLowerCase().includes(query))
				.map(
					(role) => `<div class="rl-target-row" onclick="window._rlSelectTarget('${role.id}')" style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:6px;cursor:pointer;${role.id === targetRoleId ? "background:var(--hover)" : ""}">
						<span style="color:${esc(roleColor(role))}">@${esc(role.name)}</span>
					</div>`,
				)
				.join("") || '<div class="inline-empty">No roles available.</div>';
	}

	function updateSourceCount() {
		const count = document.querySelectorAll(
			'#rl-source-list input[type="checkbox"]:checked',
		).length;
		const label = document.getElementById("rl-source-count");
		if (label) label.textContent = `${count} selected`;
		const button = document.getElementById("rl-source-toggle");
		if (button) {
			button.textContent = count
				? `Source roles (${count} selected)`
				: "Choose source roles";
		}
	}

	function applySourceFilter() {
		const query = document
			.getElementById("rl-source-search")
			.value.trim()
			.toLowerCase();
		document.querySelectorAll("#rl-source-list .rl-source-row").forEach((row) => {
			const checkbox = row.querySelector('input[type="checkbox"]');
			const matches = !query || row.dataset.name.includes(query);
			const isTarget = checkbox.value === targetRoleId;
			row.style.display = matches && !isTarget ? "flex" : "none";
		});
	}

	function renderSourceList(selected = []) {
		const list = document.getElementById("rl-source-list");
		const selectedSet = new Set(selected);
		list.innerHTML =
			roles
				.map(
					(role) => `<label class="rl-source-row" data-name="${esc(role.name.toLowerCase())}" style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:6px;cursor:pointer">
						<input type="checkbox" value="${esc(role.id)}" ${selectedSet.has(role.id) ? "checked" : ""} onchange="window._rlUpdateCount()" style="accent-color:var(--accent)">
						<span style="color:${esc(roleColor(role))}">@${esc(role.name)}</span>
					</label>`,
				)
				.join("") || '<div class="inline-empty">No roles available.</div>';
		applySourceFilter();
		updateSourceCount();
	}

	async function load() {
		const [linksRes, targetsRes] = await Promise.all([
			api(`/api/data/guild-rolelinks?guildId=${encodeURIComponent(guildId)}`),
			api(`/api/data/guild-targets?guildId=${encodeURIComponent(guildId)}`),
		]);
		if (!linksRes.ok) {
			toast(linksRes.error || "Failed to load role links.", "error");
			return;
		}
		roles = targetsRes.ok
			? (targetsRes.roles || [])
					.filter((role) => role.id !== guildId && !role.managed)
					.sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
			: [];
		links = linksRes.links || [];

		renderTargetList();
		setTargetDisplay();
		// Keep showing the saved sources of the target that is still selected.
		const current = links.find((link) => link.targetRoleId === targetRoleId);
		renderSourceList(current?.sourceRoleIds || []);
		renderList();
	}

	function renderList() {
		const host = document.getElementById("rl-list");
		if (!links.length) {
			host.innerHTML =
				'<div class="inline-empty">No role links yet. Pick a target and one or more source roles above.</div>';
			return;
		}

		host.innerHTML = links
			.map((link) => {
				const sourceNames = (link.sourceRoleIds || [])
					.map((id) => roleColored(id))
					.join(", ");
				return `<div class="form-row" style="align-items:center;justify-content:space-between;gap:var(--sp-3);padding:var(--sp-3) 0;border-bottom:1px solid var(--border)">
					<div style="min-width:0">
						<div style="font-weight:600">${esc(link.name)} → ${roleColored(link.targetRoleId)}</div>
						<div class="form-hint">Source roles: ${sourceNames || "none"}</div>
					</div>
					<div style="display:flex;gap:8px;flex:0 0 auto">
						<div class="toggle${link.enabled ? " on" : ""}" data-disabled="${link.enabled ? "false" : "true"}" onclick="window._rlToggle('${link.id}', ${link.enabled ? "false" : "true"})" data-tooltip="Turn this link on or off."></div>
						<button class="btn btn-secondary" onclick="window._rlEdit('${link.id}')">Edit</button>
						<!-- Destructive action — shared btn-danger, not secondary -->
						<button class="btn btn-danger" onclick="window._rlDelete('${link.id}')">Delete</button>
					</div>
				</div>`;
			})
			.join("");
	}

	window._rlSelectTarget = function (id) {
		const previous = links.find((link) => link.targetRoleId === targetRoleId);
		const changed = id !== targetRoleId;
		targetRoleId = id;
		setTargetDisplay();
		renderTargetList();
		setTargetPanel(false);
		const existing = links.find((link) => link.targetRoleId === id);
		if (changed && existing) {
			// Load the saved sources so saving does not silently replace them.
			renderSourceList(existing.sourceRoleIds || []);
			setSourcePanel(true);
		} else if (changed && previous) {
			// Don't carry another link's sources over to a new target.
			renderSourceList();
		} else {
			applySourceFilter();
			updateSourceCount();
		}
	};

	window._rlToggleTarget = function () {
		const panel = document.getElementById("rl-target-panel");
		setTargetPanel(!panel || panel.style.display === "none");
	};

	window._rlFilterTargets = renderTargetList;
	window._rlUpdateCount = updateSourceCount;
	window._rlFilterSources = applySourceFilter;
	window._rlToggleSources = function () {
		const panel = document.getElementById("rl-source-panel");
		setSourcePanel(!panel || panel.style.display === "none");
	};

	window._rlEdit = function (id) {
		const link = links.find((item) => item.id === id);
		if (!link) return;
		targetRoleId = link.targetRoleId;
		setTargetDisplay();
		renderTargetList();
		renderSourceList(link.sourceRoleIds || []);
		setSourcePanel(true);
	};

	window._rlSave = async function () {
		const sourceRoleIds = [
			...document.querySelectorAll(
				'#rl-source-list input[type="checkbox"]:checked',
			),
		]
			.map((checkbox) => checkbox.value)
			.filter((id) => id && id !== targetRoleId);
		if (!targetRoleId || !sourceRoleIds.length) {
			toast("Pick a target role and at least one source role.", "error");
			return;
		}

		const existing = links.find((link) => link.targetRoleId === targetRoleId);
		const payload = {
			guildId,
			action: existing ? "update" : "create",
			id: existing?.id,
			name: rawRoleName(targetRoleId),
			targetRoleId,
			sourceRoleIds,
		};
		const result = await api("/api/data/guild-rolelinks-update", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
		if (!result.ok) {
			toast(result.error || "Could not save role link.", "error");
			return;
		}
		showSaved();
		await load();
	};

	window._rlDelete = async function (id) {
		const link = links.find((item) => item.id === id);
		if (!link) return;
		if (
			!(await confirmAsync(
				"Delete role link",
				`Delete the link for ${esc(link.name)}? Existing members keep the role.`,
			))
		) {
			return;
		}
		const result = await api("/api/data/guild-rolelinks-update", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ guildId, action: "delete", id }),
		});
		if (!result.ok) {
			toast(result.error || "Could not delete role link.", "error");
			return;
		}
		showSaved();
		await load();
	};

	window._rlToggle = async function (id, enabled) {
		const result = await api("/api/data/guild-rolelinks-update", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ guildId, action: "update", id, enabled }),
		});
		if (!result.ok) {
			toast(result.error || "Could not update role link.", "error");
			return;
		}
		showSaved();
		await load();
	};

	window._rlSync = async function () {
		toast("Syncing role links...", "info");
		const result = await api("/api/data/guild-rolelinks-update", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ guildId, action: "sync" }),
		});
		if (!result.ok) {
			toast(result.error || "Could not sync role links.", "error");
			return;
		}
		toast(
			`Synced ${result.scanned} members: added ${result.added}, removed ${result.removed}.`,
			"success",
		);
	};

	await load();
}
