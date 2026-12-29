const { f, fail } = require("../fields");
const { chan, role, when, pick, keysOf, channelName, duration, commandAction } = require("../helpers");
const runtime = require("../../serverops/runtime");
const alerts = require("../../serverops/alerts");
const counters = require("../../serverops/counters");
const logging = require("../../serverops/logging");
const automation = require("../../serverops/automation");
const script = require("../../serverops/script");
const steps = require("../../serverops/steps");
const cache = require("../../serverops/cache");

const ANY_CHANNEL = [0, 2, 4, 5];
const pretty = (s) => s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const nameField = (label) =>
	f.text("name", label, {
		required: true,
		lower: true,
		maxLength: 32,
		createOnly: true,
		pattern: /^[a-z0-9_-]+$/,
		patternHint: "Use only letters, numbers, - and _.",
	});

const ALERT_LABELS = {
	youtube: "YouTube uploads",
	kick: "Kick live streams",
	bluesky: "Bluesky posts",
	reddit: "Reddit posts",
	anime: "Anime episodes",
	animenews: "Anime news",
	recommend: "Daily recommendation",
	critter: "Animal pictures",
};

const alertFields = [
	f.select("kind", "Source", { createOnly: true, options: alerts.SUPPORTED.map((k) => [k, ALERT_LABELS[k] || k]) }),
	f.text("target", "Target", {
		required: true,
		maxLength: 120,
		createOnly: true,
		help: "YouTube channel ID (UC…), Kick or Bluesky handle, subreddit, anime title, or cat/bunny for animal pictures. For news and recommendations any label works.",
	}),
	f.channel("channelId", "Post in", { required: true }),
	f.number("everyMin", "Check every", { min: 5, max: 1440, default: 30, unit: "minutes" }),
	f.role("pingRoleId", "Ping role", { placeholder: "No ping" }),
	f.text("displayName", "Display name", { maxLength: 80, placeholder: "Optional" }),
	f.url("avatarUrl", "Avatar link", { placeholder: "https://…", hint: "Shown next to the display name." }),
	f.toggle("showViewers", "Show viewer counts", { hint: "Used for Kick live streams." }),
	f.toggle("enabled", "Enabled", { default: true }),
];

const reactFields = [
	f.emoji("emoji", "Emoji", { required: true, default: "👍" }),
	f.text("trigger", "Trigger word", { required: true, lower: true, maxLength: 60 }),
	f.channels("channelIds", "Only in these channels", { placeholder: "Every channel", channelTypes: [0, 2, 5] }),
	f.roles("roleIds", "Only for these roles", { placeholder: "Everyone" }),
];

const counterFields = [
	f.channel("channelId", "Channel to rename", { required: true, createOnly: true, channelTypes: ANY_CHANNEL, help: "Voice channels work best. Discord limits how often a channel can be renamed." }),
	f.select("kind", "What to count", { options: counters.ALL_KINDS.map((k) => [k, k === "static" ? "Manual number" : k === "goal" ? "Goal with milestones" : pretty(k)]) }),
	f.role("roleId", "Role", { required: true, showIf: { kind: ["with_role", "without_role"] } }),
	f.text("milestones", "Milestones", { required: true, showIf: { kind: "goal" }, placeholder: "100, 250, 500", hint: "Comma-separated goals. The counter moves to the next one automatically." }),
	f.number("count", "Current value", { min: 0, max: 1_000_000_000, default: 0, showIf: { kind: ["goal", "static"] } }),
	f.text("template", "Name template", { maxLength: 100, placeholder: "Automatic", help: "Use {count}, and {goal} or {left} for goal counters." }),
	f.toggle("enabled", "Enabled", { default: true }),
];

function counterData(v) {
	const template = v.template || (v.kind === "goal" ? "{count}/{goal} members" : v.kind === "static" ? "{count}" : `{count} ${v.kind.replaceAll("_", " ")}`);
	if (!template.includes("{count}") && !template.includes("{goal}")) fail("The name template needs {count} or {goal}.");
	let milestones = [];
	if (v.kind === "goal") {
		milestones = v.milestones.split(",").map((n) => Number(n.trim()));
		if (!milestones.length || milestones.some((n) => !Number.isInteger(n) || n <= 0 || n > 1_000_000_000)) {
			fail("Milestones must be positive whole numbers separated by commas.");
		}
	}
	return { kind: v.kind, roleId: v.roleId || null, milestones, count: v.count ?? 0, template, enabled: v.enabled };
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const scheduleFields = [
	f.select("mode", "Repeat", { options: [["interval", "Every so often"], ["weekly", "On set days"]], default: "interval" }),
	f.number("intervalMin", "Every", { min: 5, max: 10080, default: 60, unit: "minutes", showIf: { mode: "interval" } }),
	f.multi("weekdays", "Days (UTC)", { options: DAYS.map((d, i) => [i, d]), minItems: 1, showIf: { mode: "weekly" } }),
	f.text("clock", "Time (UTC)", { required: true, default: "09:00", pattern: /^([01]?\d|2[0-3]):[0-5]\d$/, patternHint: "Enter a 24-hour time like 09:30.", showIf: { mode: "weekly" } }),
	f.channels("channelIds", "Channels", { minItems: 1, maxItems: automation.MAX_CHANNELS }),
	f.textarea("content", "Message", { required: true, maxLength: 1800 }),
	f.toggle("enabled", "Enabled", { default: true }),
];

function scheduleData(v) {
	const weekly = v.mode === "weekly";
	const [hour, minute] = weekly ? v.clock.split(":").map(Number) : [null, null];
	const timing = {
		intervalMin: weekly ? null : v.intervalMin,
		weekdays: weekly ? v.weekdays.map(Number).sort() : [],
		hour,
		minute,
	};
	const nextRun = automation.nextRun({ ...timing, from: new Date() });
	if (!nextRun) fail("Could not work out the next run time.");
	return { ...timing, channelIds: v.channelIds, content: v.content, enabled: v.enabled, nextRun };
}

const scriptFields = [
	nameField("Command name"),
	f.textarea("body", "Script", {
		required: true,
		maxLength: 2000,
		rows: 6,
		placeholder: "say Hi {user}\nmath 1+1",
		hint: "One step per line: say, embed title|text|footer, pick a|b, math, if/else/end. Variables: {user}, {mention}, {channel}, {guild}, {math:1+1}, {pick:a|b}, {memory:key}.",
	}),
	f.duration("cooldownSec", "Cooldown", { min: 0, max: 86400, default: 0 }),
	f.select("permission", "Required permission", {
		nullable: true,
		placeholder: "None",
		options: [["manageGuild", "Manage Server"], ["manageMessages", "Manage Messages"], ["administrator", "Administrator"]],
	}),
	f.toggle("nsfw", "Only in age-restricted channels"),
	f.toggle("enabled", "Enabled", { default: true }),
	f.roles("allowRoles", "Allowed roles", { placeholder: "Everyone" }),
	f.roles("denyRoles", "Blocked roles"),
	f.channels("allowChannels", "Allowed channels", { placeholder: "Every channel", channelTypes: [0, 2, 5] }),
	f.channels("denyChannels", "Blocked channels", { channelTypes: [0, 2, 5] }),
	f.members("allowUsers", "Allowed members", { placeholder: "Everyone", anyUser: true }),
	f.members("denyUsers", "Blocked members", { anyUser: true }),
	f.roles("addRoles", "Give these roles when run", { assignable: true }),
	f.roles("removeRoles", "Remove these roles when run", { assignable: true }),
	f.emoji("react", "React to the command", { placeholder: "None" }),
	f.number("purge", "Delete recent messages", { min: 0, max: 20, default: 0, unit: "messages" }),
	f.channel("redirect", "Announce in another channel"),
	f.toggle("deleteTrigger", "Delete the command message"),
];
const REQ_LISTS = ["allowRoles", "denyRoles", "allowChannels", "denyChannels", "allowUsers", "denyUsers"];

function scriptData(v) {
	const check = script.runScript(v.body, { username: "user", random: () => 0 });
	if (!check.ok) fail(`The script has a problem (${check.error}${check.line ? `: ${check.line}` : ""}).`);
	const requirements = { permission: v.permission, nsfw: v.nsfw };
	for (const k of REQ_LISTS) requirements[k] = v[k];
	return {
		body: v.body,
		cooldownSec: v.cooldownSec,
		nsfw: v.nsfw,
		enabled: v.enabled,
		requirements,
		effects: {
			addRoles: v.addRoles,
			removeRoles: v.removeRoles,
			react: v.react,
			purge: v.purge,
			redirect: v.redirect,
			deleteTrigger: v.deleteTrigger,
		},
	};
}

function registerScript(ctx, name) {
	cache.rememberScript(name);
	ctx.client.textCommands?.set(name, runtime.scriptCommand(name));
}

// Turn compiled macro steps back into the text the editor shows.
function stepsToText(list) {
	const out = [];
	for (const s of list || []) {
		if (s.op === "send") out.push(`send ${s.text}`);
		else if (s.op === "addrole" || s.op === "removerole") out.push(`${s.op} ${s.roleId}`);
		else if (s.op === "coins") out.push(`coins ${s.amount}`);
		else if (s.op === "memory") out.push(`memory set ${s.key} ${s.value}`);
		else if (s.op === "random") out.push(`random ${(s.options || []).join(" | ")}`);
		else if (s.op === "if") {
			out.push(`if ${s.cond}`, stepsToText(s.then));
			if (s.else?.length) out.push("else", stepsToText(s.else));
			out.push("end");
		} else if (s.op === "repeat") out.push(`repeat ${s.times}`, stepsToText(s.steps), "end");
	}
	return out.filter(Boolean).join("\n");
}

function checkStepRoles(ctx, list) {
	for (const s of list || []) {
		if ((s.op === "addrole" || s.op === "removerole") && !ctx.guild.roles.cache.has(s.roleId)) {
			fail(`${s.op} needs the ID of a role in this server.`);
		}
		checkStepRoles(ctx, s.then);
		checkStepRoles(ctx, s.else);
		checkStepRoles(ctx, s.steps);
	}
}

const macroFields = [
	nameField("Macro name"),
	f.textarea("steps", "Steps", {
		required: true,
		maxLength: 2000,
		rows: 6,
		placeholder: "send Hello {user}\ncoins 5",
		hint: "One step per line: send, addrole <role id>, removerole <role id>, coins, memory set key value, random a|b, if … else … end, repeat n … end.",
	}),
	f.text("buttonKey", "Button key", {
		lower: true,
		maxLength: 32,
		pattern: /^[a-z0-9_-]+$/,
		patternHint: "Button key can only use letters, numbers, - and _.",
		help: "A bot button with custom ID serverops:fn:<key> runs this macro.",
	}),
	f.toggle("enabled", "Enabled", { default: true }),
];

function macroData(ctx, v) {
	const compiled = steps.compileSteps(v.steps);
	if (!compiled.ok) fail(`Could not read that step (${compiled.error}${compiled.line ? `: ${compiled.line}` : ""}).`);
	checkStepRoles(ctx, compiled.steps);
	return { steps: compiled.steps, buttonKey: v.buttonKey, enabled: v.enabled };
}

const removeRow = (model) => async (ctx, item) => {
	await ctx.prisma[model].deleteMany({ where: { id: item.id, guildId: ctx.guildId } });
};
const updateRow = (model) => async (ctx, item, v) => {
	await ctx.prisma[model].update({ where: { id: item.id }, data: v });
};

module.exports = {
	id: "automation",
	sections: [
		{
			id: "alerts",
			group: "Alerts",
			title: "Alerts",
			description: "Post new videos, streams, posts and daily pictures in a channel.",
			commands: ["alerts add", "alerts list", "alerts remove", "alerts kinds", "alerts avatar", "alerts every", "alerts name", "alerts ping", "alerts viewers"],
			perms: ["ManageGuild"],
			createLabel: "Add alert",
			empty: "No alerts yet.",
			note: `Alerts for ${Object.keys(alerts.SKIPPED).join(", ")} are not supported yet.`,
			fields: alertFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsAlert.findMany({ where: { guildId: ctx.guildId }, orderBy: { createdAt: "asc" } });
				return rows.map((r) => ({
					id: r.id,
					title: `${ALERT_LABELS[r.kind] || r.kind}: ${r.target}`,
					meta: `${chan(r.channelId)} · every ${r.everyMin} min${r.pingRoleId ? ` · pings ${role(r.pingRoleId)}` : ""}`,
					badge: r.enabled ? "On" : "Off",
					badgeTone: r.enabled ? "green" : null,
					values: pick(r, keysOf(alertFields)),
				}));
			},
			async create(ctx, v) {
				await ctx.prisma.serveropsAlert.create({ data: { guildId: ctx.guildId, ...v } });
			},
			update: updateRow("serveropsAlert"),
			remove: removeRow("serveropsAlert"),
		},
		{
			id: "autoreact",
			group: "Auto reactions",
			title: "Auto reactions",
			description: "React to messages that contain a word.",
			commands: ["autoreact add", "autoreact list", "autoreact remove", "autoreact channel", "autoreact role"],
			perms: ["ManageGuild"],
			botPerms: ["AddReactions"],
			createLabel: "Add reaction",
			empty: "No auto reactions yet.",
			fields: reactFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsAutoReact.findMany({ where: { guildId: ctx.guildId } });
				return rows.map((r) => ({
					id: r.id,
					emoji: r.emoji,
					title: r.trigger,
					meta: [
						r.channelIds.length ? r.channelIds.map(chan).join(" ") : "Every channel",
						r.roleIds.length ? r.roleIds.map(role).join(" ") : "Everyone",
					].join(" · "),
					values: pick(r, keysOf(reactFields)),
				}));
			},
			async create(ctx, v) {
				await ctx.prisma.serveropsAutoReact.create({ data: { guildId: ctx.guildId, ...v } });
			},
			update: updateRow("serveropsAutoReact"),
			remove: removeRow("serveropsAutoReact"),
		},
		{
			id: "cmdlog",
			group: "Event log",
			title: "Server event log",
			description: "Record joins, role changes, voice activity and command use in one channel.",
			commands: ["cmdlog channel", "cmdlog on", "cmdlog off", "cmdlog ignore", "cmdlog unignore", "cmdlog show", "cmdlog kinds"],
			perms: ["ManageGuild"],
			fields: [
				f.channel("channelId", "Log channel", { placeholder: "Off" }),
				f.multi("kinds", "Events to log", { options: logging.LOG_KINDS.map((k) => [k, pretty(k)]), maxItems: 100 }),
				f.channels("ignoreChannels", "Ignored channels", { channelTypes: ANY_CHANNEL }),
				f.roles("ignoreRoles", "Ignored roles"),
			],
			async load(ctx) {
				const cfg = logging.loggingConfig(runtime.bag(await runtime.loadConfig(ctx.client, ctx.guildId), "logging"));
				return { ...cfg, kinds: logging.LOG_KINDS.filter((k) => cfg.kinds?.[k] !== false) };
			},
			async save(ctx, v) {
				await runtime.mergeConfig(ctx.client, ctx.guildId, "logging", (cfg) => ({
					...cfg,
					channelId: v.channelId,
					kinds: Object.fromEntries(logging.LOG_KINDS.map((k) => [k, v.kinds.includes(k)])),
					ignoreChannels: v.ignoreChannels,
					ignoreRoles: v.ignoreRoles,
				}));
			},
		},
		{
			id: "counters",
			group: "Counters",
			title: "Stat counters",
			description: "Keep a channel name updated with a server statistic.",
			commands: ["counters add", "counters goal", "counters text", "counters set", "counters list", "counters remove"],
			perms: ["ManageGuild"],
			botPerms: ["ManageChannels"],
			createLabel: "Add counter",
			empty: "No counters yet.",
			fields: counterFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsCounter.findMany({ where: { guildId: ctx.guildId } });
				const snap = runtime.guildSnapshot(ctx.guild);
				return rows.map((r) => ({
					id: r.id,
					title: channelName(ctx, r.channelId),
					meta: `${pretty(r.kind)} · shows "${counters.counterName(r, snap)}"`,
					badge: r.enabled ? "On" : "Off",
					badgeTone: r.enabled ? "green" : null,
					values: { ...pick(r, keysOf(counterFields)), milestones: r.milestones.join(", ") },
				}));
			},
			async create(ctx, v) {
				await ctx.prisma.serveropsCounter.create({ data: { guildId: ctx.guildId, channelId: v.channelId, ...counterData(v) } });
			},
			async update(ctx, item, v) {
				await ctx.prisma.serveropsCounter.update({ where: { id: item.id }, data: counterData(v) });
			},
			remove: removeRow("serveropsCounter"),
		},
		{
			id: "schedule",
			group: "Schedules",
			title: "Scheduled messages",
			description: "Post a message on a timer.",
			commands: ["schedule add", "schedule list", "schedule remove"],
			perms: ["ManageGuild"],
			createLabel: "Add schedule",
			empty: "No scheduled messages yet.",
			fields: scheduleFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsSchedule.findMany({ where: { guildId: ctx.guildId }, orderBy: { nextRun: "asc" } });
				return rows.map((r) => {
					const clock = r.hour == null ? "09:00" : `${String(r.hour).padStart(2, "0")}:${String(r.minute).padStart(2, "0")}`;
					const timing = r.intervalMin ? `Every ${r.intervalMin} min` : `${r.weekdays.map((d) => DAYS[d].slice(0, 3)).join(", ")} at ${clock} UTC`;
					return {
						id: r.id,
						title: r.content.length > 80 ? r.content.slice(0, 80) + "…" : r.content,
						meta: `${timing} · ${r.channelIds.map(chan).join(" ")}${r.enabled ? ` · next ${when(r.nextRun)}` : ""}`,
						badge: r.enabled ? "On" : "Off",
						badgeTone: r.enabled ? "green" : null,
						values: {
							mode: r.intervalMin ? "interval" : "weekly",
							intervalMin: r.intervalMin || 60,
							weekdays: r.weekdays.map(String),
							clock,
							channelIds: r.channelIds,
							content: r.content,
							enabled: r.enabled,
						},
					};
				});
			},
			async create(ctx, v) {
				await ctx.prisma.serveropsSchedule.create({ data: { guildId: ctx.guildId, ...scheduleData(v) } });
			},
			async update(ctx, item, v) {
				await ctx.prisma.serveropsSchedule.update({ where: { id: item.id }, data: scheduleData(v) });
			},
			remove: removeRow("serveropsSchedule"),
		},
		{
			id: "scripts",
			group: "Scripts",
			title: "Custom command scripts",
			description: "Create your own prefix commands for this server.",
			commands: ["scripts add", "scripts list", "scripts remove", "scripts cooldown", "scripts effect", "scripts req", "scripts nsfw", "scripts run", "scripts slash"],
			perms: ["ManageGuild"],
			createLabel: "Add script",
			empty: "No scripts yet.",
			note: "Scripts run as prefix commands. They are not added as slash commands.",
			fields: scriptFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsScript.findMany({ where: { guildId: ctx.guildId }, orderBy: { name: "asc" } });
				return rows.map((r) => {
					const req = r.requirements || {};
					const fx = r.effects || {};
					const values = {
						name: r.name,
						body: r.body.replaceAll(" ;; ", "\n"),
						cooldownSec: r.cooldownSec,
						permission: req.permission || null,
						nsfw: Boolean(r.nsfw || req.nsfw),
						enabled: r.enabled,
						addRoles: fx.addRoles || [],
						removeRoles: fx.removeRoles || [],
						react: fx.react || null,
						purge: fx.purge || 0,
						redirect: fx.redirect || null,
						deleteTrigger: Boolean(fx.deleteTrigger),
					};
					for (const k of REQ_LISTS) values[k] = req[k] || [];
					return {
						id: r.id,
						title: ctx.prefix + r.name,
						meta: `Cooldown ${duration(r.cooldownSec)}${values.nsfw ? " · age-restricted" : ""}`,
						badge: r.enabled ? "On" : "Off",
						badgeTone: r.enabled ? "green" : null,
						values,
					};
				});
			},
			async create(ctx, v) {
				const existing = ctx.client.textCommands?.get(v.name);
				if ((existing && !String(existing.commandId || "").startsWith("serverops-script-")) || ctx.client.textAliases?.has(v.name)) {
					fail("That name is already a Cassie command. Pick another.");
				}
				await ctx.prisma.serveropsScript.create({ data: { guildId: ctx.guildId, name: v.name, ...scriptData(v) } });
				registerScript(ctx, v.name);
			},
			async update(ctx, item, v) {
				await ctx.prisma.serveropsScript.update({ where: { id: item.id }, data: scriptData(v) });
				registerScript(ctx, item.values.name);
			},
			remove: removeRow("serveropsScript"),
			itemActions: [
				commandAction({
					id: "run",
					label: "Run",
					description: "Runs the script as you, including its side effects.",
					channel: true,
					build: (v, item) => `scripts run ${item.values.name}`,
				}),
			],
		},
		{
			id: "macros",
			group: "Macros",
			title: "Macros",
			description: "Reusable step lists that send messages, change roles, give coins or remember values.",
			commands: ["macros add", "macros list", "macros remove", "macros button", "macros run"],
			perms: ["ManageGuild"],
			createLabel: "Add macro",
			empty: "No macros yet.",
			fields: macroFields,
			async items(ctx) {
				const rows = await ctx.prisma.serveropsFunction.findMany({ where: { guildId: ctx.guildId }, orderBy: { name: "asc" } });
				return rows.map((r) => ({
					id: r.id,
					title: r.name,
					meta: `${(r.steps || []).length} steps${r.buttonKey ? ` · button \`serverops:fn:${r.buttonKey}\`` : ""}`,
					badge: r.enabled ? "On" : "Off",
					badgeTone: r.enabled ? "green" : null,
					values: { name: r.name, steps: stepsToText(r.steps), buttonKey: r.buttonKey, enabled: r.enabled },
				}));
			},
			async create(ctx, v) {
				await ctx.prisma.serveropsFunction.create({ data: { guildId: ctx.guildId, name: v.name, ...macroData(ctx, v) } });
			},
			async update(ctx, item, v) {
				await ctx.prisma.serveropsFunction.update({ where: { id: item.id }, data: macroData(ctx, v) });
			},
			remove: removeRow("serveropsFunction"),
			itemActions: [
				commandAction({
					id: "run",
					label: "Run",
					description: "Runs the macro as you, including its side effects.",
					channel: true,
					build: (v, item) => `macros run ${item.values.name}`,
				}),
			],
		},
	],
};
