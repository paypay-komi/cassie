// Presentation catalog for Discord store SKUs.
// Discord still owns checkout; we rename/describe tiers for Cassie surfaces
// (donate page, c.donate, shoutout copy) so buyers can tell them apart.

const SHOUTOUT_BY_CENTS = {
	99: {
		title: "Soft Boop",
		blurb: "One-time $0.99 thank-you. After Discord checkout, Cassie can shout you out in the support server.",
		badge: "Start here",
		cta: "Send a Soft Boop",
		shout: "{user} dropped a Soft Boop shout out!",
		tier: "supporter",
		group: "starter",
		featured: true,
	},
	199: {
		title: "Cozy Flop",
		blurb: "One-time thank-you (not the monthly Sustainer). Cozy optional support for hosting and AI.",
		badge: null,
		cta: "Send a Cozy Flop",
		shout: "{user} sent a Cozy Flop shout out!",
		tier: "supporter",
		group: "starter",
	},
	299: {
		title: "Loud Thump",
		blurb: "One-time thank-you, a little louder. Same optional kindness.",
		badge: null,
		cta: "Send a Loud Thump",
		shout: "{user} blasted a Loud Thump shout out!",
		tier: "supporter",
		group: "starter",
	},
	399: {
		title: "Spotlight",
		blurb: "Recommended one-time shout-out. After checkout, Cassie can thank you in the support server.",
		badge: "Popular",
		cta: "Buy Spotlight",
		shout: "{user} grabbed a Spotlight shout out!",
		tier: "supporter",
		group: "featured",
		featured: true,
	},
	1099: {
		title: "Stage Light",
		blurb: "Bigger one-time thank-you energy. Not required for core Cassie.",
		badge: null,
		cta: "Buy Stage Light",
		shout: "{user} hit the Stage Light shout out!",
		tier: "supporter",
		group: "featured",
	},
	1599: {
		title: "Headliner",
		blurb: "You showed up for the set. Cassie appreciates it.",
		badge: null,
		cta: "Buy Headliner",
		shout: "{user} is a Headliner shout out!",
		tier: "supporter",
		group: "featured",
	},
	3099: {
		title: "Standing Ovation",
		blurb: "A serious clap for the bunny. Pure optional support.",
		badge: "Big thank-you",
		cta: "Buy Standing Ovation",
		shout: "{user} earned a Standing Ovation shout out!",
		tier: "big_money",
		group: "premium",
	},
	5499: {
		title: "Encore",
		blurb: "One more round. Hosting bills said thanks.",
		badge: null,
		cta: "Buy Encore",
		shout: "{user} called for an Encore shout out!",
		tier: "big_money",
		group: "premium",
	},
	6999: {
		title: "Golden Carrot",
		blurb: "Shiny optional support for hosting and AI.",
		badge: null,
		cta: "Buy Golden Carrot",
		shout: "{user} dropped a Golden Carrot shout out!",
		tier: "big_money",
		group: "premium",
	},
	9999: {
		title: "Legendary Shout",
		blurb: "Main-character energy in the support server.",
		badge: null,
		cta: "Buy Legendary",
		shout: "{user} landed a Legendary Shout!",
		tier: "big_money",
		group: "premium",
	},
	39999: {
		title: "Server Megaphone",
		blurb: "The nuclear thank-you. Cassie will remember this one.",
		badge: "Whale",
		cta: "Buy Megaphone",
		shout: "{user} fired the Server Megaphone shout out!",
		tier: "big_money",
		group: "whale",
	},
};

const MONTHLY = {
	title: "Cassie Sustainer",
	blurb: "Monthly support ($1.99/mo) for hosting and AI — not a one-time shout-out. Cancel anytime in Discord.",
	badge: "Best ongoing",
	cta: "Start monthly",
	shout: "{user} just became a Cassie Sustainer!",
	tier: "supporter",
	group: "monthly",
	featured: true,
};

// Known published one-time SKUs (fallback if Discord API is down).
const KNOWN_ONE_TIME = [
	["1578214018366312518", 99],
	["1579346909284540618", 199],
	["1581520981808255149", 299],
	["1581521072719798312", 399],
	["1581521227015655444", 1099],
	["1581521390731788410", 1599],
	["1581521495811952761", 3099],
	["1581521599767773194", 5499],
	["1581521806051778560", 6999],
	["1581521912625111040", 9999],
	["1581522008351580252", 39999],
];

const KNOWN_MONTHLY_ID = "1579347135399206913";

function centsFromPrice(price) {
	const amount = Number(price?.amount);
	return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function presentationForSku(sku) {
	const subscription = Number(sku?.type) === 5 || sku?.kind === "subscription";
	if (subscription) {
		return { ...MONTHLY, kind: "subscription" };
	}
	const cents = centsFromPrice(sku?.price) || Number(sku?.amountCents) || 0;
	const match = SHOUTOUT_BY_CENTS[cents];
	if (match) {
		return { ...match, kind: "one_time", amountCents: cents };
	}
	return {
		title: sku?.name || "Shout out",
		blurb: "One-time thank-you through Discord. Optional support only.",
		badge: null,
		cta: "Buy in Discord",
		shout: "{user} just bought a shout out!",
		tier: cents >= 3000 ? "big_money" : "supporter",
		group: "other",
		kind: "one_time",
		amountCents: cents,
	};
}

function enrichSku(sku) {
	const presentation = presentationForSku(sku);
	const subscription =
		presentation.kind === "subscription" || Number(sku?.type) === 5;
	return {
		...sku,
		kind: subscription ? "subscription" : "one_time",
		billing: subscription ? "monthly" : null,
		title: presentation.title,
		blurb: presentation.blurb,
		badge: presentation.badge,
		cta: presentation.cta,
		shout: presentation.shout,
		supporterTier: presentation.tier,
		group: presentation.group,
		featured: Boolean(presentation.featured),
		amountCents:
			presentation.amountCents ||
			centsFromPrice(sku.price) ||
			(subscription ? null : 0),
	};
}

function sortSkus(skus) {
	return [...skus].sort((a, b) => {
		const aSub = a.kind === "subscription" ? 1 : 0;
		const bSub = b.kind === "subscription" ? 1 : 0;
		if (aSub !== bSub) return bSub - aSub;
		return Number(a.amountCents || a.price?.amount || 0) -
			Number(b.amountCents || b.price?.amount || 0);
	});
}

function catalogFallbackSkus(appId, skuLinkFn) {
	const list = KNOWN_ONE_TIME.map(([id, cents]) => {
		const base = {
			id,
			name: "shout out in server",
			type: 3,
			price: {
				amount: cents,
				currency: "usd",
				currency_exponent: 2,
			},
			available: true,
			link: skuLinkFn(appId, id),
			kind: "one_time",
		};
		return enrichSku(base);
	});
	list.push(
		enrichSku({
			id: KNOWN_MONTHLY_ID,
			name: "dono monthly",
			type: 5,
			price: null,
			available: true,
			link: skuLinkFn(appId, KNOWN_MONTHLY_ID),
			kind: "subscription",
		}),
	);
	return sortSkus(list);
}

module.exports = {
	SHOUTOUT_BY_CENTS,
	MONTHLY,
	KNOWN_ONE_TIME,
	KNOWN_MONTHLY_ID,
	centsFromPrice,
	presentationForSku,
	enrichSku,
	sortSkus,
	catalogFallbackSkus,
};
