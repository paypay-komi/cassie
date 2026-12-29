// Registry of declarative dashboard pages. Add a page module here to expose it.
const list = [
	require("./pages/music"),
	require("./pages/economy"),
	require("./pages/automation"),
	require("./pages/leveling"),
	require("./pages/staff"),
	require("./pages/roles"),
	require("./pages/community"),
	require("./pages/voice"),
	require("./pages/messages"),
	require("./pages/personal"),
	require("./pages/settings"),
	require("./pages/invites"),
	require("./pages/tickets"),
];

module.exports = { pages: new Map(list.map((page) => [page.id, page])) };
