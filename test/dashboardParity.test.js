// AI-assisted: route-level regression coverage for automod validation without
// touching the live database or requiring a running dashboard session.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./automod.test.js")),
	"..",
);
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function loadRoute(relativePath, prisma) {
	const routePath = require.resolve(path.join(ROOT, relativePath));
	const oldDb = require.cache[DB_PATH];
	const oldGuard = require.cache[GUARD_PATH];
	const oldRoute = require.cache[routePath];

	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	require.cache[GUARD_PATH] = {
		id: GUARD_PATH,
		filename: GUARD_PATH,
		loaded: true,
		exports: { requireGuildAccess: async () => ({ ok: true }) },
	};
	delete require.cache[routePath];

	const route = require(routePath);

	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldGuard) require.cache[GUARD_PATH] = oldGuard;
	else delete require.cache[GUARD_PATH];
	if (oldRoute) require.cache[routePath] = oldRoute;
	else delete require.cache[routePath];

	return route;
}

function makeReq(body) {
	return {
		session: { user: { id: "session-user" } },
		body,
		app: { locals: { client: {} } },
		query: {},
	};
}

function makeRes() {
	const res = {
		statusCode: 200,
		body: null,
		status(code) {
			res.statusCode = code;
			return res;
		},
		json(body) {
			res.body = body;
			return res;
		},
	};
	return res;
}


const moderation = require("../lib/moderation");
const automation = require("../lib/automation");
const tickets = require("../lib/tickets");
const antiraidJoin = require("../events/antiraidJoin");

function logGuild() {
	const sent = [];
	const channel = { id: "log", type: 0, isTextBased: () => true, send: async (payload) => sent.push(payload) };
	return {
		sent,
		guild: {
			id: "guild-1",
			channels: { cache: new Map([["log", channel], ["voice", { id: "voice", type: 2 }]]) },
			roles: { cache: new Map([["ok", { managed: false }], ["bot", { managed: true }]]) },
		},
	};
}

async function call(route, body, client) {
	const req = makeReq(body);
	if (client) req.app.locals.client = client;
	const res = makeRes();
	await route.handler(req, res);
	return res;
}

test("jail config validates roles and voice channels", async () => {
	const { guild } = logGuild();
	const client = { guilds: { cache: new Map([["guild-1", guild]]) } };
	const writes = [];
	const model = (name) => ({ upsert: async (args) => { writes.push([name, args.update]); return args.update; } });
	const route = loadRoute("routes/api/data/guild-jail-update.js", {
		jailConfig: model("jail"), imuteConfig: model("imute"), rmuteConfig: model("rmute"),
		$transaction: (ops) => Promise.all(ops),
	});
	assert.equal((await call(route, { guildId: "guild-1", config: { roleId: "bot" } }, client)).statusCode, 400);
	assert.equal((await call(route, { guildId: "guild-1", config: { channelId: "log" } }, client)).statusCode, 400);
	assert.equal((await call(route, { guildId: "guild-1", config: { roleId: "ok", channelId: "voice" } }, client)).statusCode, 200);
	assert.equal(writes[0][1].enabled, true);
	writes.length = 0;
	await call(route, { guildId: "guild-1", config: { logChannelId: "log" } }, client);
	assert.deepEqual(writes.map(([name]) => name).sort(), ["imute", "jail", "rmute"]);
});

test("warn punishments require a timeout duration and a known action", async () => {
	const route = loadRoute("routes/api/data/guild-warn-punishments.js", {
		warnPunishment: { upsert: async (args) => args.create },
	});
	const base = { guildId: "guild-1", action: "add", threshold: 2, punishAction: "timeout" };
	assert.equal((await call(route, { ...base, duration: null })).statusCode, 400);
	assert.equal((await call(route, { ...base, duration: 0 })).statusCode, 400);
	assert.equal((await call(route, { ...base, threshold: 0, duration: 60 })).statusCode, 400);
	assert.equal((await call(route, { ...base, punishAction: "explode" })).statusCode, 400);
	assert.equal((await call(route, { ...base, duration: "1h" })).statusCode, 200);
});

test("moderation and antinuke logs post to their channels", async () => {
	const { guild, sent } = logGuild();
	const client = { db: { prisma: {
		invokeConfig: { findMany: async () => [] },
		jailConfig: { findUnique: async () => ({ logChannelId: "log" }) },
	} } };
	await moderation.sendInvoke(client, guild, { command: "warn", moderator: { id: "1" }, targetUser: { id: "2" }, caseNumber: 3 });
	assert.equal(sent.length, 1);

	guild.members = { fetch: async () => ({ kick: async () => {} }) };
	await automation.punishAntinuke(client, guild, "2", { type: "ban", punishment: "kick", logChannelId: "log" });
	assert.equal(sent.length, 2);
});

test("antiraid listens for joins and security modules accept cleared values", async () => {
	assert.equal(antiraidJoin.name, "guildMemberAdd");
	for (const [file, kind, type] of [["guild-antinuke-module", "antinuke", "ban"], ["guild-antiraid-module", "antiraid", "massjoin"]]) {
		const route = loadRoute(`routes/api/data/${file}.js`, {
			[`${kind}Config`]: { upsert: async () => ({}) },
			[`${kind}Module`]: { findUnique: async () => null, upsert: async (args) => args.create },
		});
		const cleared = await call(route, { guildId: "guild-1", type, threshold: null, window: null });
		assert.equal(cleared.body.module.threshold, null);
		assert.equal(cleared.body.module.window, null);
		assert.equal((await call(route, { guildId: "guild-1", type, threshold: 0 })).statusCode, 400);
		if (kind === "antiraid") {
			const age = await call(route, { guildId: "guild-1", type: "age", enabled: true });
			assert.equal(age.body.module.maxAgeDays, 7);
		}
	}
});

test("security lists validate user IDs", async () => {
	const route = loadRoute("routes/api/data/guild-antinuke-update.js", {
		antinukeConfig: { findUnique: async () => null, upsert: async (args) => args.update },
	});
	assert.equal((await call(route, { guildId: "guild-1", admins: ["someone"] })).statusCode, 400);
	const ok = await call(route, { guildId: "guild-1", admins: [" 100000000000000001 "] });
	assert.deepEqual(ok.body.config.admins, ["100000000000000001"]);
});

test("ticket panels resolve after a rename and form questions are validated", async () => {
	const option = { id: "o1" };
	const panel = { id: "p1", guildId: "guild-1", name: "Help", options: [option] };
	const fields = [];
	const form = { id: "f1", guildId: "guild-1", fields };
	let formName;
	const prisma = {
		ticketPanel: { findUnique: async () => null, findFirst: async () => panel },
		ticketOption: { update: async (args) => Object.assign(option, args.data) },
		ticketForm: {
			findUnique: async () => form,
			upsert: async (args) => { formName = args.create.name; return form; },
		},
		ticketFormField: { create: async (args) => { fields.push(args.data); return args.data; } },
	};
	assert.equal(await tickets.getPanel(prisma, "guild-1"), panel);
	const route = loadRoute("routes/api/data/guild-tickets-form.js", prisma);
	const base = { guildId: "guild-1", panelId: "p1", optionId: "o1", action: "add" };
	assert.equal((await call(route, { ...base, question: "x".repeat(46) })).statusCode, 400);
	assert.equal((await call(route, { ...base, question: "Why?", required: false })).statusCode, 200);
	assert.equal(formName, "default");
	assert.equal(fields[0].required, false);
});
