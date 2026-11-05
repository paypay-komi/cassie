class BoostError extends Error {
	constructor(message, code = "boost_error", status = 400) {
		super(message);
		this.name = "BoostError";
		this.code = code;
		this.status = status;
	}
}

class BoostNotFoundError extends BoostError {
	constructor(message = "Boost setting not found") {
		super(message, "not_found", 404);
		this.name = "BoostNotFoundError";
	}
}

class BoostConflictError extends BoostError {
	constructor(message = "That boost setting already exists") {
		super(message, "conflict", 409);
		this.name = "BoostConflictError";
	}
}

module.exports = { BoostError, BoostNotFoundError, BoostConflictError };
