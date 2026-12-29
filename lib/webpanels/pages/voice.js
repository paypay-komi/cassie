const { f, fail } = require("../fields");
const { chan, channelName, guildForm, commandAction } = require("../helpers");
const { REGIONS, hashPassword } = require("../../utility/voiceGate");

const REGION_NAMES = { auto: "Automatic", hongkong: "Hong Kong", southafrica: "South Africa" };
const regionName = (r) => REGION_NAMES[r] || r.split("-").map((w) => (w === "us" ? "US" : w[0].toUpperCase() + w.slice(1))).join(" ");

const key = (ctx, channelId) => ({ guildId_channelId: { guildId: ctx.guildId, channelId } });

// Mirror the access lists onto the channel's own permission overwrites.
async function syncAccess(channel, before, after) {
	const old = new Map();
	for (const id of before.allowUserIds || []) old.set(id, true);
	for (const id of before.denyUserIds || []) old.set(id, false);
	const next = new Map();
	for (const id of after.allowUserIds) next.set(id, true);
	for (const id of after.denyUserIds) next.set(id, false);
	let failed = 0;
	for (const id of old.keys()) {
		if (!next.has(id)) await channel.permissionOverwrites.delete(id).catch(() => failed++);
	}
	for (const [id, allow] of next) {
		if (old.get(id) !== allow) await channel.permissionOverwrites.edit(id, { Connect: allow }).catch(() => failed++);
	}
	return failed;
}

async function saveGate(ctx, channelId, v) {
	if (v.waitingChannelId === channelId) fail("The waiting room must be a different voice channel.");
	if (v.allowUserIds.some((id) => v.denyUserIds.includes(id))) fail("A member cannot be both allowed and denied.");
	const channel = ctx.guild.channels.cache.get(channelId);
	if (!channel) fail("That voice channel no longer exists.", 404);
	const before = (await ctx.prisma.utilityVoiceGate.findUnique({ where: key(ctx, channelId) })) || {};
	const data = {
		waitingChannelId: v.waitingChannelId,
		region: v.region === "auto" ? null : v.region,
		allowUserIds: v.allowUserIds,
		denyUserIds: v.denyUserIds,
	};
	if (v.password) data.passwordHash = hashPassword(v.password);
	await ctx.prisma.utilityVoiceGate.upsert({ where: key(ctx, channelId), create: { guildId: ctx.guildId, channelId, ...data }, update: data });
	const warnings = [];
	if ((before.region || null) !== data.region) {
		await channel.setRTCRegion(data.region).catch(() => warnings.push("Discord did not accept the new region."));
	}
	const failed = await syncAccess(channel, before, data);
	if (failed) warnings.push(`${failed} channel permission${failed === 1 ? "" : "s"} could not be updated.`);
	return warnings.length ? { message: "Saved.", warning: warnings.join(" ") } : "Saved.";
}

module.exports = {
	id: "voice",
	sections: [
		{
			id: "gates",
			title: "Voice channel access",
			description: "Add a password, a waiting room, a region or an allow and deny list to a voice channel.",
			commands: ["vcpass", "waitingroom", "vcregion"],
			perms: ["ManageChannels"],
			botPerms: ["ManageChannels", "MoveMembers"],
			createLabel: "Set up a voice channel",
			removeLabel: "Clear all rules",
			empty: "No voice channels have access rules yet.",
			fields: [
				f.channel("channelId", "Voice channel", { required: true, channelTypes: [2], createOnly: true }),
				f.password("password", "Password", { minLength: 3, maxLength: 100, placeholder: "Optional", hint: "Members use vcpass knock with this password to get in. When editing, leave it blank to keep the current password." }),
				f.channel("waitingChannelId", "Waiting room", { channelTypes: [2], placeholder: "None", help: "Members who join the waiting room ask to be let into this channel." }),
				f.select("region", "Region", { options: REGIONS.map((r) => [r, regionName(r)]), default: "auto" }),
				f.members("allowUserIds", "Allowed members", { anyUser: true, hint: "When this list is not empty, only these members and staff can join." }),
				f.members("denyUserIds", "Denied members", { anyUser: true }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.utilityVoiceGate.findMany({ where: { guildId: ctx.guildId } });
				return rows.map((g) => ({
					id: g.channelId,
					title: channelName(ctx, g.channelId).replace(/^#/, ""),
					badge: g.passwordHash ? "Password" : undefined,
					meta: [
						g.waitingChannelId ? `Waiting room ${chan(g.waitingChannelId)}` : null,
						`Region: ${regionName(g.region || "auto")}`,
						`${g.allowUserIds.length} allowed`,
						`${g.denyUserIds.length} denied`,
					].filter(Boolean).join(" · "),
					actions: g.passwordHash ? ["clearpass"] : [],
					values: { channelId: g.channelId, password: "", waitingChannelId: g.waitingChannelId, region: g.region || "auto", allowUserIds: g.allowUserIds, denyUserIds: g.denyUserIds },
				}));
			},
			async create(ctx, v) {
				if (await ctx.prisma.utilityVoiceGate.findUnique({ where: key(ctx, v.channelId) })) fail("That channel is already set up. Edit it instead.", 409);
				return saveGate(ctx, v.channelId, v);
			},
			update: (ctx, item, v) => saveGate(ctx, item.id, v),
			async remove(ctx, item) {
				const channel = ctx.guild.channels.cache.get(item.id);
				if (channel) {
					await syncAccess(channel, item.values, { allowUserIds: [], denyUserIds: [] });
					if (item.values.region !== "auto") await channel.setRTCRegion(null).catch(() => {});
				}
				await ctx.prisma.utilityVoiceGate.delete({ where: key(ctx, item.id) });
				return "Access rules cleared.";
			},
			itemActions: [
				{
					id: "clearpass",
					label: "Remove password",
					confirm: "Remove the password from this voice channel?",
					async run(ctx, _v, item) {
						await ctx.prisma.utilityVoiceGate.update({ where: key(ctx, item.id), data: { passwordHash: null } });
						return "Password removed.";
					},
				},
			],
		},
		guildForm({
			id: "paidvc",
			title: "Paid voice channels",
			description: "Members can spend server coins to open their own temporary voice channel.",
			commands: ["paidvc"],
			perms: ["ManageGuild"],
			botPerms: ["ManageChannels"],
			model: "utilityPaidVoice",
			defaults: { cost: 0 },
			fields: [
				f.number("cost", "Price", { min: 0, max: 1_000_000, unit: "coins", hint: "0 turns paid voice channels off." }),
				f.channel("categoryId", "Category", { channelTypes: [4], placeholder: "No category" }),
			],
			before: (ctx, v) => ({ ...v, enabled: v.cost > 0 }),
			async note(ctx) {
				const config = await ctx.db.economy.getConfig(ctx.guildId);
				return config?.enabled ? null : "The economy is off, so members cannot buy voice channels yet.";
			},
			actions: [
				commandAction({
					id: "open",
					label: "Buy a voice channel for yourself",
					description: "Available once a price is saved.",
					button: "Buy",
					confirm: "Spend your coins on a voice channel?",
					fields: [f.text("name", "Channel name", { maxLength: 80, placeholder: "Optional" })],
					build: (v) => `paidvc open${v.name ? ` ${v.name}` : ""}`,
				}),
			],
		}),
	],
};
