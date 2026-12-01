const test = require("node:test");
const assert = require("node:assert/strict");
const {
	parseTargetId,
	buildWelcomePreview,
	buildJoinTestReport,
	getAssignIssue,
} = require("../lib/joinTest");

function makeMember({ joinedDaysAgo = 5, roleIds = [] } = {}) {
	const cache = new Map(roleIds.map((id) => [id, { id }]));
	return {
		id: "user-1",
		user: { tag: "user#0001", username: "user" },
		guild: { name: "Test Guild" },
		joinedTimestamp: Date.now() - joinedDaysAgo * 86400000,
		toString: () => "<@user-1>",
		roles: { cache },
	};
}

function makeRole(id, position) {
	return {
		id,
		position,
		managed: false,
		toString: () => `<@&${id}>`,
	};
}

function makeRoles(entries) {
	return new Map(entries.map(([id, position]) => [id, makeRole(id, position)]));
}

test("parseTargetId accepts mentions and raw IDs", () => {
	assert.equal(parseTargetId("<@123456789012345678>"), "123456789012345678");
	assert.equal(parseTargetId("<@!123456789012345678>"), "123456789012345678");
	assert.equal(parseTargetId("123456789012345678"), "123456789012345678");
	assert.equal(parseTargetId("not-a-user"), null);
});

test("buildWelcomePreview renders custom tokens", () => {
	const member = makeMember();
	const preview = buildWelcomePreview({
		config: {
			message:
				"Hi {user} ({user.tag}) from {inviter}, {invites} invite(s) in {guild} via {code}",
		},
		member,
		inviterId: "mod-1",
		invites: 4,
	});

	assert.equal(
		preview,
		"Hi <@user-1> (user#0001) from <@mod-1>, 4 invite(s) in Test Guild via test",
	);
});

test("buildWelcomePreview falls back to the default message", () => {
	const preview = buildWelcomePreview({
		config: null,
		member: makeMember(),
	});

	assert.match(preview, /^Welcome <@user-1>!/);
	assert.match(preview, /invited by Unknown/);
});

test("buildWelcomePreview ignores the theme for welcome text", () => {
	// The welcome message is owned by the Invites tab, not the theme system.
	const preview = buildWelcomePreview({
		config: null,
		member: makeMember(),
		theme: { messages: { welcome: "Custom theme accepts {user}" } },
	});

	assert.match(preview, /^Welcome <@user-1>!/);
});

test("buildJoinTestReport previews welcome and evaluates auto roles without changes", () => {
	const member = makeMember({ roleIds: ["role-already"] });
	const roles = makeRoles([
		["role-eligible", 1],
		["role-missing", 2],
		["role-already", 3],
		["role-error", 4],
	]);
	const me = {
		roles: {
			highest: {
				position: 10,
				comparePositionTo: (role) => 10 - role.position,
			},
		},
	};

	const text = buildJoinTestReport({
		config: {
			channelId: "channel-1",
			trackingEnabled: true,
			message: "Hi {user} from {inviter} ({invites})",
		},
		member,
		inviterId: "mod-1",
		invites: 4,
		activity: { messageCount: 50, voiceSeconds: 7200 },
		roles,
		me,
		canManageRoles: true,
		requirements: [
			{
				roleId: "role-eligible",
				expression: "messageCount >= 10",
				ast: {
					type: "condition",
					metric: "messageCount",
					operator: ">=",
					value: 10,
				},
			},
			{
				roleId: "role-missing",
				expression: "messageCount >= 1000",
				ast: {
					type: "condition",
					metric: "messageCount",
					operator: ">=",
					value: 1000,
				},
			},
			{
				roleId: "role-already",
				expression: "messageCount >= 10",
				ast: {
					type: "condition",
					metric: "messageCount",
					operator: ">=",
					value: 10,
				},
			},
			{
				roleId: "role-error",
				expression: "broken",
				ast: null,
			},
		],
	});

	assert.match(text, /## Join test preview/);
	assert.match(text, /No welcome message was sent and no roles were changed/);
	assert.match(text, /<#channel-1>/);
	assert.match(text, /Hi <@user-1> from <@mod-1> \(4\)/);
	assert.match(text, /50 message\(s\), 2 hours voice/);
	assert.match(text, /\*\*Results:\*\* 1 eligible, 1 already assigned, 2 not eligible/);
	assert.match(text, /Would add:\*\* <@&role-eligible>/);
	assert.match(text, /Already has:\*\* <@&role-already>/);
	assert.match(text, /Not eligible:\*\* <@&role-missing>/);
	assert.match(text, /Invalid requirement:\*\* <@&role-error>/);
});

test("buildJoinTestReport themes headings and summaries but keeps row labels", () => {
	const member = makeMember();
	const roles = makeRoles([["role-eligible", 1]]);
	const text = buildJoinTestReport({
		config: {
			channelId: "channel-1",
			trackingEnabled: false,
			message: "Hi {user}",
		},
		member,
		activity: { messageCount: 3, voiceSeconds: 0 },
		roles,
		requirements: [
			{
				roleId: "role-eligible",
				expression: "messageCount >= 1",
				ast: {
					type: "condition",
					metric: "messageCount",
					operator: ">=",
					value: 1,
				},
			},
		],
		theme: {
			messages: {
				joinTestHeader: "CUSTOM HEADER",
				joinTestPreviewNote: "CUSTOM NOTE",
				joinTestWelcomeHeading: "CUSTOM WELCOME",
				joinTestChannel: "CUSTOM CHANNEL {channel}",
				joinTestTrackingOff: "CUSTOM TRACKING OFF",
				joinTestTemplate: "CUSTOM TEMPLATE {type}",
				joinTestMessage: "CUSTOM MESSAGE",
				joinTestAutoRolesHeading: "CUSTOM ROLES",
				joinTestProgress: "CUSTOM PROGRESS {messages} {voice} {days}",
				joinTestResults: "CUSTOM RESULTS {eligible} {already} {missing}",
			},
		},
	});

	assert.match(text, /CUSTOM HEADER/);
	assert.match(text, /CUSTOM NOTE/);
	assert.match(text, /CUSTOM WELCOME/);
	assert.match(text, /CUSTOM CHANNEL <#channel-1>/);
	assert.match(text, /CUSTOM TRACKING OFF/);
	assert.match(text, /CUSTOM TEMPLATE custom/);
	assert.match(text, /CUSTOM MESSAGE\n> Hi <@user-1>/);
	assert.match(text, /CUSTOM ROLES/);
	assert.match(text, /CUSTOM PROGRESS 3 0s 5/);
	assert.match(text, /CUSTOM RESULTS 1 0 0/);
	assert.match(text, /- \*\*Would add:\*\* <@&role-eligible>/);
	assert.doesNotMatch(text, /## Join test preview/);
});

test("buildJoinTestReport warns when an eligible role cannot be assigned", () => {
	const member = makeMember();
	const roles = makeRoles([["role-high", 20]]);
	const me = {
		roles: {
			highest: {
				position: 10,
				comparePositionTo: (role) => 10 - role.position,
			},
		},
	};

	const text = buildJoinTestReport({
		config: null,
		member,
		roles,
		me,
		canManageRoles: true,
		requirements: [
			{
				roleId: "role-high",
				expression: "messageCount >= 0",
				ast: {
					type: "condition",
					metric: "messageCount",
					operator: ">=",
					value: 0,
				},
			},
		],
	});

	assert.match(text, /matches, but the role is above my highest role/);
	assert.match(text, /1 eligible role\(s\) cannot be assigned/);
});

test("getAssignIssue reports missing Manage Roles and managed roles", () => {
	assert.equal(
		getAssignIssue({ role: makeRole("1", 1), me: null, canManageRoles: false }),
		"I don't have Manage Roles",
	);
	assert.equal(
		getAssignIssue({
			role: { ...makeRole("1", 1), managed: true },
			me: null,
			canManageRoles: true,
		}),
		"the role is managed by an integration",
	);
});
