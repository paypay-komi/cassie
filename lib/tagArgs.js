function normalizeTagName(name) {
	return String(name || "")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

function splitNameAndContent(args) {
	const raw = args.join(" ").trim();
	if (!raw) return { name: "", content: "" };

	if (raw.startsWith('"')) {
		const end = raw.indexOf('"', 1);
		if (end === -1) return { name: "", content: "" };
		return {
			name: normalizeTagName(raw.slice(1, end)),
			content: raw.slice(end + 1).trim(),
		};
	}

	const pipe = raw.indexOf("|");
	if (pipe !== -1) {
		return {
			name: normalizeTagName(raw.slice(0, pipe)),
			content: raw.slice(pipe + 1).trim(),
		};
	}

	const space = raw.search(/\s/);
	if (space === -1) return { name: normalizeTagName(raw), content: "" };

	return {
		name: normalizeTagName(raw.slice(0, space)),
		content: raw.slice(space + 1).trim(),
	};
}

function parseTagName(args) {
	const raw = args.join(" ").trim();
	if (!raw) return "";

	const pipe = raw.indexOf("|");
	if (pipe !== -1) return normalizeTagName(raw.slice(0, pipe));

	if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
		return normalizeTagName(raw.slice(1, -1));
	}

	return normalizeTagName(raw);
}

module.exports = { normalizeTagName, splitNameAndContent, parseTagName };
