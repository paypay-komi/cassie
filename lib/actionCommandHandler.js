const {
	ContainerBuilder,
	TextDisplayBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	AttachmentBuilder,
	PermissionsBitField,
} = require("discord.js");
const { getRandomActionGif } = require("./randomActionGif");

const UPLOAD_LIMITS_MB = [10, 25, 50, 100];

async function handleActionCommand(message, args, command) {
	const action = command.actionName || command.name;
	const uploadLimit =
		(UPLOAD_LIMITS_MB[message.guild?.premiumTier] || 10) * 1024 * 1024;
	const attachmentLimit = uploadLimit - 1024 * 1024;
	const result = await getRandomActionGif(action, { maxSize: attachmentLimit });
	if (!result) {
		return message.reply(
			`no ${action} GIFs available yet — add one with \`c.submit\`!`,
		);
	}

	const botMember = message.guild?.members?.me;
	const canAttach =
		!message.guild ||
		Boolean(
			botMember &&
				message.channel
					.permissionsFor(botMember)
					?.has(PermissionsBitField.Flags.AttachFiles),
		);
	const attach =
		canAttach && result.size > 0 && result.size <= attachmentLimit;
	const attachment = attach
		? new AttachmentBuilder(result.filePath, {
				name: `${result.id}.${result.fileType}`,
			})
		: null;
	const mediaUrl = attach ? `attachment://${attachment.name}` : result.url;

	const container = new ContainerBuilder();
	container.addMediaGalleryComponents(
		new MediaGalleryBuilder().addItems(
			new MediaGalleryItemBuilder().setURL(mediaUrl),
		),
	);

	if (command.selfOnly && command.selfText) {
		const text = command.selfText
			.replace("{author}", `${message.author}`)
			.replace("{url}", attach ? "" : result.url)
			.trim();
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(text),
		);
	} else {
		const target = args.join(" ");
		if (command.requiresTarget && !target) {
			return message.reply(
				`you need to mention someone to ${action} them! (or mention me to ${action} me)`,
			);
		}
		const suffix = attach ? "" : `\n${result.url}`;
		if (target) {
			const verb = conjugate(action);
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`${message.author} ${verb} ${target}${suffix}`,
				),
			);
		} else {
			const verb = conjugate(action);
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`${message.author} ${verb}${suffix}`,
				),
			);
		}
	}

	const reportBtn = new ButtonBuilder()
		.setCustomId(`report_${result.id}_${action}`)
		.setLabel("\u26A0 Wrong action? Report")
		.setStyle(ButtonStyle.Secondary);

	const row = new ActionRowBuilder().addComponents(reportBtn);

	await message.channel.send({
		components: [container, row],
		files: attachment ? [attachment] : [],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: ["users"] },
	});
}

function conjugate(action) {
	if (/[sxz]$/.test(action) || /(ch|sh)$/.test(action)) return action + "es";
	if (/[^aeiou]y$/.test(action)) return action.slice(0, -1) + "ies";
	return action + "s";
}

module.exports = { handleActionCommand };
