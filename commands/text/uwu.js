// AI-assisted: c.uwu lock/unlock/list — forces a member or everyone with a role
// to speak in uwu by deleting their messages and reposting them via webhook.
const { PermissionsBitField } = require("discord.js");
const uwuLock = require("../../lib/uwuLock");
const { buildMessage } = require("../../lib/v2Reply");

const HELP = [
	"## uwu lock 🔒",
	"`uwu lock <user|role>` — force them to speak in uwu.",
	"`uwu unlock <user|role>` — release them.",
	"`uwu list` — who's currently locked.",
].join("\n");

async function resolveTarget(message, args) {
	if (message.mentions?.everyone || /^@?everyone$/i.test(args[1] || "")) {
		return { type: "role", id: message.guild.id, label: "@everyone" };
	}

	const role = message.mentions?.roles?.first();
	if (role) return { type: "role", id: role.id, label: `<@&${role.id}>` };

	const user = message.mentions?.users?.first();
	if (user) {
		return { type: "user", id: user.id, label: `${user}`, bot: user.bot };
	}

	const id = (args[1] || "").replace(/[<@!&>]/g, "");
	if (/^\d{17,20}$/.test(id)) {
		const guildRole =
			message.guild.roles.cache.get(id) ||
			(await message.guild.roles.fetch(id).catch(() => null));
		if (guildRole) return { type: "role", id: guildRole.id, label: `<@&${guildRole.id}>` };
		const fetched = await message.client.users.fetch(id).catch(() => null);
		if (fetched) {
			return { type: "user", id: fetched.id, label: `${fetched}`, bot: fetched.bot };
		}
	}
	return null;
}

module.exports = {
	commandId: "72da6e34-9fd0-4019-9da8-2bef2325e55d",
	name: "uwu",
	description: "Force a member or role to speak in uwu (webhook), or release them.",
	usage: "uwu <lock|unlock|list> [user|role]",
	aliases: ["uwulock"],
	dmUse: false,
	category: {
		name: "Moderation",
		emoji: "🔒",
		description: "Punish, jail, and keep the server clean.",
		order: 38,
	},
	requiredUserPermissions: [PermissionsBitField.Flags.ManageMessages],
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ManageMessages,
		PermissionsBitField.Flags.ManageWebhooks,
	],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const sub = (args[0] || "").toLowerCase();

		if (!sub || sub === "help") {
			return message.reply(buildMessage(HELP, 0x5865f2));
		}

		if (sub === "list") {
			const [users, roles] = await Promise.all([
				prisma.uwuLockUser.findMany({ where: { guildId: guild.id } }),
				prisma.uwuLockRole.findMany({ where: { guildId: guild.id } }),
			]);
			if (!users.length && !roles.length) {
				return message.reply(buildMessage("No one is uwu locked. 🌸", 0x5865f2));
			}
			const lines = [];
			if (users.length) {
				lines.push("**Users**", ...users.map((r) => `<@${r.userId}>`));
			}
			if (roles.length) {
				if (lines.length) lines.push("");
				lines.push("**Roles**", ...roles.map((r) => `<@&${r.roleId}>`));
			}
			return message.reply(buildMessage("Uwu locked 🔒\n" + lines.join("\n"), 0x5865f2));
		}

		if (sub === "lock" || sub === "unlock") {
			const target = await resolveTarget(message, args);
			if (!target) {
				return message.reply(
					buildMessage("Mention a user or role (or give an ID).", 0xe05252),
				);
			}
			if (target.type === "user" && target.bot) {
				return message.reply(buildMessage("I can't uwu-lock a bot. 🤖", 0xe05252));
			}

			const locking = sub === "lock";
			if (target.type === "role") {
				if (locking) {
					await prisma.uwuLockRole.upsert({
						where: { guildId_roleId: { guildId: guild.id, roleId: target.id } },
						create: { guildId: guild.id, roleId: target.id },
						update: {},
					});
				} else {
					await prisma.uwuLockRole.deleteMany({
						where: { guildId: guild.id, roleId: target.id },
					});
				}
			} else if (locking) {
				await prisma.uwuLockUser.upsert({
					where: { guildId_userId: { guildId: guild.id, userId: target.id } },
					create: { guildId: guild.id, userId: target.id },
					update: {},
				});
			} else {
				await prisma.uwuLockUser.deleteMany({
					where: { guildId: guild.id, userId: target.id },
				});
			}

			uwuLock.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(
					locking
						? `${target.label} is now uwu locked 🔒 uwu`
						: `${target.label} is free to speak normally again. 🎉`,
					locking ? 0x57f287 : 0x57f287,
				),
			);
		}

		return message.reply(buildMessage(HELP, 0x5865f2));
	},
};
