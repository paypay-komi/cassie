// Stat-channel math. Snapshots are plain objects so tests skip Discord.

const BASIC_KINDS = ["members", "users", "bots", "roles", "text", "voice", "category", "stage", "forum", "emojis"];
const ADVANCED_KINDS = ["boosts", "tier", "online", "offline", "voice_members", "with_role", "without_role"];
const SPECIAL_KINDS = ["goal", "static"];
const ALL_KINDS = [...BASIC_KINDS, ...ADVANCED_KINDS, ...SPECIAL_KINDS];

function statValue(kind, snap = {}, roleId) {
	if (kind === "with_role") return Number(snap.withRole?.[roleId]) || 0;
	if (kind === "without_role") {
		const total = Number(snap.members) || 0;
		const withRole = Number(snap.withRole?.[roleId]) || 0;
		return Math.max(0, total - withRole);
	}
	const key = {
		members: "members",
		users: "users",
		bots: "bots",
		roles: "roles",
		text: "text",
		voice: "voice",
		category: "category",
		stage: "stage",
		forum: "forum",
		emojis: "emojis",
		boosts: "boosts",
		tier: "tier",
		online: "online",
		offline: "offline",
		voice_members: "voiceMembers",
	}[kind];
	return Number(snap[key]) || 0;
}

function advanceGoal(value, milestones = []) {
	const sorted = [...milestones].map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
	if (!sorted.length) return { goal: null, done: false };
	const next = sorted.find((n) => n > value);
	if (!next) return { goal: sorted[sorted.length - 1], done: true };
	return { goal: next, done: false };
}

function formatCounter(template, vars = {}) {
	const count = Number(vars.count) || 0;
	const goal = vars.goal == null ? "" : String(vars.goal);
	const left = vars.goal == null ? "" : String(Math.max(0, Number(vars.goal) - count));
	return String(template || "{count}")
		.replaceAll("{count}", String(count))
		.replaceAll("{goal}", goal)
		.replaceAll("{left}", left)
		.replaceAll("{name}", vars.name || "")
		.replace(/[\r\n#]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 100);
}

function counterName(row, snap) {
	if (row.kind === "static") {
		return formatCounter(row.template, { count: row.count, goal: row.goal, name: row.kind });
	}
	if (row.kind === "goal") {
		const count = Number.isFinite(row.count) && row.template?.includes("{count}") && snap.goalSource == null
			? row.count
			: statValue(row.source || "members", snap, row.roleId);
		const { goal } = advanceGoal(count, row.milestones?.length ? row.milestones : [row.goal].filter(Boolean));
		return formatCounter(row.template || "{count}/{goal}", { count, goal, name: "goal" });
	}
	const count = statValue(row.kind, snap, row.roleId);
	const label = row.kind.replaceAll("_", " ");
	return formatCounter(row.template || `{count} ${label}`, { count, name: label });
}

module.exports = {
	BASIC_KINDS,
	ADVANCED_KINDS,
	SPECIAL_KINDS,
	ALL_KINDS,
	statValue,
	advanceGoal,
	formatCounter,
	counterName,
};
