// Default ban length, message-delete days, and mute length.

function clampDeleteDays(days) {
	const n = Math.floor(Number(days) || 0);
	if (n < 0) return 0;
	if (n > 7) return 7;
	return n;
}

function resolveBanOptions(settings, explicit = {}) {
	const seconds = explicit.seconds ?? settings?.banDefaultSeconds ?? 0;
	const deleteDays = clampDeleteDays(explicit.deleteDays ?? settings?.banDeleteDays ?? 0);
	const safeSeconds = Math.max(0, Math.floor(Number(seconds) || 0));
	return {
		seconds: safeSeconds,
		deleteDays,
		deleteMessageSeconds: deleteDays * 86400,
		temporary: safeSeconds > 0,
	};
}

function resolveMuteSeconds(settings, explicit) {
	if (explicit != null && explicit !== "") {
		const n = Math.floor(Number(explicit));
		if (!Number.isFinite(n) || n <= 0) return null;
		// Discord timeouts max out at 28 days.
		return Math.min(n, 28 * 86400);
	}
	const fallback = Math.floor(Number(settings?.muteDefaultSeconds) || 600);
	return Math.min(Math.max(fallback, 1), 28 * 86400);
}

function formatModLog(style, entry) {
	const reason = entry.reason || "No reason given";
	if (style === "plain") {
		return `Case #${entry.caseNumber} | ${entry.type} | ${entry.target} | ${reason}`;
	}
	return {
		title: `🐰 Case #${entry.caseNumber}`,
		description: [
			`**Hop:** ${entry.type}`,
			`**Bunny:** ${entry.target}`,
			`**Reason:** ${reason}`,
			entry.duration ? `**Length:** ${entry.duration}` : "",
		].filter(Boolean).join("\n"),
		color: 0xf4a7c3,
	};
}

function normalizeSlug(input) {
	const slug = String(input || "").trim().toLowerCase();
	if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(slug)) {
		return { error: "Vanity names are 3–32 letters, numbers, or dashes. Try `carrot-patch`." };
	}
	return { slug };
}

function escapeHtml(value) {
	return String(value ?? "").replace(/[&<>"']/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		'"': "&quot;",
		"'": "&#39;",
	}[c]));
}

function renderBurrowPage({ guildName, slug, rows }) {
	const title = escapeHtml(guildName || "Burrow");
	const body = (rows || []).map((row, i) => {
		const name = escapeHtml(row.name || row.userId);
		const xp = escapeHtml(row.xp);
		const level = escapeHtml(row.level);
		return `<li><span class="rank">${i + 1}</span> <span class="name">${name}</span> <span class="hops">level ${level} · ${xp} hops</span></li>`;
	}).join("");
	const empty = body ? "" : "<p>The burrow is quiet. No hops yet.</p>";
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title} · burrow board</title>
<style>
  body { font-family: Georgia, serif; background:#fff6f8; color:#3b2f2f; margin:0; }
  main { max-width:640px; margin:40px auto; padding:24px; background:#fff; border-radius:24px; }
  h1 { font-size:28px; }
  ol { list-style:none; padding:0; }
  li { padding:8px 0; border-bottom:1px solid #f4a7c3; }
  .rank { color:#f5a142; font-weight:bold; }
</style>
</head>
<body>
<main>
  <h1>🐰 ${title}</h1>
  <p>Public burrow board <code>/${escapeHtml(slug)}</code></p>
  ${empty}
  <ol>${body}</ol>
</main>
</body>
</html>`;
}

function resetPatch(keepStats) {
	const xp = { xp: 0n, level: 0 };
	if (keepStats) return { xp, clearVoice: false, clearMember: false };
	return { xp, clearVoice: true, clearMember: true };
}

module.exports = {
	clampDeleteDays,
	resolveBanOptions,
	resolveMuteSeconds,
	formatModLog,
	normalizeSlug,
	escapeHtml,
	renderBurrowPage,
	resetPatch,
};
