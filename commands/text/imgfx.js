const { CATEGORY, FILE_PERMS, imageReply, say } = require("../../lib/fun/present");
const { EFFECTS, applyEffect } = require("../../lib/fun/images");
const { resolveImage } = require("../../lib/fun/media");

module.exports = {
	commandId: "8d8d0e6d-2591-4a15-99f7-cf2d7f638174",
	name: "imgfx",
	aliases: ["bunnyfx"],
	slash: false,
	description: `Bunny image effects: ${EFFECTS.join(", ")}.`,
	category: CATEGORY,
	usage: "{prefix}imgfx blur",
	examples: ["{prefix}imgfx pixelate", "{prefix}imgfx spin", "{prefix}imgfx globe"],
	requiredBotPermissions: FILE_PERMS,
	async execute(message, args) {
		const effect = String(args[0] || "").toLowerCase();
		if (!EFFECTS.includes(effect)) {
			return message.reply(say(
				`🐰 **Image effects**\nAttach a picture, reply to one, or mention someone.\n\`${EFFECTS.join("`, `")}\`\nFlip is upside down. Flop is a left-right mirror. Reverse, freeze, and unfreeze need a gif.`,
			));
		}
		let source;
		try {
			source = await resolveImage(message);
		} catch (err) {
			return message.reply(say(`🥕 I couldn't fetch that picture. ${err.message || "Try another one."}`));
		}
		if (!source) {
			return message.reply(say("Attach a picture, reply to one, or mention a bunny so I can use their avatar."));
		}
		const result = await applyEffect(source, effect);
		if (result.error) return message.reply(say(`🥕 ${result.message}`));
		return message.reply(imageReply({
			title: effect,
			description: "Fresh from the paw-darkroom.",
			file: result.buffer,
			filename: `${effect}.${result.ext}`,
		}));
	},
};
