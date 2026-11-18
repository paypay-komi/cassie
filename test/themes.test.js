const test = require("node:test");
const assert = require("node:assert/strict");
const themes = require("../lib/themes");
const levels = require("../lib/levels");
const tracker = require("../lib/inviteTracker");

function mockPrisma(initialPack = themes.DEFAULT_PACK_ID) {
	const state = { themePack: initialPack };
	const calls = { findUnique: 0, upsert: [] };

	return {
		state,
		calls,
		guildSettings: {
			async findUnique() {
				calls.findUnique++;
				return { themePack: state.themePack };
			},
			async upsert(args) {
				calls.upsert.push(args);
				state.themePack =
					args.update?.themePack ??
					args.create?.themePack ??
					state.themePack;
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

test("default theme text preserves existing level-up and welcome copy", () => {
	assert.equal(
		themes.DEFAULT_MESSAGES.levelUp,
		levels.DEFAULT_LEVEL_UP_MESSAGE,
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.welcome,
		tracker.DEFAULT_MESSAGE,
	);
});
