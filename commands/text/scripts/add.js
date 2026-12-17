const runtime = require("../../../lib/serverops/runtime");
const script = require("../../../lib/serverops/script");
const cache = require("../../../lib/serverops/cache");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "add",
	parent: "scripts",
	description: "Create a script.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const name = cleanName(args[0]);
		if (!name) return message.reply(buildMessage("Name the script. Letters, numbers, - and _ only."));
		const taken = message.client.textCommands?.has(name) && !String(message.client.textCommands.get(name).commandId || "").startsWith("serverops-script-");
		if (taken || message.client.textAliases?.has(name)) return message.reply(buildMessage("That name is already a Cassie command. Pick another."));
		const body = args.slice(1).join(" ").slice(0, 2000);
		if (!body) return message.reply(buildMessage("Add a body. Separate lines with ` ;; `, like `say Hi {user} ;; math 1+1`."));
		script.runScript(body, { username: "user", random: () => 0 });
		await prisma.serveropsScript.upsert({
			where: { guildId_name: { guildId: message.guildId, name } },
			create: { guildId: message.guildId, name, body },
			update: { body, enabled: true },
		});
		cache.rememberScript(name);
		message.client.textCommands?.set(name, runtime.scriptCommand(name));
		return message.reply(buildMessage(`**${name}** is saved. Run it with \`c.${name}\` or \`scripts run ${name}\`. Slash sync is not available.`));
	},
};
