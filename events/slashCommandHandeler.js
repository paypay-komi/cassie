const { getLogger } = require("../lib/logger");
const {
	buildFakeMessage,
	extractArgs,
	buildContent,
} = require("../lib/slashAdapter");
const fs = require("fs");
const path = require("path");
const { ContainerBuilder, TextDisplayBuilder, MessageFlags } = require("discord.js");
const BANS_PATH = path.join(__dirname, "..", "data", "botBans.json");
function isBotBanned(userId) {
	try { const d = JSON.parse(fs.readFileSync(BANS_PATH, "utf8")); return Boolean(d?.banned?.[userId]); } catch { return false; }
}
function getBanReason(userId) {
	try { const d = JSON.parse(fs.readFileSync(BANS_PATH, "utf8")); return d?.banned?.[userId]?.reason || "No reason"; } catch { return "No reason"; }
}
const { getAllCommandNames } = require("../lib/commandResolver");

// ── Reuse text command permission/location helpers ──
const {
	checkPermissions: checkTextPermissions,
	handleUseLocation: checkTextLocation,
} = require("./textCommandHandeler");

async function checkPermissions(cmd, interaction, client) {
	// IMPORTANT: use interaction.guild, not interaction.inGuild(). inGuild()
	// only reflects whether guildId is set — for user-installed app commands
	// run in a guild the bot isn't a member of, guildId can be present while
	// interaction.guild is still null, which would make interaction.guild.ownerId
	// below throw.
	const isGuild = Boolean(interaction.guild);
	const isGuildOwner =
		isGuild && interaction.user.id === interaction.guild.ownerId;

	// Walk parent chain so parent permissions apply to subcommands
	let node = cmd;
	while (node) {
		// Guild owner only
		if (node.guildOwnerOnly && !isGuildOwner) {
			if (!isGuild) {
				await interaction.reply(
					"This command can only be used in a server.",
				);
				return false;
			}
			await interaction.reply(
				"Only the server owner can use this command.",
			);
			return false;
		}

		// Bot owner only
		if (
			node.permissions?.includes("botOwner") &&
			client.owners?.length &&
			!client.owners.includes(interaction.user.id)
		) {
			await interaction.reply(
				"This command can only be used by bot owners.",
			);
			return false;
		}

		node = node.parentRef;
	}

	return true;
}

async function checkRestrictions(cmd, interaction, fallback = null) {
	// Same fix: check interaction.guild (resolved) instead of
	// interaction.inGuild() (guildId presence only) before dereferencing
	// interaction.guild.ownerId.
	if (!interaction.guild || !cmd.commandId) return true;

	const isGuildOwner = interaction.user.id === interaction.guild.ownerId;
	if (isGuildOwner) return true;

	try {
		const member = interaction.member;
		const roleIds = member ? [...member.roles.cache.keys()] : [];
		const reasonLabels = {
			server: "That command is disabled in this server.",
			channel: "That command is disabled in this channel.",
			role: "That command is disabled for your role.",
			user: "That command is disabled for you.",
		};

		// Walk parent chain — check each ancestor for the source
		let restrictNode = cmd;
		let reason = null;
		while (restrictNode) {
			if (restrictNode.commandId) {
				const src =
					await interaction.client.db.settings.getDisableSource(
						interaction.guildId,
						interaction.channelId,
						interaction.user.id,
						roleIds,
						restrictNode.commandId,
					);
				if (src) {
					reason = src;
					break;
				}
			}
			restrictNode = restrictNode.parentRef;
		}

		if (reason) {
			let msg = reasonLabels[reason];

			// If restricted, check if the command is allowed in other channels
			try {
				const allowedChIds =
					await interaction.client.db.settings.getChannelAllowLocations(
						interaction.guildId,
						cmd.commandId,
					);
				if (allowedChIds.length > 0) {
					const guild = interaction.guild;
					const mentions = allowedChIds
						.map((id) => guild.channels.cache.get(id))
						.filter(Boolean)
						.map((ch) => ch.toString());
					if (mentions.length > 0) {
						msg += ` ✅ Allowed in: ${mentions.join(", ")}`;
					}
				}
			} catch {
				/* non-fatal */
			}

			if (fallback) {
				await fallback.reply(msg);
			} else if (interaction.deferred) {
				await interaction.editReply(msg);
			} else {
				await interaction.reply(msg);
			}
			return false;
		}
	} catch (err) {
		const log = getLogger("SlashCmd");
		log.error("Error checking restrictions:", err);
	}

	return true;
}

/**
 * Open the Activity as the first response for commands that ask for it.
 * Checks run silently first, so a refused command still gets a normal reply.
 */
async function launchActivityFirst(interaction, textCmd, client) {
	if (typeof textCmd.launchActivity !== "function") return false;
	const log = getLogger("SlashAdapter");
	try {
		if (!textCmd.launchActivity(interaction)) return false;
		const probe = await buildFakeMessage(interaction, { silent: true });
		probe.content = buildContent(interaction.commandName, extractArgs(interaction, textCmd));
		const allowed = async () => {
			if (!(await checkTextLocation(textCmd, client, probe))) return false;
			if (!(await checkTextPermissions(textCmd, client, probe))) return false;
			const roleIds = interaction.member ? [...interaction.member.roles.cache.keys()] : [];
			if (interaction.user.id === interaction.guild.ownerId) return true;
			for (let node = textCmd; node; node = node.parentRef) {
				if (!node.commandId) continue;
				const src = await client.db.settings.getDisableSource(interaction.guildId, interaction.channelId, interaction.user.id, roleIds, node.commandId);
				if (src) return false;
			}
			return true;
		};
		// Leave time to answer Discord within its 3 second window.
		let timer;
		const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(false), 1_200); });
		const ok = await Promise.race([allowed(), timeout]).finally(() => clearTimeout(timer));
		if (!ok) return false;
		return await require("../lib/music/activity").launch(interaction);
	} catch (err) {
		log.warn("Skipped launching the Activity:", err?.message || err);
		return false;
	}
}

/**
 * Route a slash command to a text command via the fake message adapter.
 */
async function handleTextDerivedSlash(interaction, textCmd, client) {
	const log = getLogger("SlashAdapter");

	// Build the slash invocation path (for lookup consistency)
	const pathParts = [interaction.commandName];
	const group = interaction.options.getSubcommandGroup(false);
	const sub = interaction.options.getSubcommand(false);
	if (group) pathParts.push(group);
	if (sub) pathParts.push(sub);
	const cmdPath = pathParts.join(" ");
	const statPath = pathParts.join(".");

	const launched = await launchActivityFirst(interaction, textCmd, client);

	// ── Defer reply first so we have a reply message to work with ──
	if (!launched) {
		try {
			await interaction.deferReply();
			// buildFakeMessage will call interaction.fetchReply() to get the message
		} catch (err) {
			log.error(`Failed to defer reply for /${cmdPath}:`, err);
			return;
		}
	}

	// ── Build fake message ──
	let fakeMessage;
	try {
		fakeMessage = await buildFakeMessage(interaction, { afterLaunch: launched });
	} catch (err) {
		log.error(`Failed to build fake message for /${cmdPath}:`, err);
		await interaction
			.editReply("An error occurred setting up the command.")
			.catch(() => {});
		return;
	}

	// ── Extract args ──
	const args = extractArgs(interaction, textCmd);

	// ── Reconstruct message content ──
	fakeMessage.content = buildContent(
		interaction.commandName,
		args,
		group ? [group] : [],
	);

	// ── Run text-command permission/location checks ──
	try {
		if (!(await checkTextLocation(textCmd, client, fakeMessage))) return;
		if (!(await checkTextPermissions(textCmd, client, fakeMessage))) return;
	} catch (err) {
		log.error(`Permission check error for /${cmdPath}:`, err);
		await fakeMessage
			.reply("An error occurred checking permissions.")
			.catch(() => {});
		return;
	}

	// ── Run text-command restriction checks ──
	try {
		if (!(await checkRestrictions(textCmd, interaction, launched ? fakeMessage : null))) return;
	} catch (err) {
		log.error(`Restriction check error for /${cmdPath}:`, err);
		return;
	}

	// ── Execute the text command ──
	try {
		await textCmd.execute(fakeMessage, args);

		// ── Track stats (mirrors textCommandHandeler behavior) ──
		if (interaction.guild) {
			await client.db.stats.incrementUserCommand(
				interaction.guildId,
				interaction.user.id,
				statPath,
			);
		}
		await client.db.stats.incrementUserGlobalCommand(
			interaction.user.id,
			statPath,
		);
		await client.db.stats.incrementGlobalCommand(statPath);
	} catch (err) {
		log.error(`Error executing /${cmdPath}:`, err);
		await fakeMessage
			.reply("There was an error executing that command.")
			.catch(() => {});
	}
}

/**
 * Build the canonical slash command path from an interaction.
 * e.g. "manage disable channel"
 */
function buildCmdPath(interaction) {
	const parts = [interaction.commandName];
	const group = interaction.options.getSubcommandGroup(false);
	const sub = interaction.options.getSubcommand(false);
	if (group) parts.push(group);
	if (sub) parts.push(sub);
	return parts.join(" ");
}

// ─────────────────────────────────────────────────
// MAIN HANDLER
// ─────────────────────────────────────────────────

module.exports = {
	name: "interactionCreate",
	async execute(client, interaction) {
		// ── Autocomplete ──
		if (interaction.isAutocomplete()) {
			const log = getLogger("SlashAutocomplete");
			const cmdPath = buildCmdPath(interaction);
			const textCmd = client.slashToTextMap?.get(cmdPath);
			if (!textCmd) return interaction.respond([]).catch(() => {});

			const focused = interaction.options.getFocused(true);
			const autocompleteFn =
				textCmd.args &&
				typeof textCmd.args.getAutocompleteFn === "function" &&
				textCmd.args.getAutocompleteFn(focused.name);

			if (typeof autocompleteFn !== "function")
				return interaction.respond([]).catch(() => {});

			try {
				const choices = await autocompleteFn(focused.value, client);
				await interaction.respond(choices.slice(0, 25)).catch(() => {});
			} catch (err) {
				log.error(`Autocomplete error for /${cmdPath}:`, err);
				await interaction.respond([]).catch(() => {});
			}
			return;
		}

		if (!interaction.isChatInputCommand()) return;

		// Bot-wide ban check (json) - block all except help
		if (isBotBanned(interaction.user.id)) {
			const allowedWhileBanned = ["help"];
			const cmdPathTmp = (() => {
				const p = [interaction.commandName];
				const g = interaction.options.getSubcommandGroup(false);
				const s = interaction.options.getSubcommand(false);
				if (g) p.push(g);
				if (s) p.push(s);
				return p.join(" ");
			})();
			const isAllowedCmd = allowedWhileBanned.some((n) => cmdPathTmp === n || cmdPathTmp.startsWith(n + " "));
			if (!isAllowedCmd) {
				const reason = getBanReason(interaction.user.id);
				const c = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`## 🚫 You're banned from the bot\n**Reason:** ${reason.slice(0, 1000)}`));
				c.setAccentColor(0xed4245);
				try {
					if (interaction.deferred || interaction.replied) await interaction.editReply({ components: [c], flags: MessageFlags.IsComponentsV2 });
					else await interaction.reply({ components: [c], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
				} catch {}
				return;
			}
		}

		const commandName = interaction.commandName;

		// ── 1. Check manual slash commands (from commands/slash/) ──
		const manualCmd = client.slashCommands?.get(commandName);
		if (manualCmd) {
			if (!(await checkPermissions(manualCmd, interaction, client)))
				return;
			if (!(await checkRestrictions(manualCmd, interaction))) return;

			try {
				await manualCmd.execute(interaction);
			} catch (e) {
				const log = getLogger("SlashCmd");
				log.error(`Error executing /${commandName}:`, e);
				if (!interaction.replied && !interaction.deferred) {
					await interaction
						.reply("Error executing command.")
						.catch(() => {});
				}
			}
			return;
		}

		// ── 2. Check text-command-derived slash commands ──
		if (!client.slashToTextMap) return;

		// Build the full command path for lookup
		const cmdPath = buildCmdPath(interaction);
		const textCmd = client.slashToTextMap.get(cmdPath);
		if (!textCmd) {
			// Not found in either map — silently ignore
			return;
		}

		// ── Block text-only commands (e.g. anagram which requires MessageContent) ──
		if (textCmd.slashEnabled === false) {
			await interaction.reply({
				content: "This command is text-only due to limitations.",
				ephemeral: true,
			});
			return;
		}

		await handleTextDerivedSlash(interaction, textCmd, client);
	},
};
