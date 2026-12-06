// Verification panel posts the built-in defaults when custom text is empty.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const PANEL_PATH = require.resolve(path.join(ROOT, "lib", "verifyPanel.js"));

function loadPanel(prisma) {
	const oldDb = require.cache[DB_PATH];
	const oldPanel = require.cache[PANEL_PATH];

	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	delete require.cache[PANEL_PATH];

	const panel = require(PANEL_PATH);

	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldPanel) require.cache[PANEL_PATH] = oldPanel;
	else delete require.cache[PANEL_PATH];

	return panel;
}

test("syncPanel posts the default panel when custom text is empty", async () => {
	const sent = [];
	const saved = [];
	const prisma = {
		altGuardConfig: {
			update: async (args) => {
				saved.push(args);
				return {};
			},
		},
	};
	const panel = loadPanel(prisma);
	const channel = {
		isTextBased: () => true,
		messages: {
			fetch: async () => {
				throw new Error("missing panel message");
			},
		},
		send: async (payload) => {
			sent.push(payload);
			return { id: "m1" };
		},
	};
	const client = { channels: { fetch: async () => channel } };

	const result = await panel.syncPanel(client, "g1", {
		verifyChannelId: "c1",
		verifyPanelMessage: "   ",
		verifyButtonLabel: "   ",
	});

	assert.equal(result.ok, true);
	assert.equal(result.messageId, "m1");
	assert.equal(sent.length, 1);
	assert.equal(sent[0].content, panel.DEFAULT_PANEL);
	assert.equal(sent[0].components[0].components[0].data.label, "Verify");
	assert.equal(saved.length, 1);
	assert.equal(saved[0].data.verifyPanelMessageId, "m1");
});
