// Map Prisma driver errors to short API responses so dashboard tabs
// show a useful message instead of a bare HTTP 500.

function prismaHttpError(err) {
	const code = err?.code;
	if (code === "P2021" || err?.meta?.driverAdapterError?.cause?.kind === "TableDoesNotExist") {
		return {
			status: 503,
			error: "database tables are missing; run prisma migrate deploy",
		};
	}
	if (code === "P2022") {
		return {
			status: 503,
			error: "database columns are missing; run prisma migrate deploy",
		};
	}
	if (code === "P2002") {
		return { status: 409, error: "already exists" };
	}
	return { status: 500, error: "internal_error" };
}

async function withPrismaHttp(res, fn) {
	try {
		return await fn();
	} catch (err) {
		const mapped = prismaHttpError(err);
		if (mapped.status >= 500) {
			console.error("[prismaHttp]", err?.code || "", err?.message || err);
		}
		return res.status(mapped.status).json({ ok: false, error: mapped.error });
	}
}

module.exports = { prismaHttpError, withPrismaHttp };
