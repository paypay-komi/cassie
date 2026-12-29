const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Collection, PermissionsBitField } = require("discord.js");

const { f, validateFields, resolveFields, PanelError } = require("../lib/webpanels/fields");
const engine = require("../lib/webpanels/engine");
const runner = require("../lib/webpanels/runner");
const { pages } = require("../lib/webpanels");
const catalog = require("../lib/webpanels/catalog");
const { MUSIC_DEFAULTS, loadMusicConfig } = require("../lib/music/config");
const { MusicQueue } = require("../lib/music/queue");
const reloadTextCommands = require("../startup-lib/reloadTextcommands");

const G = "200000000000000000";
const C = "500000000000000001";
const V = "500000000000000002";
const R = "400000000000000001";
const U = "300000000000000001";

function fakeGuild() {
	const perms = new PermissionsBitField(PermissionsBitField.All);
	const channel = (id, type) => ({ id, type, name: "c" + id, isTextBased: () => type === 0, permissionsFor: () => perms, send: async () => ({ url: "https://discord.com/x" }) });
	const member = { id: U, user: { id: U, username: "olive" }, permissions: perms, permissionsIn: () => perms, roles: { cache: new Collection(), highest: { position: 5 } } };
	return {
		id: G,
		ownerId: U,
		channels: { cache: new Collection([[C, channel(C, 0)], [V, channel(V, 2)]]) },
		roles: { cache: new Collection([[R, { id: R, name: "Staff", position: 1, managed: false }]]) },
		members: { cache: new Collection([[U, member]]), me: member, fetch: async () => { throw new Error("nope"); } },
	};
}

function ctxFor(extra = {}) {
	const guild = fakeGuild();
	const ctx = { guild, guildId: G, userId: U, member: guild.members.me, prefix: "c.", isGuildOwner: true, ...extra };
	ctx.can = (perm) => engine.hasPerm(ctx, perm);
	return ctx;
}

const rejects = (promise, pattern) => assert.rejects(promise, (err) => err instanceof PanelError && pattern.test(err.message));

test("panel fields validate input", async () => {
	const ctx = ctxFor();
	const fields = await resolveFields([
		f.number("n", "Count", { min: 1, max: 10 }),
		f.select("mode", "Mode", { options: ["a", "b"] }),
		f.text("extra", "Extra", { required: true, showIf: { mode: "b" } }),
		f.channel("ch", "Channel"),
		f.role("role", "Role", { assignable: true }),
	], ctx);
	assert.deepEqual(await validateFields(fields, { n: "3", mode: "a", ch: C, role: R }, ctx), { n: 3, mode: "a", ch: C, role: R });
	await rejects(validateFields(fields, { n: 11, mode: "a" }, ctx), /at most 10/);
	await rejects(validateFields(fields, { n: 1.5, mode: "a" }, ctx), /whole number/);
	await rejects(validateFields(fields, { n: 1, mode: "z" }, ctx), /listed options/);
	await rejects(validateFields(fields, { n: 1, mode: "b" }, ctx), /Extra is required/);
	await rejects(validateFields(fields, { n: 1, mode: "a", ch: V }, ctx), /channel type/);
	await rejects(validateFields(fields, { n: 1, mode: "a", role: G }, ctx), /pick a role/);
	await rejects(validateFields(fields, null, ctx), /Missing values/);
});

test("panel writes respect permissions and hide raw rows", async () => {
	const saved = [];
	const page = {
		id: "demo",
		sections: [{
			id: "s",
			title: "S",
			perms: ["ManageGuild"],
			fields: [f.toggle("on", "On")],
			load: async () => ({ on: false }),
			save: async (ctx, v) => { saved.push(v); return { secret: "row" }; },
			itemActions: [{ id: "go", label: "Go", run: async (ctx, v, item) => `ran ${item.id}` }],
			items: async () => [{ id: "1", title: "One", actions: [] }, { id: "2", title: "Two" }],
		}],
	};
	const ctx = ctxFor();
	const out = await engine.applyWrite(page, ctx, { section: "s", op: "save", values: { on: true } });
	assert.deepEqual(saved, [{ on: true }]);
	assert.equal(out.secret, undefined);
	assert.equal((await engine.applyWrite(page, ctx, { section: "s", op: "itemAction", action: "go", itemId: "2" })).message, "ran 2");
	await rejects(engine.applyWrite(page, ctx, { section: "s", op: "itemAction", action: "go", itemId: "1" }), /not available/);
	await rejects(engine.applyWrite(page, ctx, { section: "nope", op: "save" }), /Unknown section/);

	const none = ctxFor({ isGuildOwner: false });
	none.member.permissions = new PermissionsBitField(0n);
	await rejects(engine.applyWrite(page, none, { section: "s", op: "save", values: { on: true } }), /Manage Server/);
	none.dashRole = true;
	assert.equal(await engine.denial(page.sections[0], none), null);
});

test("every panel page is well formed and has a dashboard tab", () => {
	const html = fs.readFileSync(path.join(__dirname, "../views/guild.html"), "utf8");
	const tabs = [...html.matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]);
	for (const page of pages.values()) {
		assert.ok(tabs.includes(page.id), `missing tab ${page.id}`);
		const js = fs.readFileSync(path.join(__dirname, `../views/dashboard/${page.id}.js`), "utf8");
		assert.ok(js.includes(`'${page.id}'`), `${page.id} tab does not mount its panels`);
		const ids = new Set();
		for (const s of page.sections) {
			assert.ok(!ids.has(s.id), `duplicate section ${page.id}/${s.id}`);
			ids.add(s.id);
			for (const perm of [...(s.perms || []), ...(s.botPerms || [])]) assert.ok(PermissionsBitField.Flags[perm], `${s.id}: ${perm}`);
			if (s.save) assert.equal(typeof s.load, "function", `${s.id} saves without loading`);
			if (s.create || s.update || s.remove) assert.equal(typeof s.items, "function", `${s.id} has no items`);
		}
	}
	for (const tab of Object.values(catalog.LEGACY_TABS)) assert.ok(tabs.includes(tab), tab);
	for (const tab of tabs) assert.ok(fs.existsSync(path.join(__dirname, `../views/dashboard/${tab}.html`)), tab);
});

test("panel command references point at real commands", () => {
	const client = {};
	reloadTextCommands(client);
	for (const cmd of catalog.tabIndex().keys()) {
		const top = client.textCommands.get(cmd.split(" ")[0]);
		assert.ok(top, `unknown command ${cmd}`);
		assert.ok(!runner.isOwnerOnly(top), `owner-only command ${cmd} is exposed`);
	}
	for (const cmd of [...runner.POSTS_TO_DISCORD, ...runner.NEEDS_PUBLIC]) assert.ok(runner.findCommand(client, cmd), cmd);
	const index = catalog.tabIndex();
	assert.equal(catalog.tabFor(index, "music play"), "music");
	assert.equal(catalog.tabFor(index, "automod"), "automod");
});

test("command runner refuses unknown and owner-only commands", async () => {
	const owner = { name: "secret", permissions: ["botOwner"], execute() {} };
	const parent = { name: "tool", subcommands: {} };
	const child = { name: "hidden", permissions: ["botOwner"], parentRef: parent, execute() {} };
	parent.subcommands.hidden = child;
	parent.defaultSubcommand = "hidden";
	const client = { textCommands: new Collection([["secret", owner], ["tool", parent]]), textAliases: new Collection() };
	const ctx = ctxFor({ client });
	await rejects(runner.runCommand(ctx, "missing"), /no command/);
	await rejects(runner.runCommand(ctx, "secret"), /Bot owner/);
	await rejects(runner.runCommand(ctx, "tool hidden"), /Bot owner/);
	await rejects(runner.runCommand(ctx, "tool"), /Bot owner/);
	await rejects(runner.runCommand({ ...ctx, member: null }, "tool"), /member/);
});

test("command runner summarizes replies and reports refusals", () => {
	const out = runner.summarize({ content: "Hi", embeds: [{ title: "T", description: "D" }], files: [{ name: "a.txt", attachment: Buffer.from("x") }] });
	assert.match(out.text, /Hi[\s\S]*\*\*T\*\*/);
	assert.equal(out.files[0].name, "a.txt");
	assert.throws(() => runner.runResult({ executed: null, replies: [{ text: "Nope", images: [], files: [] }], reactions: [] }), /Nope/);
	assert.throws(() => runner.runResult({ executed: "x", failed: true, replies: [], reactions: [] }), /hit an error/);
});

test("music settings fall back to the original defaults", async () => {
	assert.deepEqual(await loadMusicConfig({}, G), { ...MUSIC_DEFAULTS });
	const prisma = { musicConfig: { findUnique: async () => ({ defaultVolume: 40, djRoleId: R }) } };
	const cfg = await loadMusicConfig(prisma, G);
	assert.equal(cfg.defaultVolume, 40);
	assert.equal(cfg.djRoleId, R);
	assert.equal(cfg.idleLeaveSec, 60);
	const queue = new MusicQueue(1);
	assert.equal(queue.enqueue({ title: "a" }).position, 1);
	assert.equal(queue.enqueue({ title: "b" }).error, "full");
});

test("music volume controls have no upper limit", async () => {
	const music = pages.get("music");
	const settings = music.sections.find((s) => s.id === "music-settings");
	const live = music.sections.find((s) => s.id === "music-player").actions.find((a) => a.id === "volume");
	for (const field of [settings.fields.find((x) => x.key === "defaultVolume"), live.fields[0]]) {
		assert.equal(field.max, undefined);
		assert.equal((await validateFields([field], { [field.key]: 2000.5 }, {}))[field.key], 2000.5);
		await assert.rejects(validateFields([field], { [field.key]: -1 }, {}), /at least 0/);
	}
});

test("panel and runner routes require a session", async () => {
	for (const name of ["guild-panels", "guild-panels-update", "guild-command-catalog", "guild-command-run"]) {
		const route = require(`../routes/api/data/${name}`);
		const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
		await route.handler({ session: {}, query: { guildId: G }, body: {} }, res);
		assert.equal(res.code, 401, name);
	}
});

test("bulk command access lists each shared command ID once", () => {
	const { getAllCommandIds } = require("../lib/commandResolver");
	const client = { textCommands: new Map([["a", { commandId: "x" }], ["b", { commandId: "x" }], ["c", { commandId: "y" }]]) };
	assert.deepEqual(getAllCommandIds(client), ["x", "y"]);
});

test("sticky fallback links never push a message past 2000 characters", async () => {
	const sticky = require("../lib/sticky");
	let sent;
	const channel = { isTextBased: () => true, send: async (p) => (sent = p) };
	await sticky.refresh({ channels: { fetch: async () => channel } }, { enabled: true, channelId: C, content: "a".repeat(1990), attachments: [{ url: "https://example.com/a.png" }] });
	assert.equal(sent.content.length, 1990);
});
