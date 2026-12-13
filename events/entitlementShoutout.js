// Announces a paid "shout out" SKU purchase in a configured server channel.
// Discord sends ENTITLEMENT_CREATE when a user buys the SKU. User-subscription
// entitlements have no guild, so SHOUTOUT_GUILD_ID decides where to post.
const { Events, EntitlementType, REST } = require("discord.js");
const { getLogger } = require("../lib/logger");
const { recordSupporter } = require("../lib/supporters");
const { presentationForSku, centsFromPrice } = require("../lib/donateCatalog");

const log = getLogger("SKUShoutout");
const seen = new Set();
const SEEN_MAX = 5000;

function envTrim(name) {
	return String(process.env[name] || "").trim();
}

function envList(name) {
	return envTrim(name)
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean);
}

function envInt(name, fallback) {
	const n = Number(envTrim(name));
	return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

const SKU_CACHE_MS = 5 * 60 * 1000;
let skuCache = { at: 0, byId: null };

async function loadSkus(client) {
	if (skuCache.byId && Date.now() - skuCache.at < SKU_CACHE_MS) {
		return skuCache.byId;
	}
	const token = envTrim("DISCORD_TOKEN");
	const appId =
		client?.application?.id ||
		envTrim("DISCORD_APPLICATION_ID") ||
		envTrim("DISCORD_CLIENT_ID");
	if (!token || !appId) return null;
	const rest = new REST({ version: "10" }).setToken(token);
	const skus = await rest.get(`/applications/${appId}/skus`);
	const byId = new Map(skus.map((sku) => [String(sku.id), sku]));
	skuCache = { at: Date.now(), byId };
	return byId;
}

function isTestEntitlement(entitlement) {
	return Number(entitlement?.type) === EntitlementType.TestModePurchase;
}

function remember(entitlementId) {
	if (seen.has(entitlementId)) return false;
	seen.add(entitlementId);
	if (seen.size > SEEN_MAX) {
		const oldest = seen.values().next().value;
		seen.delete(oldest);
	}
	return true;
}

function render(template, vars) {
	return String(template).replace(/\{(\w+)\}/g, (match, key) =>
		vars[key] !== undefined ? String(vars[key]) : match,
	);
}

function canSend(channel, client) {
	if (!channel?.isTextBased?.() || typeof channel.send !== "function") {
		return false;
	}
	const perms = channel.permissionsFor?.(client.user);
	return perms ? perms.has("SendMessages") : true;
}

async function resolveGuilds(client, entitlement) {
	const configured = envList("SHOUTOUT_GUILD_ID");
	const ids = configured.length
		? configured
		: entitlement.guildId
			? [entitlement.guildId]
			: [];
	const guilds = [];
	for (const id of ids) {
		const guild =
			client.guilds.cache.get(id) ||
			(await client.guilds.fetch(id).catch(() => null));
		if (guild) guilds.push(guild);
	}
	return guilds;
}

async function resolveChannel(guild, client) {
	const configured = envList("SHOUTOUT_CHANNEL_ID");
	for (const id of configured) {
		const channel =
			guild.channels.cache.get(id) ||
			(await guild.channels.fetch(id).catch(() => null));
		if (canSend(channel, client)) return channel;
	}

	if (canSend(guild.systemChannel, client)) return guild.systemChannel;

	const names = ["shoutouts", "shoutout", "announcements", "general"];
	for (const name of names) {
		const channel = guild.channels.cache.find(
			(c) => c.name?.toLowerCase() === name && canSend(c, client),
		);
		if (channel) return channel;
	}

	return (
		guild.channels.cache.find((c) => canSend(c, client)) || null
	);
}

module.exports = {
	name: Events.EntitlementCreate,
	isTestEntitlement,

	async execute(client, entitlement) {
		try {
			if (!entitlement?.id || !entitlement.userId) return;
			if (entitlement.deleted) return;
			// One-time purchases have a null starts_at, so Entitlement#isTest()
			// cannot distinguish them from real purchases. Discord gives test
			// purchases their own entitlement type instead.
			const isTest = isTestEntitlement(entitlement);
			if (isTest && envTrim("SHOUTOUT_ALLOW_TEST") !== "true") {
				return;
			}
			if (entitlement.isActive && !entitlement.isActive()) return;

			const skuId = String(entitlement.skuId);
			const configuredSkus = envList("SHOUTOUT_SKU_ID");
			const skuMap = await loadSkus(client).catch(() => null);
			const sku = skuMap?.get(skuId) || null;
			const skuAmount = centsFromPrice(sku?.price);
			const presentation = presentationForSku(
				sku || { id: skuId, kind: "one_time", price: null },
			);

			const isSubscription =
				Number(sku?.type) === 5 ||
				Number(entitlement.type) ===
					EntitlementType.ApplicationSubscription ||
				presentation.kind === "subscription";

			const isConfiguredOneTime = configuredSkus.includes(skuId);
			const isPricedOneTime = !isSubscription && skuAmount > 0;
			const isConsumableType = Number(sku?.type) === 3;

			if (
				!isSubscription &&
				!isConfiguredOneTime &&
				!isPricedOneTime &&
				!isConsumableType
			) {
				log.warn?.(`Ignoring unhandled SKU ${skuId} entitlement.`);
				return;
			}

			const plan = isSubscription
				? {
						tier: presentation.tier || "supporter",
						amountCents:
							skuAmount || envInt("DONO_MONTHLY_AMOUNT_CENTS", 199),
						template:
							presentation.shout ||
							envTrim("SHOUTOUT_SUBSCRIPTION_MESSAGE") ||
							"{user} just started a monthly donation!",
						consumable: false,
						source: "discord_subscription",
					}
				: {
						tier: presentation.tier || "supporter",
						amountCents:
							skuAmount || envInt("SHOUTOUT_AMOUNT_CENTS", 99),
						template:
							presentation.shout ||
							envTrim("SHOUTOUT_MESSAGE") ||
							"{user} just bought a shout out!",
						consumable: sku ? Number(sku.type) === 3 : true,
						source: "discord_sku",
					};

			if (!remember(entitlement.id)) return;

			if (
				!isTest &&
				envTrim("SHOUTOUT_RECORD_SUPPORTERS") !== "false"
			) {
				let user = null;
				if (client.users?.fetch) {
					user = await client.users
						.fetch(entitlement.userId)
						.catch(() => null);
				}
				try {
					await recordSupporter({
						userId: entitlement.userId,
						displayName:
							user?.globalName || user?.username || null,
						avatarUrl:
							user?.displayAvatarURL?.({
								size: 128,
								extension: "png",
							}) || null,
						amountCents: plan.amountCents,
						currency: "usd",
						tier: plan.tier,
						source: plan.source || "discord_sku",
						skuId,
						entitlementId: entitlement.id,
					});
					log.info(
						`Recorded supporter ${entitlement.userId} (${plan.tier}).`,
					);
				} catch (err) {
					log.warn?.(
						`Could not record supporter ${entitlement.userId}: ${err.message}`,
					);
				}
			}

			const guilds = await resolveGuilds(client, entitlement);
			if (!guilds.length) {
				log.warn(
					`No guild for entitlement ${entitlement.id} (set SHOUTOUT_GUILD_ID).`,
				);
				return;
			}

			const content = render(plan.template, {
				user: `<@${entitlement.userId}>`,
				userId: entitlement.userId,
				sku: skuId,
			});

			let posted = 0;
			for (const guild of guilds) {
				const channel = await resolveChannel(guild, client);
				if (!channel) {
					log.warn(`No sendable channel for shoutout in ${guild.id}.`);
					continue;
				}
				await channel.send({
					content: render(content, { guild: guild.name }),
					allowedMentions: {
						parse: [],
						users: [entitlement.userId],
					},
				});
				posted++;
				log.info(
					`Announced SKU ${entitlement.skuId} purchase by ${entitlement.userId} in ${guild.id}.`,
				);
			}

			// One-time "consumable" SKUs stay locked to the buyer until consumed.
			// Consume after a successful post so they can buy another shoutout.
			if (
				posted > 0 &&
				plan.consumable &&
				!isTest &&
				envTrim("SHOUTOUT_CONSUME") !== "false" &&
				typeof entitlement.consume === "function"
			) {
				await entitlement.consume().catch((err) => {
					log.warn?.(
						`Could not consume entitlement ${entitlement.id}: ${err.message}`,
					);
				});
			}
		} catch (err) {
			log.error?.(
				`Shoutout failed for entitlement ${entitlement?.id}: ${err.message}`,
			);
		}
	},
};
