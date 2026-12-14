/** Button ids for shelf pages and burrow boards. Every id starts with rpanime:. */

function clampPage(page) {
	const n = Number(page);
	if (!Number.isInteger(n) || n < 0) return 0;
	return Math.min(n, 20);
}

function rankId(board, page) {
	return `rpanime:rank:${board}:${clampPage(page)}`;
}

function topId(board, page) {
	return `rpanime:top:${board}:${clampPage(page)}`;
}

function listId(userId, page) {
	return `rpanime:list:${userId}:${clampPage(page)}`;
}

function parseCustomId(customId) {
	const board = /^rpanime:(rank|top):(waifu|husbando):(\d{1,2})$/.exec(String(customId || ""));
	if (board) {
		return { type: board[1], board: board[2], page: clampPage(Number(board[3])) };
	}
	const list = /^rpanime:list:(\d{5,22}):(\d{1,2})$/.exec(String(customId || ""));
	if (list) return { type: "list", userId: list[1], page: clampPage(Number(list[2])) };
	return null;
}

function hopButtons(idForPage, page, hasPrev, hasNext) {
	const buttons = [];
	if (hasPrev) buttons.push({ id: idForPage(page - 1), label: "Hop back", style: "secondary" });
	if (hasNext) buttons.push({ id: idForPage(page + 1), label: "Hop on", style: "primary" });
	for (const button of buttons) {
		if (!String(button.id).startsWith("rpanime:")) {
			throw new Error("button id must start with rpanime:");
		}
	}
	return buttons;
}

module.exports = {
	clampPage,
	rankId,
	topId,
	listId,
	parseCustomId,
	hopButtons,
};
