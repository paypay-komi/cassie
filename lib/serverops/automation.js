// Auto-replies, auto-reactions, schedules, prefix-free channels, and role tags.

const MAX_CHANNELS = 10;

function matchReply(trigger, content) {
	const source = String(trigger || "").trim();
	const text = String(content || "");
	if (!source) return { ok: false, captures: [] };
	const parts = source.split("{*}");
	const escaped = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const pattern = escaped.join("([\\s\\S]*?)");
	const match = text.match(new RegExp(`^${pattern}$`, "i"));
	if (!match) return { ok: false, captures: [] };
	return { ok: true, captures: match.slice(1) };
}

function fillCaptures(response, captures = []) {
	return String(response || "").replace(/\{(\d+)\}/g, (whole, index) => {
		const value = captures[Number(index) - 1];
		return value == null ? whole : value;
	});
}

function replyAllowed(row, { channelId, roleIds = [] } = {}) {
	if (!row?.enabled) return false;
	if ((row.denyRoleIds || []).some((id) => roleIds.includes(id))) return false;
	if ((row.channelIds || []).length && !row.channelIds.includes(channelId)) return false;
	if ((row.roleIds || []).length && !row.roleIds.some((id) => roleIds.includes(id))) return false;
	return true;
}

function reactAllowed(row, { channelId, roleIds = [], content = "" } = {}) {
	const trigger = String(row?.trigger || "").trim().toLowerCase();
	if (!trigger) return false;
	if ((row.channelIds || []).length && !row.channelIds.includes(channelId)) return false;
	if ((row.roleIds || []).length && !row.roleIds.some((id) => roleIds.includes(id))) return false;
	const text = String(content || "").toLowerCase();
	const word = new RegExp(`(?:^|\\W)${trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|\\W)`, "i");
	return word.test(text);
}

function parseChannelList(tokens) {
	const ids = [];
	for (const token of tokens || []) {
		const id = String(token).match(/\d{17,20}/)?.[0];
		if (id && !ids.includes(id)) ids.push(id);
	}
	if (ids.length > MAX_CHANNELS) return { ok: false, error: "channels", ids: ids.slice(0, MAX_CHANNELS) };
	if (!ids.length) return { ok: false, error: "channels", ids: [] };
	return { ok: true, ids };
}

function nextRun({ intervalMin, weekdays = [], hour, minute, from = new Date() } = {}) {
	const start = new Date(from.getTime());
	if (intervalMin) {
		const mins = Math.max(5, Number(intervalMin) || 5);
		return new Date(start.getTime() + mins * 60 * 1000);
	}
	const days = (weekdays || []).map((day) => Number(day)).filter((day) => day >= 0 && day <= 6);
	if (!days.length || hour == null || minute == null) return null;
	for (let add = 0; add <= 8; add++) {
		const candidate = new Date(start.getTime());
		candidate.setUTCSeconds(0, 0);
		candidate.setUTCDate(candidate.getUTCDate() + add);
		candidate.setUTCHours(Number(hour), Number(minute), 0, 0);
		if (candidate <= start) continue;
		if (days.includes(candidate.getUTCDay())) return candidate;
	}
	return null;
}

function tagAction(tag, hasRole, callerRoles = []) {
	if (tag?.gateRoleId && !callerRoles.includes(tag.gateRoleId)) {
		return { ok: false, reason: "a gate role is holding that tag" };
	}
	const mode = tag?.mode || "toggle";
	if (mode === "add") return { ok: true, op: hasRole ? "keep" : "add" };
	if (mode === "remove") return { ok: true, op: hasRole ? "remove" : "keep" };
	return { ok: true, op: hasRole ? "remove" : "add" };
}

function isPrefixFree(channelIds, channelId) {
	return Array.isArray(channelIds) && channelIds.includes(channelId);
}

module.exports = {
	MAX_CHANNELS,
	matchReply,
	fillCaptures,
	replyAllowed,
	reactAllowed,
	parseChannelList,
	nextRun,
	tagAction,
	isPrefixFree,
};
