/**
 * Hidden reeps easter egg for Cassie's site.
 * Type "reeps" anywhere outside form fields, or click the faint
 * scythe mark in the footer. No tracking, no network calls, and no
 * layout change until it peeks in. Free to use.
 */
(() => {
	if (window.__reepsEgg) return;
	window.__reepsEgg = true;

	const WORD = "reeps";
	const SHOW_MS = 3000;
	const LINES = [
		"judgment day is cancelled. you get to live\u00A0☠️",
		"i checked the list. you're not on it ☠️",
		"the colony sent me. you're doing fine ☠️",
	];

	const script = document.currentScript;
	const imgSrc =
		script && script.src
			? script.src.replace(/\.js(?:\?.*)?$/i, ".webp")
			: "/reeps-egg.webp";

	const style = document.createElement("style");
	style.textContent = `
		.reeps-egg-mark{
			position:absolute;
			right:0;
			bottom:8px;
			width:14px;
			height:14px;
			padding:0;
			border:0;
			background:transparent;
			color:currentColor;
			opacity:.14;
			cursor:pointer;
			line-height:0;
			z-index:2;
		}
		.reeps-egg-mark.is-fixed{
			position:fixed;
			right:10px;
			bottom:10px;
		}
		.reeps-egg-mark:hover{opacity:.45}
		.reeps-egg-mark:focus{outline:none}
		.reeps-egg-mark svg{display:block;width:12px;height:12px}
		.reeps-egg-peek{
			position:fixed;
			left:16px;
			bottom:16px;
			z-index:99999;
			display:flex;
			align-items:flex-end;
			gap:10px;
			max-width:calc(100vw - 32px);
			pointer-events:none;
			transform:translateY(calc(100% + 28px));
			opacity:0;
			visibility:hidden;
			transition:transform .5s cubic-bezier(.22,.8,.24,1),opacity .35s ease,visibility .35s;
		}
		.reeps-egg-peek.is-in{
			transform:none;
			opacity:1;
			visibility:visible;
			pointer-events:auto;
		}
		.reeps-egg-sprite{
			width:88px;
			height:88px;
			border-radius:18px;
			box-shadow:0 8px 24px rgba(0,0,0,.45);
			display:block;
			flex:0 0 auto;
			background:#15122a;
		}
		.reeps-egg-line{
			margin:0 0 6px;
			max-width:min(340px,calc(100vw - 130px));
			padding:8px 12px;
			border:1px solid #2a2a36;
			border-radius:12px 12px 12px 4px;
			background:#1a1a22;
			color:#fff;
			font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
			box-shadow:0 10px 30px rgba(0,0,0,.4);
			white-space:nowrap;
		}
		@media (max-width:420px){
			.reeps-egg-sprite{width:72px;height:72px}
			.reeps-egg-line{max-width:160px;font-size:12px;white-space:normal}
		}
		@media (prefers-reduced-motion:reduce){
			.reeps-egg-peek{
				transform:none;
				transition:opacity .2s ease,visibility .2s ease;
			}
		}
	`;
	document.head.appendChild(style);

	const mark = document.createElement("button");
	mark.type = "button";
	mark.className = "reeps-egg-mark";
	mark.setAttribute("aria-hidden", "true");
	mark.tabIndex = -1;
	mark.innerHTML =
		'<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" focusable="false">' +
		'<path d="M5 15 V6"/>' +
		'<path d="M5 5.5 Q10 1 15 4.5 Q10 3.2 5 5.5"/>' +
		'<circle cx="5" cy="5.6" r="1.15" fill="currentColor" stroke="none"/>' +
		"</svg>";

	function placeMark() {
		const footer = document.querySelector("footer");
		if (footer) {
			if (window.getComputedStyle(footer).position === "static") {
				footer.style.position = "relative";
			}
			footer.appendChild(mark);
		} else {
			mark.classList.add("is-fixed");
			document.body.appendChild(mark);
		}
	}

	const peek = document.createElement("div");
	peek.className = "reeps-egg-peek";
	peek.setAttribute("aria-live", "polite");
	peek.setAttribute("aria-atomic", "true");
	peek.innerHTML =
		'<img class="reeps-egg-sprite" alt="" width="88" height="88">' +
		'<p class="reeps-egg-line"></p>';
	const img = peek.querySelector(".reeps-egg-sprite");
	const lineEl = peek.querySelector(".reeps-egg-line");
	img.src = imgSrc;
	img.addEventListener("error", () => {
		img.style.display = "none";
	});

	function mount() {
		if (!document.body) return;
		document.body.appendChild(peek);
		placeMark();
	}

	let hideTimer = 0;
	let visible = false;
	let lineIndex = 0;

	function hide() {
		visible = false;
		peek.classList.remove("is-in");
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = 0;
		}
	}

	function show() {
		if (!peek.isConnected) mount();
		lineEl.textContent = LINES[lineIndex % LINES.length];
		lineIndex += 1;
		peek.classList.add("is-in");
		visible = true;
		if (hideTimer) clearTimeout(hideTimer);
		hideTimer = window.setTimeout(hide, SHOW_MS);
	}

	mark.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		show();
	});

	let buf = "";
	document.addEventListener("keydown", (event) => {
		// Leave modifier chords alone (live site already uses ctrl+shift+alt+m).
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		if (event.isComposing) return;

		const target = event.target;
		if (
			target &&
			(target.isContentEditable ||
				(typeof target.closest === "function" &&
					target.closest(
						"input, textarea, select, [contenteditable='true'], [contenteditable='']",
					)))
		) {
			buf = "";
			return;
		}

		if (event.key === "Escape" && visible) {
			hide();
			return;
		}

		if (!event.key || event.key.length !== 1) {
			if (event.key !== "Shift") buf = "";
			return;
		}

		const ch = event.key.toLowerCase();
		if (ch < "a" || ch > "z") {
			buf = "";
			return;
		}

		buf = (buf + ch).slice(-WORD.length);
		if (buf === WORD) {
			buf = "";
			show();
		}
	});

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", mount);
	} else {
		mount();
	}
})();
