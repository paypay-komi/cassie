const runtime = require("../../lib/serverops/runtime");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11cd",
	name: "sobday",
	aliases: ["pawbday"],
	description: "Birthday allow and deny lists, announce hour, role style, and a role for the day.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "show").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "show") {
			const row = await runtime.loadConfig(message.client, message.guildId);
			const rules = runtime.bag(row, "community").birthday || {};
			const cfg = await prisma.birthdayConfig.findUnique({ where: { guildId: message.guildId } }).catch(() => null);
			return message.reply(hop([
				"🐰 **Birthday burrow**",
				`Hour: ${cfg?.hour ?? rules.hour ?? 9}`,
				`Style: ${rules.roleStyle || "none"}`,
				rules.birthdayRoleId ? `Day role: <@&${rules.birthdayRoleId}>` : "No day role yet.",
				`Allow users ${ (rules.allowUserIds || []).length } · deny ${ (rules.denyUserIds || []).length }`,
			].join("\n"), { egg: true }));
		}
		if (action === "hour") {
			const hour = Number(args[1]);
			if (!Number.isInteger(hour) || hour < 0 || hour > 23) return message.reply(hop("🥕 Give an hour from 0 to 23."));
			await prisma.birthdayConfig.upsert({
				where: { guildId: message.guildId },
				create: { guildId: message.guildId, hour, enabled: true },
				update: { hour },
			}).catch(() => {});
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => {
				cfg.birthday = { ...(cfg.birthday || {}), hour };
				return cfg;
			});
			return message.reply(hop(`🐰 Birthdays announce around ${hour}:00 in each bunny's own clock, same as before.`, { egg: true }));
		}
		if (action === "style") {
			const roleStyle = args[1];
			if (!["add", "mention", "both", "none"].includes(roleStyle)) return message.reply(hop("🥕 Style is `add`, `mention`, `both`, or `none`."));
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => {
				cfg.birthday = { ...(cfg.birthday || {}), roleStyle };
				return cfg;
			});
			return message.reply(hop(`🐰 Role style is ${roleStyle}.`, { egg: true }));
		}
		if (action === "role") {
			const id = snowflake(args[1]);
			if (!id) return message.reply(hop("🥕 Mention the role to wear on the birthday."));
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => {
				cfg.birthday = { ...(cfg.birthday || {}), birthdayRoleId: id };
				return cfg;
			});
			return message.reply(hop("🐰 That role is the birthday ears for the day.", { egg: true }));
		}
		if (action === "allow" || action === "deny" || action === "unallow" || action === "undeny") {
			const kind = args[1];
			const id = snowflake(args[2]);
			if ((kind !== "user" && kind !== "role") || !id) return message.reply(hop("🥕 Usage: `sobday allow user @bunny` or `sobday deny role @role`."));
			const adding = action === "allow" || action === "deny";
			const key = `${action.startsWith("un") ? action.slice(2) : action}${kind === "user" ? "UserIds" : "RoleIds"}`;
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => {
				cfg.birthday = cfg.birthday || {};
				const set = new Set(cfg.birthday[key] || []);
				if (adding) set.add(id);
				else set.delete(id);
				cfg.birthday[key] = [...set];
				return cfg;
			});
			return message.reply(hop("🐰 Birthday list updated. Denied bunnies skip the announcement and the day role.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `show`, `hour`, `style`, `role`, `allow`, or `deny`."));
	},
};
