const { f, fail } = require("../fields");
const { memberName, user, when, pick, keysOf, commandAction } = require("../helpers");
const logic = require("../../econ/logic");
const store = require("../../econ/store");
const cat = require("../../econ/catalog");

const MAX = 2_147_483_647;
const money = (key, label, opts = {}) => f.number(key, label, { min: 0, max: 1_000_000_000, ...opts });

async function econGuild(ctx) {
	const row = await ctx.prisma.econGuildConfig.findUnique({ where: { guildId: ctx.guildId } });
	return row ? store.guildFromRow(row) : logic.blankGuild(ctx.guildId);
}

// Update only this guild's burrow-economy row.
async function editEconGuild(ctx, fn) {
	const g = await econGuild(ctx);
	const result = await fn(g);
	const data = store.guildToData(g);
	await ctx.prisma.econGuildConfig.upsert({
		where: { guildId: ctx.guildId },
		update: data,
		create: { guildId: ctx.guildId, ...data },
	});
	require("../../../events/econChat").invalidate?.();
	return result;
}

function log(list, row) {
	list.push({ at: Date.now(), ...row });
	if (list.length > 25) list.splice(0, list.length - 25);
}

function serverForm(id, title, description, fields, before) {
	return {
		id,
		title,
		description,
		group: "Server currency",
		commands: ["economy config"],
		perms: ["ManageGuild"],
		fields,
		async load(ctx) {
			const row = await ctx.db.economy.getConfig(ctx.guildId);
			const out = pick(row, keysOf(fields));
			if (out.economyChannel) out.economyChannel = out.economyChannel.replace(/[<#>]/g, "");
			return out;
		},
		async save(ctx, values) {
			if (before) before(values);
			await ctx.db.economy.updateConfig(ctx.guildId, values);
		},
	};
}

function econForm(id, title, description, commands, fields, extra = {}) {
	return {
		id,
		title,
		description,
		commands,
		group: "Activities & codes",
		perms: ["ManageGuild"],
		fields,
		async load(ctx) {
			return pick(await econGuild(ctx), keysOf(fields));
		},
		async save(ctx, values) {
			await editEconGuild(ctx, (g) => Object.assign(g, values));
		},
		...extra,
	};
}

const personaFields = [
	f.text("name", "Name", { required: true, minLength: 2, maxLength: 24, pattern: /^[\w\s'-]+$/, patternHint: "Name can only use letters, numbers, spaces, apostrophes and dashes." }),
	f.channel("channelId", "Channel", { required: true }),
	f.textarea("personality", "Personality", { required: true, maxLength: 300, placeholder: "Cheerful gardener who loves carrots" }),
	f.toggle("welcome", "Welcome new members", { default: true }),
];

module.exports = {
	id: "economy",
	sections: [
		serverForm("currency", "Currency", "Name and availability of this server's currency.", [
			f.toggle("enabled", "Economy enabled", { hint: "Turn off to pause earning, paying, gambling and the shop." }),
			f.text("currencyName", "Currency name", { required: true, maxLength: 40 }),
			f.text("currencyNamePlural", "Plural name", { required: true, maxLength: 40 }),
			f.text("currencySymbol", "Symbol", { required: true, maxLength: 60 }),
			f.number("taxRate", "Transfer tax", { min: 0, max: 100, unit: "%", help: "Taken from each payment between members and removed from circulation." }),
			f.channel("economyChannel", "Economy channel", { placeholder: "Any channel", help: "Limit economy commands to one channel." }),
		]),
		serverForm("daily", "Daily reward", "What members get from the daily command.", [
			money("dailyBase", "Base reward"),
			money("dailyStreakBonus", "Bonus per streak day"),
			money("dailyCap", "Maximum reward"),
			f.number("streakResetDays", "Days between claims", { min: 1, max: 365, unit: "days" }),
		]),
		serverForm(
			"work",
			"Work",
			"Earnings and cooldown for the work command.",
			[
				money("workMin", "Minimum pay"),
				money("workMax", "Maximum pay"),
				f.duration("workCooldown", "Cooldown", { min: 0, max: 30 * 86400 }),
				money("workStreakBonus", "Bonus per streak"),
				f.duration("workStreakDecayInterval", "Streak decay", { min: 1, max: 30 * 86400, help: "The work streak drops by one for each interval a member waits." }),
			],
			(v) => {
				if (v.workMin > v.workMax) fail("Minimum pay cannot be higher than maximum pay.");
			},
		),
		{
			id: "balances",
			title: "Member balances",
			description: "The richest members and tools to adjust balances.",
			group: "Server currency",
			commands: ["economy balance", "economy give", "economy take", "economy set", "leaderboard", "balance"],
			perms: ["ManageGuild"],
			empty: "Nobody has a balance yet.",
			async items(ctx) {
				const config = await ctx.db.economy.getConfig(ctx.guildId);
				const rows = await ctx.db.economy.getLeaderboard(ctx.guildId, 25);
				return rows.map((r, i) => ({
					id: r.userId,
					title: `${i + 1}. ${memberName(ctx, r.userId)}`,
					meta: `${config.currencySymbol} ${r.balance.toLocaleString()} · earned ${r.totalEarned.toLocaleString()} · spent ${r.totalSpent.toLocaleString()}`,
				}));
			},
			actions: [
				{
					id: "adjust",
					label: "Adjust a balance",
					button: "Apply",
					fields: [
						f.member("userId", "Member", { required: true }),
						f.select("op", "Change", { options: [["add", "Add"], ["remove", "Remove"], ["set", "Set exactly"]], default: "add" }),
						f.number("amount", "Amount", { min: 0, max: MAX }),
					],
					async run(ctx, v) {
						const econ = ctx.db.economy;
						await econ.getConfig(ctx.guildId);
						const current = await econ.getBalance(ctx.guildId, v.userId);
						if (v.op === "add" && current + v.amount > MAX) fail(`That would go over the maximum balance of ${MAX.toLocaleString()}.`);
						if (v.op === "remove" && v.amount > current) fail(`That member only has ${current.toLocaleString()}.`);
						if (v.op === "set") await econ.setBalance(ctx.guildId, v.userId, v.amount, "Admin set");
						if (v.op === "add") await econ.addBalance(ctx.guildId, v.userId, v.amount, "admin_add", "Admin add");
						if (v.op === "remove") await econ.removeBalance(ctx.guildId, v.userId, v.amount, "admin_remove", "Admin remove");
						const next = await econ.getBalance(ctx.guildId, v.userId);
						return `${memberName(ctx, v.userId)} now has ${next.toLocaleString()}.`;
					},
				},
				{
					id: "lookup",
					label: "Look up a member",
					button: "Show balance",
					fields: [f.member("userId", "Member", { required: true, anyUser: true })],
					async run(ctx, v) {
						const config = await ctx.db.economy.getConfig(ctx.guildId);
						const balance = await ctx.db.economy.getBalance(ctx.guildId, v.userId);
						const rank = await ctx.db.economy.getRank(ctx.guildId, v.userId);
						return { reply: `${user(v.userId)} has ${config.currencySymbol} **${balance.toLocaleString()}**${rank ? ` (rank #${rank})` : ""}.` };
					},
				},
			],
		},
		{
			id: "reset",
			title: "Reset economy",
			description: "Delete every balance, transaction and economy setting in this server.",
			group: "Server currency",
			commands: ["economy reset"],
			perms: ["Administrator"],
			actions: [
				{
					id: "reset",
					label: "Reset the whole economy",
					button: "Reset economy",
					danger: true,
					confirm: "This permanently deletes all balances and resets the economy settings.",
					fields: [f.text("confirm", 'Type "reset" to confirm', { required: true, pattern: /^reset$/i, patternHint: 'Type "reset" to confirm.' })],
					async run(ctx) {
						await ctx.db.economy.getConfig(ctx.guildId);
						await ctx.db.economy.resetGuild(ctx.guildId);
						return { message: "The economy was reset.", reload: true };
					},
				},
			],
		},
		{
			id: "shopadmin",
			title: "Shop administration",
			description: "A separate shop prefix and members who cannot use the shop.",
			group: "Shop admin",
			commands: ["shopadmin"],
			perms: ["ManageGuild"],
			fields: [
				f.text("shopPrefix", "Shop prefix", { maxLength: 12, placeholder: "Off", help: "A 2-12 character prefix that runs shop commands, for example s!buy apple." }),
				f.members("shopBans", "Banned from the shop", { anyUser: true, maxItems: 200 }),
			],
			async load(ctx) {
				return pick(await econGuild(ctx), ["shopPrefix", "shopBans"]);
			},
			async save(ctx, v) {
				if (v.shopPrefix && !logic.validPrefix(v.shopPrefix)) {
					fail("Shop prefix must be 2-12 letters, numbers or ! ? . ~ + - and cannot be c.");
				}
				await editEconGuild(ctx, (g) => {
					g.shopPrefix = v.shopPrefix;
					for (const id of v.shopBans) if (!g.shopBans.includes(id)) log(g.shopLog, { userId: ctx.userId, op: "ban", target: id });
					for (const id of g.shopBans) if (!v.shopBans.includes(id)) log(g.shopLog, { userId: ctx.userId, op: "unban", target: id });
					g.shopBans = v.shopBans;
				});
			},
			actions: [
				{
					id: "coins",
					label: "Give or take server coins",
					description: "Recorded in the shop log.",
					button: "Apply",
					fields: [
						f.select("op", "Change", { options: [["give", "Give"], ["take", "Take"]], default: "give" }),
						f.number("amount", "Amount", { min: 1, max: MAX }),
						f.member("userId", "Member", { required: true }),
					],
					async run(ctx, v) {
						const econ = ctx.db.economy;
						await econ.getConfig(ctx.guildId);
						const current = await econ.getBalance(ctx.guildId, v.userId);
						if (v.op === "give") {
							if (current + v.amount > MAX) fail(`That would go over the maximum balance of ${MAX.toLocaleString()}.`);
							await econ.addBalance(ctx.guildId, v.userId, v.amount, "shopadmin", "Shop admin gift");
						} else {
							if (v.amount > current) fail(`That member only has ${current.toLocaleString()}.`);
							await econ.removeBalance(ctx.guildId, v.userId, v.amount, "shopadmin", "Shop admin take");
						}
						await editEconGuild(ctx, (g) => log(g.shopLog, { userId: ctx.userId, op: v.op, target: v.userId, amount: v.amount }));
						return `${memberName(ctx, v.userId)} now has ${(await econ.getBalance(ctx.guildId, v.userId)).toLocaleString()}.`;
					},
				},
				{
					id: "member",
					label: "Inspect a member",
					button: "Inspect",
					fields: [f.member("userId", "Member", { required: true })],
					async run(ctx, v) {
						const g = await econGuild(ctx);
						const balance = await ctx.db.economy.getBalance(ctx.guildId, v.userId);
						return { reply: `${user(v.userId)} has **${balance.toLocaleString()}** and is ${g.shopBans.includes(v.userId) ? "**banned** from the shop" : "allowed to use the shop"}.` };
					},
				},
			],
		},
		{
			id: "shoplog",
			title: "Shop log",
			description: "The latest shop administration changes.",
			group: "Shop admin",
			commands: ["shopadmin log"],
			perms: ["ManageGuild"],
			empty: "No shop changes yet.",
			async items(ctx) {
				const g = await econGuild(ctx);
				return g.shopLog
					.slice()
					.reverse()
					.map((r, i) => ({
						id: String(i),
						title: `${r.op} ${memberName(ctx, r.target)}${r.amount ? ` · ${r.amount}` : ""}`,
						meta: `By ${user(r.userId)} · ${when(r.at)}`,
					}));
			},
		},
		econForm("notices", "Announcements", "Where economy news is posted in this server.", ["econlevel", "buffnotice", "babel"], [
			f.channel("levelChannelId", "Hop level-ups", { placeholder: "Off" }),
			f.channel("buffChannelId", "Buff announcements", { placeholder: "Off" }),
			f.role("buffRoleId", "Buff role", { placeholder: "None", assignable: true, help: "Given to members while their buff is active." }),
			f.channel("babelChannelId", "Tower of Babel unlocks", { placeholder: "Off" }),
		]),
		{
			id: "featured",
			title: "Featured job",
			description: "Override today's featured profession. It resets at midnight UTC.",
			group: "Activities & codes",
			commands: ["jobs feature"],
			perms: ["ManageGuild"],
			fields: [f.select("featuredJob", "Today's featured job", { nullable: true, placeholder: "Automatic", options: cat.JOBS.map((j) => [j.id, j.name]) })],
			async load(ctx) {
				const g = await econGuild(ctx);
				return { featuredJob: g.featuredDay === logic.dayKey(Date.now()) ? g.featuredJob : null };
			},
			async save(ctx, v) {
				await editEconGuild(ctx, (g) => {
					g.featuredJob = v.featuredJob;
					g.featuredDay = v.featuredJob ? logic.dayKey(Date.now()) : "";
				});
			},
		},
		{
			id: "stash",
			title: "Community stash",
			description: "Shared items and the roles allowed to take from them.",
			group: "Activities & codes",
			commands: ["serverstash"],
			perms: ["ManageGuild"],
			fields: [f.roles("storageRoleIds", "Roles that can take items", { placeholder: "Only managers" })],
			async note(ctx) {
				const g = await econGuild(ctx);
				const rows = Object.entries(g.storage).map(([id, qty]) => `${cat.ITEMS[id]?.name || id} × ${qty}`);
				const recent = g.storageLog
					.slice(-5)
					.reverse()
					.map((r) => `${user(r.userId)} ${r.op} ${r.qty} ${cat.ITEMS[r.itemId]?.name || r.itemId}`);
				return `**Stored:** ${rows.join(", ") || "nothing yet"}${recent.length ? `\n**Recent:**\n${recent.join("\n")}` : ""}`;
			},
			async load(ctx) {
				return { storageRoleIds: (await econGuild(ctx)).storageRoleIds };
			},
			async save(ctx, v) {
				await editEconGuild(ctx, (g) => {
					g.storageRoleIds = v.storageRoleIds;
				});
			},
			actions: [
				commandAction({
					id: "move",
					label: "Deposit or take items",
					button: "Move items",
					fields: [
						f.select("op", "Action", { options: [["deposit", "Deposit from your pouch"], ["take", "Take into your pouch"]], default: "deposit" }),
						f.select("item", "Item", { required: true, options: Object.entries(cat.ITEMS).map(([id, i]) => [id, i.name || id]) }),
						f.number("qty", "Quantity", { min: 1, max: 1_000_000, default: 1 }),
					],
					build: (v) => `serverstash ${v.op} ${v.item} ${v.qty}`,
					mode: "private",
				}),
			],
		},
		{
			id: "codes",
			title: "Promo codes",
			description: "Codes members of this server can redeem for server currency with claimcode.",
			group: "Activities & codes",
			commands: ["claimcode"],
			perms: ["ManageGuild"],
			createLabel: "Create code",
			empty: "No promo codes yet.",
			fields: [
				f.text("code", "Code", { required: true, minLength: 3, maxLength: 32, pattern: /^[A-Za-z0-9]+$/, patternHint: "Codes can only use letters and numbers." }),
				f.number("carrots", "Reward", { min: 1, max: 1_000_000_000 }),
				f.number("maxUses", "Uses", { min: 1, max: 1_000_000, default: 1 }),
			],
			async items(ctx) {
				const [rows, config] = await Promise.all([
					ctx.prisma.econPromoCode.findMany({ where: { guildId: ctx.guildId }, orderBy: { code: "asc" } }),
					ctx.db.economy.getConfig(ctx.guildId),
				]);
				return rows.map((r) => {
					const reward = `${r.carrots.toLocaleString()} ${r.carrots === 1 ? config.currencyName : config.currencyNamePlural}`;
					return { id: r.code, title: r.code, meta: r.maxUses ? `${reward} · ${r.uses}/${r.maxUses} used` : `${reward} · disabled` };
				});
			},
			async create(ctx, v) {
				const code = v.code.toUpperCase();
				if (await ctx.prisma.econPromoCode.findUnique({ where: { code } })) fail("That code is already taken.", 409);
				await ctx.prisma.econPromoCode.create({ data: { code, guildId: ctx.guildId, carrots: v.carrots, maxUses: v.maxUses, createdBy: ctx.userId } });
				return `Created code ${code}.`;
			},
			removeLabel: "Disable",
			// Keep the row so earlier claims stay recorded.
			remove: (ctx, item) => ctx.prisma.econPromoCode.update({ where: { code: item.id }, data: { maxUses: 0 } }).then(() => `Code ${item.id} disabled.`),
			actions: [
				commandAction({
					id: "redeem",
					label: "Redeem a code",
					button: "Redeem",
					fields: [f.text("code", "Code", { required: true, maxLength: 32, pattern: /^[A-Za-z0-9]+$/, patternHint: "Codes can only use letters and numbers." })],
					build: (v) => `claimcode ${v.code}`,
					mode: "private",
				}),
			],
		},
		econForm("mentionbot", "Mention chatbot", "Cassie chats back when someone mentions her.", ["mentionbot"], [
			f.toggle("chatbotOn", "Reply to mentions"),
			f.textarea("chatbotPersona", "Persona", { maxLength: 400, empty: "", placeholder: "Leave blank for Cassie's usual voice" }),
		], { group: "AI chat" }),
		{
			id: "personas",
			title: "Channel personas",
			description: "Up to three characters that answer when their name is said in a channel.",
			group: "AI chat",
			commands: ["aipersona"],
			perms: ["ManageGuild"],
			createLabel: "Add persona",
			empty: "No personas yet.",
			fields: personaFields,
			async items(ctx) {
				const g = await econGuild(ctx);
				return g.personas.map((p) => ({
					id: p.id,
					title: p.name,
					meta: `<#${p.channelId}> · ${p.personality}`,
					values: pick(p, keysOf(personaFields)),
				}));
			},
			async create(ctx, v) {
				await editEconGuild(ctx, (g) => {
					if (g.personas.length >= 3) fail("This server already has 3 personas.");
					if (g.personas.some((p) => p.name.toLowerCase() === v.name.toLowerCase())) fail("A persona with that name already exists.");
					g.personas.push({ id: `p${Date.now()}`, ...v });
				});
			},
			async update(ctx, item, v) {
				await editEconGuild(ctx, (g) => {
					if (g.personas.some((p) => p.id !== item.id && p.name.toLowerCase() === v.name.toLowerCase())) fail("A persona with that name already exists.");
					Object.assign(g.personas.find((p) => p.id === item.id), v);
				});
			},
			async remove(ctx, item) {
				await editEconGuild(ctx, (g) => {
					g.personas = g.personas.filter((p) => p.id !== item.id);
				});
			},
		},
	],
};
