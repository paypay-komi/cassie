// Helpers shared by the panels that mirror c.levelmod.

const { pick, keysOf } = require("./helpers");

function ensure(ctx) {
	return ctx.prisma.levelmodGuild.upsert({ where: { guildId: ctx.guildId }, create: { guildId: ctx.guildId }, update: {} });
}

// A form over columns of LevelmodGuild, gated like the settings commands.
function levelmodForm({ fields, before, ...rest }) {
	const keys = keysOf(fields);
	return {
		perms: ["ManageGuild"],
		...rest,
		fields,
		async load(ctx) {
			return pick(await ensure(ctx), keys);
		},
		async save(ctx, values, previous) {
			const data = before ? await before(ctx, { ...values }, previous) : values;
			await ensure(ctx);
			await ctx.prisma.levelmodGuild.update({ where: { guildId: ctx.guildId }, data });
		},
	};
}

// Same people the levelmod mod commands accept.
function modGate(ctx) {
	const ok = ["ModerateMembers", "BanMembers", "ManageMessages", "ManageRoles"].some((p) => ctx.can(p)) || ctx.modRole;
	return ok ? null : "You need a moderation permission or a moderator role to use this.";
}

function messagesGate(ctx) {
	const ok = ctx.can("ManageGuild") || ctx.can("ManageMessages") || ctx.modRole;
	return ok ? null : "You need Manage Messages or a staff role to use this.";
}

module.exports = { ensure, levelmodForm, modGate, messagesGate };
