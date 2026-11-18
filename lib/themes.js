const DEFAULT_PACK_ID = "default";
const CACHE_TTL_MS = 60 * 1000;

const DEFAULT_MESSAGES = Object.freeze({
	levelUp: "{user} reached **level {level}**!",
	levelUpDm: "You reached **level {level}** in **{guild}**!",
	welcome:
		"Welcome {user}! You were invited by {inviter} \u2014 they now have {invites} invite(s).",
	error: "That's not a valid command! Did you mean: {suggestion}?",
	invalidSubcommand:
		'"{input}" is not a valid subcommand. Did you mean: {suggestions}?',
	subcommandRequired:
		"Please specify a subcommand. Available subcommands: {subcommands}",
	noSubcommands: "This command has no subcommands.",
	permissionDenied:
		"{subject} need the {missing} permission(s) to {action} this command.",
	botOwnerOnly: "This command can only be used by bot owners.",
	guildOwnerOnly: "Only the server owner can use this command.",
	guildRequired: "This command can only be used in a server.",
	guildOnly: "this command must be used in a server",
	dmOnly:
		"This command (`{command}`) only works in DMs. sending you a dm (it first sends a copy of your message as some commands need the message content) ",
	dmFailed:
		"This command only works in DMs. I couldn't DM you \u2014 check your privacy settings so server members can DM you.",
	commandDisabled: "That command is disabled {scope}.{allowed}",
	commandError: "There was an error executing that command.",
	banned: "## 🚫 You're banned from the bot\n**Reason:** {reason}",
});

const packs = new Map();
const guildCache = new Map();

function registerPack(pack, { public: isPublic = false } = {}) {
	if (!pack?.id || typeof pack.id !== "string") {
		throw new Error("Theme pack requires an id");
	}
	if (!pack.messages || typeof pack.messages !== "object") {
		throw new Error("Theme pack requires messages");
	}

	const normalized = {
		id: pack.id,
		name: pack.name || pack.id,
		description: pack.description || "",
		public: Boolean(pack.public ?? isPublic),
		messages: { ...DEFAULT_MESSAGES, ...pack.messages },
	};

	packs.set(normalized.id, normalized);
	return normalized;
}

const defaultPack = registerPack(
	{
		id: DEFAULT_PACK_ID,
		name: "Default",
		description: "Cassie's normal voice.",
		public: true,
		messages: DEFAULT_MESSAGES,
	},
	{ public: true },
);

function getPack(packId, { includePrivate = false } = {}) {
	const pack = packs.get(packId);
	if (!pack) return null;
	if (!pack.public && !includePrivate) return null;
	return pack;
}

function listPacks({ includePrivate = false } = {}) {
	return [...packs.values()]
		.filter((pack) => includePrivate || pack.public)
		.sort((a, b) => a.name.localeCompare(b.name));
}

function renderThemeMessage(packOrId, key, vars = {}) {
	const pack =
		typeof packOrId === "string"
			? getPack(packOrId, { includePrivate: true })
			: packOrId;

	const template =
		pack?.messages?.[key] ?? defaultPack.messages[key] ?? "";

	return String(template).replace(/\{([\w.]+)\}/g, (match, token) => {
		if (!Object.hasOwn(vars, token)) return match;
		return String(vars[token]);
	});
}

function clearThemeCache(guildId) {
	if (guildId) guildCache.delete(guildId);
	else guildCache.clear();
}

async function getGuildTheme(
	prisma,
	guildId,
	{ includePrivate = false, force = false } = {},
) {
	const now = Date.now();
	const cached = guildCache.get(guildId);

	let packId;
	if (!force && cached && cached.expiresAt > now) {
		packId = cached.packId;
	} else {
		try {
			const row = await prisma.guildSettings.findUnique({
				where: { guildId },
				select: { themePack: true },
			});
			packId = row?.themePack || DEFAULT_PACK_ID;
			guildCache.set(guildId, {
				packId,
				expiresAt: now + CACHE_TTL_MS,
			});
		} catch {
			return defaultPack;
		}
	}

	return getPack(packId, { includePrivate }) || defaultPack;
}

async function setGuildTheme(
	prisma,
	guildId,
	packId,
	{ allowPrivate = false } = {},
) {
	const pack = getPack(packId, { includePrivate: allowPrivate });
	if (!pack) {
		throw new Error("Unknown or private theme pack");
	}

	await prisma.guildSettings.upsert({
		where: { guildId },
		update: { themePack: pack.id },
		create: { guildId, themePack: pack.id },
	});

	guildCache.set(guildId, {
		packId: pack.id,
		expiresAt: Date.now() + CACHE_TTL_MS,
	});

	return pack;
}

module.exports = {
	DEFAULT_PACK_ID,
	DEFAULT_MESSAGES,
	registerPack,
	getPack,
	listPacks,
	renderThemeMessage,
	getGuildTheme,
	setGuildTheme,
	clearThemeCache,
};
