const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const themes = require("../lib/themes");
const moderation = require("../lib/moderation");
const banCommand = require("../commands/text/mod/ban");

test.beforeEach(() => {
	themes.clearThemeCache();
});

test("default mod confirmation copy is preserved", () => {
	assert.equal(
		themes.renderThemeMessage("default", "modCaseAction", {
			emoji: "\u{1F528}",
			target: "<@1>",
			action: "was banned",
			case: 7,
		}),
		"\u{1F528} <@1> was banned (case #7).",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modTimeout", {
			emoji: "\u23F2\uFE0F",
			target: "<@1>",
			duration: "1h",
			case: 7,
		}),
		"\u23F2\uFE0F <@1> timed out for **1h** (case #7).",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modWarn", {
			emoji: "\u26A0\uFE0F",
			target: "<@1>",
			case: 7,
			escalation:
				"\nThey reached **3** warns \u2014 auto-applying `ban`.",
		}),
		"\u26A0\uFE0F <@1> warned (case #7).\nThey reached **3** warns \u2014 auto-applying `ban`.",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modHardban", {
			emoji: "\u267B\uFE0F",
			target: "<@1>",
			case: 7,
		}),
		"\u267B\uFE0F <@1> hardbanned \u2014 messages deleted (case #7).",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modSoftban", {
			emoji: "\u{1F9F9}",
			target: "<@1>",
			case: 7,
		}),
		"\u{1F9F9} <@1> softbanned \u2014 messages deleted (case #7).",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modLock", {
			emoji: "\u{1F512}",
			channel: "#general",
			reason: "raid",
		}),
		"\u{1F512} #general locked \u2014 raid",
	);
	assert.equal(
		themes.renderThemeMessage("default", "modUnlock", {
			emoji: "\u{1F513}",
			channel: "#general",
			reason: "resolved",
		}),
		"\u{1F513} #general unlocked \u2014 resolved",
	);
});

test("mod commands use the expected theme keys", () => {
	const expected = {
		"ban.js": "modCaseAction",
		"hardban.js": "modHardban",
		"imute.js": "modCaseAction",
		"iunmute.js": "modCaseAction",
		"jail.js": "modCaseAction",
		"kick.js": "modCaseAction",
		"lock.js": "modLock",
		"rmute.js": "modCaseAction",
		"runmute.js": "modCaseAction",
		"softban.js": "modSoftban",
		"timeout.js": "modTimeout",
		"unban.js": "modCaseAction",
		"unjail.js": "modCaseAction",
		"unlock.js": "modUnlock",
		"untimeout.js": "modCaseAction",
		"warn.js": "modWarn",
	};

	for (const [file, key] of Object.entries(expected)) {
		const source = fs.readFileSync(
			path.join(__dirname, "..", "commands", "text", "mod", file),
			"utf8",
		);
		assert.match(source, /renderGuildThemeMessage/);
		assert.ok(
			source.includes(`"${key}"`),
			`${file} should render ${key}`,
		);
	}
});

test("ban confirmation uses the guild theme end to end", async () => {
	themes.registerPack(
		{
			id: "mod-e2e",
			messages: {
				modCaseAction: "THEMED {target} {action} #{case}",
			},
		},
		{ public: true },
	);

	const originalCreateCase = moderation.createCase;
	const originalSendInvoke = moderation.sendInvoke;
	moderation.createCase = async () => ({ caseNumber: 4 });
	moderation.sendInvoke = async () => {};

	try {
		const replies = [];
		const target = {
			id: "user-1",
			user: { id: "user-1" },
			roles: { highest: { position: 1 } },
			ban: async () => {},
		};
		const message = {
			author: { id: "mod-1", tag: "mod#0001" },
			member: { id: "mod-1" },
			guild: {
				id: "guild-1",
				members: { me: { roles: { highest: { position: 10 } } } },
			},
			channel: {},
			mentions: { members: { first: () => target } },
			client: {
				db: {
					prisma: {
						guildSettings: {
							findUnique: async () => ({ themePack: "mod-e2e" }),
						},
					},
				},
			},
			reply: async (payload) => {
				replies.push(payload);
				return payload;
			},
		};

		await banCommand.execute(message, ["<@user-1>", "spam"]);

		assert.match(
			JSON.stringify(replies[0]),
			/THEMED <@user-1> was banned #4/,
		);
	} finally {
		moderation.createCase = originalCreateCase;
		moderation.sendInvoke = originalSendInvoke;
	}
});
