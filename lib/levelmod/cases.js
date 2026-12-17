// Warning and case edits. Cases themselves still live on ModerationCase.

const WARN_TYPES = new Set(["warn", "verbal_warn"]);

function isWarn(modCase) {
	return WARN_TYPES.has(modCase?.type);
}

function pickWarn(cases, caseNumber) {
	const warns = (cases || []).filter(isWarn);
	if (caseNumber) {
		const n = Number(caseNumber);
		return warns.find((c) => c.caseNumber === n) || null;
	}
	return warns.slice().sort((a, b) => b.caseNumber - a.caseNumber)[0] || null;
}

function clearWarnIds(cases) {
	return (cases || []).filter(isWarn).map((c) => c.id);
}

function planCaseChange(input) {
	const op = String(input?.op || "").toLowerCase();
	if (op === "delete" || op === "remove") return { action: "delete" };
	const reason = String(input?.reason || "").trim();
	if (!reason) {
		return { error: "A reason is needed, or say `delete` to sweep the case out of the burrow." };
	}
	if (reason.length > 500) {
		return { error: "That reason is too long for one paw-note (500 characters)." };
	}
	return { action: "edit", reason };
}

function proofFromAttachment(att) {
	if (!att) return { error: "Attach a picture so the burrow has proof." };
	const type = String(att.contentType || "");
	const name = String(att.name || att.url || "");
	const ok = type.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(name);
	if (!ok) return { error: "That file isn't a picture. Use png, jpg, gif, or webp." };
	if (!att.url) return { error: "The picture has no link Cassie can keep." };
	return { url: att.url };
}

function activeMutes(members, now) {
	const t = Number(now);
	return (members || []).filter((m) => {
		const until = Number(m.communicationDisabledUntil || 0);
		return until > t;
	});
}

function activePunishments({ mutes = [], bans = [], jailed = [], tempBans = [] }, now) {
	const t = Number(now);
	const rows = [];
	for (const m of mutes) {
		if (Number(m.communicationDisabledUntil || 0) > t) {
			rows.push({ kind: "mute", userId: m.userId, until: m.communicationDisabledUntil });
		}
	}
	for (const b of bans) rows.push({ kind: "ban", userId: b.userId });
	for (const j of jailed) rows.push({ kind: "jail", userId: j.userId });
	for (const tb of tempBans) {
		const until = tb.unbanAt instanceof Date ? tb.unbanAt.getTime() : Number(tb.unbanAt);
		if (until > t) rows.push({ kind: "tempban", userId: tb.userId, until });
	}
	return rows;
}

module.exports = {
	isWarn,
	pickWarn,
	clearWarnIds,
	planCaseChange,
	proofFromAttachment,
	activeMutes,
	activePunishments,
};
