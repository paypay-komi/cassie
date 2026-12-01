// AI-assisted: runtime bot-owner list management persisted to config.json.
const fs = require("fs");
const { PermissionsBitField } = require("discord.js");
const { getLogger } = require("../../../lib/logger");

const CONFIG_PATH = require.resolve("../../../config.json");

function readOwners() {
	const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
	return Array.isArray(config.owners)
		? config.owners.filter((id) => typeof id === "string")
		: [];
}

function parseUserId(input) {
	if (!input) return null;
	const mention = input.match(/^<@!?(\d{16,20})>$/);
	if (mention) return mention[1];
	return /^\d{16,20}$/.test(input) ? input : null;
}

async function saveOwners(client, owners) {
	const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
	config.owners = owners;
	fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 4)}\n`, "utf8");

	client.owners = owners;
	try {
		delete require.cache[require.resolve(CONFIG_PATH)];
	} catch {
		// Cache entry may not exist on this shard.
	}

	if (client.shard?.broadcastEval) {
		try {
			await client.shard.broadcastEval(
				(c, { nextOwners, configPath }) => {
					c.owners = nextOwners;
					try {
						delete require.cache[require.resolve(configPath)];
					} catch {
						// Cache entry may not exist on this shard.
					}
				},
				{ context: { nextOwners: owners, configPath: CONFIG_PATH } },
			);
		} catch (err) {
			getLogger("BotOwners").warn(
				`Failed to broadcast owner update to all shards: ${err.message}`,
			);
		}
	}
}

module.exports = {
	commandId: "0cd92d14-292f-4040-8d08-f3e2bd202f76",
	name: "botowner",
	aliases: ["botowners", "owners"],
	description: "List, add, or remove bot owners.",
	slash: false,
	permissions: ["botOwner"],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],

	async execute(message, args) {
		const log = getLogger("BotOwners");
		const client = message.client;
		const prefix = client.prefix || "c.";
		const owners = readOwners();
		const action = (args[0] || "list").toLowerCase();

		if (action === "list") {
			if (!owners.length) {
				return message.reply("No bot owners are configured.");
			}

			const lines = [];
			for (const id of owners) {
				const user = await client.users.fetch(id).catch(() => null);
				lines.push(
					user
						? `• ${user.tag} (${user.id})`
						: `• Unknown user (${id})`,
				);
			}

			return message.reply({
				content: `**Bot owners (${owners.length})**\n${lines.join("\n")}`,
				allowedMentions: { parse: [] },
			});
		}

		if (action !== "add" && action !== "remove") {
			return message.reply(
				`Usage:\n\`${prefix}botowner list\`\n\`${prefix}botowner add <user>\`\n\`${prefix}botowner remove <user>\``,
			);
		}

		const targetId = parseUserId(args[1]);
		if (!targetId) {
			return message.reply(
				`Provide a user mention or ID: \`${prefix}botowner ${action} <user>\``,
			);
		}

		const user = await client.users.fetch(targetId).catch(() => null);
		if (!user) {
			return message.reply("I could not find that user.");
		}

		if (action === "add") {
			if (user.bot) {
				return message.reply("Bots cannot be bot owners.");
			}
			if (owners.includes(targetId)) {
				return message.reply(`${user.tag} is already a bot owner.`);
			}

			const nextOwners = [...owners, targetId];
			await saveOwners(client, nextOwners);
			log.info(
				`${message.author.tag} (${message.author.id}) added ${user.tag} (${targetId}) as a bot owner`,
			);

			return message.reply({
				content: `Added **${user.tag}** as a bot owner.`,
				allowedMentions: { parse: [] },
			});
		}

		if (!owners.includes(targetId)) {
			return message.reply(`${user.tag} is not a bot owner.`);
		}
		if (owners.length <= 1) {
			return message.reply("The last bot owner cannot be removed.");
		}

		const nextOwners = owners.filter((id) => id !== targetId);
		await saveOwners(client, nextOwners);
		log.info(
			`${message.author.tag} (${message.author.id}) removed ${user.tag} (${targetId}) as a bot owner`,
		);

		return message.reply({
			content: `Removed **${user.tag}** as a bot owner.`,
			allowedMentions: { parse: [] },
		});
	},
};
