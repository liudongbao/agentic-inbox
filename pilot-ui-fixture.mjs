import { createServer } from "vite";

const fixture = {
	name: "pilot-provider-rejection",
	configureServer(server) {
		server.middlewares.use((request, response, next) => {
			const url = request.url?.split("?")[0] ?? "";
			if (request.method !== "POST" || !/^\/api\/v1\/mailboxes\/[^/]+\/emails(?:\/[^/]+\/(?:reply|forward))?$/.test(url)) {
				return next();
			}
			request.resume();
			response.writeHead(502, { "content-type": "application/json" });
			response.end(JSON.stringify({
				error: "Cloudflare Email Sending rejected this message (E_RECIPIENT_NOT_ALLOWED).",
			}));
		});
	},
};

const server = await createServer({
	plugins: [fixture],
	resolve: { dedupe: ["react", "react-dom"] },
	optimizeDeps: {
		include: ["react", "react/jsx-runtime", "react-dom/client", "react-router", "@cloudflare/kumo", "@phosphor-icons/react", "@tanstack/react-query"],
	},
	server: { host: "127.0.0.1", port: Number(process.env.AIGOV_PILOT_PORT || "5186"), strictPort: true },
});
await server.listen();
server.printUrls();
