// Message builder + bunnysay flags. Payloads are plain data the command sends.

const { parseHex } = require("./roles");

function parseBuilderSpec(text) {
	const lines = String(text || "").split(/\r?\n/);
	const spec = {
		title: "",
		description: "",
		color: 0xf4a7c3,
		content: "",
		display: "embed",
		buttons: [],
		fields: [],
	};
	const loose = [];
	for (const line of lines) {
		const match = line.match(/^\s*(title|description|desc|color|colour|content|button|field|display)\s*:\s*(.*)$/i);
		if (!match) {
			if (line.trim()) loose.push(line);
			continue;
		}
		const key = match[1].toLowerCase();
		const value = match[2].trim();
		if (key === "title") spec.title = value.slice(0, 256);
		else if (key === "description" || key === "desc") spec.description = value.slice(0, 4096);
		else if (key === "content") spec.content = value.slice(0, 2000);
		else if (key === "display") {
			const d = value.toLowerCase();
			if (d !== "v2" && d !== "embed") {
				return { error: "Display can be `embed` or `v2`." };
			}
			spec.display = d;
		} else if (key === "color" || key === "colour") {
			const hex = parseHex(value);
			if (hex === null) return { error: `🎨 \`${value}\` is not a colour. Use a hex like \`#F4A7C3\`.` };
			spec.color = hex;
		} else if (key === "button") {
			const [label, url] = value.split("|").map((s) => s.trim());
			if (!label || !/^https?:\/\//i.test(url || "")) {
				return { error: "Buttons look like `button: Hop over|https://example.com`." };
			}
			spec.buttons.push({ label: label.slice(0, 80), url });
		} else if (key === "field") {
			const [name, ...rest] = value.split("|");
			const fieldValue = rest.join("|").trim();
			if (!name?.trim() || !fieldValue) return { error: "Fields look like `field: Nose|very twitchy`." };
			spec.fields.push({ name: name.trim().slice(0, 256), value: fieldValue.slice(0, 1024) });
		}
	}
	if (!spec.description && loose.length) spec.description = loose.join("\n").slice(0, 4096);
	if (!spec.title && !spec.description && !spec.content && spec.buttons.length === 0) {
		return { error: "Add a title, description, or content so the bunny has something to carry." };
	}
	if (spec.buttons.length > 5) return { error: "Five buttons is the burrow's limit." };
	if (spec.fields.length > 25) return { error: "That's too many fields for one card (25 max)." };
	return { spec };
}

function savedName(input) {
	const name = String(input || "").trim().toLowerCase().replace(/\s+/g, "-");
	if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(name)) {
		return { error: "Names are 1–32 letters, numbers, or dashes. Try `welcome-hop`." };
	}
	return { name };
}

function parseSayArgs(args) {
	const list = args || [];
	const embed = list.includes("--embed");
	const vote = list.includes("--vote");
	const text = list.filter((a) => a !== "--embed" && a !== "--vote").join(" ").trim();
	if (!text) return { error: "Say something after the flags, like `bunnysay --embed carrots for everyone`." };
	if (text.length > 2000) return { error: "That message is too long (2000 characters)." };
	return { embed, vote, text };
}

function planEdit(meta, newText) {
	const text = String(newText || "").trim();
	if (!text) return { error: "Tell me the new words to thump onto that message." };
	if (meta?.authorId !== meta?.botId) {
		return { error: "Cassie can only rewrite messages she sent herself (bunnysay or a saved embed)." };
	}
	if ((meta.embedCount || 0) > 0) {
		if (text.length > 4096) return { error: "Embed descriptions stop at 4096 characters." };
		return { embed: true, description: text };
	}
	if (text.length > 2000) return { error: "That message is too long (2000 characters)." };
	return { embed: false, content: text };
}

function parseMessageLink(value) {
	const raw = String(value || "").replace(/^<|>$/g, "");
	const match = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)\/?$/i);
	if (!match) return null;
	return { guildId: match[1], channelId: match[2], messageId: match[3] };
}

module.exports = {
	parseBuilderSpec,
	savedName,
	parseSayArgs,
	planEdit,
	parseMessageLink,
};
