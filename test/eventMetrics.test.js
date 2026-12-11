const test = require("node:test");
const assert = require("node:assert/strict");
const eventMetrics = require("../lib/eventMetrics");

test("eventMetrics batches gateway events into GlobalStats", async () => {
	let increment = 0;
	const client = {
		db: {
			prisma: {
				globalStats: {
					async upsert({ update }) {
						increment = update.events.increment;
					},
				},
			},
		},
	};

	eventMetrics.record(client, "MessageCreate");
	eventMetrics.record(client, "MessageCreate");
	eventMetrics.record(client, "GuildMemberAdd");
	const result = await eventMetrics.flush();
	eventMetrics.stop();

	assert.equal(result.flushed, 3);
	assert.equal(increment, 3);
});
