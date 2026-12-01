const db = require("../db");
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
} = require("discord.js");
const {
	getMeowSettings,
	shouldPromptForMeow,
} = require("../lib/meowSettings");

async function sendFirstMeowPrompt(message) {
	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`meow-pref_on_${message.author.id}`)
			.setLabel("Meow back")
			.setStyle(ButtonStyle.Primary),
		new ButtonBuilder()
			.setCustomId(`meow-pref_off_${message.author.id}`)
			.setLabel("Don't meow")
			.setStyle(ButtonStyle.Secondary),
	);

	const prompt = await message.reply({
		content: [
			"I noticed a meow. Want me to meow back when you do that?",
			"",
			"I'll stay quiet until you choose. Change this anytime with `c.meow on`, `c.meow off`, or `c.meow auto`.",
		].join("\n"),
		components: [row],
		allowedMentions: { repliedUser: false },
	});

	const collector = prompt.createMessageComponentCollector({
		time: 120000,
		componentType: ComponentType.Button,
	});

	collector.on("collect", async (interaction) => {
		if (!interaction.isButton()) return;

		const [, choice, creatorId] = interaction.customId.split("_");

		if (creatorId !== interaction.user.id) {
			return interaction.reply({
				content: "Only the person who triggered this can choose.",
				flags: MessageFlags.Ephemeral,
			});
		}

		await interaction.deferUpdate();

		const enabled = choice === "on";

		await db.prisma.userMeowSettings.upsert({
			where: { userId: message.author.id },
			update: { enabled },
			create: { userId: message.author.id, enabled },
		});

		await prompt.edit({
			content: enabled
				? "Meow replies are now **on**. Change this anytime with `c.meow off` or `c.meow auto`."
				: "Meow replies are now **off**. Change this anytime with `c.meow on` or `c.meow auto`.",
			components: [],
		});

		collector.stop("selected");
	});

	collector.on("end", (_, reason) => {
		if (reason === "selected") return;

		prompt
			.edit({
				content:
					"I'll stay quiet for now. Turn meows on with `c.meow on`, or off with `c.meow off`.",
				components: [],
			})
			.catch(() => {});
	});
}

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

			const settings = await getMeowSettings(db.prisma, {
				userId: message.author.id,
				guildId: message.guild?.id ?? null,
			});

			if (shouldPromptForMeow(settings)) {
				await db.prisma.userMeowSettings.upsert({
					where: { userId: message.author.id },
					update: {},
					create: { userId: message.author.id, enabled: false },
				});

				return sendFirstMeowPrompt(message);
			}

			if (!settings.effective) return;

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
