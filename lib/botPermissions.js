// AI-assisted: single source of truth for the permissions Cassie needs when
// invited. Used by the site's invite button (routes/invite.js) and the
// dashboard invite modal (routes/api/data/guilds.js).
const { PermissionsBitField } = require("discord.js");

// Covers messaging, moderation, roles, threads, channels, emojis/starboard,
// invites, webhooks and the temp-voice control panel.
const BOT_PERMISSION_FLAGS = [
	"ViewChannel",
	"SendMessages",
	"SendMessagesInThreads",
	"EmbedLinks",
	"AttachFiles",
	"ReadMessageHistory",
	"AddReactions",
	"UseExternalEmojis",
	"MentionEveryone",
	"ManageMessages",
	"ManageChannels",
	"ManageRoles",
	"ManageWebhooks",
	"ManageEmojisAndStickers",
	"CreateInstantInvite",
	"CreatePublicThreads",
	"CreatePrivateThreads",
	"KickMembers",
	"BanMembers",
	"ModerateMembers",
	"Connect",
	"Speak",
	"MuteMembers",
	"DeafenMembers",
	"MoveMembers",
];

function resolveFlag(name) {
	const value = PermissionsBitField.Flags[name];
	if (value === undefined) {
		throw new Error(`Unknown permission flag: ${name}`);
	}
	return BigInt(value);
}

const BOT_PERMISSIONS = BOT_PERMISSION_FLAGS.reduce(
	(acc, name) => acc | resolveFlag(name),
	0n,
);

module.exports = {
	BOT_PERMISSION_FLAGS,
	BOT_PERMISSIONS,
	BOT_PERMISSIONS_INT: Number(BOT_PERMISSIONS),
};
