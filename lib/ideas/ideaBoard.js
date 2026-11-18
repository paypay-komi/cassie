const ACTIVE_VIEW = "active";
const COMPLETED_VIEW = "completed";

const STATUS_LABELS = {
	pending: "Pending review",
	approved: "Approved",
	working: "Working on it",
	rejected: "Rejected",
	completed: "Completed",
};

const STATUS_ACTIONS = {
	approve: "approved",
	working: "working",
	reject: "rejected",
	complete: "completed",
};

const OWNER_ACTIVE_STATUSES = ["pending", "approved", "working"];
const PUBLIC_ACTIVE_STATUSES = ["approved", "working"];
const COMPLETED_STATUSES = ["completed"];

function statusesForView(view, isOwner) {
	if (view === COMPLETED_VIEW) return COMPLETED_STATUSES;
	return isOwner ? OWNER_ACTIVE_STATUSES : PUBLIC_ACTIVE_STATUSES;
}

function statusLabel(status) {
	return STATUS_LABELS[status] || status;
}

function statusFromAction(action) {
	return STATUS_ACTIONS[action] || null;
}

function statusUpdate(status, actorId, at = new Date()) {
	const data = { status };

	if (status === "approved") {
		data.approvedBy = actorId;
		data.approvedAt = at;
	}
	if (status === "rejected") {
		data.rejectedBy = actorId;
		data.rejectedAt = at;
	}
	if (status === "completed") {
		data.completedAt = at;
	}

	return data;
}

function sanitizeAuthorName(name) {
	return String(name || "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
}

function authorLine(idea) {
	const name = sanitizeAuthorName(idea?.authorName);
	if (!idea?.showAuthor || !name) return "";
	return `Suggested by ${name}`;
}

module.exports = {
	ACTIVE_VIEW,
	COMPLETED_VIEW,
	COMPLETED_STATUSES,
	OWNER_ACTIVE_STATUSES,
	PUBLIC_ACTIVE_STATUSES,
	STATUS_ACTIONS,
	STATUS_LABELS,
	authorLine,
	statusesForView,
	statusFromAction,
	statusLabel,
	statusUpdate,
	sanitizeAuthorName,
};
