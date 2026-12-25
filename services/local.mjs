import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.SITEWATCH_PORT || 5310);
const names = ["web", "rainfall", "traffic", "gis", "mcp"];
const env = { ...process.env, HOST: "127.0.0.1" };
const testing = process.argv.includes("--test");
const mockFoundry = testing && process.argv.includes("--mock-foundry");
if (testing) env.SITEWATCH_FOUNDRY_ENABLED = "false";
const base = (i) => "http://127.0.0.1:" + (port + i);
names.forEach((name, i) => (env[name.toUpperCase() + "_URL"] = base(i)));
const jobs = [];
function stop() {
  for (const job of jobs) if (job.exitCode === null && !job.killed) job.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
for (const [i, name] of names.entries()) {
  const job = spawn(
    process.execPath,
    i
      ? ["services/" + name + "/server.mjs"]
      : mockFoundry
        ? ["--import", "./web/test/mock-foundry.mjs", "web/build/index.js"]
        : ["web/build/index.js"],
    { cwd: root, env: { ...env, PORT: String(port + i) }, stdio: "inherit" },
  );
  jobs.push(job);
  job.on("exit", (code) => {
    if (code) {
      process.exitCode = code;
      stop();
    }
  });
}
if (process.argv.includes("--test")) {
  try {
    for (let i = 0; i < 5; i++) {
      for (let n = 0; n < 60; n++) {
        if (jobs.some((j) => j.exitCode !== null))
          throw Error("Startup failure");
        if (
          await fetch(base(i) + "/health")
            .then((r) => r.ok)
            .catch(() => false)
        )
          break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    const { verify } = await import("./verify.mjs");
    await verify(base, mockFoundry);
    const ended = once(jobs[4], "exit");
    jobs[4].kill();
    await ended;
    if (
      (await fetch(base(0) + "/api?ask=wettest")).status !== 503 ||
      (await (await fetch(base(0) + "/api?hour=10")).json()).traffic
        .crossings !== 14
    )
      throw Error("Degradation failed");
    console.log("PASS isolated MCP loss, dashboard remains available");
  } finally {
    stop();
  }
}
