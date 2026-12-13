const test = require("node:test");
const assert = require("node:assert/strict");
const {
	presentationForSku,
	enrichSku,
	sortSkus,
	catalogFallbackSkus,
	SHOUTOUT_BY_CENTS,
	KNOWN_ONE_TIME,
} = require("../lib/donateCatalog");

test("each known shoutout price maps to a unique Cassie title", () => {
	const titles = new Set();
	for (const cents of Object.keys(SHOUTOUT_BY_CENTS)) {
		const p = presentationForSku({
			kind: "one_time",
			price: { amount: Number(cents), currency: "usd", currency_exponent: 2 },
		});
		assert.ok(p.title);
		assert.ok(p.cta);
		assert.ok(p.shout.includes("{user}"));
		assert.equal(titles.has(p.title), false, `duplicate title ${p.title}`);
		titles.add(p.title);
	}
});

test("monthly subscription gets Sustainer copy", () => {
	const p = presentationForSku({ type: 5, kind: "subscription" });
	assert.equal(p.title, "Cassie Sustainer");
	assert.equal(p.kind, "subscription");
	assert.match(p.cta, /monthly/i);
});

test("enrichSku attaches conversion fields and sorts monthly first", () => {
	const skus = sortSkus([
		enrichSku({
			id: "1",
			name: "shout out in server",
			type: 3,
			price: { amount: 99, currency: "usd", currency_exponent: 2 },
			link: "https://example.test/1",
		}),
		enrichSku({
			id: "2",
			name: "dono monthly",
			type: 5,
			price: null,
			link: "https://example.test/2",
		}),
		enrichSku({
			id: "3",
			name: "shout out in server",
			type: 3,
			price: { amount: 399, currency: "usd", currency_exponent: 2 },
			link: "https://example.test/3",
		}),
	]);
	assert.equal(skus[0].kind, "subscription");
	assert.equal(skus[0].title, "Cassie Sustainer");
	assert.equal(skus[1].title, "Soft Boop");
	assert.equal(skus[1].badge, "Start here");
	assert.equal(skus[1].featured, true);
	assert.equal(skus[2].title, "Spotlight");
	assert.equal(skus[2].badge, "Popular");
	assert.equal(skus[2].featured, true);
});

test("Cozy Flop blurb marks one-time so it is not confused with monthly", () => {
	const p = presentationForSku({
		price: { amount: 199, currency: "usd", currency_exponent: 2 },
	});
	assert.match(p.blurb, /one-time/i);
	assert.match(p.blurb, /not the monthly/i);
});

test("Stage Light and Legendary are not featured start-here cards", () => {
	const stage = presentationForSku({
		price: { amount: 1099, currency: "usd", currency_exponent: 2 },
	});
	const legend = presentationForSku({
		price: { amount: 9999, currency: "usd", currency_exponent: 2 },
	});
	assert.equal(Boolean(stage.featured), false);
	assert.equal(Boolean(legend.featured), false);
});

test("catalog fallback includes every known published one-time tier plus monthly", () => {
	const list = catalogFallbackSkus("app", (appId, skuId) => `${appId}/${skuId}`);
	assert.equal(list.filter((s) => s.kind === "one_time").length, KNOWN_ONE_TIME.length);
	assert.equal(list.filter((s) => s.kind === "subscription").length, 1);
	assert.ok(list.every((s) => s.title && s.link && s.cta));
	assert.equal(list[0].kind, "subscription");
});

test("high-dollar tiers mark big_money supporter tier", () => {
	const p = presentationForSku({
		price: { amount: 3099, currency: "usd", currency_exponent: 2 },
	});
	assert.equal(p.tier, "big_money");
	assert.equal(p.title, "Standing Ovation");
});
