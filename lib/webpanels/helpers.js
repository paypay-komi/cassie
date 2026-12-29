// Small builders shared by page definitions.

const { f, fail } = require("./fields");
const { runResult } = require("./runner");

const user = (id) => `<@${id}>`;
const role = (id) => `<@&${id}>`;
const chan = (id) => `<#${id}>`;
const when = (date) => (date ? `<t:${Math.floor(new Date(date).getTime() / 1000)}:f>` : "");
const jump = (guildId, channelId, messageId) =>
	channelId ? `https://discord.com/channels/${guildId}/${channelId}${messageId ? "/" + messageId : ""}` : null;

function memberName(ctx, id) {
	const m = ctx.guild.members.cache.get(id);
	return m ? m.displayName || m.user.username : `User ${id}`;
}
function roleName(ctx, id) {
	const r = ctx.guild.roles.cache.get(id);
	return r ? `@${r.name}` : `Deleted role ${id}`;
}
function channelName(ctx, id) {
	const c = ctx.guild.channels.cache.get(id);
	return c ? `#${c.name}` : `Deleted channel ${id}`;
}

function duration(seconds) {
	if (!seconds) return "off";
	const parts = [];
	let left = Math.round(seconds);
	for (const [size, unit] of [[86400, "d"], [3600, "h"], [60, "m"], [1, "s"]]) {
		const n = Math.floor(left / size);
		if (n) parts.push(`${n}${unit}`);
		left -= n * size;
	}
	return parts.join("");
}

function pick(row, keys, defaults = {}) {
	const out = {};
	for (const key of keys) out[key] = row?.[key] ?? defaults[key] ?? null;
	return out;
}

function keysOf(fields) {
	return fields.map((field) => field.key);
}

// A settings form backed by one Prisma row keyed by guildId.
function guildForm({ model, fields, defaults = {}, before, after, ...rest }) {
	const keys = keysOf(fields);
	return {
		...rest,
		fields,
		async load(ctx) {
			const row = await ctx.prisma[model].findUnique({ where: { guildId: ctx.guildId } });
			return pick(row, keys, defaults);
		},
		async save(ctx, values, previous) {
			const data = before ? await before(ctx, { ...values }, previous) : values;
			await ctx.prisma[model].upsert({
				where: { guildId: ctx.guildId },
				update: data,
				create: { guildId: ctx.guildId, ...data },
			});
			if (after) return after(ctx, data, previous);
		},
	};
}

const channelField = (label = "Channel") =>
	f.channel("_channel", label, {
		required: true,
		help: "The command runs in this channel, as if you typed it there.",
	});

// An action that runs a real bot command built from the form values.
function commandAction({ id, label, description, fields = [], build, mode = "quiet", channel = false, ...rest }) {
	const list = channel ? [channelField(typeof channel === "string" ? channel : "Channel"), ...fields] : fields;
	return {
		id,
		label,
		description,
		...rest,
		fields: list,
		async run(ctx, values, item) {
			const line = await build(values, item, ctx);
			return ctx.run(line, { channelId: values._channel || rest.channelFor?.(item), mode });
		},
	};
}

// Run a command that should create a row and confirm that it did.
async function createViaCommand(ctx, model, where, line, opts) {
	const count = () => ctx.prisma[model].count({ where: { guildId: ctx.guildId, ...where } });
	const before = await count();
	const run = await ctx.runRaw(line, opts);
	const result = runResult(run);
	if ((await count()) <= before) fail(result.reply);
	return result;
}

const LANGUAGES = [["en", "English"], ["es", "Español"], ["pt-BR", "Português (Brasil)"], ["ru", "Русский"]];

module.exports = {
	LANGUAGES,
	user,
	role,
	chan,
	when,
	jump,
	memberName,
	roleName,
	channelName,
	duration,
	pick,
	keysOf,
	guildForm,
	channelField,
	commandAction,
	createViaCommand,
};
