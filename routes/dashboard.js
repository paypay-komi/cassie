const path = require("path");

function buildLoginPage() {
	const socialUrl =
		"https://cassiethebot.com/assets/cassie/social/cassie-social-1200x630.png";
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Cassie Dashboard</title>
<meta property="og:title" content="Cassie Dashboard">
<meta property="og:description" content="Manage your Cassie bot settings — server configuration, command overrides, tags, and more.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://cassiethebot.com/dashboard">
<meta property="og:image" content="${socialUrl}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="theme-color" content="#05040C">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png">
<link rel="icon" type="image/png" sizes="512x512" href="/favicon-512.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-180.png">
<meta name="description" content="Manage your Cassie bot settings — server configuration, command overrides, tags, and more.">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  :root {
    --bg: #0f0f13;
    --card: #1a1a22;
    --text: #fff;
    --muted: #8e9297;
    --accent: #5865F2;
    --accent-hover: #4752c4;
    --border: #2a2a36;
  }
  body {
    background: var(--bg);
    color: var(--muted);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    line-height: 1.6;
  }
  a:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 32px 20px 0;
  }
  header img { width: 48px; height: 48px; border-radius: 12px; }
  header h1 { font-size: 22px; font-weight: 700; color: var(--text); flex: 1; }
  header nav { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px 18px; font-size: 14px; }
  header nav a { color: var(--muted); text-decoration: none; transition: color .15s; }
  header nav a:hover, header nav a[aria-current="page"] { color: var(--text); }
  main {
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 48px 20px 64px;
    flex: 1;
    display: grid;
    place-items: center;
  }
  .card {
    text-align: center;
    padding: 40px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    max-width: 420px;
    width: 100%;
  }
  .avatar { width: 64px; height: 64px; border-radius: 16px; margin-bottom: 18px; }
  .card h2 { font-size: 28px; color: var(--text); margin-bottom: 8px; }
  p { margin-bottom: 24px; font-size: 15px; }
  .btn {
    display: inline-block;
    background: var(--accent);
    color: #fff;
    padding: 12px 32px;
    border-radius: 8px;
    text-decoration: none;
    font-size: 15px;
    font-weight: 600;
  }
  .btn:hover { background: var(--accent-hover); }
  footer { border-top: 1px solid var(--border); padding: 24px 20px; text-align: center; font-size: 13px; color: var(--muted); }
  @media (max-width: 640px) {
    header { flex-direction: column; text-align: center; gap: 10px; }
    header nav { font-size: 13px; gap: 8px 14px; justify-content: center; }
  }
</style>
<script src="/assets/site-gate.js" defer></script>
</head>
<body>
<header>
  <img src="/assets/cassie/avatar/cassie-avatar-128.png" alt="Cassie" width="48" height="48">
  <h1>Cassie</h1>
  <nav aria-label="Site">
    <a href="/">Home</a>
    <a href="/dashboard" aria-current="page">Dashboard</a>
    <a href="/donate">Donate</a>
    <a href="/supporters">Supporters</a>
    <a href="/support">Support Server</a>
    <a href="/terms">Terms</a>
    <a href="/privacy">Privacy</a>
  </nav>
</header>
<main>
  <div class="card">
    <img class="avatar" src="/assets/cassie/avatar/cassie-avatar-128.png" alt="" width="64" height="64">
    <h2>Cassie Dashboard</h2>
    <p>Manage command permissions and server settings.</p>
    <a class="btn" href="/login">Login with Discord</a>
  </div>
</main>
<footer><span>&copy; 2026 Cassie. Not affiliated with Discord.</span></footer>
</body>
</html>`;
}

module.exports = {
	path: "/dashboard",
	method: "get",

	handler: (req, res) => {
		const session = req.session;

		if (!session?.user) {
			res.send(buildLoginPage());
			return;
		}

		res.sendFile(path.join(process.cwd(), "views", "dashboard.html"));
	},
};
