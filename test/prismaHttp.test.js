const test = require("node:test");
const assert = require("node:assert/strict");
const { prismaHttpError } = require("../lib/prismaHttp");

test("maps missing tables to a migrate hint", () => {
	const mapped = prismaHttpError({
		code: "P2021",
		meta: { driverAdapterError: { cause: { kind: "TableDoesNotExist" } } },
	});
	assert.equal(mapped.status, 503);
	assert.match(mapped.error, /migrate deploy/);
});

test("maps unknown errors to internal_error", () => {
	const mapped = prismaHttpError(new Error("boom"));
	assert.equal(mapped.status, 500);
	assert.equal(mapped.error, "internal_error");
});
