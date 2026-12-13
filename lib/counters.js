const KINDS = new Set(["members", "humans", "bots", "boosts", "role", "goal"]);

const DEFAULT_TEMPLATES = {
	members: "{count} members",
	humans: "{count} humans",
	bots: "{count} bots",
	boosts: "{count} boosts",
	role: "{count} with role",
	goal: "{count} / {goal} members",
};

function createEditBudget(gapMs = 10 * 60 * 1000) {
	const next = new Map();
	return {
		can(id, now = Date.now()) {
			return now >= (next.get(id) || 0);
		},
		mark(id, now = Date.now()) {
			next.set(id, now + gapMs);
		},
	};
}

const editBudget = createEditBudget();

function counterValue(kind, stats) {
	switch (kind) {
		case "members":
		case "goal":
			return stats.members;
		case "humans":
			return stats.humans;
		case "bots":
			return stats.bots;
		case "boosts":
			return stats.boosts;
		case "role":
			return stats.roleCount;
		default:
			return null;
	}
}

function nextGoal(value, goal, step) {
	let current = Number(goal) || 0;
	const jump = Number(step) || 0;
	if (jump <= 0) return current;
	let guard = 0;
	while (value >= current && guard < 10000) {
		current += jump;
		guard += 1;
	}
	return current;
}

function renderCounterName(counter, value) {
	const goal = counter.kind === "goal"
		? nextGoal(value, counter.goal, counter.step)
		: counter.goal;
	const text = String(counter.template || "{count}")
		.replaceAll("{count}", String(value ?? 0))
		.replaceAll("{goal}", goal == null ? "" : String(goal));
	const cleaned = text.replace(/[\r\n]/g, " ").replace(/\s+/g, " ").trim();
	return (cleaned || "stats").slice(0, 100);
}

function needsFullRoster(kind) {
	return kind === "humans" || kind === "bots" || kind === "role";
}

module.exports = {
	KINDS,
	DEFAULT_TEMPLATES,
	createEditBudget,
	editBudget,
	counterValue,
	nextGoal,
	renderCounterName,
	needsFullRoster,
};
