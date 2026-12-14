const test = require("node:test");
const assert = require("node:assert/strict");
const reloadTextCommands = require("../startup-lib/reloadTextcommands");

test("text commands load, including the new local ones", () => {
	const client = {};
	const result = reloadTextCommands(client);
	// Owner commands already require gitignored config.json. Everything else must load.
	const unexpected = result.failed.filter((file) => !/botowner\.js$|reloadtextcommands\.js$/.test(file));
	assert.deepEqual(unexpected, [], unexpected.join("\n"));
	for (const name of [
		"shop",
		"giveaway",
		"poll",
		"suggest",
		"confess",
		"profile",
		"rep",
		"buttonrole",
		"autoreply",
		"block",
		"unblock",
		"slowmode",
		"serverinfo",
		"avatar",
		"roleinfo",
	]) {
		assert.ok(client.textCommands.has(name), `missing ${name}`);
		assert.equal(client.textCommands.get(name).slash, false, `${name} must stay off the global slash list`);
	}
	assert.ok(client.textCommands.has("userinfo"));
	const autoreply = client.textCommands.get("autoreply");
	assert.deepEqual(autoreply.aliases, ["arep"]);
	assert.equal(client.textAliases.get("arep"), "autoreply");
	assert.notEqual(client.textAliases.get("ar"), "autoreply");
	const shopCmd = client.textCommands.get("shop");
	for (const sub of ["list", "buy", "sell", "inventory", "use", "add", "remove"]) {
		assert.ok(shopCmd.subcommands[sub], `shop ${sub}`);
	}
	const levels = client.textCommands.get("levels");
	assert.ok(levels.subcommands.card, "levels card");
	assert.ok(levels.subcommands.rank, "levels rank");
	const generated = require("../startup-lib/autoGenerateSlashData")(client);
	assert.ok(generated.count <= 100, `slash commands ${generated.count} exceed Discord's cap`);
	assert.equal(generated.names.includes("shop"), false);
});
