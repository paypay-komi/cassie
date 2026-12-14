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
} = require("discord.js");
const { actionReturnParties, buildReturnButton } = require("./actionReturn");

function conjugate(action) {
	if (/[sxz]$/.test(action) || /(ch|sh)$/.test(action)) return action + "es";
	if (/[^aeiou]y$/.test(action)) return action.slice(0, -1) + "ies";
	return action + "s";
}

/**
 * Resolve the first mentioned user/member from discord.js Collection,
 * Map, array, or other collection-like shapes. Synthetic messages (action
 * return / slash adapters) may not expose Collection.first().
 */
function firstMentioned(collectionLike) {
	if (!collectionLike) return undefined;
	if (typeof collectionLike.first === "function") {
		return collectionLike.first() || undefined;
	}
	if (typeof collectionLike.values === "function") {
		const next = collectionLike.values().next();
		return next.done ? undefined : next.value;
	}
	if (Array.isArray(collectionLike)) {
		return collectionLike[0];
	}
	return undefined;
}

function buildActionGifMessage({
	message,
	args,
	command,
	result,
	canAttach,
	attachmentLimit,
	allowReturn = true,
}) {
	const action = command.actionName || command.name;
	if (!result) {
		return {
			error: `no ${action} GIFs available yet — add one with \`c.submit\`!`,
		};
	}

	const mentions = message?.mentions;
	const target =
		firstMentioned(mentions?.users) || firstMentioned(mentions?.members);
	if (!command.selfOnly && command.requiresTarget && !target) {
		return {
			error: `you need to mention someone to ${action} them! (or mention me to ${action} me)`,
		};
	}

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
		const suffix = attach ? "" : `\n${result.url}`;
		if (target) {
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`${message.author} ${conjugate(action)} ${target}${suffix}`,
				),
			);
		} else {
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`${message.author} ${conjugate(action)}${suffix}`,
				),
			);
		}
	}

	const reportBtn = new ButtonBuilder()
		.setCustomId(`report_${result.id}_${action}`)
		.setLabel("\u26A0 Wrong action? Report")
		.setStyle(ButtonStyle.Secondary);

	const buttons = [reportBtn];
	const parties = allowReturn
		? actionReturnParties(message, args, command)
		: null;
	if (parties) buttons.push(buildReturnButton(parties));

	return {
		payload: {
			components: [container, new ActionRowBuilder().addComponents(buttons)],
			files: attachment ? [attachment] : [],
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: ["users"] },
		},
	};
}

module.exports = { conjugate, firstMentioned, buildActionGifMessage };
