const test = require("node:test");
const assert = require("node:assert/strict");
const { skuLine, escapeMarkdownLinkLabel } = require("../commands/text/utility/donate");

test("skuLine turns tier name and price into Discord store markdown links", () => {
	const link = "https://discord.com/application-directory/app/store/sku1";
	const line = skuLine({
		title: "Soft Meow",
		badge: "Starter",
		kind: "one_time",
		price: { amount: 99, currency: "usd", currency_exponent: 2 },
		link,
	});
	assert.equal(
		line,
		`**[Soft Meow](${link})** — [$0.99](${link}) · Starter`,
	);
});

test("skuLine keeps plain text when a link is missing", () => {
	assert.equal(
		skuLine({
			title: "Soft Meow",
			kind: "one_time",
			price: { amount: 99, currency: "usd", currency_exponent: 2 },
		}),
		"**Soft Meow** — $0.99",
	);
});

test("escapeMarkdownLinkLabel escapes brackets", () => {
	assert.equal(escapeMarkdownLinkLabel("A [B] C"), "A \\[B\\] C");
});
