const sharp = require("sharp");

function escapeXml(value) {
	return String(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function buildLineChartSvg(points, series, { title = "" } = {}) {
	const width = 900;
	const height = 360;
	const left = 64;
	const right = 24;
	const top = title ? 48 : 24;
	const bottom = 44;
	const plotW = width - left - right;
	const plotH = height - top - bottom;

	const max = Math.max(
		1,
		...points.flatMap((p) => series.map((s) => Number(p[s.key]) || 0)),
	);
	const n = points.length;
	const x = (i) => left + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
	const y = (v) => top + plotH - (v / max) * plotH;

	const grid = [0, 0.25, 0.5, 0.75, 1]
		.map((f) => {
			const value = Math.round(max * f);
			const gy = y(value);
			return `<line x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}" stroke="#2b2d31" stroke-width="1"/>
				<text x="${left - 8}" y="${gy + 4}" font-size="11" fill="#b5bac1" text-anchor="end">${value}</text>`;
		})
		.join("");

	const lines = series
		.map((s) => {
			const d = points
				.map(
					(p, i) =>
						`${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(Number(p[s.key]) || 0).toFixed(1)}`,
				)
				.join(" ");
			return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
		})
		.join("");

	const step = Math.max(1, Math.ceil(n / 10));
	const xLabels = points
		.map((p, i) =>
			i % step === 0 || i === n - 1
				? `<text x="${x(i).toFixed(1)}" y="${height - 14}" font-size="11" fill="#b5bac1" text-anchor="middle">${escapeXml(p.label)}</text>`
				: "",
		)
		.join("");

	const legend = series
		.map(
			(s, i) =>
				`<rect x="${left + i * 170}" y="${title ? 14 : 4}" width="12" height="12" rx="2" fill="${s.color}"/>
				<text x="${left + i * 170 + 18}" y="${(title ? 14 : 4) + 10}" font-size="12" fill="#e6e6e6">${escapeXml(s.label)}</text>`,
		)
		.join("");

	const titleText = title
		? `<text x="${left}" y="34" font-size="18" font-weight="700" fill="#ffffff">${escapeXml(title)}</text>`
		: "";

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
		<rect width="${width}" height="${height}" fill="#0f0f13"/>
		${titleText}${legend}${grid}${lines}${xLabels}
	</svg>`;
}

function buildBarChartSvg(items, { title = "", color = "#5865F2", format } = {}) {
	const width = 900;
	const barH = 30;
	const gap = 8;
	const left = 240;
	const right = 120;
	const top = title ? 48 : 20;
	const plotW = width - left - right;
	const height = top + items.length * (barH + gap) + 24;
	const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
	const fmt = format || ((v) => Number(v).toLocaleString());

	const rows = items
		.map((item, i) => {
			const y = top + i * (barH + gap);
			const w = Math.max(
				1,
				((Number(item.value) || 0) / max) * plotW,
			);
			return `<text x="${left - 12}" y="${y + 20}" font-size="13" fill="#e6e6e6" text-anchor="end">${escapeXml(item.label)}</text>
				<rect x="${left}" y="${y}" width="${plotW}" height="${barH}" rx="4" fill="#1b1c20"/>
				<rect x="${left}" y="${y}" width="${w.toFixed(1)}" height="${barH}" rx="4" fill="${color}"/>
				<text x="${left + plotW + 10}" y="${y + 20}" font-size="13" fill="#b5bac1">${escapeXml(fmt(item.value))}</text>`;
		})
		.join("");

	const titleText = title
		? `<text x="${left}" y="32" font-size="18" font-weight="700" fill="#ffffff">${escapeXml(title)}</text>`
		: "";

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
		<rect width="${width}" height="${height}" fill="#0f0f13"/>
		${titleText}${rows}
	</svg>`;
}

async function renderActivityChartPng(points, series, options = {}) {
	const svg = buildLineChartSvg(points, series, options);
	return sharp(Buffer.from(svg)).png().toBuffer();
}

async function renderBarChartPng(items, options = {}) {
	const svg = buildBarChartSvg(items, options);
	return sharp(Buffer.from(svg)).png().toBuffer();
}

module.exports = {
	buildLineChartSvg,
	buildBarChartSvg,
	renderActivityChartPng,
	renderBarChartPng,
};
