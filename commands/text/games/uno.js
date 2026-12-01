const { userMention, channelMention, roleMention } = require("discord.js");
const {
	COLORS: EMBED_COLORS,
	code,
	embed,
} = require("../../../lib/games/gameKit");
const {
	COLOR_EMOJI,
	COLOR_NAMES,
	cardLabel,
	createGame,
	drawForTurn,
	passTurn,
	playCard,
	renderHand,
	topCard,
} = require("../../../lib/games/uno");

const COLOR_INPUT = {
	r: "R",
	red: "R",
	y: "Y",
	yellow: "Y",
	g: "G",
	green: "G",
	b: "B",
	blue: "B",
};

module.exports = {
	commandId: "ca3b49ca-fa4d-4eba-9d7e-a5e57ff2c63e",
	name: "uno",
	description: "Play UNO with mentioned users.",
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		const users = new Map([[message.author.id, message.author]]);
		for (const user of message.mentions.users.values()) {
			if (!user.bot && user.id !== message.author.id) users.set(user.id, user);
		}

		if (users.size < 2) {
			return message.reply("Mention at least one opponent to play UNO. Maximum six players.");
		}
		if (users.size > 6) {
			return message.reply("UNO supports at most six players.");
		}

		const game = createGame([...users.keys()]);
		let status = "Play with `play 1`, `draw`, or `pass`. Wild cards need a color, e.g. `play 2 red`.";
		let timedOut = false;

		function name(id) {
			return users.get(id)?.toString() || `${userMention(id)}`;
		}

		function makeEmbed(override = "") {
			const player = game.players[game.currentIndex];
			const top = topCard(game);
			const hand = renderHand(player.hand);
			const counts = game.players.map((entry) => `${name(entry.id)}: ${entry.hand.length}`).join("\n");

			const description = [
				override || `${name(player.id)}, it is your turn.`,
				"",
				code(hand || "No cards.", "text"),
				status && !override ? status : "",
			].filter(Boolean).join("\n");

			return embed(
				"UNO",
				description,
				game.winner ? EMBED_COLORS.success : EMBED_COLORS.primary,
			).addFields(
				{ name: "Top Card", value: cardLabel(top), inline: true },
				{ name: "Current Color", value: `${COLOR_EMOJI[game.currentColor]} ${COLOR_NAMES[game.currentColor]}`, inline: true },
				{ name: "Direction", value: game.direction === 1 ? "Clockwise" : "Counter-clockwise", inline: true },
				{ name: "Cards", value: counts },
				{ name: "Commands", value: "`play <number> [color]`\n`draw`\n`pass`\n`end`" },
			);
		}

		const gameMessage = await message.reply({ embeds: [makeEmbed()] });

		while (!game.winner) {
			const current = game.players[game.currentIndex];
			await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			status = "";

			const collected = await message.channel
				.awaitMessages({
					filter: (msg) => msg.author.id === current.id && !msg.author.bot,
					max: 1,
					time: 120000,
					errors: ["time"],
				})
				.catch(() => null);

			if (!collected || !collected.size) {
				timedOut = true;
				break;
			}

			const input = collected.first().content.trim();
			const lower = input.toLowerCase();
			if (["end", "stop", "quit", "cancel"].includes(lower)) {
				await gameMessage
					.edit({ embeds: [makeEmbed(`${name(current.id)} ended the game.`)] })
					.catch(() => {});
				return;
			}
			if (lower === "help") {
				status = "Commands: `play <number> [color]`, `draw`, `pass`, `end`.";
				continue;
			}
			if (lower === "draw") {
				const result = drawForTurn(game, game.currentIndex);
				status = result.ok
					? result.card
						? `You drew ${cardLabel(result.card)}. Play it or type \`pass\`.`
						: "The draw pile is empty."
					: result.message;
				continue;
			}
			if (lower === "pass") {
				const result = passTurn(game, game.currentIndex);
				status = result.ok ? `${name(current.id)} passed.` : result.message;
				continue;
			}

			const match = lower.match(/^play\s+(\d+)(?:\s+([a-z]+))?$/);
			if (!match) {
				status = "Usage: `play 1`, `play 2 red`, `draw`, or `pass`.";
				continue;
			}

			const card = current.hand[Number.parseInt(match[1], 10) - 1];
			if (!card) {
				status = "That card number is not in your hand.";
				continue;
			}

			const color = match[2] ? COLOR_INPUT[match[2]] : null;
			const result = playCard(game, game.currentIndex, card.id, color);
			if (!result.ok) {
				status = result.message;
				continue;
			}

			const parts = [`${name(current.id)} played ${cardLabel(result.card)}.`];
			if (result.drawnBy) {
				parts.push(`${name(result.drawnBy)} drew ${result.drawnCount} card(s).`);
			}
			if (result.winner) {
				parts.push(`${name(result.winner)} wins!`);
				status = parts.join(" ");
				break;
			}
			parts.push(`${name(game.players[game.currentIndex].id)}'s turn.`);
			status = parts.join(" ");
		}

		if (timedOut) {
			await gameMessage
				.edit({ embeds: [makeEmbed(`Timed out waiting for ${name(game.players[game.currentIndex].id)}.`)] })
				.catch(() => {});
			return;
		}

		await gameMessage.edit({ embeds: [makeEmbed(status)] }).catch(() => {});
	},
};
