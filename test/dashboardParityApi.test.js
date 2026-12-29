// Route-level coverage for dashboard APIs that mirror bot commands.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const GUILD = "100000000000000001";
const OTHER_GUILD = "100000000000000002";
const ROLE = "200000000000000001";
const SOURCE = "200000000000000002";
const MANAGED = "200000000000000003";
const HIGH = "200000000000000004";
const USER = "300000000000000001";

function stub(relativePath, exports) {
	const id = require.resolve(path.join(ROOT, relativePath));
	require.cache[id] = { id, filename: id, loaded: true, exports };
}

const calls = [];
const db = { prisma: {}, commandAccess: {} };
const links = new Map();

stub("db/index.js", db);
stub("lib/guildGuard.js", { requireGuildAccess: async () => ({ ok: true }) });
stub("lib/roleLinks.js", {
	getRoleLink: async (id) => links.get(id) || null,
	createRoleLink: async (data) => (calls.push(["create", data]), data),
	updateRoleLink: async (id, data) => (calls.push(["update", id, data]), data),
	deleteRoleLink: async (id) => calls.push(["delete", id]),
	syncGuildRoleLinks: async () => ({ ok: true }),
});

function recorder(name) {
	return (...args) => {
		calls.push([name, ...args]);
		return Promise.resolve({ count: 1 });
	};
}

function table(name, extra = {}) {
	return {
		deleteMany: recorder(`${name}.deleteMany`),
		createMany: recorder(`${name}.createMany`),
		updateMany: recorder(`${name}.updateMany`),
		upsert: recorder(`${name}.upsert`),
		...extra,
	};
}

function makeClient() {
	const root = { commandId: "root", name: "root", subcommands: {}, parentRef: null };
	root.subcommands.child = { commandId: "child", name: "child", subcommands: {}, parentRef: root };
	const owner = { commandId: "owner", name: "owner", permissions: ["botOwner"], subcommands: {}, parentRef: null };
	owner.subcommands.secret = { commandId: "secret", name: "secret", subcommands: {}, parentRef: owner };
	const roles = new Map([
		[GUILD, { id: GUILD, name: "@everyone", position: 0 }],
		[ROLE, { id: ROLE, name: "Role", position: 1 }],
		[SOURCE, { id: SOURCE, name: "Source", position: 2 }],
		[MANAGED, { id: MANAGED, name: "Managed", position: 3, managed: true }],
		[HIGH, { id: HIGH, name: "High", position: 20 }],
	]);
	const guild = {
		id: GUILD,
		roles: { cache: roles },
		members: {
			me: { roles: { highest: { position: 10 } } },
			fetch: async (id) => {
				if (id !== USER) throw new Error("Unknown Member");
				return { id, user: { username: "member" }, displayName: "Member" };
			},
		},
	};
	return {
		guilds: { cache: new Map([[GUILD, guild]]) },
		users: { fetch: async (id) => ({ id, username: "outsider", globalName: null }) },
		textCommands: new Map([["root", root], ["owner", owner]]),
	};
}

async function call(route, { body = {}, query = {}, client = makeClient() } = {}) {
	const res = {
		statusCode: 200,
		status(code) { this.statusCode = code; return this; },
		json(payload) { this.body = payload; return this; },
	};
	const handler = require(path.join(ROOT, "routes/api/data", `${route}.js`)).handler;
	await handler({ session: { user: { id: USER } }, body, query, app: { locals: { client } } }, res);
	return res;
}

test.beforeEach(() => {
	calls.length = 0;
	links.clear();
	db.prisma = {
		guildTag: table("guildTag", {
			findUnique: async () => null,
			create: async ({ data }) => (calls.push(["guildTag.create", data]), data),
		}),
		shopItem: table("shopItem", {
			findFirst: async ({ where }) => (where.id === "item" ? { id: "item", roleId: HIGH } : null),
			update: recorder("shopItem.update"),
			count: async () => 0,
		}),
		suggestionConfig: table("suggestionConfig"),
		confessionConfig: table("confessionConfig"),
		guildDisabledCommand: table("guildDisabledCommand"),
		guildChannelCommandAccess: table("channel"),
		guildRoleCommandAccess: table("role"),
		guildUserCommandAccess: table("user"),
		$transaction: (ops) => Promise.all(ops),
	};
	db.commandAccess = {
		getGuildDisabled: async () => [],
		setGuildDisabled: recorder("setGuildDisabled"),
		setChannelAccess: recorder("setChannelAccess"),
		setRoleAccess: recorder("setRoleAccess"),
		setUserAccess: recorder("setUserAccess"),
	};
});

test("tags are normalized, length-limited, and report missing deletes", async () => {
	const created = await call("guild-tags-create", { body: { guildId: GUILD, name: "  Rules  Of Life ", content: "hi" } });
	assert.equal(created.body.tag.name, "rules of life");

	const long = "x".repeat(1001);
	assert.equal((await call("guild-tags-create", { body: { guildId: GUILD, name: "a", content: long } })).statusCode, 400);
	assert.equal((await call("guild-tag-update", { body: { guildId: GUILD, name: "a", content: long } })).statusCode, 400);

	db.prisma.guildTag.deleteMany = async () => ({ count: 0 });
	assert.equal((await call("guild-tags-delete", { body: { guildId: GUILD, name: "a" } })).statusCode, 404);
});

test("role links are scoped to the guild and reject managed roles", async () => {
	links.set("foreign", { id: "foreign", guildId: OTHER_GUILD });
	for (const action of ["delete", "update"]) {
		const res = await call("guild-rolelinks-update", { body: { guildId: GUILD, action, id: "foreign", enabled: false } });
		assert.equal(res.statusCode, 404);
	}
	const managed = await call("guild-rolelinks-update", {
		body: { guildId: GUILD, action: "create", targetRoleId: ROLE, sourceRoleIds: [MANAGED] },
	});
	assert.equal(managed.statusCode, 400);
	assert.equal(calls.length, 0);

	const ok = await call("guild-rolelinks-update", {
		body: { guildId: GUILD, action: "create", targetRoleId: ROLE, sourceRoleIds: [SOURCE] },
	});
	assert.equal(ok.body.ok, true);
});

test("shop rejects invalid roles and edits existing items", async () => {
	const item = { name: "cookie", price: 10 };
	for (const roleId of ["nope", GUILD, MANAGED, HIGH, "299999999999999999"]) {
		const res = await call("guild-shop-update", { body: { guildId: GUILD, action: "save", item: { ...item, roleId } } });
		assert.equal(res.statusCode, 400, roleId);
	}
	const ok = await call("guild-shop-update", { body: { guildId: GUILD, action: "save", item: { ...item, roleId: ROLE } } });
	assert.equal(ok.body.ok, true);
	const edit = await call("guild-shop-update", { body: { guildId: GUILD, action: "save", id: "item", item: { ...item, roleId: HIGH } } });
	assert.equal(edit.body.ok, true);
	assert.equal(calls.at(-1)[0], "shopItem.update");
});

test("suggestions and confessions cannot be enabled without a channel", async () => {
	for (const route of ["guild-suggestions-update", "guild-confessions-update"]) {
		const res = await call(route, { body: { guildId: GUILD, config: { enabled: true } } });
		assert.equal(res.statusCode, 400);
	}
	assert.equal(calls.length, 0);
});

test("commands hide owner-only subtrees and toggle only the chosen command", async () => {
	const list = await call("guild-commands", { query: { guildId: GUILD } });
	assert.deepEqual(list.body.commands.map((c) => c.id).sort(), ["child", "root"]);

	assert.equal((await call("guild-command-toggle", { body: { guildId: GUILD, commandId: "missing", disabled: true } })).statusCode, 400);
	await call("guild-command-toggle", { body: { guildId: GUILD, commandId: "root", disabled: true } });
	assert.deepEqual(calls, [["setGuildDisabled", GUILD, "root", true]]);

	calls.length = 0;
	await call("guild-command-toggle", { body: { guildId: GUILD, all: true, disabled: false } });
	assert.deepEqual(calls, [["guildDisabledCommand.deleteMany", { where: { guildId: GUILD } }]]);
});

test("overrides validate input and replace all overrides in bulk", async () => {
	const base = { guildId: GUILD, type: "role", targetId: GUILD, commandId: "root", allowed: true };
	assert.equal((await call("guild-overrides", { body: { ...base, type: "toString" } })).statusCode, 400);
	assert.equal((await call("guild-overrides", { body: { ...base, commandId: "missing" } })).statusCode, 400);
	assert.equal((await call("guild-overrides", { body: base })).body.ok, true);
	assert.deepEqual(calls, [["setRoleAccess", GUILD, GUILD, "root", true]]);

	calls.length = 0;
	const bulk = await call("guild-overrides", { body: { guildId: GUILD, type: "channel", targetId: ROLE, all: true, allowed: false } });
	assert.equal(bulk.body.count, 4);
	assert.deepEqual(calls[0], ["channel.deleteMany", { where: { guildId: GUILD, channelId: ROLE } }]);
	assert.equal(calls[1][0], "channel.createMany");
	assert.ok(calls[1][1].data.every((row) => row.channelId === ROLE && row.allowed === false));
});

test("member search resolves user IDs", async () => {
	const found = await call("guild-member-search", { query: { guildId: GUILD, q: USER } });
	assert.equal(found.body.members[0].id, USER);
	const outsider = "300000000000000002";
	assert.deepEqual((await call("guild-member-search", { query: { guildId: GUILD, q: outsider } })).body.members, []);
	const any = await call("guild-member-search", { query: { guildId: GUILD, q: outsider, includeUsers: "1" } });
	assert.equal(any.body.members[0].username, "outsider");
});

test("guild roles resolve across shards", async () => {
	const { getGuildRoles } = require("../lib/guildRoles");
	const remote = makeClient();
	const local = {
		guilds: { cache: new Map() },
		shard: { broadcastEval: async (fn, { context }) => [fn(local, context), fn(remote, context)] },
	};
	const roles = await getGuildRoles(local, GUILD);
	assert.equal(roles.botPosition, 10);
	assert.equal(roles.roles.get(MANAGED).managed, true);
});
