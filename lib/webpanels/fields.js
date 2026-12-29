// Field definitions and validation shared by every dashboard panel.
// The same definition drives both the server-side checks and the control
// the browser renders, so the two cannot drift apart.

class PanelError extends Error {
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
}

function fail(message, status = 400) {
	throw new PanelError(message, status);
}

const SNOWFLAKE = /^\d{15,22}$/;
const TEXT_CHANNELS = [0, 5];
const VOICE_CHANNELS = [2, 13];

function make(type) {
	return (key, label, opts = {}) => ({ key, label, type, ...opts });
}

// Shorthand constructors used by page definitions.
const f = {
	text: make("text"),
	textarea: make("textarea"),
	number: make("number"),
	toggle: make("toggle"),
	select: make("select"),
	multi: make("multi"),
	channel: make("channel"),
	channels: make("channels"),
	role: make("role"),
	roles: make("roles"),
	member: make("member"),
	members: make("members"),
	userId: make("userId"),
	emoji: make("emoji"),
	color: make("color"),
	url: make("url"),
	duration: make("duration"),
	password: make("password"),
	pairs: make("pairs"),
	date: make("date"),
};

function normalizeOptions(options) {
	return (options || []).map((o) => {
		if (Array.isArray(o)) return { value: String(o[0]), label: String(o[1]) };
		if (o && typeof o === "object") return { value: String(o.value), label: String(o.label ?? o.value) };
		return { value: String(o), label: String(o) };
	});
}

async function resolveFields(fields, ctx) {
	const list = typeof fields === "function" ? await fields(ctx) : fields || [];
	const out = [];
	for (const field of list) {
		const copy = { ...field };
		if (typeof copy.options === "function") copy.options = await copy.options(ctx);
		if (copy.options) copy.options = normalizeOptions(copy.options);
		if (typeof copy.max === "function") copy.max = await copy.max(ctx);
		if (copy.fields) copy.fields = await resolveFields(copy.fields, ctx);
		out.push(copy);
	}
	return out;
}

// Strip functions before sending a field to the browser.
function publicField(field) {
	const out = {};
	for (const [k, v] of Object.entries(field)) {
		if (typeof v === "function" || v instanceof RegExp) continue;
		out[k] = k === "fields" ? v.map(publicField) : v;
	}
	return out;
}

function isBlank(v) {
	return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function checkChannel(field, id, ctx) {
	const channel = ctx.guild?.channels?.cache?.get(id);
	if (!channel) fail(`${field.label}: pick a channel from this server.`);
	const types = field.channelTypes || TEXT_CHANNELS;
	if (!types.includes(channel.type)) fail(`${field.label}: that channel type is not supported here.`);
	return channel;
}

function checkRole(field, id, ctx) {
	const role = ctx.guild?.roles?.cache?.get(id);
	if (!role || id === ctx.guildId) fail(`${field.label}: pick a role from this server.`);
	if (field.assignable) {
		if (role.managed) fail(`${field.label}: ${role.name} is managed by an integration.`);
		const me = ctx.guild.members?.me;
		if (me && role.position >= me.roles.highest.position) {
			fail(`${field.label}: move Cassie's role above ${role.name} first.`);
		}
	}
	return role;
}

async function checkMember(field, id, ctx) {
	if (!SNOWFLAKE.test(id)) fail(`${field.label}: enter a valid user ID.`);
	if (field.anyUser) return id;
	const member =
		ctx.guild?.members?.cache?.get(id) ||
		(await ctx.guild?.members?.fetch?.(id).catch(() => null));
	if (!member) fail(`${field.label}: that user is not in this server.`);
	return id;
}

function listOf(field, raw) {
	if (raw == null || raw === "") return [];
	if (!Array.isArray(raw)) fail(`${field.label}: expected a list.`);
	const values = [...new Set(raw.map((v) => String(v).trim()).filter(Boolean))];
	const max = field.maxItems ?? 50;
	if (values.length > max) fail(`${field.label}: pick at most ${max}.`);
	if (field.minItems && values.length < field.minItems) {
		fail(`${field.label}: pick at least ${field.minItems}.`);
	}
	return values;
}

async function validateField(field, raw, ctx) {
	const label = field.label || field.key;
	switch (field.type) {
		case "toggle": {
			if (raw === undefined) return Boolean(field.default);
			if (typeof raw !== "boolean") fail(`${label} must be on or off.`);
			return raw;
		}
		case "number":
		case "duration": {
			if (isBlank(raw)) {
				if (field.nullable) return null;
				fail(`${label} is required.`);
			}
			if (typeof raw !== "number" && typeof raw !== "string") fail(`${label} must be a number.`);
			const n = Number(raw);
			if (!Number.isFinite(n)) fail(`${label} must be a number.`);
			if (!field.float && !Number.isInteger(n)) fail(`${label} must be a whole number.`);
			if (field.min !== undefined && n < field.min) fail(`${label} must be at least ${field.min}.`);
			if (field.max !== undefined && n > field.max) fail(`${label} must be at most ${field.max}.`);
			return n;
		}
		case "select": {
			if (isBlank(raw)) {
				if (field.nullable) return null;
				fail(`${label} is required.`);
			}
			const value = String(raw);
			if (!field.options.some((o) => o.value === value)) fail(`${label}: choose one of the listed options.`);
			return value;
		}
		case "multi": {
			const values = listOf(field, raw);
			for (const v of values) {
				if (!field.options.some((o) => o.value === v)) fail(`${label}: "${v}" is not an option.`);
			}
			return values;
		}
		case "channel":
		case "role":
		case "member":
		case "userId": {
			if (isBlank(raw)) {
				if (field.required) fail(`${label} is required.`);
				return null;
			}
			const id = String(raw).trim();
			if (!SNOWFLAKE.test(id)) fail(`${label}: that is not a valid Discord ID.`);
			if (field.type === "channel") checkChannel(field, id, ctx);
			if (field.type === "role") checkRole(field, id, ctx);
			if (field.type === "member") await checkMember(field, id, ctx);
			return id;
		}
		case "channels":
		case "roles":
		case "members": {
			const values = listOf(field, raw);
			for (const id of values) {
				if (!SNOWFLAKE.test(id)) fail(`${label}: that is not a valid Discord ID.`);
				if (field.type === "channels") checkChannel(field, id, ctx);
				if (field.type === "roles") checkRole(field, id, ctx);
				if (field.type === "members") await checkMember(field, id, ctx);
			}
			return values;
		}
		case "pairs": {
			const rows = raw == null ? [] : raw;
			if (!Array.isArray(rows)) fail(`${label}: expected a list.`);
			const min = field.minItems ?? 1;
			const max = field.maxItems ?? 20;
			if (rows.length < min) fail(`${label}: add at least ${min}.`);
			if (rows.length > max) fail(`${label}: add at most ${max}.`);
			const out = [];
			for (const row of rows) out.push(await validateFields(field.fields, row, ctx));
			return out;
		}
		case "color": {
			if (isBlank(raw)) {
				if (field.required) fail(`${label} is required.`);
				return null;
			}
			const value = String(raw).trim().replace(/^#?/, "#").toLowerCase();
			if (!/^#[0-9a-f]{6}$/.test(value)) fail(`${label} must be a hex colour like #5865f2.`);
			return value;
		}
		case "url": {
			if (isBlank(raw)) {
				if (field.required) fail(`${label} is required.`);
				return null;
			}
			const value = String(raw).trim();
			if (value.length > (field.maxLength || 500)) fail(`${label} is too long.`);
			let parsed;
			try {
				parsed = new URL(value);
			} catch {
				fail(`${label} must be a full link starting with https://.`);
			}
			if (!["http:", "https:"].includes(parsed.protocol)) fail(`${label} must start with http:// or https://.`);
			return value;
		}
		case "date": {
			if (isBlank(raw)) {
				if (field.required) fail(`${label} is required.`);
				return null;
			}
			const value = String(raw).trim();
			if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) fail(`${label} must be a date.`);
			return value;
		}
		default: {
			if (raw != null && typeof raw !== "string" && typeof raw !== "number") fail(`${label} must be text.`);
			let value = raw == null ? "" : String(raw);
			if (!field.keepSpace) value = value.trim();
			if (field.lower) value = value.toLowerCase();
			if (!value) {
				if (field.required) fail(`${label} is required.`);
				return field.empty ?? null;
			}
			const max = field.maxLength ?? (field.type === "textarea" ? 2000 : 200);
			if (field.minLength && value.length < field.minLength) fail(`${label} needs at least ${field.minLength} characters.`);
			if (value.length > max) fail(`${label} can be at most ${max} characters.`);
			if (field.pattern && !field.pattern.test(value)) fail(field.patternHint || `${label} has an invalid format.`);
			if (field.type === "emoji" && !isEmoji(value)) fail(`${label} must be an emoji.`);
			return value;
		}
	}
}

function isEmoji(value) {
	return /^<a?:\w+:\d+>$/.test(value) || (value.length <= 32 && /\p{Emoji_Presentation}|\p{Extended_Pictographic}/u.test(value));
}

function isVisible(field, values) {
	if (!field.showIf) return true;
	return Object.entries(field.showIf).every(([k, want]) => {
		const have = values[k];
		return Array.isArray(want) ? want.map(String).includes(String(have)) : String(have) === String(want);
	});
}

// Validate every field in order. Hidden fields are skipped and left out.
async function validateFields(fields, input, ctx, fixed = {}) {
	if (!input || typeof input !== "object" || Array.isArray(input)) fail("Missing values.");
	const out = {};
	for (const field of fields) {
		if (field.readonly) continue;
		if (!isVisible(field, { ...fixed, ...out })) continue;
		out[field.key] = await validateField(field, input[field.key], ctx);
	}
	return out;
}

module.exports = {
	f,
	fail,
	PanelError,
	SNOWFLAKE,
	TEXT_CHANNELS,
	VOICE_CHANNELS,
	resolveFields,
	publicField,
	validateFields,
	isEmoji,
};
