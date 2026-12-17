const { PermissionsBitField, AttachmentBuilder } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { embed } = require("../../lib/games/gameKit");
const { EFFECTS, applyEffect } = require("../../lib/fun/images");
const { resolveImage } = require("../../lib/fun/media");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];
const FILE_PERMS = [
	...PERMS,
	PermissionsBitField.Flags.AttachFiles,
];

function imageReply({ title, description, file, filename }) {
	const card = embed(String(title), description, ACCENT);
	card.setFooter({ text: "Cassie" });
	const attachment = new AttachmentBuilder(file, { name: filename });
	card.setImage(`attachment://${filename}`);
	return {
		embeds: [card],
		files: [attachment],
		allowedMentions: { parse: [] },
	};
}

module.exports = {
	commandId: "8d8d0e6d-2591-4a15-99f7-cf2d7f638174",
	name: "imgfx",
	aliases: ["bunnyfx"],
	slash: false,
	description: `Image effects: ${EFFECTS.join(", ")}.`,
	category: CATEGORY,
	usage: "{prefix}imgfx blur",
	examples: ["{prefix}imgfx pixelate", "{prefix}imgfx spin", "{prefix}imgfx globe"],
	requiredBotPermissions: FILE_PERMS,
	async execute(message, args) {
		const effect = String(args[0] || "").toLowerCase();
		if (!EFFECTS.includes(effect)) {
			return message.reply(buildMessage(
				`**Image effects**\nAttach a picture, reply to one, or mention someone.\n\`${EFFECTS.join("`, `")}\`\nFlip is upside down. Flop is a left-right mirror. Reverse, freeze, and unfreeze need a gif.`,
				ACCENT,
			));
		}
		let source;
		try {
			source = await resolveImage(message);
		} catch (err) {
			return message.reply(buildMessage(`I couldn't fetch that picture. ${err.message || "Try another one."}`, ACCENT));
		}
		if (!source) {
			return message.reply(buildMessage("Attach a picture, reply to one, or mention a user so I can use their avatar.", ACCENT));
		}
		const result = await applyEffect(source, effect);
		if (result.error) return message.reply(buildMessage(result.message, ACCENT));
		return message.reply(imageReply({
			title: effect,
			description: "Done.",
			file: result.buffer,
			filename: `${effect}.${result.ext}`,
		}));
	},
};
