const path = require("path");

function buildLoginPage() {
	const socialUrl =
		"https://nekomi.tailef6033.ts.net/assets/cassie/social/cassie-social-1200x630.png";
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Cassie Dashboard</title>
<meta property="og:title" content="Cassie Dashboard">
<meta property="og:description" content="Manage your Cassie bot settings — server configuration, command overrides, tags, and more.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://nekomi.tailef6033.ts.net/dashboard">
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
  body { background: #0f0f13; color: #b5bac1; font-family: -apple-system, Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
  .card { text-align: center; padding: 40px; }
  .avatar { width: 64px; height: 64px; border-radius: 16px; margin-bottom: 18px; }
  h1 { font-size: 28px; color: #fff; margin-bottom: 8px; }
  p { margin-bottom: 24px; font-size: 15px; }
  .btn { display: inline-block; background: #5865F2; color: #fff; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-size: 15px; font-weight: 600; }
  .btn:hover { background: #4752c4; }
</style>
<script src="/assets/site-gate.js" defer></script>
</head>
<body>
<div class="card">
  <img class="avatar" src="/assets/cassie/avatar/cassie-avatar-128.png" alt="" width="64" height="64">
  <h1>Cassie Dashboard</h1>
  <p>Manage command permissions and server settings.</p>
  <a class="btn" href="/login">Login with Discord</a>
</div>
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
