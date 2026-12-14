const { Events, MessageFlags } = require("discord.js");
const { present } = require("../lib/rpanime/present");
const buttons = require("../lib/rpanime/buttons");
const crush = require("../lib/rpanime/crush");
const characters = require("../lib/rpanime/characters");
const shelf = require("../lib/rpanime/shelf");

function sorry(interaction) {
	const payload = {
		content: "That hop button stumbled. Try again. 🐰",
		flags: MessageFlags.Ephemeral,
	};
	if (interaction.deferred || interaction.replied) {
		return interaction.followUp(payload).catch(() => {});
	}
	return interaction.reply(payload).catch(() => {});
}

module.exports = {
	name: Events.InteractionCreate,
	description: "Buttons for bunny anime shelves and burrow boards",
	async execute(client, interaction) {
		if (!interaction.isButton?.()) return;
		const parsed = buttons.parseCustomId(interaction.customId || "");
		if (!parsed) return;
		const prisma = client.db?.prisma;
		try {
			if (parsed.type === "list") {
				if (interaction.user?.id !== parsed.userId) {
					return interaction.reply({
						content: "That's someone else's shelf. 🐰",
						flags: MessageFlags.Ephemeral,
					});
				}
				if (!prisma?.rpanimeMediaEntry) {
					return interaction.reply({
						content: "The burrow shelf isn't awake right now. 🐰",
						flags: MessageFlags.Ephemeral,
					});
				}
				const entries = await prisma.rpanimeMediaEntry.findMany({ where: { userId: parsed.userId } });
				const view = shelf.renderShelf(entries, { page: parsed.page });
				const row = buttons.hopButtons(
					(page) => buttons.listId(parsed.userId, page),
					view.page,
					view.hasPrev,
					view.hasNext,
				);
				return interaction.update(present(view.text, { buttons: row }));
			}

			if (parsed.type === "rank") {
				if (!interaction.guildId) {
					return interaction.reply({
						content: "Rank boards live in a server burrow. 🐰",
						flags: MessageFlags.Ephemeral,
					});
				}
				if (!prisma?.rpanimeCrushVote) {
					return interaction.reply({
						content: "The burrow board isn't awake right now. 🐰",
						flags: MessageFlags.Ephemeral,
					});
				}
				const month = crush.monthKey(new Date());
				const votes = await prisma.rpanimeCrushVote.findMany({
					where: { guildId: interaction.guildId, kind: parsed.board, monthKey: month },
				});
				const board = crush.rankBoard(votes, {
					guildId: interaction.guildId,
					kind: parsed.board,
					month,
					page: parsed.page,
				});
				const row = buttons.hopButtons(
					(page) => buttons.rankId(parsed.board, page),
					board.page,
					board.hasPrev,
					board.hasNext,
				);
				return interaction.update(present(crush.renderRank(board, { kind: parsed.board, month }), { buttons: row }));
			}

			if (parsed.type === "top") {
				await interaction.deferUpdate();
				const found = await characters.topCharacters(parsed.page);
				if (!found.ok) return interaction.editReply(present(found.text));
				const heading = parsed.board === "husbando" ? "Husbando browser" : "Waifu browser";
				const row = buttons.hopButtons(
					(page) => buttons.topId(parsed.board, page),
					parsed.page,
					parsed.page > 0,
					found.hasNext,
				);
				return interaction.editReply(present(
					characters.renderCharacterList(parsed.board, found.characters, { page: parsed.page, heading }),
					{ imageUrl: found.characters[0]?.imageUrl, buttons: row },
				));
			}
		} catch (err) {
			const log = require("../lib/logger").getLogger("RpanimeButtons");
			log.error("Button failed", err);
			return sorry(interaction);
		}
	},
};
