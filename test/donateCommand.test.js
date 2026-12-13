const test = require("node:test");
const assert = require("node:assert/strict");
const { skuLine, escapeMarkdownLinkLabel } = require("../commands/text/utility/donate");

test("skuLine turns tier name into a Discord store markdown link", () => {
	const link = "https://discord.com/application-directory/app/store/sku1";
	const line = skuLine({
		title: "Soft Boop",
		badge: "Starter",
		kind: "one_time",
		price: { amount: 99, currency: "usd", currency_exponent: 2 },
		link,
	});
	assert.equal(line, `**[Soft Boop](${link})** — $0.99 · Starter`);
});

test("chunkFieldLines keeps each embed field under Discord's 1024 limit", () => {
	const { chunkFieldLines } = require("../commands/text/utility/donate");
	const link =
		"https://discord.com/application-directory/1461183051949412384/store/1581521495811952761";
	const lines = Array.from({ length: 12 }, (_, i) =>
		`**[Tier ${i}](${link})** — $30.99 · Big thank-you`,
	);
	const fields = chunkFieldLines("Bigger shout outs", lines);
	assert.ok(fields.length >= 2);
	for (const field of fields) {
		assert.ok(field.value.length <= 1024, field.value.length);
	}
});

test("skuLine keeps plain text when a link is missing", () => {
	assert.equal(
		skuLine({
			title: "Soft Boop",
			kind: "one_time",
			price: { amount: 99, currency: "usd", currency_exponent: 2 },
		}),
		"**Soft Boop** — $0.99",
	);
});

test("escapeMarkdownLinkLabel escapes brackets", () => {
	assert.equal(escapeMarkdownLinkLabel("A [B] C"), "A \\[B\\] C");
});
