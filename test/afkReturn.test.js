const test = require("node:test");
const assert = require("node:assert/strict");
const afkReturn = require("../events/afkReturn");

test("afkReturn ignores system messages", async () => {
	let replied = false;
	let sent = false;
	const client = { afk: new Map([["u1", { SnoozeTime: 0 }]]) };
	const message = {
		author: { id: "u1" },
		system: true,
		reply: async () => {
			replied = true;
		},
		channel: {
			send: async () => {
				sent = true;
			},
		},
	};

	await afkReturn.execute(client, message);

	assert.equal(replied, false);
	assert.equal(sent, false);
});

test("afkReturn falls back to channel.send when reply is rejected", async () => {
	let sent = false;
	const client = { afk: new Map([["u1", { SnoozeTime: 0 }]]) };
	const message = {
		author: { id: "u1" },
		system: false,
		reply: async () => {
			const err = new Error("Cannot reply to a system message");
			err.code = 50035;
			throw err;
		},
		channel: {
			send: async () => {
				sent = true;
				return {
					createMessageComponentCollector: () => ({ on() {} }),
				};
			},
		},
	};

	await afkReturn.execute(client, message);

	assert.equal(sent, true);
});