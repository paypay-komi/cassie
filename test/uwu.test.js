// uwu speak transform.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const { uwuify, EMOTICONS } = require(path.join(ROOT, "lib", "uwu.js"));
const uwuLock = require(path.join(ROOT, "lib", "uwuLock.js"));

const plain = { stutter: false, emoticons: false };

test("core substitutions r/l -> w and you -> u", () => {
	assert.equal(uwuify("Hello world", plain), "Hewwo wowwd");
	assert.equal(uwuify("you are", plain), "u awe");
});

test("n followed by a vowel becomes ny", () => {
	assert.equal(uwuify("no", plain), "nyo");
	assert.equal(uwuify("name", plain), "nyame");
});

test("mentions, code, emojis and links are preserved", () => {
	const input = "<@123> check `code here` <:cat:456> https://example.com/x";
	assert.equal(uwuify(input, plain), input);
});

test("emoticons are appended unless one is already present", () => {
	const out = uwuify("hi", { stutter: false });
	assert.ok(out.startsWith("hi"));
	assert.ok(EMOTICONS.some((e) => out.endsWith(e.trim())));
	assert.equal(uwuify("uwu", { stutter: false }), "uwu");
});

test("stutter prefixes words when the rng triggers", () => {
	assert.equal(uwuify("hello", { stutter: true, emoticons: false, rng: () => 0 }), "h-hewwo");
	assert.equal(uwuify("hello", { stutter: true, emoticons: false, rng: () => 1 }), "hewwo");
});

test("non-strings and empty input pass through", () => {
	assert.equal(uwuify(""), "");
	assert.equal(uwuify(null), null);
	assert.equal(uwuify(undefined), undefined);
});

test("a lock change during an in-flight lookup is not lost to a stale cache", async () => {
	uwuLock.invalidateGuild();
	let resolveUsers;
	let calls = 0;
	const prisma = {
		uwuLockUser: {
			findMany: () => {
				calls += 1;
				if (calls === 1) {
					return new Promise((resolve) => {
						resolveUsers = resolve;
					});
				}
				return Promise.resolve([{ userId: "u1" }]);
			},
		},
		uwuLockRole: { findMany: async () => [] },
	};

	const pending = uwuLock.getSets(prisma, "g-race");
	uwuLock.invalidateGuild("g-race");
	resolveUsers([]);
	const stale = await pending;
	assert.equal(stale.users.size, 0);

	const fresh = await uwuLock.getSets(prisma, "g-race");
	assert.equal(fresh.users.has("u1"), true);
});

test("a failed lookup does not cache an empty lock set", async () => {
	uwuLock.invalidateGuild();
	let fail = true;
	const prisma = {
		uwuLockUser: {
			findMany: async () => {
				if (fail) throw new Error("db down");
				return [{ userId: "u2" }];
			},
		},
		uwuLockRole: { findMany: async () => [] },
	};

	const broken = await uwuLock.getSets(prisma, "g-db");
	assert.equal(broken.users.size, 0);

	fail = false;
	const recovered = await uwuLock.getSets(prisma, "g-db");
	assert.equal(recovered.users.has("u2"), true);
});

test("transient DB errors fall back to the last known lock set", async () => {
	uwuLock.invalidateGuild();
	let fail = false;
	const prisma = {
		uwuLockUser: {
			findMany: async () => {
				if (fail) throw new Error("db down");
				return [{ userId: "u3" }];
			},
		},
		uwuLockRole: { findMany: async () => [] },
	};

	await uwuLock.getSets(prisma, "g-stale");
	fail = true;
	const stale = await uwuLock.getSets(prisma, "g-stale", { fresh: true });
	assert.equal(stale.users.has("u3"), true);
});
