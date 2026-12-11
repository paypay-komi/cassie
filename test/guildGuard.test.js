const test = require("node:test");
const assert = require("node:assert/strict");
const { requireGuildAccess } = require("../lib/guildGuard");

test("bot owners can access a guild without user permissions", async () => {
	const session = { user: { id: "owner-1" }, accessToken: "token" };
	const client = {
		owners: ["owner-1"],
		guilds: {
			cache: new Map([
				["123456789012345678", { id: "123456789012345678", name: "Test Guild", icon: null }],
			]),
		},
	};

	const result = await requireGuildAccess(
		session,
		"123456789012345678",
		client,
	);

	assert.equal(result.ok, true);
	assert.equal(result.guild.name, "Test Guild");
	assert.equal(result.owner, true);
});

test("bot owner cannot access a guild the bot is not in", async () => {
	const session = { user: { id: "owner-1" }, accessToken: "token" };
	const client = {
		owners: ["owner-1"],
		guilds: { cache: new Map() },
	};

	const result = await requireGuildAccess(
		session,
		"123456789012345678",
		client,
	);

	assert.equal(result.ok, false);
	assert.equal(result.status, 404);
});