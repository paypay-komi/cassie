const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const crypto = require("crypto");
const runtime = require("../../../lib/serverops/runtime");
const community = require("../../../lib/serverops/community");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "play",
	parent: "trivia",
	description: "Start a trivia round.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const categoryName = community.TRIVIA[args[0]] ? args[0] : "anime";
		const question = community.triviaQuestion(categoryName, Math.floor(Math.random() * 3));
		const roundId = crypto.randomBytes(4).toString("hex");
		runtime.rememberRound(roundId, { userId: message.author.id, question });
		const buttons = new ActionRowBuilder().addComponents(question.choices.map((choice, index) => new ButtonBuilder()
			.setCustomId(`serverops:trivia:${roundId}:${index}`)
			.setLabel(choice.slice(0, 80))
			.setStyle(ButtonStyle.Secondary)));
		await message.reply({
			content: `**${question.category}**\n${question.q}`,
			components: [buttons],
			allowedMentions: { parse: [] },
		});
		return null;
	},
};
