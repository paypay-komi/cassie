const runtime = require("../../lib/serverops/runtime");
const steps = require("../../lib/serverops/steps");
const { category, hop, deny } = require("../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "sofn",
	aliases: ["pawfn"],
	description: "No-code burrow functions: send, roles, carrots, memory, if, random, repeat.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "run") {
			const name = cleanName(args[1]);
			const row = await prisma.serveropsFunction.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } }).catch(() => null);
			if (!row?.enabled) return message.reply(hop("🥕 That function is not planted here."));
			const result = await runtime.runFunction(message, row);
			if (!result.ok) return message.reply(hop(`🥕 That function stumbled (${result.error}).`));
			return message.reply(hop((result.messages.join("\n") || "🐰 Done.").slice(0, 1800), { egg: true }));
		}
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked && action !== "list") return blocked;
		if (action === "list") {
			const rows = await prisma.serveropsFunction.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No functions yet. `sofn add greet send Hello {user}` plants one."));
			return message.reply(hop(rows.map((row) => `**${row.name}**${row.buttonKey ? ` · button ${row.buttonKey}` : ""}`).join("\n"), { egg: true }));
		}
		const name = cleanName(args[1]);
		if (!name) return message.reply(hop("🥕 Name the function."));
		if (action === "add") {
			const compiled = steps.compileSteps(args.slice(2).join(" "));
			if (!compiled.ok) return message.reply(hop(`🥕 I couldn't read that step (${compiled.error}). Use send, addrole, removerole, coins, memory set, if, random, repeat, end.`));
			await prisma.serveropsFunction.upsert({
				where: { guildId_name: { guildId: message.guildId, name } },
				create: { guildId: message.guildId, name, steps: compiled.steps },
				update: { steps: compiled.steps, enabled: true },
			});
			return message.reply(hop(`🐰 **${name}** is ready. \`sofn run ${name}\` hops it.`, { egg: true }));
		}
		const row = await prisma.serveropsFunction.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
		if (!row) return message.reply(hop("🥕 That function is not in this burrow."));
		if (action === "remove") {
			await prisma.serveropsFunction.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Function filled in.", { egg: true }));
		}
		if (action === "button") {
			const buttonKey = cleanName(args[2]);
			if (!buttonKey) return message.reply(hop("🥕 Usage: `sofn button name key`. Put a button with custom id `serverops:fn:key` on a bot message."));
			await prisma.serveropsFunction.update({ where: { id: row.id }, data: { buttonKey } });
			return message.reply(hop(`🐰 Button \`serverops:fn:${buttonKey}\` will run **${name}**. It does not grant extra powers.`, { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `run`, `button`, `remove`, or `list`."));
	},
};
