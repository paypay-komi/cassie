// Message filters for the extra purge hops Nekotina has.
// The matcher sees a plain description, not a Discord message.

const INVITE = /discord(?:\.gg|(?:app)?\.com\/invite)\/[\w-]+/i;
const LINK = /https?:\/\/\S+/i;

const KINDS = [
	"bots",
	"commands",
	"embeds",
	"images",
	"links",
	"invites",
	"mentions",
	"text",
	"contains",
	"not",
	"starts",
	"ends",
];

const NEEDS_TEXT = new Set(["contains", "not", "starts", "ends"]);

function matchPurge(msg, spec) {
	const content = String(msg?.content || "");
	const lower = content.toLowerCase();
	const kind = spec?.kind;
	switch (kind) {
		case "bots":
			return Boolean(msg?.bot);
		case "commands":
			return (spec.prefixes || []).some((p) => p && content.startsWith(p));
		case "embeds":
			return (msg?.embedCount || 0) > 0;
		case "images":
			return (msg?.imageCount || 0) > 0;
		case "links":
			return LINK.test(content);
		case "invites":
			return INVITE.test(content);
		case "mentions":
			return (msg?.mentionCount || 0) > 0 || /<@[!&]?\d{15,}>/.test(content);
		case "text":
			return content.trim().length > 0
				&& (msg?.imageCount || 0) === 0
				&& (msg?.embedCount || 0) === 0
				&& (msg?.attachmentCount || 0) === 0;
		case "contains":
			return lower.includes(String(spec.text || "").toLowerCase());
		case "not":
			return !lower.includes(String(spec.text || "").toLowerCase());
		case "starts":
			return lower.startsWith(String(spec.text || "").toLowerCase());
		case "ends":
			return lower.endsWith(String(spec.text || "").toLowerCase());
		default:
			return false;
	}
}

function parsePurgeArgs(args, defaultPrefixes = ["c."]) {
	const kind = String(args?.[0] || "").toLowerCase();
	if (!KINDS.includes(kind)) {
		return { error: `Unknown purge hop \`${kind || "?"}\`. Try ${KINDS.join(", ")}.` };
	}
	const rest = (args || []).slice(1);
	let text = "";
	let count = 50;
	if (NEEDS_TEXT.has(kind)) {
		const joined = rest.join(" ").trim();
		const quoted = joined.match(/^"([^"]+)"\s*(\d+)?$/) || joined.match(/^(\S+)\s*(\d+)?$/);
		if (!quoted || !quoted[1]) {
			return { error: "That purge needs the text to sniff for, like `contains \"carrot\" 20`." };
		}
		text = quoted[1];
		if (quoted[2]) count = Number(quoted[2]);
	} else if (rest[0] && /^\d+$/.test(rest[0])) {
		count = Number(rest[0]);
	}
	if (!Number.isFinite(count) || count < 1 || count > 1000) {
		return { error: "Purge count has to be between 1 and 1000." };
	}
	return {
		spec: {
			kind,
			text,
			prefixes: defaultPrefixes,
			count: Math.floor(count),
		},
	};
}

function describeMessage(message) {
	const attachments = message?.attachments ? [...message.attachments.values()] : [];
	const embeds = message?.embeds || [];
	const images = attachments.filter((a) =>
		String(a.contentType || "").startsWith("image/")
		|| /\.(png|jpe?g|gif|webp)$/i.test(a.name || a.url || ""),
	).length + embeds.filter((e) => e?.image || e?.thumbnail).length;
	const mentionCount = (message?.mentions?.users?.size || 0)
		+ (message?.mentions?.roles?.size || 0);
	return {
		id: message?.id,
		content: message?.content || "",
		bot: Boolean(message?.author?.bot),
		embedCount: embeds.length,
		imageCount: images,
		attachmentCount: attachments.length,
		mentionCount,
	};
}

module.exports = {
	KINDS,
	matchPurge,
	parsePurgeArgs,
	describeMessage,
};
