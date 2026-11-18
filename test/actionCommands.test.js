const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const actionsDir = path.join(__dirname, "..", "commands", "text", "actions");

function actionFiles() {
	return fs
		.readdirSync(actionsDir)
		.filter((file) => file.endsWith(".js") && file !== "router.js");
}

test("action commands are root commands in the Actions category", () => {
	assert.equal(fs.existsSync(path.join(actionsDir, "router.js")), false);

	for (const file of actionFiles()) {
		const raw = fs.readFileSync(path.join(actionsDir, file), "utf8");
		assert.doesNotMatch(raw, /\n\tparent: "action",/, file);
		assert.match(raw, /category:\s*\{[\s\S]*?name: "Actions"/, file);
	}
});

test("balance action avoids the economy balance command", () => {
	const raw = fs.readFileSync(path.join(actionsDir, "balance.js"), "utf8");
	assert.match(raw, /name: "balancegif",/);
	assert.match(raw, /actionName: "balance",/);
});
