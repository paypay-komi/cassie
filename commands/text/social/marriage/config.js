const { PermissionsBitField } = require("discord.js");
const { COLORS } = require("../../../../lib/games/gameKit");
const {
	MAX_SERVER_LIMIT,
	getSettings,
	parseLimit,
	updateSettings,
} = require("../../../../lib/marriages");
const { buildMessage } = require("../../../../lib/v2Reply");

function reply(message, text, color) {
	return message.reply(buildMessage(text, color));
}

function scopeName(scope) {
	return scope === "server" ? "Server-only" : "Global";
}

module.exports = {
	commandId: "16ffdaa5-4137-4b34-bafd-492e62509a40",
	name: "config",
	parent: "marriage",
	description: "View or change marriage settings.",
	guildUse: true,
	dmUse: false,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	async execute(message, args = []) {
		const key = String(args[0] || "").toLowerCase();
		const value = args.slice(1).join(" ").trim();
		const settings = await getSettings(message.guildId);

		if (!key || key === "show" || key === "view") {
			const hidden =
				settings.scope === "server"
					? "Only marriages created in this server are visible. Global marriages are preserved but hidden."
					: "Global marriages are visible. Server-only records are preserved but hidden.";
			return reply(
				message,
				[
					"## Marriage Configuration",
					`**Scope:** ${scopeName(settings.scope)}`,
					`**Server-only limit:** ${settings.limit} spouse${settings.limit === 1 ? "" : "s"} per user`,
					"",
					hidden,
					settings.scope === "global"
						? "Global marriages are unlimited."
						: `Proposals are blocked when either user already has ${settings.limit} spouse${settings.limit === 1 ? "" : "s"} in this server.`,
					"",
					`-# Use \`c.marriage config scope global|server\` or \`c.marriage config limit <1-${MAX_SERVER_LIMIT}>\`.`,
				].join("\n"),
				COLORS.primary,
			);
		}

		if (key === "scope") {
			const scope = value.toLowerCase();
			if (!["global", "server"].includes(scope)) {
				return reply(
					message,
					"## Invalid Scope\nUse `c.marriage config scope global` or `c.marriage config scope server`.",
					COLORS.danger,
				);
			}

			await updateSettings(message.guildId, { scope });
			return reply(
				message,
				[
					`## Marriage Scope Updated`,
					`Marriages in this server now use **${scopeName(scope)}** scope.`,
					"",
					scope === "server"
						? "Global marriages are preserved but hidden. New marriages are stored only in this server."
						: "Global marriages are visible again. Server-only marriages remain saved and hidden.",
				].join("\n"),
				COLORS.success,
			);
		}

		if (key === "limit") {
			const limit = parseLimit(value);
			if (limit === null) {
				return reply(
					message,
					`## Invalid Limit\nUse a whole number from 1 to ${MAX_SERVER_LIMIT}.`,
					COLORS.danger,
				);
			}

			const updated = await updateSettings(message.guildId, { limit });
			return reply(
				message,
				[
					"## Marriage Limit Updated",
					`The server-only limit is now **${updated.limit}** spouse${updated.limit === 1 ? "" : "s"} per user.`,
					updated.scope === "global"
						? "This limit is saved and will apply when the server switches to server-only scope."
						: "Existing over-limit marriages are kept; only new proposals are blocked.",
				].join("\n"),
				COLORS.success,
			);
		}

		return reply(
			message,
			[
				"## Unknown Setting",
				`Use \`c.marriage config scope global|server\` or \`c.marriage config limit <1-${MAX_SERVER_LIMIT}>\`.`,
			].join("\n"),
			COLORS.danger,
		);
	},
};
