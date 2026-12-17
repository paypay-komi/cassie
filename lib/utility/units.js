"use strict";

// Factors convert a unit into the family's base (metres, grams, litres, m/s, seconds, bytes, m²).
const LENGTH = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
const MASS = { mg: 0.001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
const VOLUME = {
	ml: 0.001,
	l: 1,
	tsp: 0.00492892159375,
	tbsp: 0.01478676478125,
	cup: 0.2365882365,
	floz: 0.0295735295625,
	gal: 3.785411784,
};
const SPEED = { "m/s": 1, "km/h": 1 / 3.6, mph: 0.44704, kn: 0.514444 };
const TIME = { ms: 0.001, s: 1, min: 60, h: 3600, d: 86400 };
const DATA = {
	b: 1,
	kb: 1000,
	mb: 1e6,
	gb: 1e9,
	tb: 1e12,
	kib: 1024,
	mib: 1024 ** 2,
	gib: 1024 ** 3,
	tib: 1024 ** 4,
};
const AREA = { mm2: 1e-6, cm2: 1e-4, m2: 1, km2: 1e6, ft2: 0.09290304, acre: 4046.8564224, ha: 10000 };
const TEMP = new Set(["c", "f", "k"]);

const TABLES = { length: LENGTH, mass: MASS, volume: VOLUME, speed: SPEED, time: TIME, data: DATA, area: AREA };

const ALIASES = {
	millimeter: "mm", millimeters: "mm", centimeter: "cm", centimeters: "cm",
	meter: "m", meters: "m", metre: "m", metres: "m",
	kilometer: "km", kilometers: "km", kilometre: "km", kilometres: "km",
	inch: "in", inches: "in", foot: "ft", feet: "ft", yard: "yd", yards: "yd",
	mile: "mi", miles: "mi",
	milligram: "mg", gram: "g", grams: "g", kilogram: "kg", kilograms: "kg",
	ounce: "oz", ounces: "oz", pound: "lb", pounds: "lb",
	milliliter: "ml", milliliters: "ml", millilitre: "ml", liter: "l", liters: "l", litre: "l", litres: "l",
	teaspoon: "tsp", tablespoon: "tbsp", gallon: "gal", gallons: "gal",
	celsius: "c", fahrenheit: "f", kelvin: "k", "°c": "c", "°f": "f",
	second: "s", seconds: "s", sec: "s", minute: "min", minutes: "min",
	hour: "h", hours: "h", hr: "h", day: "d", days: "d",
	byte: "b", bytes: "b",
	kph: "km/h", kmh: "km/h", "km/hr": "km/h", mps: "m/s", knot: "kn", knots: "kn",
	hectare: "ha", hectares: "ha", acres: "acre",
	sqm: "m2", "m²": "m2", "ft²": "ft2", "km²": "km2", "cm²": "cm2",
};

function normUnit(unit) {
	const raw = String(unit || "").trim().toLowerCase().replace(/²/g, "2").replace(/\s+/g, "");
	return ALIASES[raw] || raw;
}

function familyOf(unit) {
	if (TEMP.has(unit)) return "temp";
	for (const [name, table] of Object.entries(TABLES)) {
		if (Object.hasOwn(table, unit)) return name;
	}
	return null;
}

function convertTemp(amount, from, to) {
	let kelvin;
	if (from === "c") kelvin = amount + 273.15;
	else if (from === "f") kelvin = ((amount - 32) * 5) / 9 + 273.15;
	else kelvin = amount;
	if (to === "c") return kelvin - 273.15;
	if (to === "f") return ((kelvin - 273.15) * 9) / 5 + 32;
	return kelvin;
}

function formatNumber(value) {
	if (!Number.isFinite(value)) return null;
	const abs = Math.abs(value);
	const digits = abs >= 100 ? 2 : abs >= 1 ? 4 : 6;
	return String(Number(value.toFixed(digits)));
}

/**
 * @returns {{amount:number, from:string, to:string, value:number, family:string, text:string}|null}
 */
function convertUnits(amount, fromRaw, toRaw) {
	const from = normUnit(fromRaw);
	const to = normUnit(toRaw);
	const n = Number(amount);
	if (!Number.isFinite(n)) return null;
	const family = familyOf(from);
	if (!family || familyOf(to) !== family) return null;
	const value = family === "temp" ? convertTemp(n, from, to) : (n * TABLES[family][from]) / TABLES[family][to];
	if (!Number.isFinite(value)) return null;
	return { amount: n, from, to, value, family, text: formatNumber(value) };
}

function parseUnitQuery(text) {
	const match = String(text || "")
		.trim()
		.match(/^(-?\d+(?:\.\d+)?)\s*([^\s]+)\s+(?:to|in)\s+([^\s]+)$/i);
	if (!match) return null;
	return convertUnits(match[1], match[2], match[3]);
}

module.exports = { convertUnits, parseUnitQuery, formatNumber, normUnit, familyOf };
