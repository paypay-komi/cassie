const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const {
	getMeowSettings,
	parseServerMode,
	parseUserEnabled,
} = require("../../../lib/meowSettings");

const MODE_LABELS = {
	on: "forced on",
	off: "forced off",
	default_on: "default on (user choice)",
	default_off: "default off (user choice)",
};

const USER_SCOPES = new Set(["user", "me", "personal", "preference"]);
const SERVER_SCOPES = new Set(["server", "guild"]);
const STATUS_SCOPES = new Set(["status", "show", "view"]);
const CLEAR_VALUES = new Set(["auto", "default", "reset", "clear", "unset", "inherit"]);

function usage() {
	return [
		"## Meow Replies",
		"`c.meow on|off|auto` — set your preference (`auto` follows the server default)",
		"`c.meow server on|off` — force replies on or off (Manage Server)",
		"`c.meow server default on|default off` — set the default for members (Manage Server)",
		"",
		"`on` and `off` override user preferences; `default on` and `default off` are just defaults, so members can still opt out or in.",
	].join("\n");
}

async function showStatus(message) {
	const { userEnabled, hasUserPreference, serverMode, effective } =
		await getMeowSettings(db.prisma, {
			userId: message.author.id,
			guildId: message.guild?.id ?? null,
		});

	const preference = !hasUserPreference
		? message.guild
			? "not set (using server default)"
			: "not set (using default)"
		: userEnabled
			? "on"
			: "off";
	const lines = [
		"## Meow Replies",
		`Your preference: **${preference}**`,
	];

	if (message.guild) {
		lines.push(
			`Server mode: **${MODE_LABELS[serverMode]}**`,
			`Effective here: **${effective ? "on" : "off"}**`,
		);
	}

	lines.push(
		"",
		"-# `c.meow on|off` sets your preference; `c.meow auto` follows the server default.",
	);

	if (message.guild) {
		lines.push(
			"-# `c.meow server on|off|default on|default off` changes the server setting (Manage Server).",
		);
	}

	return message.reply(lines.join("\n"));
}

async function setUserPreference(message, value) {
	const normalized = String(value ?? "").trim().toLowerCase();
	const clear = CLEAR_VALUES.has(normalized);
	const enabled = parseUserEnabled(normalized);
	if (!clear && enabled === null) {
		return message.reply(
			"Use `c.meow on`, `c.meow off`, or `c.meow auto`.",
		);
	}

	if (clear) {
		await db.prisma.userMeowSettings.deleteMany({
			where: { userId: message.author.id },
		});
	} else {
		await db.prisma.userMeowSettings.upsert({
			where: { userId: message.author.id },
			update: { enabled },
			create: { userId: message.author.id, enabled },
		});
	}

	const { serverMode, effective } = await getMeowSettings(db.prisma, {
		userId: message.author.id,
		guildId: message.guild?.id ?? null,
	});

	let note = "";
	if (serverMode === "on") {
		note =
			"\n\nThis server forces meow replies **on**, so your preference won't change behavior here.";
	} else if (serverMode === "off") {
		note =
			"\n\nThis server forces meow replies **off**, so you won't see them here.";
	}

	if (clear) {
		return message.reply(
			`Your meow preference now follows the server default (**${effective ? "on" : "off"}** here).${note}`,
		);
	}

	return message.reply(
		`Your meow preference is now **${enabled ? "on" : "off"}**.${note}`,
	);
}

async function setServerMode(message, value) {
	if (!message.guild) {
		return message.reply("Server settings can only be changed in a server.");
	}

	const member = message.member;
	const canManage =
		member &&
		(member.id === message.guild.ownerId ||
			member.permissions.has(PermissionsBitField.Flags.ManageGuild));

	if (!canManage) {
		return message.reply("You need **Manage Server** to change this setting.");
	}

	const mode = parseServerMode(value);
	if (!mode) {
		return message.reply(
			"Use `c.meow server on`, `off`, `default on`, or `default off`.",
		);
	}

	await db.prisma.guildSettings.upsert({
		where: { guildId: message.guild.id },
		update: { meowMode: mode },
		create: { guildId: message.guild.id, meowMode: mode },
	});

	if (mode === "on") {
		return message.reply(
			"Server meow mode is now **forced on**. Meow replies are enabled for everyone in this server.",
		);
	}

	if (mode === "off") {
		return message.reply(
			"Server meow mode is now **forced off**. Meow replies are disabled for everyone in this server.",
		);
	}

	if (mode === "default_off") {
		return message.reply(
			"Server meow mode is now **default off**. Meow replies are off unless members opt in with `c.meow on`.",
		);
	}

	return message.reply(
		"Server meow mode is now **default on**. Members can opt out with `c.meow off`, or follow the default with `c.meow auto`.",
	);
}

module.exports = {
	commandId: "5960eab0-b445-4b22-b14c-210646b2c69f",
	name: "meow",
	description: "Toggle meow replies for yourself or this server.",
	category: {
		name: "Fun",
		description: "Fun commands and entertainment.",
		order: 40,
	},
	args: ArgsBuilder.create()
		.string("scope", {
			description: "user, server, or status",
		})
		.string("value", {
			description: "on, off, auto, or default on/off",
		}),
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],

	async execute(message, args) {
		const scope = String(args[0] || "").toLowerCase();
		const value = args.slice(1).join(" ").trim().toLowerCase();

		if (!scope || STATUS_SCOPES.has(scope)) {
			return showStatus(message);
		}

		if (USER_SCOPES.has(scope)) {
			if (!value) return showStatus(message);
			return setUserPreference(message, value);
		}

		if (SERVER_SCOPES.has(scope)) {
			if (!value) return showStatus(message);
			return setServerMode(message, value);
		}

		if (!value && CLEAR_VALUES.has(scope)) {
			return setUserPreference(message, scope);
		}

		if (!value && parseUserEnabled(scope) !== null) {
			return setUserPreference(message, scope);
		}

		return message.reply(usage());
	},
};
