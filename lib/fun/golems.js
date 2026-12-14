const CORE_COST = 25;
const HARVEST_MS = 30 * 60 * 1000;
const MAX_CORES = 5;
const KINDS = ["mining", "fisherman"];

function normalizeKind(kind) {
	const value = String(kind || "").toLowerCase();
	if (value === "mine" || value === "mining") return "mining";
	if (value === "fish" || value === "fisherman") return "fisherman";
	return null;
}

function createGolem(kind) {
	const normalized = normalizeKind(kind);
	if (!normalized) return { error: "kind", message: "Golems are `mining` or `fisherman`." };
	return {
		golem: { kind: normalized, cores: 1, level: 1, stored: 0, lastHarvestAt: null },
		message: normalized === "mining"
			? "A mining golem clanks awake with one core, ready to dig carrots."
			: "A fisherman golem settles by the stream with one core.",
	};
}

function addCore(golem, profile) {
	if (!golem) return { error: "none", message: "You don't have that golem yet." };
	if (golem.cores >= MAX_CORES) return { error: "full", message: "This golem's core burrow is full (5)." };
	if ((profile?.carrots || 0) < CORE_COST) {
		return { error: "poor", message: `Another core costs **${CORE_COST}** carrots.` };
	}
	const cores = golem.cores + 1;
	return {
		golem: { ...golem, cores, level: cores },
		profile: { ...profile, carrots: profile.carrots - CORE_COST },
		message: `Core set. **${golem.kind}** golem is level **${cores}** (${cores} cores).`,
	};
}

function yieldFor(golem) {
	if (golem.kind === "fisherman") return 2 * golem.cores * golem.level;
	return 4 * golem.cores * golem.level;
}

function harvest(golem, now) {
	if (!golem) return { error: "none", message: "That golem isn't built yet." };
	if (golem.lastHarvestAt && now - new Date(golem.lastHarvestAt).getTime() < HARVEST_MS) {
		const left = HARVEST_MS - (now - new Date(golem.lastHarvestAt).getTime());
		return { error: "cooldown", message: `The golem is still working. About ${Math.ceil(left / 60000)} min left.` };
	}
	const amount = yieldFor(golem);
	return {
		golem: { ...golem, stored: golem.stored + amount, lastHarvestAt: new Date(now) },
		amount,
		message: golem.kind === "mining"
			? `The mining golem dumped **${amount}** carrots into its pouch.`
			: `The fisherman golem piled **${amount}** fish into its pouch.`,
	};
}

function collect(golem, profile) {
	if (!golem) return { error: "none", message: "That golem isn't built yet." };
	if (!golem.stored) return { error: "empty", message: "The pouch is empty. Send the golem to work first." };
	const got = golem.stored;
	const nextProfile = { ...profile };
	if (golem.kind === "fisherman") nextProfile.fish = (profile.fish || 0) + got;
	else nextProfile.carrots = (profile.carrots || 0) + got;
	const label = golem.kind === "fisherman" ? "fish" : "carrots";
	return {
		golem: { ...golem, stored: 0 },
		profile: nextProfile,
		got,
		message: `You collected **${got}** ${label}.`,
	};
}

function statusText(golems, profile) {
	const lines = (golems || []).map((golem) => {
		const noun = golem.kind === "fisherman" ? "fish" : "carrots";
		return `**${golem.kind}** · cores ${golem.cores} · level ${golem.level} · pouch ${golem.stored} ${noun}`;
	});
	if (!lines.length) lines.push("No golems yet. `c.golem mine` or `c.golem fish` builds one.");
	return `🐰 **Golems**\n${lines.join("\n")}\nYour carrots: **${profile?.carrots ?? 0}** · fish: **${profile?.fish ?? 0}**`;
}

module.exports = {
	CORE_COST,
	HARVEST_MS,
	MAX_CORES,
	KINDS,
	normalizeKind,
	createGolem,
	addCore,
	yieldFor,
	harvest,
	collect,
	statusText,
};
