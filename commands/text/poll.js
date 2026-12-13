const db = require("../../db");
const { parsePoll } = require("../../lib/polls");
const flow = require("../../lib/pollFlow");
const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "bdadf2bf-4654-411d-8ca7-3501b47f9e28",
	name: "poll",
	description: "Start a poll. Separate the question and options with |.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},

	async execute(message, args) {
		const parsed = parsePoll(args);
		if (parsed.error === "time") return message.reply(buildMessage("That poll length is out of range."));
		if (parsed.error) {
			return message.reply(buildMessage("Usage: `poll [10m] Question | option | option`\nAdd `--multi` to allow more than one choice."));
		}
		const poll = await db.prisma.poll.create({
			data: {
				guildId: message.guildId,
				channelId: message.channelId,
				authorId: message.author.id,
				question: parsed.question,
				multi: parsed.multi,
				endsAt: parsed.duration ? new Date(Date.now() + parsed.duration) : null,
				choices: {
					create: parsed.options.map((label, position) => ({ label, position })),
				},
			},
			include: { choices: true, ballots: true },
		});
		const sent = await message.channel.send(flow.payloadFor(poll, flow.withCounts(poll)));
		await db.prisma.poll.update({ where: { id: poll.id }, data: { messageId: sent.id } });
		return message.react("✅").catch(() => {});
	},
};
