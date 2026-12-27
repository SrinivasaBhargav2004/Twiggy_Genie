import "dotenv/config";
import { disconnectPrisma } from "@twiggy/database";
import { createApiApp } from "./app.js";

const port = Number(process.env.PORT ?? 5000) || 5000;
const { app, simulator, agentConfig } = createApiApp();

const server = app.listen(port, "0.0.0.0", () => {
  simulator.start();
  const baseUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "") || `http://localhost:${port}`;
  console.log(
    JSON.stringify({
      event: "server_started",
      port,
      mcp: `${baseUrl}/mcp`,
      health: `${baseUrl}/health`,
      aiConfigured: Boolean(agentConfig.geminiApiKey),
      model: agentConfig.geminiModel,
    }),
  );
});

async function shutdown(): Promise<void> {
  simulator.stop();
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
