const DEFAULT_SERVER_MODE = "default_on";

const SERVER_MODES = {
	on: "on",
	off: "off",
	user: "default_on",
	users: "default_on",
	allow: "default_on",
	allowed: "default_on",
	choice: "default_on",
	auto: "default_on",
	default: "default_on",
	default_on: "default_on",
	defaulton: "default_on",
	on_by_default: "default_on",
	opt_out: "default_on",
	optout: "default_on",
	user_on: "default_on",
	default_off: "default_off",
	defaultoff: "default_off",
	off_by_default: "default_off",
	opt_in: "default_off",
	optin: "default_off",
	user_off: "default_off",
};

const TRUE_VALUES = new Set(["on", "true", "yes", "enable", "enabled"]);
const FALSE_VALUES = new Set(["off", "false", "no", "disable", "disabled"]);

function parseUserEnabled(value) {
	const normalized = String(value ?? "").trim().toLowerCase();
	if (TRUE_VALUES.has(normalized)) return true;
	if (FALSE_VALUES.has(normalized)) return false;
	return null;
}

function parseServerMode(value) {
	const normalized = String(value ?? "")
		.trim()
		.toLowerCase()
		.replace(/[\s-]+/g, "_");
	return Object.prototype.hasOwnProperty.call(SERVER_MODES, normalized)
		? SERVER_MODES[normalized]
		: null;
}

function resolveMeowEnabled(serverMode, userEnabled) {
	if (serverMode === "on") return true;
	if (serverMode === "off") return false;
	if (serverMode === "default_off") return userEnabled === true;
	return userEnabled !== false;
}

function shouldPromptForMeow({ serverMode, hasUserPreference }) {
	if (hasUserPreference) return false;
	return serverMode === "default_on" || serverMode === "default_off";
}

async function getMeowSettings(prisma, { userId, guildId }) {
	const [user, guild] = await Promise.all([
		prisma.userMeowSettings
			.findUnique({
				where: { userId },
				select: { enabled: true },
			})
			.catch(() => null),
		guildId
			? prisma.guildSettings
					.findUnique({
						where: { guildId },
						select: { meowMode: true },
					})
					.catch(() => null)
			: null,
	]);

	const userEnabled = user ? user.enabled : null;
	const serverMode =
		parseServerMode(guild?.meowMode) ?? DEFAULT_SERVER_MODE;

	return {
		userEnabled,
		hasUserPreference: !!user,
		serverMode,
		effective: resolveMeowEnabled(serverMode, userEnabled),
	};
}

module.exports = {
	DEFAULT_SERVER_MODE,
	parseUserEnabled,
	parseServerMode,
	resolveMeowEnabled,
	shouldPromptForMeow,
	getMeowSettings,
};
