const { PermissionsBitField } = require("discord.js");
const { getRandomActionGif } = require("./randomActionGif");
const { buildActionGifMessage } = require("./actionGifMessage");

const UPLOAD_LIMITS_MB = [10, 25, 50, 100];

async function handleActionCommand(message, args, command, options = {}) {
	const action = command.actionName || command.name;
	const target = message.mentions?.users?.first?.();
	const prisma = message.client?.db?.prisma;
	if (target && prisma?.actionBlock) {
		const { isBlocked } = require("./actionBlocks");
		const blocked = await isBlocked(prisma, message.author.id, target.id).catch(() => false);
		if (blocked) {
			return message.reply({
				content: "Action commands are off between you two. Either of you can undo that with `unblock`.",
				allowedMentions: { parse: [] },
			});
		}
	}
	const uploadLimit =
		(UPLOAD_LIMITS_MB[message.guild?.premiumTier] || 10) * 1024 * 1024;
	const attachmentLimit = uploadLimit - 1024 * 1024;
	const result = await getRandomActionGif(action, { maxSize: attachmentLimit });

	const botMember = message.guild?.members?.me;
	const canAttach =
		!message.guild ||
		Boolean(
			botMember &&
				message.channel
					.permissionsFor(botMember)
					?.has(PermissionsBitField.Flags.AttachFiles),
		);

	const built = buildActionGifMessage({
		message,
		args,
		command,
		result,
		canAttach,
		attachmentLimit,
		allowReturn: options.allowReturn !== false,
	});
	if (built.error) return message.reply(built.error);
	const sent = await message.channel.send(built.payload);
	// Hugs, pats, slaps, and kisses feed the burrow tally. A tally miss must not block the gif.
	if (
		message.guildId &&
		prisma?.rpanimeActionCount &&
		(action === "hug" || action === "pat" || action === "slap" || action === "kiss")
	) {
		const { noteAction } = require("./rpanime/counts");
		noteAction(prisma, {
			guildId: message.guildId,
			actorId: message.author?.id,
			targetId: target?.id,
			action,
		}).catch(() => {});
	}
	return sent;
}

module.exports = { handleActionCommand };
