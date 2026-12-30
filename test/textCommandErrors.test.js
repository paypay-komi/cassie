const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { MessageFlags, PermissionsBitField } = require("discord.js");
const themes = require("../lib/themes");
const {
	checkPermissions,
	handleUseLocation,
	showSubcommandHelp,
} = require("../events/textCommandHandeler");
const handler = require("../events/textCommandHandeler");

function makeMessage(overrides = {}) {
	const replies = [];
	const message = {
		replies,
		content: "c.ping",
		author: { id: "user-1", bot: false },
		guild: null,
		guildId: null,
		channelId: "channel-1",
		member: null,
		channel: null,
		embeds: [],
		attachments: new Map(),
		inGuild: () => Boolean(message.guild),
		reply: async (payload) => {
			replies.push(payload);
			return payload;
		},
		...overrides,
	};
	return message;
}

function makeGuild(overrides = {}) {
	const guild = {
		id: "guild-1",
		ownerId: "owner-1",
		members: {
			fetchMe: async () => ({ id: "bot-1" }),
		},
		channels: {
			cache: new Map(),
		},
		...overrides,
	};
	return guild;
}

function makeClient({ commands = [], owners = [], disableSource = null } = {}) {
	const textCommands = new Map(commands.map((command) => [command.name, command]));
	return {
		textCommands,
		textAliases: new Map(),
		owners,
		db: {
			prisma: {
				guildSettings: {
					async findUnique() {
						return { themePack: "default" };
					},
				},
			},
			guild: {
				async get() {
					return { prefix: "c." };
				},
			},
			userPrefix: {
				async get() {
					return null;
				},
			},
			settings: {
				async getDisableSource() {
					return disableSource;
				},
				async getChannelAllowLocations() {
					return [];
				},
			},
			stats: {
				async incrementUserCommand() {},
				async incrementUserGlobalCommand() {},
				async incrementGlobalCommand() {},
			},
		},
	};
}

function makeTheme() {
	return {
		messages: {
			error: "bad command: {suggestion}",
			invalidSubcommand: "bad sub: {input} -> {suggestions}",
			subcommandRequired: "pick: {subcommands}",
			noSubcommands: "none",
			permissionDenied: "{subject} cannot {action} without {missing}",
			botOwnerOnly: "bot owners only",
			guildOwnerOnly: "guild owner only",
			guildRequired: "guild required",
			guildOnly: "guild only",
			dmOnly: "dm only: {command}",
			dmFailed: "dm failed",
			commandDisabled: "disabled {scope}{allowed}",
			commandError: "command failed",
			banned: "banned: {reason}",
		},
	};
}

test("central error theme defaults preserve the existing wording", () => {
	assert.equal(themes.DEFAULT_MESSAGES.error, 'The command "{input}" was not found. Did you mean: {suggestion}?');
	assert.equal(
		themes.DEFAULT_MESSAGES.invalidSubcommand,
		'The command "{input}" was not found. Did you mean: {suggestions}?',
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.subcommandRequired,
		"Please specify a subcommand. Available subcommands: {subcommands}",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.noSubcommands,
		"This command has no subcommands.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.botOwnerOnly,
		"This command can only be used by bot owners.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.guildOwnerOnly,
		"Only the server owner can use this command.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.guildRequired,
		"This command can only be used in a server.",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.guildOnly,
		"this command must be used in a server",
	);
	assert.equal(
		themes.renderThemeMessage("default", "permissionDenied", {
			subject: "I",
			action: "run",
			missing: "Manage Guild",
		}),
		"I need the Manage Guild permission(s) to run this command.",
	);
	assert.equal(
		themes.renderThemeMessage("default", "permissionDenied", {
			subject: "You",
			action: "use",
			missing: "Manage Guild",
		}),
		"You need the Manage Guild permission(s) to use this command.",
	);
	assert.equal(
		themes.renderThemeMessage("default", "banned", { reason: "spam" }),
		"## 🚫 You're banned from the bot\n**Reason:** spam",
	);
	assert.equal(
		themes.renderThemeMessage("default", "dmOnly", { command: "dm" }),
		"This command (`dm`) only works in DMs. sending you a dm (it first sends a copy of your message as some commands need the message content) ",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.dmFailed,
		"This command only works in DMs. I couldn't DM you \u2014 check your privacy settings so server members can DM you.",
	);
	assert.equal(
		themes.renderThemeMessage("default", "commandDisabled", {
			scope: "in this server",
			allowed: " ✅ Allowed in: <#2>",
		}),
		"That command is disabled in this server. ✅ Allowed in: <#2>",
	);
	assert.equal(
		themes.DEFAULT_MESSAGES.commandError,
		"There was an error executing that command.",
	);
});

test("showSubcommandHelp themes all subcommand responses", async () => {
	const parent = { name: "parent", subcommands: {} };
	const message = makeMessage();

	await showSubcommandHelp(parent, message, null);
	assert.equal(message.replies[0], "This command has no subcommands.");

	parent.subcommands = {
		add: { name: "add", parentRef: parent },
		remove: { name: "remove", parentRef: parent },
	};

	await showSubcommandHelp(parent, message, "ad");
	assert.equal(
		message.replies[1],
		'The command "ad" was not found. Did you mean: add?',
	);

	await showSubcommandHelp(parent, message, "qqqqq");
	assert.equal(
		message.replies[2],
		'The command "qqqqq" was not found. Did you mean: add?',
	);

	await showSubcommandHelp(parent, message, null, makeTheme());
	assert.equal(message.replies[3], "pick: add, remove");
});

test("checkPermissions themes every permission failure", async () => {
	const client = { owners: ["owner-1"] };

	const dmMessage = makeMessage();
	assert.equal(
		await checkPermissions({ guildOwnerOnly: true }, client, dmMessage),
		false,
	);
	assert.equal(
		dmMessage.replies[0],
		"This command can only be used in a server.",
	);

	const guild = makeGuild();
	const notOwner = makeMessage({
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
	});
	assert.equal(
		await checkPermissions({ guildOwnerOnly: true }, client, notOwner),
		false,
	);
	assert.equal(
		notOwner.replies[0],
		"Only the server owner can use this command.",
	);

	const notBotOwner = makeMessage({
		author: { id: "user-1", bot: false },
	});
	assert.equal(
		await checkPermissions(
			{ permissions: ["botOwner"] },
			client,
			notBotOwner,
		),
		false,
	);
	assert.equal(
		notBotOwner.replies[0],
		"This command can only be used by bot owners.",
	);

	const botPerms = makeMessage({
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		channel: {
			permissionsFor: () => ({ has: () => false }),
		},
	});
	assert.equal(
		await checkPermissions(
			{ requiredBotPermissions: [PermissionsBitField.Flags.ManageGuild] },
			client,
			botPerms,
		),
		false,
	);
	assert.equal(
		botPerms.replies[0],
		"I need the Manage Guild permission(s) to run this command.",
	);

	const userPerms = makeMessage({
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		member: {
			permissionsIn: () => ({ has: () => false }),
		},
	});
	assert.equal(
		await checkPermissions(
			{ requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild] },
			client,
			userPerms,
		),
		false,
	);
	assert.equal(
		userPerms.replies[0],
		"You need the Manage Guild permission(s) to use this command.",
	);

	const custom = makeMessage({
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		channel: {
			permissionsFor: () => ({ has: () => false }),
		},
	});
	await checkPermissions(
		{ requiredBotPermissions: [PermissionsBitField.Flags.ManageGuild] },
		client,
		custom,
		makeTheme(),
	);
	assert.equal(custom.replies[0], "I cannot run without Manage Guild");
});

test("handleUseLocation themes guild-only, DM-only, and DM failure responses", async () => {
	const guildOnly = makeMessage();
	assert.equal(
		await handleUseLocation(
			{ name: "server", dmUse: false },
			{},
			guildOnly,
			[],
		),
		false,
	);
	assert.equal(
		guildOnly.replies[0],
		"this command must be used in a server",
	);

	const guild = makeGuild();
	let executed = false;
	const dmCommand = {
		name: "dm",
		guildUse: false,
		execute: async () => {
			executed = true;
		},
	};
	const dmOnly = makeMessage({
		guild,
		guildId: guild.id,
		author: {
			id: "user-1",
			bot: false,
			send: async () => ({ fromDm: true }),
		},
	});
	assert.equal(
		await handleUseLocation(dmCommand, {}, dmOnly, [], makeTheme()),
		false,
	);
	assert.equal(dmOnly.replies[0].content, "dm only: dm");
	assert.equal(executed, true);

	const dmFailed = makeMessage({
		guild,
		guildId: guild.id,
		author: {
			id: "user-1",
			bot: false,
			send: async () => {
				throw new Error("DMs closed");
			},
		},
	});
	assert.equal(
		await handleUseLocation(dmCommand, {}, dmFailed, [], makeTheme()),
		false,
	);
	assert.equal(dmFailed.replies[1], "dm failed");
});

test("execute themes invalid commands", async () => {
	const client = makeClient({
		commands: [{ name: "ping", execute: async () => {} }],
	});
	const message = makeMessage({ client, content: "c.pign" });
	message.client = client;

	await handler.execute(client, message);

	assert.equal(
		message.replies[0],
		'The command "pign" was not found. Did you mean: ping?',
	);
});

test("execute reports a misspelled music subcommand instead of searching", async () => {
	let searched = false;
	const music = {
		name: "music",
		aliases: ["play"],
		defaultSubcommand: "play",
		dmUse: false,
		subcommands: {},
	};
	const play = {
		name: "play",
		parentRef: music,
		execute: async (message, args) => {
			searched = true;
			await message.reply(`SEARCHED ${args.join(" ")}`);
		},
	};
	const skip = {
		name: "skip",
		parentRef: music,
		aliases: ["next"],
		execute: async (message) => {
			await message.reply("SKIPPED");
		},
	};
	music.subcommands = { play, skip };

	const client = makeClient({ commands: [music] });
	client.textAliases.set("play", "music");
	const guild = makeGuild();
	const message = makeMessage({
		client,
		content: "c.music pla never gonna give you up",
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		member: { roles: { cache: new Map() } },
		channel: { permissionsFor: () => ({ has: () => true }) },
	});
	message.client = client;

	await handler.execute(client, message);

	assert.equal(searched, false);
	assert.equal(
		message.replies[0],
		'The command "pla" was not found. Did you mean: play?',
	);
});

test("execute still searches when music is given a song name", async () => {
	let query = null;
	const music = {
		name: "music",
		defaultSubcommand: "play",
		dmUse: false,
		subcommands: {},
	};
	const play = {
		name: "play",
		parentRef: music,
		execute: async (message, args) => {
			query = args.join(" ");
			await message.reply(`SEARCHED ${query}`);
		},
	};
	music.subcommands = {
		play,
		skip: { name: "skip", parentRef: music, execute: async () => {} },
	};

	const client = makeClient({ commands: [music] });
	const guild = makeGuild();
	const message = makeMessage({
		client,
		content: "c.music never gonna give you up",
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		member: { roles: { cache: new Map() } },
		channel: { permissionsFor: () => ({ has: () => true }) },
	});
	message.client = client;

	await handler.execute(client, message);

	assert.equal(query, "never gonna give you up");
	assert.equal(message.replies[0], "SEARCHED never gonna give you up");
});

test("execute suggests the closest command from the misspelled word alone", async () => {
	const client = makeClient({
		commands: [
			{ name: "ping", execute: async () => {} },
			{
				name: "anime",
				defaultSubcommand: "search",
				subcommands: {
					search: { name: "search", execute: async () => {} },
				},
			},
		],
	});
	client.textCommands.get("anime").subcommands.search.parentRef =
		client.textCommands.get("anime");
	const message = makeMessage({
		client,
		content: "c.serch Cowboy Bebop",
	});
	message.client = client;

	await handler.execute(client, message);

	assert.equal(
		message.replies[0],
		'The command "serch" was not found. Did you mean: anime search?',
	);
});

test("execute themes disabled commands and allowed-channel hints", async () => {
	const blocked = {
		name: "blocked",
		commandId: "cmd-1",
		execute: async () => {
			throw new Error("should not run");
		},
	};
	const client = makeClient({
		commands: [blocked],
		disableSource: "server",
	});
	const guild = makeGuild();
	guild.channels.cache.set("channel-2", {
		toString: () => "<#channel-2>",
	});
	client.db.settings.getChannelAllowLocations = async () => ["channel-2"];

	const message = makeMessage({
		client,
		content: "c.blocked",
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		member: { roles: { cache: new Map() } },
		channel: { permissionsFor: () => ({ has: () => true }) },
	});
	message.client = client;

	await handler.execute(client, message);

	assert.equal(
		message.replies[0],
		"That command is disabled in this server. ✅ Allowed in: <#channel-2>",
	);
});

test("execute themes command execution failures", async () => {
	const failing = {
		name: "boom",
		execute: async () => {
			throw new Error("boom");
		},
	};
	const client = makeClient({ commands: [failing] });
	const guild = makeGuild();
	const message = makeMessage({
		client,
		content: "c.boom",
		guild,
		guildId: guild.id,
		author: { id: "user-1", bot: false },
		member: { roles: { cache: new Map() } },
		channel: { permissionsFor: () => ({ has: () => true }) },
	});
	message.client = client;

	await handler.execute(client, message);

	assert.equal(
		message.replies[0],
		"There was an error executing that command.",
	);
});

test("execute themes the bot ban notice", async () => {
	const originalReadFileSync = fs.readFileSync;
	fs.readFileSync = function (file, ...args) {
		if (String(file).endsWith("botBans.json")) {
			return JSON.stringify({
				banned: {
					"banned-user": { reason: "test reason" },
				},
			});
		}
		return originalReadFileSync.call(this, file, ...args);
	};

	try {
		const client = makeClient({
			commands: [{ name: "ping", execute: async () => {} }],
		});
		const message = makeMessage({
			client,
			content: "c.ping",
			author: { id: "banned-user", bot: false },
		});
		message.client = client;

		await handler.execute(client, message);

		const payload = message.replies[0];
		assert.equal(payload.flags, MessageFlags.IsComponentsV2);
		const rendered = JSON.stringify(payload.components);
		assert.match(rendered, /You're banned from the bot/);
		assert.match(rendered, /test reason/);
	} finally {
		fs.readFileSync = originalReadFileSync;
	}
});
