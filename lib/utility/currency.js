"use strict";

// Backup rates: how many of each currency equal 1 USD. Used when the live hop is quiet.
const FALLBACK_PER_USD = {
	USD: 1,
	EUR: 0.92,
	GBP: 0.78,
	JPY: 149,
	CAD: 1.36,
	AUD: 1.53,
	BRL: 5.7,
	MXN: 18.2,
	INR: 84,
	CNY: 7.2,
	KRW: 1400,
	CHF: 0.88,
	RUB: 90,
	SEK: 10.4,
	NOK: 10.8,
	NZD: 1.68,
};

function fallbackQuote() {
	return { base: "USD", rates: { ...FALLBACK_PER_USD }, backup: true };
}

/**
 * Convert using a quote of the form { base, rates } where 1 base = rates[code] of that code.
 * The base currency is treated as rate 1 even if it is missing from rates.
 */
function convertAmount(amount, from, to, quote) {
	const n = Number(amount);
	const source = String(from || "").trim().toUpperCase();
	const target = String(to || "").trim().toUpperCase();
	if (!Number.isFinite(n) || !/^[A-Z]{3}$/.test(source) || !/^[A-Z]{3}$/.test(target)) return null;
	if (!quote?.rates) return null;
	const rate = (code) => {
		if (code === quote.base) return 1;
		const value = quote.rates[code];
		return Number.isFinite(value) ? value : null;
	};
	const fromRate = rate(source);
	const toRate = rate(target);
	if (fromRate == null || toRate == null || fromRate === 0) return null;
	return (n / fromRate) * toRate;
}

function formatMoney(value) {
	if (!Number.isFinite(value)) return null;
	const digits = Math.abs(value) >= 100 ? 2 : 4;
	return String(Number(value.toFixed(digits)));
}

module.exports = { FALLBACK_PER_USD, fallbackQuote, convertAmount, formatMoney };
