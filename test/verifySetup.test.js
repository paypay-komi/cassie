const test = require("node:test");
const assert = require("node:assert/strict");
const {
	Collection,
	ChannelType,
	PermissionsBitField,
	PermissionFlagsBits,
} = require("discord.js");

const setup = require("../lib/verifySetup");

function makeGuild({ adminEveryone = false } = {}) {
	const everyone = {
		id: "g1",
		name: "@everyone",
		managed: false,
		permissions: new PermissionsBitField(
			adminEveryone
				? [PermissionFlagsBits.Administrator]
				: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
		),
		async setPermissions(bits) {
			this.permissions = new PermissionsBitField(bits);
		},
	};
	const roles = new Collection([["g1", everyone]]);
	const channels = new Collection();
	let createdChannel = null;

	const guild = {
		id: "g1",
		roles: {
			cache: roles,
			everyone,
			async fetch(id) {
				return roles.get(id) || null;
			},
			async create(data) {
				const role = {
					id: "r1",
					name: data.name,
					managed: false,
					permissions: new PermissionsBitField(data.permissions),
					async setPermissions(bits) {
						this.permissions = new PermissionsBitField(bits);
					},
				};
				roles.set(role.id, role);
				return role;
			},
		},
		channels: {
			cache: channels,
			async fetch(id) {
				return channels.get(id) || null;
			},
			async create(data) {
				createdChannel = {
					id: "c1",
					name: data.name,
					type: data.type,
					createData: data,
					isTextBased: () => true,
					permissionOverwrites: {
						edits: [],
						async edit(target, overwrites, options) {
							this.edits.push({ target, overwrites, options });
						},
					},
				};
				channels.set(createdChannel.id, createdChannel);
				return createdChannel;
			},
		},
		members: {
			me: {
				id: "bot1",
				permissions: {
					has: () => true,
				},
			},
		},
	};

	return { guild, everyone, roles, channels, getCreatedChannel: () => createdChannel };
}

test("ensureVerifiedRole creates a role with View Channels", async () => {
	const { guild, roles } = makeGuild();
	const result = await setup.ensureVerifiedRole(guild, null);
	assert.equal(result.created, true);
	assert.equal(result.role.name, "Verified");
	assert.ok(result.role.permissions.has(PermissionFlagsBits.ViewChannel));
	assert.ok(roles.has(result.role.id));
});

test("ensureVerifiedRole updates an existing configured role", async () => {
	const { guild, roles } = makeGuild();
	const role = {
		id: "r2",
		name: "Verified",
		managed: false,
		permissions: new PermissionsBitField(),
		async setPermissions(bits) {
			this.permissions = new PermissionsBitField(bits);
		},
	};
	roles.set(role.id, role);
	const result = await setup.ensureVerifiedRole(guild, role.id);
	assert.equal(result.created, false);
	assert.equal(result.role.id, role.id);
	assert.ok(role.permissions.has(PermissionFlagsBits.ViewChannel));
});

test("ensureVerifyChannel creates a visible, read-only channel", async () => {
	const { guild, getCreatedChannel } = makeGuild();
	const result = await setup.ensureVerifyChannel(guild, null, null);
	const channel = getCreatedChannel();
	assert.equal(result.created, true);
	assert.equal(channel.name, "verify");
	assert.equal(channel.type, ChannelType.GuildText);
	const everyone = channel.createData.permissionOverwrites.find(
		(entry) => entry.id === guild.roles.everyone.id,
	);
	assert.ok(everyone.allow.includes(PermissionFlagsBits.ViewChannel));
	assert.ok(everyone.allow.includes(PermissionFlagsBits.ReadMessageHistory));
	assert.ok(everyone.deny.includes(PermissionFlagsBits.SendMessages));
	const bot = channel.createData.permissionOverwrites.find(
		(entry) => entry.id === guild.members.me.id,
	);
	assert.ok(bot.allow.includes(PermissionFlagsBits.SendMessages));
});

test("ensureVerifyChannel updates an existing channel for everyone, bot, and role", async () => {
	const { guild, roles, channels } = makeGuild();
	const role = { id: "r1", name: "Verified" };
	roles.set(role.id, role);
	const channel = {
		id: "c1",
		name: "verify",
		type: ChannelType.GuildText,
		isTextBased: () => true,
		permissionOverwrites: {
			edits: [],
			async edit(target, overwrites, options) {
				this.edits.push({ target, overwrites, options });
			},
		},
	};
	channels.set(channel.id, channel);
	const result = await setup.ensureVerifyChannel(guild, channel.id, role.id);
	assert.equal(result.created, false);
	assert.equal(channel.permissionOverwrites.edits.length, 3);
	assert.equal(channel.permissionOverwrites.edits[0].target, guild.roles.everyone);
	assert.equal(channel.permissionOverwrites.edits[1].target, guild.members.me.id);
	assert.equal(channel.permissionOverwrites.edits[2].target, role);
});

test("applyAccessModel denies View Channels for @everyone", async () => {
	const { guild, everyone } = makeGuild();
	const result = await setup.applyAccessModel(guild);
	assert.equal(everyone.permissions.has(PermissionFlagsBits.ViewChannel), false);
	assert.deepEqual(result.warnings, []);
});

test("applyAccessModel warns when @everyone has Administrator", async () => {
	const { guild } = makeGuild({ adminEveryone: true });
	const result = await setup.applyAccessModel(guild);
	assert.equal(result.warnings.length, 1);
	assert.match(result.warnings[0], /Administrator/);
});
