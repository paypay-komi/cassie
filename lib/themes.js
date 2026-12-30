const DEFAULT_PACK_ID = "default";
const CACHE_TTL_MS = 60 * 1000;

const DEFAULT_MESSAGES = Object.freeze({
	verbalWarnDm:
		"You received a verbal warning in **{guild}** from {moderator}:\n> {reason}\n\nThis was recorded as a verbal warning, not a formal warning. It won't count toward automatic punishments.",
	verbalWarnChannel:
		"## Verbal warning\n{target} \u2014 {reason}\n-# From {moderator}. Recorded as case #{case}, but it won't count toward automatic punishments.{dmNote}",
	verbalWarnDmFailed:
		"\n-# I couldn't DM them, so they only saw this message.",
	joinTestHeader: "## Join test preview",
	joinTestPreviewNote:
		"-# Preview only. No welcome message was sent and no roles were changed.",
	joinTestWelcomeHeading: "### Welcome",
	joinTestChannel: "**Channel:** {channel}",
	joinTestChannelNotSet:
		"**Channel:** not set - no welcome would be sent.",
	joinTestTrackingOff:
		"**Tracking:** off - no welcome would be sent.",
	joinTestTemplate: "**Template:** {type}",
	joinTestMessage: "**Message:**",
	joinTestAutoRolesHeading: "### Auto roles",
	joinTestNoAutoRoles: "No auto roles configured.",
	joinTestProgress:
		"**Progress:** {messages} message(s), {voice} voice, {days} day(s) in server.",
	joinTestNoActivity:
		"-# No activity row yet, so message and voice counts are 0.",
	joinTestResults:
		"**Results:** {eligible} eligible, {already} already assigned, {missing} not eligible.",
	joinTestWarnings:
		"**Warnings:** {warnings} eligible role(s) cannot be assigned right now.",
	modCaseAction: "{emoji} {target} {action} (case #{case}).",
	modTimeout:
		"{emoji} {target} timed out for **{duration}** (case #{case}).",
	modWarn: "{emoji} {target} warned (case #{case}).{escalation}",
	modWarnEscalation:
		"\nThey reached **{threshold}** warns \u2014 auto-applying `{action}`.",
	modHardban:
		"{emoji} {target} hardbanned \u2014 messages deleted (case #{case}).",
	modSoftban:
		"{emoji} {target} softbanned \u2014 messages deleted (case #{case}).",
	modLock: "{emoji} {channel} locked \u2014 {reason}",
	modUnlock: "{emoji} {channel} unlocked \u2014 {reason}",
	economyDisabled: "Economy is disabled in this server.",
	economyUsage: "Usage: `{usage}`",
	economyMentionUser: "Mention a user.",
	economyInvalidPositive: "Provide a valid positive amount.",
	economyInvalidNonNegative: "Provide a valid non-negative amount.",
	economyInsufficient: "You don't have enough coins.",
	economyBalanceLimit:
		"\u274c **Balance limit reached**\nThis user's tracked totals are already at the maximum a 32-bit integer can hold (**{max}**), so that change can't be saved.",
	economyOverflow:
		"\u274c **Balance limit reached**\nThat would bring the balance to **{total}**, which is over the maximum of **{max}**.\n\n**Why is there a maximum?**\nBalances are stored as a 32-bit signed integer \u2014 the standard whole-number type in the database. It can only hold values up to **2,147,483,647**; anything larger overflows and the database refuses to save it.\n\nTry a smaller amount, or use the `set` command to replace the balance instead of adding to it.",
	economyBalance: "**{user}**{rank}\n{symbol} **{amount}** {currency}",
	economyDailySuccess: "{symbol} **{amount}** {currency}{streak}",
	economyDailyStreak: "\n\ud83d\udd25 **{streak}-day streak!**",
	economyDailyCooldown: "Come back {time} ({exact})",
	economyWorkCooldown: "You're too tired. Come back {time}",
	economyWorkSuccess:
		"\ud83d\udcbc You worked and earned {symbol}**{amount}** {currency}.\n\u23f0 Next work: {next}{streak}",
	economyWorkStreak: "\n\ud83d\udd25 **{streak}** work streak (+{bonus} bonus)",
	economyPayUsage: "Usage: `c.pay @user <amount>`",
	economyPaySelf: "You can't pay yourself.",
	economyPaySuccess:
		"{symbol} **{amount}** {currency} sent to {target}.",
	economyPayTax:
		"\n*(Tax: {symbol}{tax} {currency} \u2014 destroyed)*",
	economyCoinflipUsage:
		"Pick `heads` or `tails`.\nUsage: `c.flip heads/tails <amount>`",
	economyCoinflipBet: "Provide a valid bet amount.",
	economyCoinflipInsufficient:
		"You don't have enough to bet that much.",
	economyCoinflipResult:
		"{emoji} **{result}** | You picked **{pick}**\n{verb} {symbol}**{amount}** {currency}\nBalance: {symbol}**{balance}** {balanceCurrency}",
	economyLeaderboardEmpty: "No economy users yet.",
	economyLeaderboardRow:
		"{medal} <@{userId}> \u2014 {symbol}**{balance}** {currency}",
	economyTransactionsEmpty: "No transactions yet.",
	economyTransactionsHeader:
		"**Transactions** (page {page}/{totalPages})",
	economyTransactionRow:
		"{time} {sign}{symbol}{amount} {currency} \u2014 {description}",
	economyVoteNoVotes:
		"You have no votes. Vote to get a vote streak reward c:",
	economyVoteExpired:
		"Sorry!!!. Your Vote streak expired. Vote again to get a vote streak reward c:",
	economyVoteAlreadyClaimed:
		"Sorry!!!. You already Claimed Your Reward for this vote Period ",
	economyVoteSuccess: "{symbol} **{amount}** {currency}{streak}",
	economyVoteStreak: "\n\ud83d\udd25 **{streak}-vote streak!**",
	economyConfigHeader: "**Economy Config**\n{lines}",
	economyConfigLine: "**{key}** = {value}",
	economyConfigNotSet: "(not set)",
	economyConfigUnknownKey:
		"Unknown key `{key}`. Available: {keys}",
	economyConfigUsage: "Usage: `c.economy config {key} <value>`",
	economyConfigNumber: "Value must be a number.",
	economyConfigTaxRange: "Tax rate must be 0\u2013100.",
	economyConfigSet: "\u2705 **{key}** set to `{value}`",
	economyAdminSet:
		"\u2705 Set {target}'s balance to {symbol}**{amount}** {currency}.",
	economyAdminAdded:
		"\u2705 Added {symbol}**{amount}** {currency} to {target}.",
	economyAdminRemoved:
		"\u2705 Removed {symbol}**{amount}** {currency} from {target}.",
	economyAdminGive:
		"\u2705 Gave {symbol}**{amount}** {currency} to {target}.",
	economyAdminTook:
		"\u2705 Took {symbol}**{amount}** {currency} from {target}.",
	economyAdminInsufficient: "That user doesn't have enough coins.",
	economyAdminResetWarning:
		"\u26a0\ufe0f This will **permanently delete** all balances, transactions, and config for this guild.\nRun `c.economy reset --confirm` to proceed.",
	economyAdminResetDone:
		"\u2705 All economy data for this guild has been wiped.",
	economyHelp:
		"Available subcommands: `{subcommands}`\nUse `c.help economy` for details, or `c.balance` / `c.daily` / `c.work` / `c.pay` / `c.leaderboard` / `c.transactions` for user commands.",
	shopEmpty: "The shop is empty. A manager can add something with `c.shop add`.",
	shopBuyUsage: "Usage: `c.shop buy <item>` or `c.shop buy <amount> <item>`.",
	shopSellUsage: "Usage: `c.shop sell <item>` or `c.shop sell <amount> <item>`.",
	shopAddUsage: "Usage: `c.shop add <price> <name> [--sell n] [--stock n] [--max n] [--role @role]`\n`--sell 0` means it cannot be sold back.",
	shopNotForSale: "That item is not for sale.",
	shopBroke: "You need {symbol} **{amount}** {currency} for that.",
	shopStock: "Only **{stock}** left in stock.",
	shopLimit: "You can only hold **{max}** of those.",
	shopBought: "Bought **{quantity} {item}** for {symbol} **{amount}** {currency}. It's in your inventory.",
	shopSold: "Sold **{quantity} {item}** for {symbol} **{amount}** {currency}.",
	shopUnsellable: "That item cannot be sold back.",
	shopNotEnough: "You only have **{owned}**.",
	shopAdded: "**{item}** is in the shop for {symbol} **{amount}** {currency}. {sell}",
	shopRemoved: "Removed **{item}** from the shop.",
	ticketPanelPlaceholder: "Choose a ticket category...",
	ticketHeaderStatus: "**Status:** {status}",
	ticketHeaderOpenedBy: "**Opened by:** <@{owner}> - {time}",
	ticketHeaderClaimedBy: "**Claimed by:** <@{claimer}>",
	ticketHeaderClosedBy: "**Closed by:** <@{closer}>",
	ticketHeaderClosed: "**Closed**",
	ticketHeaderCloseReason: "{line}{reason}",
	ticketHeaderFormAnswer: "**{label}:** {value}",
	ticketClaimed: "Ticket claimed.",
	ticketClosed: "Ticket closed.",
	ticketReopened: "Ticket reopened.",
	ticketReleased: "Ticket released.",
	ticketNoteAdded: "Staff note added.",
	ticketNotActive: "This is not an active ticket channel.",
	ticketNotTicketChannel: "This is not a ticket channel.",
	ticketCannotManage: "You cannot manage this ticket.",
	ticketCannotClose: "You cannot close this ticket.",
	ticketOnlySupportClaim: "Only support staff can claim tickets.",
	ticketOnlySupportReopen: "Only support staff can reopen tickets.",
	ticketAlreadyClosed:
		"This ticket is already closed. Use `tickets reopen` to reopen it.",
	ticketNotClosed: "This ticket is not closed.",
	ticketSupportNotice: "{mentions} a new ticket needs support.",
	automodUsageEnable: "Usage: `automod enable <on|off>`",
	automodEnabled: "Automod **enabled**.",
	automodDisabled: "Automod **disabled**.",
	automodNativeError:
		" Native AutoMod rule could not be updated: {error}",
	automodConfigHeader: "## Automod Config\n{lines}",
	automodConfigEnabled: "**Enabled:** {value}",
	automodConfigActions: "**Default actions:** {value}",
	automodConfigDelete: "**Delete message:** {value}",
	automodConfigStrikes: "**Strikes:** {value}",
	automodConfigActiveFilters: "**Active filters:** {value}",
	automodConfigUnsupported: "**Saved but unsupported:** {value}",
	automodConfigPunishmentUsage:
		"Provide actions, for example `automod config punishment warn,timeout`.",
	automodConfigPunishmentCleared:
		"Default actions cleared; offending messages will be deleted.",
	automodConfigPunishmentSet: "Default actions set to **{actions}**.",
	automodConfigDeleteUsage: "Usage: `automod config delete <on|off>`",
	automodConfigDeleteSet: "Deleting offending messages is **{state}**.",
	automodConfigStrikesUsage: "Usage: `automod config strikes <on|off>`",
	automodConfigStrikesSet: "Strikes **{state}**.",
	automodConfigMaxStrikesUsage: "Provide a number from 1 to 50.",
	automodConfigMaxStrikesSet: "Max strikes set to **{value}**.",
	automodConfigLogUsage: "Mention a text channel or use `none`.",
	automodConfigLogTextOnly: "The log channel must be a text channel.",
	automodConfigLogSet: "Log channel set to {channel}.",
	automodConfigLogCleared: "Log channel cleared.",
	automodConfigOptions:
		"Options: punishment, delete, strikes, maxstrikes, log",
	automodLogTriggered: "Automod triggered: **{type}**",
	automodLogMember: "Member: {tag} (<@{id}>)",
	automodLogChannel: "Channel: <#{channel}>",
	automodLogActions: "Actions: {actions}",
	automodLogDeleted: "Delete message: {yesno}{strike}",
	automodLogStrike: "\nStrikes: {strikes}/{max}{escalation}",
	automodLogEscalation: " (escalation: {action})",
	automodLogMessage: "Message: {message}{detection}",
	boostUnknownFeature:
		"## Unknown Feature\nUse `all`, `system`, `notifications`, `rewards`, `tracking`, or `milestones`.",
	boostEnabledAll:
		"## Boost System Enabled\nAll boost features are now enabled.",
	boostEnabledFeature:
		"## Boost System Enabled\n**{feature}** is now enabled.",
	boostDisabledAll:
		"## Boost System Disabled\nAll boost features are now disabled. Existing roles were not removed.",
	boostDisabledFeature:
		"## Boost System Disabled\n**{feature}** is now disabled. Existing roles were not removed.",
	boostStatusHeader: "## Boost System Status",
	boostStatusTracked: "**Top tracked members:**",
	boostStatusFooter:
		"-# Configure with `c.boost config`, edit messages with `c.boost message`, manage roles with `c.boost role` and `c.boost milestone`.",
	gameNotYours: "This is not your game.",
	gameEconomyDisabled: "Economy is disabled in this server.",
	gameBetInvalid: "Provide a valid bet amount.",
	gameBetPositive: "Bet must be positive.",
	gameBetInsufficient: "You don't have enough to bet that much.",
	error: 'The command "{input}" was not found. Did you mean: {suggestion}?',
	invalidSubcommand:
		'The command "{input}" was not found. Did you mean: {suggestions}?',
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
let themeKeyCache = null;

function themeKeys() {
	if (!themeKeyCache) {
		themeKeyCache = new Set(Object.keys(DEFAULT_MESSAGES));
		for (const pack of packs.values()) {
			for (const key of Object.keys(pack.messages || {})) {
				themeKeyCache.add(key);
			}
		}
	}
	return themeKeyCache;
}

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
	themeKeyCache = null;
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

function renderThemeMessage(packOrId, key, vars = {}, fallback) {
	const pack =
		typeof packOrId === "string"
			? getPack(packOrId, { includePrivate: true })
			: packOrId;

	const template =
		pack?.messages?.[key] ??
		defaultPack.messages[key] ??
		fallback ??
		"";

	return String(template).replace(/\{([\w.]+)\}/g, (match, token) => {
		if (!Object.hasOwn(vars, token)) return match;
		return String(vars[token]);
	});
}

function clearThemeCache(guildId) {
	if (guildId) guildCache.delete(guildId);
	else guildCache.clear();
}

const MAX_THEME_MESSAGE_LENGTH = 4000;

function sanitizeOverrides(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const out = {};
	for (const [key, raw] of Object.entries(value)) {
		if (!themeKeys().has(key)) continue;
		if (raw === null || raw === undefined) continue;
		const text = String(raw);
		if (!text) continue;
		if (text.length > MAX_THEME_MESSAGE_LENGTH) continue;
		out[key] = text;
	}
	return out;
}

function mergePack(pack, overrides) {
	if (!overrides || !Object.keys(overrides).length) return pack;
	return {
		...pack,
		messages: { ...pack.messages, ...overrides },
	};
}

async function getGuildTheme(
	prisma,
	guildId,
	{ includePrivate = false, force = false } = {},
) {
	const now = Date.now();
	const cached = guildCache.get(guildId);

	let packId;
	let overrides;
	if (!force && cached && cached.expiresAt > now) {
		packId = cached.packId;
		overrides = cached.overrides || {};
	} else {
		try {
			const row = await prisma.guildSettings.findUnique({
				where: { guildId },
				select: { themePack: true, themeMessages: true },
			});
			packId = row?.themePack || DEFAULT_PACK_ID;
			overrides = sanitizeOverrides(row?.themeMessages);
			guildCache.set(guildId, {
				packId,
				overrides,
				expiresAt: now + CACHE_TTL_MS,
			});
		} catch {
			return defaultPack;
		}
	}

	const pack = getPack(packId, { includePrivate }) || defaultPack;
	return mergePack(pack, overrides);
}

async function getGuildThemeMessages(prisma, guildId) {
	const row = await prisma.guildSettings.findUnique({
		where: { guildId },
		select: { themeMessages: true },
	});
	return sanitizeOverrides(row?.themeMessages);
}

async function setGuildThemeMessage(prisma, guildId, key, value) {
	if (!themeKeys().has(key)) {
		throw new Error("Unknown theme message key");
	}
	const current = await getGuildThemeMessages(prisma, guildId);
	const next = { ...current };
	if (value === null || value === undefined || value === "") {
		delete next[key];
	} else {
		const text = String(value);
		if (text.length > MAX_THEME_MESSAGE_LENGTH) {
			throw new Error("Theme message is too long");
		}
		next[key] = text;
	}
	await prisma.guildSettings.upsert({
		where: { guildId },
		update: { themeMessages: next },
		create: { guildId, themeMessages: next },
	});
	clearThemeCache(guildId);
	return next;
}

async function setGuildThemeMessages(prisma, guildId, messages) {
	const current = await getGuildThemeMessages(prisma, guildId);
	const next = { ...current };
	for (const [key, raw] of Object.entries(messages || {})) {
		if (!themeKeys().has(key)) {
			continue;
		}
		if (raw === null || raw === undefined || raw === "") {
			delete next[key];
			continue;
		}
		const text = String(raw);
		if (text.length > MAX_THEME_MESSAGE_LENGTH) {
			throw new Error("Theme message is too long");
		}
		next[key] = text;
	}
	await prisma.guildSettings.upsert({
		where: { guildId },
		update: { themeMessages: next },
		create: { guildId, themeMessages: next },
	});
	clearThemeCache(guildId);
	return next;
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

	clearThemeCache(guildId);

	return pack;
}

async function renderGuildThemeMessage(
	prisma,
	guildId,
	key,
	vars = {},
	fallback,
) {
	const theme = await getGuildTheme(prisma, guildId).catch(() => null);
	return renderThemeMessage(theme || DEFAULT_PACK_ID, key, vars, fallback);
}

function listThemeKeys() {
	return [...themeKeys()].sort();
}

function getThemeDefaults({ includePrivate = false } = {}) {
	const defaults = { ...DEFAULT_MESSAGES };
	for (const pack of listPacks({ includePrivate })) {
		for (const [key, value] of Object.entries(pack.messages || {})) {
			if (!Object.hasOwn(defaults, key)) defaults[key] = value;
		}
	}
	return defaults;
}

module.exports = {
	DEFAULT_PACK_ID,
	DEFAULT_MESSAGES,
	registerPack,
	getPack,
	listPacks,
	renderThemeMessage,
	renderGuildThemeMessage,
	listThemeKeys,
	getThemeDefaults,
	getGuildTheme,
	setGuildTheme,
	getGuildThemeMessages,
	setGuildThemeMessage,
	setGuildThemeMessages,
	clearThemeCache,
	MAX_THEME_MESSAGE_LENGTH,
};
