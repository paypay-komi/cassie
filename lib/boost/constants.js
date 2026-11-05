const BOOST_EVENTS = [
	"start",
	"resume",
	"milestone",
	"role_grant",
	"role_remove",
];

const RULE_TYPES = {
	ACTIVE: "ACTIVE",
	MILESTONE: "MILESTONE",
};

const RULE_STATUS = {
	ACTIVE: "active",
	PREEXISTING: "preexisting",
	PENDING_REMOVE: "pending_remove",
	REMOVED: "removed",
	FAILED_GRANT: "failed_grant",
	FAILED_REMOVE: "failed_remove",
};

const NOTIFICATION_MODES = ["separate", "combined"];
const STACK_POLICIES = ["stack", "replace"];
const RETENTION_POLICIES = ["keep", "remove"];
const MENTION_MODES = ["none", "user"];

const DEFAULT_GRACE_DAYS = 1;
const MAX_GRACE_DAYS = 30;
const MAX_THRESHOLD_DAYS = 3650;
const MAX_TEMPLATE_BODY = 2000;
const MAX_TEMPLATE_TITLE = 256;
const MAX_TEMPLATE_FOOTER = 1024;
const MAX_RULES = 50;
const DAY_SECONDS = 24 * 60 * 60;

const BOOST_COLORS = {
	start: 0xf47fff,
	resume: 0xf47fff,
	milestone: 0xfee75c,
	role_grant: 0x57f287,
	role_remove: 0xed4245,
};

const BOOST_EMOJI = "\u{1F680}";

module.exports = {
	BOOST_EVENTS,
	RULE_TYPES,
	RULE_STATUS,
	NOTIFICATION_MODES,
	STACK_POLICIES,
	RETENTION_POLICIES,
	MENTION_MODES,
	DEFAULT_GRACE_DAYS,
	MAX_GRACE_DAYS,
	MAX_THRESHOLD_DAYS,
	MAX_TEMPLATE_BODY,
	MAX_TEMPLATE_TITLE,
	MAX_TEMPLATE_FOOTER,
	MAX_RULES,
	DAY_SECONDS,
	BOOST_COLORS,
	BOOST_EMOJI,
};
