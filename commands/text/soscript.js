const runtime = require("../../lib/serverops/runtime");
const script = require("../../lib/serverops/script");
const cache = require("../../lib/serverops/cache");
const { category, hop, deny } = require("../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "soscript",
	aliases: ["pawscript"],
	description: "Scripted burrow commands with variables, checks, and side effects. Prefix only.",
	slash: false,
	category,
	async execute(message, args) {
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		if (action === "run") {
			const name = cleanName(args[1]);
			if (!name) return message.reply(hop("🥕 Usage: `soscript run name`."));
			return runtime.runNamedScript(message, name, args.slice(2));
		}
		if (action === "slash") {
			return message.reply(hop("🥕 Scripts stay prefix commands. Cassie is not adding new slash commands."));
		}
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked && action !== "list") return blocked;
		if (action === "list") {
			const rows = await prisma.serveropsScript.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No scripts yet. `soscript add hop say Hello {user}` plants one."));
			return message.reply(hop(rows.map((row) => `**${row.name}**${row.nsfw ? " · nsfw" : ""}${row.cooldownSec ? ` · ${row.cooldownSec}s` : ""}`).join("\n"), { egg: true }));
		}
		const name = cleanName(args[1]);
		if (!name) return message.reply(hop("🥕 Name the script. Letters, numbers, - and _ only."));
		if (action === "add") {
			const taken = message.client.textCommands?.has(name) && !String(message.client.textCommands.get(name).commandId || "").startsWith("serverops-script-");
			if (taken || message.client.textAliases?.has(name)) return message.reply(hop("🥕 That name is already a Cassie command. Pick another."));
			const body = args.slice(2).join(" ").slice(0, 2000);
			if (!body) return message.reply(hop("🥕 Add a body. Separate lines with ` ;; `, like `say Hi {user} ;; math 1+1`."));
			const check = script.runScript(body, { username: "bunny", random: () => 0 });
			if (!check.ok && check.error !== "line") {
				/* still save; authors can use conditions that fail in the dry run */
			}
			await prisma.serveropsScript.upsert({
				where: { guildId_name: { guildId: message.guildId, name } },
				create: { guildId: message.guildId, name, body },
				update: { body, enabled: true },
			});
			cache.rememberScript(name);
			message.client.textCommands?.set(name, runtime.scriptCommand(name));
			return message.reply(hop(`🐰 **${name}** is planted. Run it with \`c.${name}\` or \`soscript run ${name}\`. Slash sync is not available.`, { egg: true }));
		}
		const row = await prisma.serveropsScript.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
		if (!row) return message.reply(hop("🥕 That script is not in this burrow."));
		if (action === "remove") {
			await prisma.serveropsScript.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Script dug up.", { egg: true }));
		}
		if (action === "req") {
			const requirements = script.parseRequirements(args.slice(2).join(" "));
			await prisma.serveropsScript.update({ where: { id: row.id }, data: { requirements, nsfw: requirements.nsfw || row.nsfw } });
			return message.reply(hop("🐰 Requirements saved (roles, channels, users, permission, nsfw).", { egg: true }));
		}
		if (action === "effect") {
			const effects = script.parseEffects(args.slice(2).join(" "));
			await prisma.serveropsScript.update({ where: { id: row.id }, data: { effects } });
			return message.reply(hop("🐰 Side effects saved. Roles, reacts, purge, redirect, and delete only run when the bot is allowed to.", { egg: true }));
		}
		if (action === "cooldown") {
			const cooldownSec = Math.max(0, Math.min(86400, Number(args[2]) || 0));
			await prisma.serveropsScript.update({ where: { id: row.id }, data: { cooldownSec } });
			return message.reply(hop(`🐰 Cooldown is ${cooldownSec}s.`, { egg: true }));
		}
		if (action === "nsfw") {
			await prisma.serveropsScript.update({ where: { id: row.id }, data: { nsfw: args[2] !== "off" } });
			return message.reply(hop("🐰 NSFW flag updated. It only runs in NSFW channels.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `req`, `effect`, `cooldown`, `nsfw`, `run`, `remove`, or `list`."));
	},
};
