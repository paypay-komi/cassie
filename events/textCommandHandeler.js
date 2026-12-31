const {
	Events,
	PermissionsBitField,
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");
const { getLogger } = require("../lib/logger");
const { getGuildTheme, renderThemeMessage } = require("../lib/themes");
const didYouMean = require("../lib/didyoumean.js");
const {
	damerauLevenshtein,
	looksLikeMisspelledSubcommand,
} = require("../lib/didyoumean.js");
const fs = require("fs");
const path = require("path");
;
const { MONEY_COMMANDS } = require("../lib/econ/commands");
const ECONOMY_LOCKED = new Set(["balance", "coinflip", "daily", "leaderboard", "pay", "transactions", "work", "critter", "golem", ...MONEY_COMMANDS]);
const BANS_PATH = path.join(__dirname, "..", "data", "botBans.json");
function isBotBanned(userId) {
	try { const d = JSON.parse(fs.readFileSync(BANS_PATH, "utf8")); return Boolean(d?.banned?.[userId]); } catch { return false; }
}
function getBanReason(userId) {
	try { const d = JSON.parse(fs.readFileSync(BANS_PATH, "utf8")); return d?.banned?.[userId]?.reason || "No reason"; } catch { return "No reason"; }
}
/**
 * Show available subcommands when parent is called.
 * If `unmatched` is provided, uses fuzzy matching to suggest close alternatives.
 */
function showSubcommandHelp(
	command,
	message,
	unmatched,
	theme = "default",
) {
	const subs = command.subcommands ?? {};

	// Only list direct subcommands of this command
	const names = [
		...new Set(
			Object.values(subs)
				.filter((cmd) => cmd.parentRef === command)
				.map((cmd) => cmd.name),
		),
	];

	if (!names.length) {
		return message.reply(
			renderThemeMessage(theme, "noSubcommands"),
		);
	}

	// If the user tried something specific, suggest close matches.
	// Score aliases too so `nxt` can suggest `skip`.
	if (unmatched) {
		const seen = new Set();
		const scored = [];
		for (const cmd of Object.values(subs)) {
			if (cmd.parentRef !== command || seen.has(cmd)) continue;
			seen.add(cmd);
			const labels = [cmd.name, ...(cmd.aliases || [])];
			const dist = Math.min(
				...labels.map((label) =>
					damerauLevenshtein(
						unmatched.toLowerCase(),
						String(label).toLowerCase(),
					),
				),
			);
			scored.push({ name: cmd.name, dist });
		}
		scored.sort((a, b) => a.dist - b.dist);
		// Keep only the closest command names so a typo does not list weak matches.
		const best = scored[0]?.dist;
		const close = scored.filter((s) => s.dist === best).slice(0, 3);

		if (close.length > 0) {
			return message.reply(
				renderThemeMessage(theme, "invalidSubcommand", {
					input: unmatched,
					suggestions: close.map((s) => s.name).join(", "),
				}),
			);
		}
	}

	return message.reply(
		renderThemeMessage(theme, "subcommandRequired", {
			subcommands: names.join(", "),
		}),
	);
}

/**
 * Resolve nested subcommands (supports aliases).
 * Stops at the first arg that doesn't match a subcommand name.
 *
 * The resolved command's `execute` receives the remaining args and a `next()`
 * callback. If the command wants to continue subcommand resolution after
 * consuming some args, it can call `next(remainingArgs)`.
 */
function resolveNested(command, args) {
	let current = command;
	const path = [current.name];
	let unmatched = null;

	while (args.length && current.subcommands) {
		const input = args[0].toLowerCase();

		const next =
			current.subcommands[input] ||
			Object.values(current.subcommands).find((sc) =>
				sc.aliases?.includes(input),
			);

		if (!next) {
			unmatched = input;
			break;
		}

		args.shift();
		current = next;
		path.push(current.name);
	}

	// Fall back to defaultSubcommand when:
	// - we have subcommands but no execute function
	// - the first leftover arg is a query, not a misspelled sibling command
	// `c.music never gonna` still plays; `c.music pla` does not search for "pla".
	if (current.subcommands && typeof current.execute !== "function") {
		const defaultName = current.defaultSubcommand;
		if (defaultName) {
			const defaultCmd =
				current.subcommands[defaultName] ||
				Object.values(current.subcommands).find((sc) =>
					sc.aliases?.includes(defaultName),
				);
			if (defaultCmd && defaultCmd !== current) {
				const misspelled =
					unmatched && looksLikeMisspelledSubcommand(unmatched, current);
				if (!misspelled) {
					// `unmatched` was never shifted off `args`, so it is still the
					// first remaining arg — do not re-add it or it gets duplicated.
					unmatched = null;
					current = defaultCmd;
					path.push(current.name);
				}
			}
		}
	}

	return { command: current, path, unmatched };
}

/**
 * @param {Client} client
 * @param {import("discord.js").Message} message
 */
async function checkPermissions(
	command,
	client,
	message,
	theme = "default",
) {
	let node = command;

	// IMPORTANT: don't rely on message.inGuild() here. For text-command messages
	// synthesized from user-installed app slash interactions, `guildId` can be
	// set (Discord tells us which guild the interaction happened in) even when
	// the bot is NOT a member of that guild and can't resolve `message.guild`.
	// inGuild() only checks guildId !== null, so it would report `true` while
	// message.guild is still null — checking message.guild directly avoids that.
	const isGuild = Boolean(message.guild);
	const isGuildOwner =
		isGuild && message.author?.id === message.guild?.ownerId;

	// SAFE: only fetch member in guilds we actually have a resolved guild for
	const clientMember = isGuild ? await message.guild.members.fetchMe() : null;

	while (node) {
		// Guild owner only (unless overrides grant access later)
		if (node.guildOwnerOnly && !isGuildOwner) {
			if (!isGuild) {
				message.reply(
					renderThemeMessage(theme, "guildRequired"),
				);
				return false;
			}
			message.reply(
				renderThemeMessage(theme, "guildOwnerOnly"),
			);
			return false;
		}

		// Bot owner only
		if (
			node.permissions?.includes("botOwner") &&
			client.owners?.length &&
			!client.owners.includes(message.author.id)
		) {
			message.reply(
				renderThemeMessage(theme, "botOwnerOnly"),
			);
			return false;
		}

		// Required bot permissions
		if (node.requiredBotPermissions?.length) {
			if (!isGuild) return true; // DMs / uncached guilds bypass permissions safely

			const missing = [];

			for (const perm of node.requiredBotPermissions) {
				if (!message.channel.permissionsFor(clientMember).has(perm)) {
					const name =
						new PermissionsBitField(perm)
							.toArray()[0]
							?.replace(/([a-z])([A-Z])/g, "$1 $2") ?? perm;

					missing.push(name);
				}
			}

			if (missing.length) {
				message.reply(
					renderThemeMessage(theme, "permissionDenied", {
						subject: "I",
						action: "run",
						missing: missing.join(", "),
					}),
				);
				return false;
			}
		}

		// Required user permissions
		if (node.requiredUserPermissions?.length) {
			if (!isGuild) return true; // DMs / uncached guilds bypass permissions safely

			const missing = [];

			for (const perm of node.requiredUserPermissions) {
				if (!message.member.permissionsIn(message.channel).has(perm)) {
					const name =
						new PermissionsBitField(perm)
							.toArray()[0]
							?.replace(/([a-z])([A-Z])/g, "$1 $2") ?? perm;

					missing.push(name);
				}
			}

			if (missing.length) {
				// Moderator roles from levelmod can use existing mod commands.
				// Missing table or no roles keeps the original denial.
				const { moderatorBypass } = require("../lib/levelmod/staffGate");
				const staffOk = await moderatorBypass(client, message, node).catch(() => false);
				if (!staffOk) {
					message.reply(
						renderThemeMessage(theme, "permissionDenied", {
							subject: "You",
							action: "use",
							missing: missing.join(", "),
						}),
					);
					return false;
				}
			}
		}

		node = node.parentRef;
	}

	// Economy channel lock set with economy config economyChannel.
	if (isGuild && ECONOMY_LOCKED.has(command.name) && !command.parentRef && client.db?.prisma?.guildEconomy) {
		const row = await client.db.prisma.guildEconomy
			.findUnique({ where: { guildId: message.guild.id }, select: { economyChannel: true } })
			.catch(() => null);
		const lockId = row?.economyChannel?.replace(/[<#>]/g, "");
		if (lockId && lockId !== message.channelId && message.guild.channels.cache.has(lockId)) {
			message.reply(`Economy commands can only be used in <#${lockId}>.`);
			return false;
		}
	}

	return true;
}
/**
 *
 * @param {any} command
 * @param {*} client
 * @param {Message} message
 * @returns
 */
async function handleUseLocation(
	command,
	client,
	message,
	args,
	theme = "default",
) {
	const orginalNode = command;
	let node = command;

	// Same reasoning as in checkPermissions: use message.guild rather than
	// message.inGuild(), since inGuild() can be true (guildId set) while
	// message.guild is null for user-installed app commands run in guilds
	// the bot isn't a member of.
	const isGuild = Boolean(message.guild);

	while (node) {
		if (Object.hasOwn(node, "dmUse") && !node.dmUse && !isGuild) {
			message.reply(renderThemeMessage(theme, "guildOnly"));
			return false;
		}
		if (Object.hasOwn(node, "guildUse") && !node.guildUse && isGuild) {
			try {
				await message.reply({
					content: renderThemeMessage(theme, "dmOnly", {
						command: orginalNode.name,
					}),
				});
				const dmMessage = await message.author.send({
					content: message.content,
					embeds: message.embeds,
					files: Array.from(message.attachments.values()),
				});
				orginalNode.execute(dmMessage, args);
			} catch {
				message.reply(renderThemeMessage(theme, "dmFailed"));
			}
			return false;
		}
		node = node.parentRef;
	}

	return true;
}

module.exports = {
	checkPermissions,
	handleUseLocation,
	showSubcommandHelp,
	resolveNested,
	name: Events.MessageCreate,
	async execute(client, message) {
		if (message.author.bot) return;

		const content = message.content;
		const lowerContent = content.toLowerCase();

		// ── Determine prefix priority: custom user > guild > default "c." ──
		let matchedPrefix = null;

		// 1. Check default "c."
		if (lowerContent.startsWith("c.")) matchedPrefix = "c.";

		// 2. Check guild prefix (for guild messages)
		if (message.inGuild()) {
			try {
				const guildSettings = await client.db.guild.get(
					message.guildId,
				);
				const guildPrefix = guildSettings?.prefix;
				if (guildPrefix && content.startsWith(guildPrefix)) {
					matchedPrefix = guildPrefix;
				}
			} catch {
				/* DB error, ignore */
			}
		}

		// 3. Check user custom prefix (highest priority)
		let customPrefix = null;
		try {
			const data = await client.db.userPrefix.get(message.author.id);
			if (data?.prefix) customPrefix = data.prefix;
		} catch {
			/* DB error, ignore */
		}
		if (customPrefix && content.startsWith(customPrefix)) {
			matchedPrefix = customPrefix;
		}

		// Dashboard runs always use the prefix the runner wrote.
		if (message.webRun?.prefix) matchedPrefix = message.webRun.prefix;

		// Bot mention or the bot's name can stand in for the prefix.
		if (!matchedPrefix) {
			try {
				const { matchUtilityMention } = require("../lib/utility/mentionPrefix");
				const mention = await matchUtilityMention(message, client);
				if (mention) matchedPrefix = mention;
			} catch {
				/* leave the normal prefixes in charge */
			}
		}

		if (!matchedPrefix) return;

		const args = content.slice(matchedPrefix.length).trim().split(/ +/);
		const input = args.shift().toLowerCase();
		const theme = message.guild?.id
			? await getGuildTheme(
					client.db.prisma,
					message.guild.id,
				).catch(() => "default")
			: "default";

		const { textCommands, textAliases } = client;

		// ---------------------------
		// Resolve top-level command
		// ---------------------------
		const commandName = textCommands.has(input)
			? input
			: textAliases.get(input);

		if (!commandName) {
			// Match the command word itself so leftover query text cannot pull
			// the suggestion toward an unrelated long command path.
			const suggestion = didYouMean(input, message.client.textCommands);
			return message.reply(
				renderThemeMessage(theme, "error", { suggestion, input }),
			);
		}

		const command = textCommands.get(commandName);

		// ---------------------------
		// Resolve nested subcommands
		// ---------------------------
		const { command: finalCommand, path } = resolveNested(command, args);

		// ---------------------------
		// Bot-wide ban check (json) — block all except help
		// ---------------------------
		if (isBotBanned(message.author.id)) {
			const allowedWhileBanned = ["help"];
			const name = finalCommand.name;
			const parentName = finalCommand.parentRef?.name;
			const isAllowed = allowedWhileBanned.includes(name) || (parentName && allowedWhileBanned.includes(parentName));
			if (!isAllowed) {
				const reason = getBanReason(message.author.id);
				const c = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(renderThemeMessage(theme, "banned", { reason: reason.slice(0, 1000) })));
				c.setAccentColor(0xed4245);
				try { await message.reply({ components: [c], flags: MessageFlags.IsComponentsV2 }); } catch {}
				return;
			}
		}

		// ---------------------------
		// Use location (dm vs guild) — cheapest check first
		// ---------------------------
		if (
			!(await handleUseLocation(
				finalCommand,
				client,
				message,
				args,
				theme,
			))
		)
			return;

		// ---------------------------
		// Permissions
		// ---------------------------
		if (
			!(await checkPermissions(
				finalCommand,
				client,
				message,
				theme,
			))
		)
			return;

		// ---------------------------
		// Restrictions (disabled/deny overrides)
		// ---------------------------
		const cmdIdForLog = finalCommand.commandId;

		// Use message.guild (resolved) rather than message.inGuild() (guildId
		// presence only) — user-installed app commands can carry a guildId for
		// a guild the bot has no cached/resolvable access to, which would make
		// message.guild.ownerId below throw the same "reading 'members'"-style
		// null access bug we fixed in checkPermissions.
		if (message.guild && cmdIdForLog) {
			const isGuildOwner = message.author.id === message.guild.ownerId;

			if (isGuildOwner) {
				const log = getLogger("TextCmd");
				log.debug(
					`Skipping restrictions for guild owner ${message.author.id}`,
				);
			}

			if (!isGuildOwner) {
				try {
					const roleIds = [...message.member.roles.cache.keys()];
					const scopeLabels = {
						server: "in this server",
						channel: "in this channel",
						role: "for your role",
						user: "for you",
					};

					// Walk parent chain — check each ancestor for the source
					let restrictNode = finalCommand;
					let reason = null;
					while (restrictNode) {
						if (restrictNode.commandId) {
							const src =
								await client.db.settings.getDisableSource(
									message.guildId,
									message.channelId,
									message.author.id,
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
						let allowed = "";

						// If restricted, check if the command is allowed in other channels
						try {
							const allowedChIds =
								await client.db.settings.getChannelAllowLocations(
									message.guildId,
									finalCommand.commandId,
								);
							if (allowedChIds.length > 0) {
								const mentions = allowedChIds
									.map((id) =>
										message.guild.channels.cache.get(id),
									)
									.filter(Boolean)
									.map((ch) => ch.toString());
								if (mentions.length > 0) {
									allowed = ` ✅ Allowed in: ${mentions.join(", ")}`;
								}
							}
						} catch {
							/* non-fatal */
						}

						return message.reply(renderThemeMessage(theme, "commandDisabled", { scope: scopeLabels[reason], allowed }));
					}
				} catch (err) {
					const log = getLogger("TextCmd");
					log.error("Error checking restrictions:", err);
				}
			}

			if (cmdIdForLog) {
				console.log(
					"[RESTRICT_EXIT] commandId=%s guildId=%s authorId=%s ownerId=%s allowed=true",
					cmdIdForLog,
					message.guildId,
					message.author.id,
					message.guild?.ownerId,
				);
			}
		}

		// ---------------------------
		// Execute — with next() for intermediate commands
		// ---------------------------
		async function runCommandChain(cmd, remArgs, pathSoFar) {
			if (typeof cmd.execute !== "function") {
				return showSubcommandHelp(
					cmd,
					message,
					remArgs[0] || null,
					theme,
				);
			}

			// next() lets intermediate commands continue subcommand resolution
			// after consuming target args
			const next = async (remainingArgs) => {
				const { command: sub, path: subPath } = resolveNested(
					cmd,
					remainingArgs,
				);

				if (sub === cmd || typeof sub.execute !== "function") {
					return showSubcommandHelp(
						sub,
						message,
						remainingArgs[0] || null,
						theme,
					);
				}

				// Append new segments to the existing path
				const fullPath = [...pathSoFar, ...subPath.slice(1)];
				return runCommandChain(sub, remainingArgs, fullPath);
			};

			try {
				// The dashboard command runner reads this to tell a run from a refusal.
				if (message.webRun) message.webRun.executed = pathSoFar.join(" ");
				await cmd.execute(message, remArgs, next);

				// Stats
				const statName = pathSoFar.join(".");
				if (message.inGuild()) {
					await client.db.stats.incrementUserCommand(
						message.guildId,
						message.author.id,
						statName,
					);
				}
				await client.db.stats.incrementUserGlobalCommand(
					message.author.id,
					statName,
				);
				await client.db.stats.incrementGlobalCommand(statName);
			} catch (err) {
				if (message.webRun) message.webRun.error = err;
				const log = getLogger("TextCmd");
				log.error(`Error executing ${pathSoFar.join(".")}:`, err);
				try {
					await message.reply(
						renderThemeMessage(theme, "commandError"),
					);
				} catch {
					log.warn(
						`Failed to reply error message — original message was probably deleted`,
					);
				}
			}
		}

		await runCommandChain(finalCommand, args, path);
	},
};
