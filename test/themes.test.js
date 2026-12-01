const test = require("node:test");
const assert = require("node:assert/strict");
const themes = require("../lib/themes");
const levels = require("../lib/levels");
const tracker = require("../lib/inviteTracker");

function mockPrisma(initialPack = themes.DEFAULT_PACK_ID) {
	const state = { themePack: initialPack, themeMessages: null };
	const calls = { findUnique: 0, upsert: [] };

	return {
		state,
		calls,
		guildSettings: {
			async findUnique() {
				calls.findUnique++;
				return {
					themePack: state.themePack,
					themeMessages: state.themeMessages,
				};
			},
			async upsert(args) {
				calls.upsert.push(args);
				state.themePack =
					args.update?.themePack ??
					args.create?.themePack ??
					state.themePack;
				state.themeMessages =
					args.update?.themeMessages ??
					args.create?.themeMessages ??
					state.themeMessages;
				return state;
			},
		},
	};
}

themes.registerPack(
	{
		id: "private-test",
		name: "Private Test",
		description: "Not for public listing.",
		messages: { levelUp: "private {level}" },
	},
	{ public: false },
);

themes.registerPack(
	{
		id: "private-render",
		name: "Private Render",
		messages: { levelUp: "{user} ascended to {level}" },
	},
	{ public: false },
);

themes.registerPack(
	{
		id: "mod-render",
		name: "Mod Render",
		messages: { modCaseAction: "[{emoji}] {target} {action} #{case}" },
	},
	{ public: true },
);

test.beforeEach(() => {
	themes.clearThemeCache();
});

test("only public packs are listed by default", () => {
	const publicPacks = themes.listPacks();
	assert.ok(publicPacks.some((pack) => pack.id === themes.DEFAULT_PACK_ID));
	assert.ok(!publicPacks.some((pack) => pack.id === "private-test"));

	assert.equal(themes.getPack("private-test"), null);
	assert.equal(
		themes.getPack("private-test", { includePrivate: true }).id,
		"private-test",
	);
});

test("renderThemeMessage replaces tokens and falls back to default text", () => {
	const pack = themes.getPack("private-render", { includePrivate: true });
	assert.equal(
		themes.renderThemeMessage(pack, "levelUp", {
			user: "<@1>",
			level: 9,
		}),
		"<@1> ascended to 9",
	);
	assert.equal(
		themes.renderThemeMessage(pack, "error"),
		themes.DEFAULT_MESSAGES.error,
	);
	assert.equal(
		themes.renderThemeMessage(pack, "levelUp", { user: "<@1>" }),
		"<@1> ascended to {level}",
	);
});

test("setGuildTheme accepts public packs and rejects private or unknown packs", async () => {
	const prisma = mockPrisma();

	const pack = await themes.setGuildTheme(
		prisma,
		"guild-1",
		themes.DEFAULT_PACK_ID,
	);
	assert.equal(pack.id, themes.DEFAULT_PACK_ID);
	assert.equal(prisma.state.themePack, themes.DEFAULT_PACK_ID);

	await assert.rejects(
		themes.setGuildTheme(prisma, "guild-1", "private-test"),
		/Unknown or private theme pack/,
	);
	await assert.rejects(
		themes.setGuildTheme(prisma, "guild-1", "does-not-exist"),
		/Unknown or private theme pack/,
	);
});

test("getGuildTheme caches lookups and hides private selections publicly", async () => {
	const prisma = mockPrisma("private-test");

	const publicTheme = await themes.getGuildTheme(prisma, "guild-1");
	assert.equal(publicTheme.id, themes.DEFAULT_PACK_ID);

	const privateTheme = await themes.getGuildTheme(prisma, "guild-1", {
		includePrivate: true,
	});
	assert.equal(privateTheme.id, "private-test");

	await themes.getGuildTheme(prisma, "guild-1");
	assert.equal(prisma.calls.findUnique, 1);

	const otherGuild = await themes.getGuildTheme(prisma, "guild-2");
	assert.equal(otherGuild.id, themes.DEFAULT_PACK_ID);
	assert.equal(prisma.calls.findUnique, 2);
});

test("renderGuildThemeMessage loads the guild pack and falls back for missing keys", async () => {
	const prisma = mockPrisma("mod-render");

	assert.equal(
		await themes.renderGuildThemeMessage(
			prisma,
			"guild-1",
			"modCaseAction",
			{
				emoji: "X",
				target: "<@1>",
				action: "tested",
				case: 2,
			},
		),
		"[X] <@1> tested #2",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "modLock", {
			emoji: "Y",
			channel: "#general",
			reason: "raid",
		}),
		"Y #general locked \u2014 raid",
	);
});

test("renderGuildThemeMessage uses a fallback when the key is missing", async () => {
	const prisma = mockPrisma();
	assert.equal(
		await themes.renderGuildThemeMessage(
			prisma,
			"guild-1",
			"does-not-exist",
			{},
			"fallback {value}",
		),
		"fallback {value}",
	);
});

test("phase 4 default keys preserve existing copy", () => {
	assert.equal(
		themes.DEFAULT_MESSAGES.economyDisabled,
		"Economy is disabled in this server.",
	);
	assert.equal(themes.DEFAULT_MESSAGES.economyPaySelf, "You can't pay yourself.");
	assert.equal(
		themes.DEFAULT_MESSAGES.ticketClaimed,
		"Ticket claimed.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.automodEnabled,
		"Automod **enabled**.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.boostStatusHeader,
		"## Boost System Status",
	);
	assert.equal(themes.DEFAULT_MESSAGES.gameNotYours, "This is not your game.");
});

test("phase 4 packs can override economy, ticket, automod, boost, and game keys", async () => {
	themes.registerPack(
		{
			id: "phase4-render",
			name: "Phase 4 Render",
			messages: {
				economyDisabled: "No economy for {guild}.",
				ticketClaimed: "Claimed by {user}.",
				automodEnabled: "Filtering on in {guild}.",
				boostStatusHeader: "Boost report",
				gameNotYours: "Hands off.",
			},
		},
		{ public: true },
	);

	const prisma = mockPrisma("phase4-render");
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "economyDisabled", {
			guild: "Test",
		}),
		"No economy for Test.",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "ticketClaimed", {
			user: "<@1>",
		}),
		"Claimed by <@1>.",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "automodEnabled", {
			guild: "Test",
		}),
		"Filtering on in Test.",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "boostStatusHeader"),
		"Boost report",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "gameNotYours"),
		"Hands off.",
	);
});

test("per-guild message overrides merge on top of the selected pack", async () => {
	const prisma = mockPrisma("mod-render");
	await themes.setGuildThemeMessage(
		prisma,
		"guild-1",
		"modLock",
		"custom {channel}",
	);

	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "modLock", {
			emoji: "Y",
			channel: "#general",
			reason: "raid",
		}),
		"custom #general",
	);
	assert.equal(
		await themes.renderGuildThemeMessage(prisma, "guild-1", "modCaseAction", {
			emoji: "X",
			target: "<@1>",
			action: "tested",
			case: 2,
		}),
		"[X] <@1> tested #2",
	);
});

test("setGuildThemeMessage rejects unknown keys and clears empty values", async () => {
	const prisma = mockPrisma();
	await assert.rejects(
		themes.setGuildThemeMessage(prisma, "guild-1", "not-a-key", "x"),
		/Unknown theme message key/,
	);

	await themes.setGuildThemeMessage(prisma, "guild-1", "modLock", "custom");
	assert.deepEqual(prisma.state.themeMessages, { modLock: "custom" });

	await themes.setGuildThemeMessage(prisma, "guild-1", "modLock", "");
	assert.deepEqual(prisma.state.themeMessages, {});
});

test("setGuildThemeMessages applies a batch and drops unknown or empty entries", async () => {
	const prisma = mockPrisma();
	const next = await themes.setGuildThemeMessages(prisma, "guild-1", {
		modLock: "locked {channel}",
		modUnlock: "",
		notAKey: "ignored",
	});
	assert.deepEqual(next, { modLock: "locked {channel}" });
	assert.deepEqual(prisma.state.themeMessages, {
		modLock: "locked {channel}",
	});
});

test("getGuildThemeMessages ignores unknown and non-string values", async () => {
	const prisma = mockPrisma();
	prisma.state.themeMessages = {
		modLock: "ok",
		notAKey: "nope",
		modUnlock: 123,
	};
	assert.deepEqual(await themes.getGuildThemeMessages(prisma, "guild-1"), {
		modLock: "ok",
		modUnlock: "123",
	});
});

test("default theme text preserves core copy", () => {
	assert.equal(
		themes.DEFAULT_MESSAGES.modCaseAction,
		"{emoji} {target} {action} (case #{case}).",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.modWarn,
		"{emoji} {target} warned (case #{case}).{escalation}",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.joinTestHeader,
		"## Join test preview",
	);
});
