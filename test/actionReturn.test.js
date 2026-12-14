const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { MessageFlags, userMention } = require("discord.js");
const { handleActionPick } = require("../lib/actionUserCommand");
const {
	buildActionGifMessage,
	conjugate,
	firstMentioned,
} = require("../lib/actionGifMessage");
const {
	RETURN_LABEL,
	CLAIM_TTL_MS,
	returnCustomId,
	parseReturnCustomId,
	actionReturnParties,
	claimReturn,
	clearActionReturnClaims,
	disableReturnButtons,
	handleActionReturn,
} = require("../lib/actionReturn");

const INITIATOR = "111111111111111111";
const TARGET = "222222222222222222";
const OTHER = "333333333333333333";
const actionsDir = path.join(__dirname, "..", "commands", "text", "actions");

function user(id, extra = {}) {
	return {
		id,
		bot: false,
		toString() {
			return `<@${id}>`;
		},
		...extra,
	};
}

function withFirst(map) {
	// Discord.js Collection.first() returns the first cached value.
	// The production action code calls that; a plain Map does not have it.
	map.first = () => {
		const next = map.values().next();
		return next.done ? undefined : next.value;
	};
	return map;
}

function message({ authorId = INITIATOR, mentions = [], clientUsers = [] } = {}) {
	const users = withFirst(new Map(mentions.map((entry) => [entry.id, entry])));
	const members = withFirst(new Map());
	const cache = new Map(clientUsers.map((entry) => [entry.id, entry]));
	return {
		author: user(authorId),
		mentions: { users, members },
		client: { users: { cache } },
	};
}

function gif(id = "gif1") {
	return {
		id,
		fileType: "gif",
		filePath: `L:\\reactiongifs\\${id}.gif`,
		url: `https://example.test/reactiongifs/${id}.gif`,
		size: 100,
	};
}

function rowButtons(payload) {
	return payload.components[1].components;
}

function returnButton(payload) {
	return rowButtons(payload).find((button) =>
		String(button.data.custom_id).startsWith("action:"),
	);
}

test("conjugate matches the action wording", () => {
	assert.equal(conjugate("hug"), "hugs");
	assert.equal(conjugate("kiss"), "kisses");
	assert.equal(conjugate("crush"), "crushes");
	assert.equal(conjugate("cry"), "cries");
});

test("firstMentioned accepts Collection, Map, and array shapes", () => {
	const target = user(TARGET);
	assert.equal(firstMentioned(withFirst(new Map([[TARGET, target]]))), target);
	assert.equal(firstMentioned(new Map([[TARGET, target]])), target);
	assert.equal(firstMentioned([target]), target);
	assert.equal(firstMentioned(undefined), undefined);
	assert.equal(firstMentioned({ get() {} }), undefined);
});

test("buildActionGifMessage does not require Collection.first on mentions", () => {
	// Regression: action-return used to pass a get-only mentions stub; a plain
	// Map (no .first) must still resolve the target without throwing.
	const target = user(TARGET);
	const built = buildActionGifMessage({
		message: {
			author: user(INITIATOR),
			mentions: {
				users: new Map([[TARGET, target]]),
				members: new Map(),
			},
		},
		args: [userMention(TARGET)],
		command: { name: "hug", requiresTarget: true },
		result: gif(),
		canAttach: false,
		attachmentLimit: 1024,
		allowReturn: false,
	});

	assert.equal(built.error, undefined);
	const text = JSON.stringify(built.payload.components[0].toJSON());
	assert.match(text, new RegExp(`<@${INITIATOR}> hugs <@${TARGET}>`));
});

test("a targeted action gif includes a return button for the mentioned user", () => {
	const built = buildActionGifMessage({
		message: message({ mentions: [user(TARGET)] }),
		args: [userMention(TARGET)],
		command: { name: "hug", requiresTarget: true },
		result: gif(),
		canAttach: false,
		attachmentLimit: 1024,
	});

	const text = JSON.stringify(built.payload.components[0].toJSON());
	assert.match(text, new RegExp(`<@${INITIATOR}> hugs <@${TARGET}>`));
	assert.match(text, /gif1\.gif/);

	const buttons = rowButtons(built.payload);
	assert.equal(buttons[0].data.custom_id, "report_gif1_hug");
	assert.equal(buttons[1].data.label, RETURN_LABEL);
	assert.equal(buttons[1].data.custom_id, returnCustomId("hug", INITIATOR, TARGET));
	assert.ok(buttons[1].data.custom_id.length <= 100);
	assert.equal(built.payload.flags, MessageFlags.IsComponentsV2);
	assert.deepEqual(built.payload.allowedMentions, { parse: ["users"] });
});

test("balance uses its gif action name in the return button", () => {
	const parties = actionReturnParties(
		message({ mentions: [user(TARGET)] }),
		[userMention(TARGET)],
		{ name: "balancegif", actionName: "balance" },
	);
	assert.deepEqual(parties, {
		action: "balance",
		initiatorId: INITIATOR,
		targetId: TARGET,
	});
});

test("the first mention is the tracked target", () => {
	const parties = actionReturnParties(
		message({ mentions: [user(TARGET), user(OTHER)] }),
		["hey", `<@!${TARGET}>`, "and", userMention(OTHER)],
		{ name: "slap" },
	);
	assert.equal(parties.targetId, TARGET);
});

test("self-only actions, self targets, bots, and plain names get no return button", () => {
	const cases = [
		{
			name: "self only",
			command: { name: "shiver", selfOnly: true, selfText: "{author} shivers\n{url}" },
			args: [userMention(TARGET)],
			mentions: [user(TARGET)],
		},
		{
			name: "self target",
			command: { name: "hug", requiresTarget: true },
			args: [userMention(INITIATOR)],
			mentions: [user(INITIATOR)],
			authorId: INITIATOR,
		},
		{
			name: "bot target",
			command: { name: "pat" },
			args: [userMention(TARGET)],
			mentions: [user(TARGET, { bot: true })],
		},
		{
			name: "bot from the client cache",
			command: { name: "pat" },
			args: [userMention(TARGET)],
			mentions: [],
			clientUsers: [user(TARGET, { bot: true })],
		},
		{
			name: "no mention",
			command: { name: "slap" },
			args: ["Komi"],
			mentions: [],
		},
		{
			name: "no args",
			command: { name: "wave" },
			args: [],
			mentions: [],
		},
	];

	for (const entry of cases) {
		const built = buildActionGifMessage({
			message: message({
				authorId: entry.authorId || INITIATOR,
				mentions: entry.mentions,
				clientUsers: entry.clientUsers || [],
			}),
			args: entry.args,
			command: entry.command,
			result: gif(),
			canAttach: false,
			attachmentLimit: 1024,
		});
		assert.equal(returnButton(built.payload), undefined, entry.name);
		assert.equal(rowButtons(built.payload).length, 1, entry.name);
	}
});

test("missing gifs and a missing required target keep the old replies", () => {
	const noGif = buildActionGifMessage({
		message: message(),
		args: [userMention(TARGET)],
		command: { name: "hug", requiresTarget: true },
		result: null,
		canAttach: false,
		attachmentLimit: 1024,
	});
	assert.equal(noGif.error, "no hug GIFs available yet — add one with `c.submit`!");

	const noTarget = buildActionGifMessage({
		message: message(),
		args: [],
		command: { name: "hug", requiresTarget: true },
		result: gif(),
		canAttach: false,
		attachmentLimit: 1024,
	});
	assert.equal(
		noTarget.error,
		"you need to mention someone to hug them! (or mention me to hug me)",
	);
});

test("a returned action is a new gif aimed back at the initiator with no return button", () => {
	const built = buildActionGifMessage({
		message: message({
			authorId: TARGET,
			mentions: [user(INITIATOR)],
		}),
		args: [userMention(INITIATOR)],
		command: { name: "kiss" },
		result: gif("gif2"),
		canAttach: false,
		attachmentLimit: 1024,
		allowReturn: false,
	});
	const text = JSON.stringify(built.payload.components[0].toJSON());
	assert.match(text, new RegExp(`<@${TARGET}> kisses <@${INITIATOR}>`));
	assert.match(text, /gif2\.gif/);
	assert.equal(returnButton(built.payload), undefined);
	assert.equal(rowButtons(built.payload).length, 1);
	assert.equal(rowButtons(built.payload)[0].data.custom_id, "report_gif2_kiss");
});

test("parseReturnCustomId rejects malformed, self, and unrelated ids", () => {
	assert.deepEqual(parseReturnCustomId(returnCustomId("hug", INITIATOR, TARGET)), {
		action: "hug",
		initiatorId: INITIATOR,
		targetId: TARGET,
	});
	assert.equal(parseReturnCustomId("report_gif_hug"), null);
	assert.equal(parseReturnCustomId(`action:hug:${INITIATOR}`), null);
	assert.equal(parseReturnCustomId(`action:hug:${INITIATOR}:${INITIATOR}`), null);
	assert.equal(parseReturnCustomId("action:Hug:" + INITIATOR + ":" + TARGET), null);
});

test("disableReturnButtons disables only the return button", () => {
	const built = buildActionGifMessage({
		message: message({ mentions: [user(TARGET)] }),
		args: [userMention(TARGET)],
		command: { name: "hug" },
		result: gif(),
		canAttach: false,
		attachmentLimit: 1024,
	});
	const [container, row] = disableReturnButtons(built.payload.components);
	assert.equal(container.type, built.payload.components[0].toJSON().type);
	assert.notEqual(row.components[0].disabled, true);
	assert.equal(row.components[0].custom_id, "report_gif1_hug");
	assert.equal(row.components[1].disabled, true);
	assert.equal(row.components[1].custom_id, returnCustomId("hug", INITIATOR, TARGET));
});

test("a claim blocks a second press until it expires", () => {
	clearActionReturnClaims();
	assert.equal(claimReturn("message-1", 0), true);
	assert.equal(claimReturn("message-1", CLAIM_TTL_MS - 1), false);
	assert.equal(claimReturn("message-2", CLAIM_TTL_MS - 1), true);
	assert.equal(claimReturn("message-1", CLAIM_TTL_MS), true);
	clearActionReturnClaims();
});

function clickInteraction({
	customId = returnCustomId("hug", INITIATOR, TARGET),
	userId = TARGET,
	messageId = "444444444444444444",
	disabled = false,
	withMessage = true,
	withChannel = true,
	initiator = user(INITIATOR),
} = {}) {
	const replies = [];
	const followUps = [];
	const edits = [];
	const sends = [];
	const button = {
		customId,
		disabled,
		data: { custom_id: customId, disabled },
	};
	const report = {
		customId: "report_gif1_hug",
		disabled: false,
		data: { custom_id: "report_gif1_hug", disabled: false },
	};
	const row = {
		components: [report, button],
		toJSON() {
			return {
				type: 1,
				components: [
					{ type: 2, custom_id: report.customId, label: "report" },
					{
						type: 2,
						custom_id: customId,
						label: RETURN_LABEL,
						disabled,
					},
				],
			};
		},
	};
	const container = {
		components: [],
		toJSON() {
			return { type: 17, components: [{ type: 10, content: "hug" }] };
		},
	};
	const cache = new Map();
	if (initiator) cache.set(initiator.id, initiator);
	const api = {
		customId,
		user: user(userId),
		member: { id: userId },
		guild: null,
		client: { users: { cache } },
		replies,
		followUps,
		edits,
		sends,
		deferred: false,
		replied: false,
		isButton: () => true,
		message: withMessage
			? {
					id: messageId,
					components: [container, row],
					edit: async (payload) => {
						edits.push(payload);
					},
				}
			: null,
		channel: withChannel
			? {
					send: async (payload) => {
						sends.push(payload);
						return { id: "sent" };
					},
				}
			: null,
	};
	api.deferUpdate = async () => {
		api.deferred = true;
	};
	api.reply = async (payload) => {
		api.replied = true;
		replies.push(payload);
	};
	api.followUp = async (payload) => {
		followUps.push(payload);
	};
	return api;
}

function ephemeralText(interaction) {
	return [...interaction.replies, ...interaction.followUps].map((entry) => entry.content);
}

test("only the original target can return the action", async () => {
	clearActionReturnClaims();
	const interaction = clickInteraction({ userId: OTHER });
	const executed = [];
	const ok = await handleActionReturn(interaction, {
		resolveCommand: () => ({ name: "hug" }),
		executeAction: async () => {
			executed.push(true);
		},
	});
	assert.equal(ok, false);
	assert.deepEqual(executed, []);
	assert.deepEqual(ephemeralText(interaction), [
		"only the person this action was aimed at can return it.",
	]);
	assert.equal(interaction.replies[0].flags, MessageFlags.Ephemeral);
	assert.equal(interaction.deferred, false);
});

test("the target's click sends the action back and disables the button", async () => {
	clearActionReturnClaims();
	const interaction = clickInteraction();
	const seen = [];
	const ok = await handleActionReturn(interaction, {
		resolveCommand: (action) => ({ name: action }),
		executeAction: async (fake, args, command) => {
			seen.push({
				authorId: fake.author.id,
				args,
				command,
				initiator: fake.mentions.users.get(INITIATOR),
				// Return path must expose Collection.first — buildActionGifMessage
				// uses it; a get-only stub crashed production returns.
				firstMention: fake.mentions.users.first(),
			});
			await fake.channel.send({ content: "returned" });
		},
	});

	assert.equal(ok, true);
	assert.equal(interaction.deferred, true);
	assert.deepEqual(seen, [
		{
			authorId: TARGET,
			args: [userMention(INITIATOR)],
			command: { name: "hug" },
			initiator: interaction.client.users.cache.get(INITIATOR),
			firstMention: interaction.client.users.cache.get(INITIATOR),
		},
	]);
	assert.equal(interaction.sends.length, 1);
	assert.equal(interaction.edits.length, 1);
	assert.equal(interaction.edits[0].flags, MessageFlags.IsComponentsV2);
	assert.deepEqual(interaction.edits[0].allowedMentions, { parse: [] });
	const editedButtons = interaction.edits[0].components[1].components;
	assert.notEqual(editedButtons[0].disabled, true);
	assert.equal(editedButtons[1].disabled, true);
});

test("return path can build an action gif without crashing on mentions", async () => {
	clearActionReturnClaims();
	const interaction = clickInteraction();
	let built;
	const ok = await handleActionReturn(interaction, {
		resolveCommand: (action) => ({
			name: action,
			requiresTarget: true,
		}),
		executeAction: async (fake, args, command) => {
			built = buildActionGifMessage({
				message: fake,
				args,
				command,
				result: gif("return1"),
				canAttach: false,
				attachmentLimit: 1024,
				allowReturn: false,
			});
			assert.equal(built.error, undefined);
			await fake.channel.send(built.payload);
		},
	});

	assert.equal(ok, true);
	assert.ok(built?.payload);
	const text = JSON.stringify(built.payload.components[0].toJSON());
	assert.match(text, new RegExp(`<@${TARGET}> hugs <@${INITIATOR}>`));
});

test("a second click on the same message does not send another gif", async () => {
	clearActionReturnClaims();
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	let sends = 0;
	const first = clickInteraction({ messageId: "555555555555555555" });
	const second = clickInteraction({ messageId: "555555555555555555" });
	const deps = {
		resolveCommand: () => ({ name: "hug" }),
		executeAction: async (fake) => {
			await gate;
			await fake.channel.send({});
			sends += 1;
		},
	};

	const firstResult = handleActionReturn(first, deps);
	const secondResult = await handleActionReturn(second, deps);
	assert.equal(secondResult, false);
	assert.deepEqual(ephemeralText(second), ["this action was already returned."]);
	release();
	assert.equal(await firstResult, true);
	assert.equal(sends, 1);
});

test("a failed send can be tried again", async () => {
	clearActionReturnClaims();
	const interaction = clickInteraction({ messageId: "666666666666666666" });
	const failed = await handleActionReturn(interaction, {
		resolveCommand: () => ({ name: "hug" }),
		executeAction: async (fake) => {
			await fake.reply("no hug GIFs available yet — add one with `c.submit`!");
		},
	});
	assert.equal(failed, false);
	assert.equal(interaction.edits.length, 0);
	assert.deepEqual(ephemeralText(interaction), [
		"no hug GIFs available yet — add one with `c.submit`!",
	]);

	const retry = clickInteraction({ messageId: "666666666666666666" });
	const ok = await handleActionReturn(retry, {
		resolveCommand: () => ({ name: "hug" }),
		executeAction: async (fake) => {
			await fake.channel.send({});
		},
	});
	assert.equal(ok, true);
});

test("expired, disabled, and unknown actions are refused", async () => {
	clearActionReturnClaims();
	const expired = clickInteraction({ customId: "action:hug:nope" });
	assert.equal(
		await handleActionReturn(expired, {
			resolveCommand: () => ({ name: "hug" }),
			executeAction: async () => {},
		}),
		false,
	);
	assert.deepEqual(ephemeralText(expired), ["this return button has expired."]);

	const gone = clickInteraction({ withMessage: false });
	assert.equal(
		await handleActionReturn(gone, {
			resolveCommand: () => ({ name: "hug" }),
			executeAction: async () => {},
		}),
		false,
	);
	assert.deepEqual(ephemeralText(gone), ["this return button has expired."]);

	const used = clickInteraction({
		disabled: true,
		messageId: "777777777777777777",
	});
	assert.equal(
		await handleActionReturn(used, {
			resolveCommand: () => ({ name: "hug" }),
			executeAction: async () => {
				throw new Error("should not send");
			},
		}),
		false,
	);
	assert.deepEqual(ephemeralText(used), ["this action was already returned."]);

	const missing = clickInteraction({ messageId: "888888888888888888" });
	assert.equal(
		await handleActionReturn(missing, {
			resolveCommand: () => null,
			executeAction: async () => {
				throw new Error("should not send");
			},
		}),
		false,
	);
	assert.equal(missing.edits.length, 1);
	assert.deepEqual(ephemeralText(missing), ["that action isn't available anymore."]);
});

test("unrelated buttons are ignored", async () => {
	const interaction = clickInteraction({ customId: "report_gif1_hug" });
	assert.equal(
		await handleActionReturn(interaction, {
			resolveCommand: () => {
				throw new Error("should not resolve");
			},
			executeAction: async () => {
				throw new Error("should not send");
			},
		}),
		false,
	);
	assert.deepEqual(ephemeralText(interaction), []);
});

test("the user context menu keeps the target on the fake message", async () => {
	const bot = user(TARGET, { bot: true });
	let seen = null;
	const interaction = {
		customId: `action_pick_${TARGET}`,
		values: ["hug"],
		user: user(INITIATOR),
		member: null,
		channel: {},
		guild: null,
		update: async () => {},
		followUp: async () => {},
	};
	const client = {
		users: { cache: new Map([[bot.id, bot]]) },
		textCommands: new Map([
			[
				"hug",
				{
					name: "hug",
					category: { name: "Actions" },
					execute: async (fake) => {
						seen = fake.mentions.users.get(TARGET);
					},
				},
			],
		]),
	};

	await handleActionPick(interaction, client);
	assert.equal(seen, bot);
	assert.equal(
		actionReturnParties(
			{ author: user(INITIATOR), mentions: { users: new Map([[bot.id, bot]]) } },
			[userMention(TARGET)],
			{ name: "hug" },
		),
		null,
	);
});

test("every action gif command is sent by the shared handler", () => {
	const files = fs
		.readdirSync(actionsDir)
		.filter((file) => file.endsWith(".js") && file !== "submitGif.js");
	assert.ok(files.length > 20);
	for (const file of files) {
		const raw = fs.readFileSync(path.join(actionsDir, file), "utf8");
		assert.match(raw, /handleActionCommand/, file);
	}
});

test("the handler asks for a fresh gif on every send", () => {
	const raw = fs.readFileSync(
		path.join(__dirname, "..", "lib", "actionCommandHandler.js"),
		"utf8",
	);
	assert.match(raw, /getRandomActionGif\(action,\s*\{ maxSize: attachmentLimit \}\)/);
	assert.match(raw, /buildActionGifMessage/);
	const event = fs.readFileSync(
		path.join(__dirname, "..", "events", "returnActionHandler.js"),
		"utf8",
	);
	assert.match(event, /handleActionCommand/);
	assert.match(event, /allowReturn:\s*false/);
	assert.match(event, /getActionCommands/);
	assert.equal(typeof require("../lib/actionUserCommand").getActionCommands, "function");
});
