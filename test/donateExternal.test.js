const test = require("node:test");
const assert = require("node:assert/strict");
const { externalLinks, publicSiteOrigin } = require("../lib/donate");

const DONATE_ENV_KEYS = [
	"DONATE_KOFI_URL",
	"DONATE_PAYPAL_URL",
	"DONATE_STRIPE_URL",
	"DONATE_CASHAPP_URL",
	"DONATE_CUSTOM_URL",
	"DONATE_CUSTOM_LABEL",
	"DONATE_SUPPORT_URL",
	"DONATE_SUPPORT_LABEL",
	"PUBLIC_SITE_URL",
	"SITE_URL",
];

function withEnv(patch, fn) {
	const previous = {};
	for (const key of DONATE_ENV_KEYS) {
		previous[key] = process.env[key];
		if (Object.prototype.hasOwnProperty.call(patch, key)) {
			const value = patch[key];
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		} else {
			delete process.env[key];
		}
	}
	try {
		return fn();
	} finally {
		for (const key of DONATE_ENV_KEYS) {
			if (previous[key] === undefined) delete process.env[key];
			else process.env[key] = previous[key];
		}
	}
}

test("externalLinks always includes a support-server escape hatch", () => {
	withEnv({}, () => {
		const links = externalLinks();
		assert.equal(links.length, 1);
		assert.equal(links[0].label, "Ask in support server");
		assert.equal(links[0].url, `${publicSiteOrigin()}/support`);
	});
});

test("externalLinks keeps configured Ko-fi and still offers support", () => {
	withEnv(
		{
			DONATE_KOFI_URL: "https://ko-fi.com/cassie",
			DONATE_SUPPORT_URL: "https://cassiethebot.com/support",
		},
		() => {
			const links = externalLinks();
			assert.deepEqual(
				links.map((item) => item.label),
				["Ko-fi", "Ask in support server"],
			);
			assert.equal(links[0].url, "https://ko-fi.com/cassie");
		},
	);
});

test("DONATE_SUPPORT_LABEL overrides the escape-hatch label", () => {
	withEnv(
		{
			DONATE_SUPPORT_URL: "https://example.test/help",
			DONATE_SUPPORT_LABEL: "Ping staff",
		},
		() => {
			const links = externalLinks();
			assert.deepEqual(links, [
				{ label: "Ping staff", url: "https://example.test/help" },
			]);
		},
	);
});
