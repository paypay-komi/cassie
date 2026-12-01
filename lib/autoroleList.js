const { userMention, channelMention, roleMention } = require("discord.js");
const PAGE_SIZE = 10;

function formatAutoroleList(
	requirements,
	{ page = 1, pageSize = PAGE_SIZE, roleLabel = (id) => `${roleMention(id)}` } = {},
) {
	const total = requirements.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const current = Math.min(totalPages, Math.max(1, page));
	const start = (current - 1) * pageSize;
	const slice = requirements.slice(start, start + pageSize);

	const lines = [`## Auto Roles`, `**${total}** configured`, ""];

	if (!slice.length) {
		lines.push("No auto roles on this page.");
	} else {
		for (const requirement of slice) {
			const expression = String(requirement.expression || "")
				.replaceAll("`", "\\`")
				.slice(0, 300);
			lines.push(
				`**${roleLabel(requirement.roleId)}** — \`${expression}\``,
			);
		}
	}

	if (totalPages > 1) {
		const next = current < totalPages ? current + 1 : 1;
		lines.push(
			"",
			`-# Page ${current}/${totalPages} — use \`autorole list ${next}\` for the next page.`,
		);
	}

	return {
		text: lines.join("\n").slice(0, 3900),
		page: current,
		totalPages,
		total,
	};
}

module.exports = {
	PAGE_SIZE,
	formatAutoroleList,
};
