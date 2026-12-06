const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const event = require(path.join(ROOT, "events", "entitlementShoutout.js"));

const GUILD = "1489809097401307340";
const CHANNEL = "1578215700596654231";
const SKU = "1578214018366312518";
const BIG_SKU = "1578580795818250331";
const USER = "123456789012345678";

function makeClient() {
	const sent = [];
	const channel = {
		id: CHANNEL,
		name: "dono-shout-outs",
		isTextBased: () => true,
		permissionsFor: () => ({ has: () => true }),
		send: async (payload) => {
			sent.push(payload);
			return { id: `msg-${sent.length}` };
		},
	};
	const guild = {
		id: GUILD,
		name: "Support",
		systemChannel: null,
		channels: {
			cache: new Map([[CHANNEL, channel]]),
			fetch: async () => channel,
		},
	};
	return {
		sent,
		client: {
			user: { id: "bot" },
			guilds: {
				cache: new Map([[GUILD, guild]]),
				fetch: async () => guild,
			},
		},
	};
}

function makeEntitlement(overrides = {}) {
	return {
		id: "ent-1",
		userId: USER,
		skuId: SKU,
		guildId: null,
		deleted: false,
		consumed: 0,
		isTest: () => false,
		isActive: () => true,
		async consume() {
			this.consumed++;
		},
		...overrides,
	};
}

function withEnv(vars, fn) {
	const old = {};
	for (const [key, value] of Object.entries(vars)) {
		old[key] = process.env[key];
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	return Promise.resolve()
		.then(fn)
		.finally(() => {
			for (const [key, value] of Object.entries(old)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		});
}

const ENV = {
	SHOUTOUT_SKU_ID: SKU,
	SHOUTOUT_BIG_SKU_ID: BIG_SKU,
	SHOUTOUT_BIG_MESSAGE: "BIG {user}",
	SHOUTOUT_GUILD_ID: GUILD,
	SHOUTOUT_CHANNEL_ID: CHANNEL,
	SHOUTOUT_ALLOW_TEST: "true",
	SHOUTOUT_MESSAGE: "",
	SHOUTOUT_RECORD_SUPPORTERS: "false",
};

test("posts a shoutout mentioning the buyer", async () => {
	await withEnv(ENV, async () => {
		const { client, sent } = makeClient();
		const ent = makeEntitlement({ id: "ent-basic" });
		await event.execute(client, ent);
		assert.equal(sent.length, 1);
		assert.match(sent[0].content, new RegExp(`<@${USER}>`));
		assert.deepEqual(sent[0].allowedMentions, {
			parse: [],
			users: [USER],
		});
		assert.equal(ent.consumed, 1);
	});
});

test("posts a distinct big money shoutout and does not consume", async () => {
	await withEnv(ENV, async () => {
		const { client, sent } = makeClient();
		const ent = makeEntitlement({ id: "ent-big", skuId: BIG_SKU });
		await event.execute(client, ent);
		assert.equal(sent.length, 1);
		assert.match(sent[0].content, /BIG/);
		assert.equal(ent.consumed, 0);
	});
});

test("does not consume test entitlements", async () => {
	await withEnv(ENV, async () => {
		const { client, sent } = makeClient();
		const ent = makeEntitlement({
			id: "ent-test-post",
			isTest: () => true,
		});
		await event.execute(client, ent);
		assert.equal(sent.length, 1);
		assert.equal(ent.consumed, 0);
	});
});

test("ignores a different SKU", async () => {
	await withEnv(ENV, async () => {
		const { client, sent } = makeClient();
		await event.execute(
			client,
			makeEntitlement({ id: "ent-other", skuId: "999" }),
		);
		assert.equal(sent.length, 0);
	});
});

test("deduplicates the same entitlement", async () => {
	await withEnv(ENV, async () => {
		const { client, sent } = makeClient();
		const ent = makeEntitlement({ id: "ent-dupe" });
		await event.execute(client, ent);
		await event.execute(client, ent);
		assert.equal(sent.length, 1);
	});
});

test("ignores test entitlements unless allowed", async () => {
	await withEnv(
		{ ...ENV, SHOUTOUT_ALLOW_TEST: "false" },
		async () => {
			const { client, sent } = makeClient();
			await event.execute(
				client,
				makeEntitlement({ id: "ent-test", isTest: () => true }),
			);
			assert.equal(sent.length, 0);
		},
	);
});

test("skips when no target guild can be resolved", async () => {
	await withEnv(
		{ ...ENV, SHOUTOUT_GUILD_ID: undefined },
		async () => {
			const { client, sent } = makeClient();
			await event.execute(client, makeEntitlement({ id: "ent-noguild" }));
			assert.equal(sent.length, 0);
		},
	);
});
