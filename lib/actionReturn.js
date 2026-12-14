// Return button on action GIFs.
//
// A GIF aimed at another person includes one "↩ Return" button. Its custom id
// is action:<action>:<initiatorId>:<targetId>, which is enough to send that
// same action back without a database row. Only the original target can press
// it. The press goes through the normal action GIF path for a new GIF, but the
// reply does not get a Return button — one round only, no back-and-forth chain.
// Each message's button is single-use: it is disabled after a successful press,
// and a short-lived claim rejects a second click before that edit lands.
//
// No button is added when there is nobody who can press a reversal: self-only
// actions, no user mention, the sender targeting themself, or a bot target.

const {
	ButtonBuilder,
	ButtonStyle,
	Collection,
	MessageFlags,
	userMention,
} = require("discord.js");

const RETURN_PREFIX = "action:";
const RETURN_LABEL = "\u21A9 Return";
const SNOWFLAKE = /^\d{17,20}$/;
const ACTION_NAME = /^[a-z0-9]+$/;
const CLAIM_TTL_MS = 15 * 60 * 1000;

const claims = new Map();

function returnCustomId(action, initiatorId, targetId) {
	return `${RETURN_PREFIX}${action}:${initiatorId}:${targetId}`;
}

function parseReturnCustomId(customId) {
	if (typeof customId !== "string" || !customId.startsWith(RETURN_PREFIX)) {
		return null;
	}
	const parts = customId.split(":");
	if (parts.length !== 4) return null;
	const [, action, initiatorId, targetId] = parts;
	if (!ACTION_NAME.test(action)) return null;
	if (!SNOWFLAKE.test(initiatorId) || !SNOWFLAKE.test(targetId)) return null;
	if (initiatorId === targetId) return null;
	return { action, initiatorId, targetId };
}

function mentionedUserId(text) {
	const match = String(text || "").match(/<@!?(\d{17,20})>/);
	return match ? match[1] : null;
}

function lookupUser(message, userId) {
	return (
		message?.mentions?.users?.get?.(userId) ||
		message?.client?.users?.cache?.get?.(userId) ||
		null
	);
}

function actionReturnParties(message, args, command) {
	if (!command || command.selfOnly) return null;
	const action = command.actionName || command.name;
	const initiatorId = message?.author?.id;
	if (!ACTION_NAME.test(action || "")) return null;
	if (!SNOWFLAKE.test(initiatorId || "")) return null;

	const targetId = mentionedUserId((args || []).join(" "));
	if (!targetId || targetId === initiatorId) return null;

	const target = lookupUser(message, targetId);
	if (target?.bot) return null;

	return { action, initiatorId, targetId };
}

function buildReturnButton(parties) {
	return new ButtonBuilder()
		.setCustomId(
			returnCustomId(parties.action, parties.initiatorId, parties.targetId),
		)
		.setLabel(RETURN_LABEL)
		.setStyle(ButtonStyle.Primary);
}

function componentId(component) {
	return (
		component?.customId ||
		component?.custom_id ||
		component?.data?.custom_id ||
		null
	);
}

function isDisabled(component) {
	return Boolean(component?.disabled || component?.data?.disabled);
}

function childComponents(component) {
	if (Array.isArray(component?.components)) return component.components;
	if (Array.isArray(component?.data?.components)) return component.data.components;
	return [];
}

function findReturnButton(components) {
	const stack = [...(components || [])];
	while (stack.length) {
		const component = stack.pop();
		const id = componentId(component);
		if (typeof id === "string" && id.startsWith(RETURN_PREFIX)) return component;
		stack.push(...childComponents(component));
	}
	return null;
}

function markReturnDisabled(component) {
	if (!component || typeof component !== "object") return;
	if (
		typeof component.custom_id === "string" &&
		component.custom_id.startsWith(RETURN_PREFIX)
	) {
		component.disabled = true;
	}
	if (Array.isArray(component.components)) {
		for (const child of component.components) markReturnDisabled(child);
	}
}

function disableReturnButtons(components) {
	return (components || []).map((component) => {
		const json =
			typeof component?.toJSON === "function"
				? component.toJSON()
				: structuredClone(component);
		markReturnDisabled(json);
		return json;
	});
}

function claimReturn(messageId, now = Date.now()) {
	if (!messageId) return false;
	for (const [id, expires] of claims) {
		if (expires <= now) claims.delete(id);
	}
	if (claims.has(messageId)) return false;
	claims.set(messageId, now + CLAIM_TTL_MS);
	return true;
}

function releaseReturnClaim(messageId) {
	claims.delete(messageId);
}

function clearActionReturnClaims() {
	claims.clear();
}

async function resolveUser(client, userId) {
	const cached = client?.users?.cache?.get?.(userId);
	if (cached) return cached;
	if (typeof client?.users?.fetch !== "function") return null;
	try {
		return await client.users.fetch(userId);
	} catch {
		return null;
	}
}

async function acknowledge(interaction, content) {
	const payload = { content, flags: MessageFlags.Ephemeral };
	try {
		if (interaction.deferred || interaction.replied) {
			return await interaction.followUp(payload);
		}
		return await interaction.reply(payload);
	} catch {
		return null;
	}
}

function fakeChannel(interaction, state) {
	const channel = interaction.channel;
	return {
		send: async (payload) => {
			const sent = await channel.send(payload);
			state.posted = true;
			return sent;
		},
		permissionsFor: (member) => {
			if (typeof channel?.permissionsFor !== "function") return undefined;
			return channel.permissionsFor(member);
		},
	};
}

async function handleActionReturn(interaction, deps) {
	if (!interaction?.isButton?.()) return false;
	const parsed = parseReturnCustomId(interaction.customId);
	if (!parsed) {
		if (String(interaction.customId || "").startsWith(RETURN_PREFIX)) {
			await acknowledge(interaction, "this return button has expired.");
		}
		return false;
	}

	const message = interaction.message;
	if (!message?.id || !interaction.channel) {
		await acknowledge(interaction, "this return button has expired.");
		return false;
	}

	if (interaction.user?.id !== parsed.targetId) {
		await acknowledge(
			interaction,
			"only the person this action was aimed at can return it.",
		);
		return false;
	}

	const button = findReturnButton(message.components);
	if (!button) {
		await acknowledge(interaction, "this return button has expired.");
		return false;
	}
	if (isDisabled(button)) {
		await acknowledge(interaction, "this action was already returned.");
		return false;
	}
	if (!claimReturn(message.id)) {
		await acknowledge(interaction, "this action was already returned.");
		return false;
	}

	const state = { posted: false, replied: false };
	try {
		await interaction.deferUpdate();
	} catch {
		releaseReturnClaim(message.id);
		return false;
	}

	try {
		const command = deps.resolveCommand(parsed.action);
		if (!command) {
			await disablePressedButton(interaction);
			await acknowledge(interaction, "that action isn't available anymore.");
			return false;
		}

		const initiator = await resolveUser(interaction.client, parsed.initiatorId);
		// Real Collection so buildActionGifMessage can use .first() / .values()
		// the same way a normal Discord message mention cache does.
		const users = new Collection();
		if (initiator) users.set(initiator.id, initiator);
		const fakeMessage = {
			author: interaction.user,
			member: interaction.member,
			channel: fakeChannel(interaction, state),
			guild: interaction.guild,
			client: interaction.client,
			mentions: {
				users,
				members: new Collection(),
			},
			reply: async (content) => {
				state.replied = true;
				const text =
					typeof content === "string"
						? content
						: "couldn't return that action. try again.";
				return interaction.followUp({
					content: text,
					flags: MessageFlags.Ephemeral,
				});
			},
		};

		await deps.executeAction(
			fakeMessage,
			[userMention(parsed.initiatorId)],
			command,
		);

		if (!state.posted) {
			releaseReturnClaim(message.id);
			if (!state.replied) {
				await acknowledge(interaction, "couldn't return that action. try again.");
			}
			return false;
		}

		await disablePressedButton(interaction);
		return true;
	} catch (err) {
		console.error("Failed to return an action GIF:", err);
		if (!state.posted) releaseReturnClaim(message.id);
		if (!state.replied) {
			await acknowledge(interaction, "couldn't return that action. try again.");
		}
		return false;
	}
}

async function disablePressedButton(interaction) {
	const payload = {
		components: disableReturnButtons(interaction.message.components),
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
	// Keep the GIF file attached. An edit that drops attachments would blank
	// the media gallery on messages that uploaded the GIF instead of linking it.
	const existing = interaction.message.attachments;
	if (existing?.size) {
		payload.attachments = [...existing.values()].map((attachment) => ({
			id: attachment.id,
		}));
	}
	try {
		await interaction.message.edit(payload);
	} catch (err) {
		console.error("Failed to disable an action return button:", err);
	}
}

module.exports = {
	RETURN_PREFIX,
	RETURN_LABEL,
	CLAIM_TTL_MS,
	returnCustomId,
	parseReturnCustomId,
	mentionedUserId,
	actionReturnParties,
	buildReturnButton,
	findReturnButton,
	disableReturnButtons,
	claimReturn,
	releaseReturnClaim,
	clearActionReturnClaims,
	handleActionReturn,
};
