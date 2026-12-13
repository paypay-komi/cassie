function planRoleToggle({ mode, roleIds, currentRoleIds, clickedRoleId }) {
	const has = currentRoleIds.includes(clickedRoleId);
	if (mode === "unique") {
		const remove = roleIds.filter((id) => id !== clickedRoleId && currentRoleIds.includes(id));
		if (has) return { add: [], remove: [clickedRoleId, ...remove] };
		return { add: [clickedRoleId], remove };
	}
	return has
		? { add: [], remove: [clickedRoleId] }
		: { add: [clickedRoleId], remove: [] };
}

function parsePairs(text) {
	const segments = String(text || "")
		.split("|")
		.map((s) => s.trim())
		.filter(Boolean);
	const pairs = [];
	for (const segment of segments) {
		const role = segment.match(/<@&(\d{17,20})>/);
		if (!role) return { error: "role" };
		const label = segment.replace(/<@&\d{17,20}>/g, "").trim().slice(0, 80);
		if (!label) return { error: "label" };
		if (pairs.some((p) => p.roleId === role[1])) return { error: "duplicate" };
		pairs.push({ roleId: role[1], label });
	}
	if (pairs.length < 1 || pairs.length > 20) return { error: "count" };
	return { pairs };
}

module.exports = { planRoleToggle, parsePairs };
