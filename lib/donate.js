const { REST } = require("discord.js");

const CACHE_TTL_MS = 5 * 60 * 1000;
let cache = { at: 0, data: null };

function envTrim(name) {
	return String(process.env[name] || "").trim();
}

function appId() {
	return envTrim("DISCORD_APPLICATION_ID") || envTrim("DISCORD_CLIENT_ID");
}

function safeUrl(value) {
	const url = String(value || "").trim();
	if (!url) return null;
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" || parsed.protocol === "http:"
			? parsed.href
			: null;
	} catch {
		return null;
	}
}

function externalLinks() {
	const defs = [
		["DONATE_KOFI_URL", "Ko-fi"],
		["DONATE_PAYPAL_URL", "PayPal"],
		["DONATE_STRIPE_URL", "Card / Stripe"],
		["DONATE_CASHAPP_URL", "Cash App"],
	];
	const links = [];
	for (const [key, label] of defs) {
		const url = safeUrl(process.env[key]);
		if (url) links.push({ label, url });
	}
	const custom = safeUrl(process.env.DONATE_CUSTOM_URL);
	if (custom) {
		links.push({
			label: envTrim("DONATE_CUSTOM_LABEL") || "Other",
			url: custom,
		});
	}
	return links;
}

function skuLink(id, skuId) {
	return `https://discord.com/application-directory/${id}/store/${skuId}`;
}

function configuredPrice(name) {
	const amount = Number(envTrim(name));
	if (!Number.isFinite(amount) || amount <= 0) return null;
	return {
		amount: Math.round(amount),
		currency: "usd",
		currency_exponent: 2,
	};
}

function fallbackSkus(id) {
	const amount = Number(envTrim("SHOUTOUT_AMOUNT_CENTS")) || 99;
	const skuIds = envTrim("SHOUTOUT_SKU_ID")
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean);
	return skuIds.map((skuId) => ({
		id: skuId,
		name: "Shout out in server",
		price: { amount, currency: "usd", currency_exponent: 2 },
		available: true,
		link: skuLink(id, skuId),
		kind: "one_time",
		billing: null,
	}));
}

async function fetchSkus(id) {
	const token = envTrim("DISCORD_TOKEN");
	if (!id || !token) throw new Error("Discord application/token not configured.");

	const rest = new REST({ version: "10" }).setToken(token);
	const skus = await rest.get(`/applications/${id}/skus`);
	return skus
		.filter((sku) => (Number(sku.flags) & 4) === 4)
		.map((sku) => {
			const subscription = Number(sku.type) === 5;
			return {
				id: sku.id,
				name: sku.name,
				price:
					sku.price ||
					(subscription
						? configuredPrice("DONO_MONTHLY_AMOUNT_CENTS")
						: null),
				available: true,
				link: skuLink(id, sku.id),
				kind: subscription ? "subscription" : "one_time",
				billing: subscription ? "monthly" : null,
			};
		});
}

async function getDonateData({ force = false } = {}) {
	const id = appId();
	const now = Date.now();
	if (force || !cache.data || now - cache.at > CACHE_TTL_MS) {
		try {
			const skus = await fetchSkus(id);
			cache = { at: now, data: { skus } };
		} catch {
			if (!cache.data) {
				cache = { at: now, data: { skus: fallbackSkus(id) } };
			}
		}
	}

	const skus = cache.data?.skus || [];
	return {
		appId: id,
		storeUrl: id
			? `https://discord.com/application-directory/${id}/store`
			: null,
		skus,
		external: externalLinks(),
		updatedAt: new Date(cache.at || now).toISOString(),
	};
}

module.exports = { getDonateData };