const runtime = require("../../../lib/serverops/runtime");
const steps = require("../../../lib/serverops/steps");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "add",
	parent: "macros",
	description: "Create or update a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const name = cleanName(args[0]);
		if (!name) return message.reply(buildMessage("Name the function."));
		const compiled = steps.compileSteps(args.slice(1).join(" "));
		if (!compiled.ok) return message.reply(buildMessage(`I couldn't read that step (${compiled.error}). Use send, addrole, removerole, coins, memory set, if, random, repeat, end.`));
		await prisma.serveropsFunction.upsert({
			where: { guildId_name: { guildId: message.guildId, name } },
			create: { guildId: message.guildId, name, steps: compiled.steps },
			update: { steps: compiled.steps, enabled: true },
		});
		return message.reply(buildMessage(`**${name}** is ready. \`macros run ${name}\` runs it.`));
	},
};
