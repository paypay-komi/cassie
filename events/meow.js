const db = require("../db");
const { getMeowSettings } = require("../lib/meowSettings");

module.exports = {
	name: "messageCreate",
	description: "meows when message contains a meow-like word",

	async execute(client, message) {
		// Ignore bots
		if (message.author.bot) return;

		const content = message.content.toLowerCase();

		// Regex for meow, mrrp, purr, kitty, nya
		const meowRegex = /m+e+o+w+|m+r+r+p+|p+u+r+r+|k+i+t+t+y+|n+y+a+/i;

		if (meowRegex.test(content)) {
			const firstToken = content.trim().split(/\s+/)[0];
			if (firstToken.endsWith("meow")) {
				const prefix = firstToken.slice(0, -4);
				if (prefix && (prefix.length <= 2 || /[^a-z]/i.test(prefix))) {
					return;
				}
			}

			const { effective } = await getMeowSettings(db.prisma, {
				userId: message.author.id,
				guildId: message.guild?.id ?? null,
			});
			if (!effective) return;

			const responses = [
				"meow 🐱",
				"meow!",
				"meow~",
				"mew",
				"mew!",
				"mrrp",
				"mrrp?",
				"mrow",
				"mrrow~",
				"mrrow!",
				"mraow",
				"mrew",
				"mrr~",
				"mrp!",
				"mrp?",
				"meo?",
				"meep",
				"eeep?",
				"nya~",
				"nyaa~",
				"nyan~",
				"purrr",
				"prrr",
				"prrt!",
				"purr~",
				"meow meow",
				"meow meow!",
				"meow meow meow",
				"meow!!",
				"meeeow",
				"meeeeoooww",
				"mmeow",
				"mmrrp?",
				"mrow mrow",
				"mrrp mrrp",
				"*purrs*",
				"*swishes tail* meow",
				"*headbutts your hand* meow",
				"*leans in for pets* meow~",
				"*kneads the floor* purrr",
				"meow!! (that was an important announcement)",
				"mrrp? mrrp? are you talking to me?",
				"mew! mew!",
				"mrow... yes?",
				"prrrttt!",
				"meow 🐈",
				"meow ^^",
				"nya~ ♪",
				"meow meow meow meow!",
				"MEOW",
				"meow... (deep in thought)",
				"mrrrp mrrow",
				"purrrr meow",
				"mrow??",
				"*ears perk up* meow?",
				"meow :)",
			];
			message.reply({
				content: responses[Math.floor(Math.random() * responses.length)],
				allowedMentions: { repliedUser: false },
			});
		}
	},
};
