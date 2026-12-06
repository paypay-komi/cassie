const { ChannelType, PermissionFlagsBits } = require("discord.js");

const ROLE_NAME = "Verified";
const CHANNEL_NAME = "verify";
const CHANNEL_OVERWRITES = {
	ViewChannel: true,
	ReadMessageHistory: true,
	SendMessages: false,
	AddReactions: false,
	CreatePublicThreads: false,
	CreatePrivateThreads: false,
	SendMessagesInThreads: false,
};

function setupReason(action) {
	return `Verification setup: ${action}`;
}

function botMember(guild) {
	const member = guild?.members?.me;
	if (!member) {
		throw new Error("Bot member is unavailable right now. Try again in a moment.");
	}
	return member;
}

function requirePermission(guild, permission, label) {
	if (!botMember(guild).permissions.has(permission)) {
		throw new Error(`I need the ${label} permission to do that.`);
	}
}

async function findRole(guild, roleId) {
	if (roleId) {
		const role =
			guild.roles.cache.get(roleId) ||
			(await guild.roles.fetch(roleId).catch(() => null));
		if (role) return role;
	}
	return (
		guild.roles.cache.find(
			(role) =>
				role.name === ROLE_NAME && !role.managed && role.id !== guild.id,
		) || null
	);
}

async function ensureVerifiedRole(guild, roleId) {
	requirePermission(
		guild,
		PermissionFlagsBits.ManageRoles,
		"Manage Roles",
	);

	let role = await findRole(guild, roleId);
	if (role?.managed || role?.id === guild.id) role = null;
	const created = !role;

	if (!role) {
		role = await guild.roles.create({
			name: ROLE_NAME,
			permissions: [PermissionFlagsBits.ViewChannel],
			reason: setupReason("create verified role"),
		});
	} else {
		const permissions = role.permissions.add(
			PermissionFlagsBits.ViewChannel,
		);
		if (!permissions.equals(role.permissions)) {
			await role.setPermissions(
				permissions,
				setupReason("allow View Channels"),
			);
		}
	}

	return { role, created: created && Boolean(role) };
}

async function findChannel(guild, channelId) {
	if (channelId) {
		const channel =
			guild.channels.cache.get(channelId) ||
			(await guild.channels.fetch(channelId).catch(() => null));
		if (channel) return channel;
	}
	return (
		guild.channels.cache.find(
			(channel) =>
				channel.name === CHANNEL_NAME &&
				channel.type === ChannelType.GuildText,
		) || null
	);
}

async function ensureVerifyChannel(guild, channelId, roleId) {
	requirePermission(
		guild,
		PermissionFlagsBits.ManageChannels,
		"Manage Channels",
	);
	const bot = botMember(guild);

	let channel = await findChannel(guild, channelId);
	if (channel && !channel.isTextBased?.()) channel = null;
	const created = !channel;

	if (!channel) {
		const overwrites = [
			{
				id: guild.roles.everyone.id,
				allow: [
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.ReadMessageHistory,
				],
				deny: [
					PermissionFlagsBits.SendMessages,
					PermissionFlagsBits.AddReactions,
					PermissionFlagsBits.CreatePublicThreads,
					PermissionFlagsBits.CreatePrivateThreads,
					PermissionFlagsBits.SendMessagesInThreads,
				],
			},
		];
		overwrites.push({
			id: bot.id,
			allow: [
				PermissionFlagsBits.ViewChannel,
				PermissionFlagsBits.ReadMessageHistory,
				PermissionFlagsBits.SendMessages,
				PermissionFlagsBits.EmbedLinks,
				PermissionFlagsBits.AttachFiles,
			],
		});
		if (roleId) {
			overwrites.push({
				id: roleId,
				allow: [
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.ReadMessageHistory,
				],
			});
		}
		channel = await guild.channels.create({
			name: CHANNEL_NAME,
			type: ChannelType.GuildText,
			topic: "Click Verify to get access.",
			permissionOverwrites: overwrites,
			reason: setupReason("create verify channel"),
		});
	} else {
		await channel.permissionOverwrites.edit(
			guild.roles.everyone,
			CHANNEL_OVERWRITES,
			{ reason: setupReason("allow verify channel visibility") },
		);
		await channel.permissionOverwrites.edit(
			bot.id,
			{
				ViewChannel: true,
				ReadMessageHistory: true,
				SendMessages: true,
				EmbedLinks: true,
				AttachFiles: true,
			},
			{ reason: setupReason("allow bot to post the panel") },
		);
		if (roleId) {
			const role =
				guild.roles.cache.get(roleId) ||
				(await guild.roles.fetch(roleId).catch(() => null));
			if (role) {
				await channel.permissionOverwrites.edit(
					role,
					{
						ViewChannel: true,
						ReadMessageHistory: true,
					},
					{ reason: setupReason("allow verified members") },
				);
			}
		}
	}

	return { channel, created: created && Boolean(channel) };
}

async function applyAccessModel(guild) {
	requirePermission(
		guild,
		PermissionFlagsBits.ManageRoles,
		"Manage Roles",
	);
	const everyone = guild.roles.everyone;
	const warnings = [];
	if (everyone.permissions.has(PermissionFlagsBits.Administrator)) {
		warnings.push(
			"The @everyone role has Administrator, so it will still see every channel. Remove Administrator from @everyone manually.",
		);
	}
	const permissions = everyone.permissions.remove(
		PermissionFlagsBits.ViewChannel,
	);
	if (!permissions.equals(everyone.permissions)) {
		await everyone.setPermissions(
			permissions,
			setupReason("deny View Channels for @everyone"),
		);
	}
	return { warnings };
}

async function autoSetup(guild, { roleId, channelId } = {}) {
	const roleResult = await ensureVerifiedRole(guild, roleId);
	const channelResult = await ensureVerifyChannel(
		guild,
		channelId,
		roleResult.role.id,
	);
	const access = await applyAccessModel(guild);
	return {
		role: roleResult.role,
		channel: channelResult.channel,
		warnings: access.warnings,
	};
}

module.exports = {
	ROLE_NAME,
	CHANNEL_NAME,
	ensureVerifiedRole,
	ensureVerifyChannel,
	applyAccessModel,
	autoSetup,
};
