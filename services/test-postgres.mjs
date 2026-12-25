import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { verify } from "./verify.mjs";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("../", import.meta.url));
const password = () => randomBytes(32).toString("hex");
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const db = execFileSync(
  "docker",
  [
    "run",
    "--rm",
    "-d",
    "--tmpfs",
    "/var/lib/postgresql/data",
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD",
    "-e",
    "POSTGRES_DB=sitewatch",
    "postgis/postgis:17-3.5",
  ],
  { encoding: "utf8", env: { ...process.env, POSTGRES_PASSWORD: password() } },
).trim();
const jobs = [];
const base = (i) =>
  "http://127.0.0.1:" + (Number(process.env.SITEWATCH_PORT || 18730) + i);
async function ready(fn) {
  for (let n = 0; n < 100; n++) {
    if (await fn()) return;
    await delay(200);
  }
  throw Error("Startup timeout");
}
try {
  const port = docker("port", db, "5432/tcp").split(":").at(-1);
  await ready(() => {
    try {
      return docker(
        "exec",
        db,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
        "-d",
        "sitewatch",
      ).includes("accepting connections");
    } catch {
      return false;
    }
  });
  function sql(input) {
    execFileSync(
      "docker",
      [
        "exec",
        "-i",
        db,
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        "-d",
        "sitewatch",
      ],
      { input, stdio: ["pipe", "ignore", "inherit"] },
    );
  }
  for (const f of ["schema", "seed"])
    sql(readFileSync(cwd + "db/" + f + ".sql"));
  const env = {
    ...process.env,
    HOST: "127.0.0.1",
    SITEWATCH_FOUNDRY_ENABLED: "false",
  };
  for (const k of Object.keys(env)) if (k.startsWith("PG")) delete env[k];
  const names = ["web", "rainfall", "traffic", "gis", "mcp"];
  names.forEach((name, i) => (env[name.toUpperCase() + "_URL"] = base(i)));
  for (const [i, name] of names.entries()) {
    const child = { ...env, PORT: new URL(base(i)).port };
    if (i >= 1 && i <= 3) {
      Object.assign(child, {
        PGHOST: "127.0.0.1",
        PGPORT: port,
        PGDATABASE: "sitewatch",
        PGUSER: name + "_reader",
        PGPASSWORD: password(),
      });
      sql(`CREATE ROLE ${child.PGUSER} LOGIN PASSWORD '${child.PGPASSWORD}';
     GRANT USAGE ON SCHEMA core,${name} TO ${child.PGUSER};
     GRANT SELECT ON ALL TABLES IN SCHEMA core,${name} TO ${child.PGUSER};`);
    }
    jobs.push(
      spawn(
        process.execPath,
        [i ? "services/" + name + "/server.mjs" : "web/build/index.js"],
        { cwd, env: child, stdio: ["ignore", "ignore", "inherit"] },
      ),
    );
  }
  await ready(async () => {
    if (jobs.some((j) => j.exitCode !== null)) throw Error("Service stopped");
    return (
      await Promise.all(
        names.map((_, i) =>
          fetch(base(i) + "/health")
            .then((r) => r.ok)
            .catch(() => false),
        ),
      )
    ).every(Boolean);
  });
  await verify(base);
  // Mutation only in this disposable database proves reads are not fixtures.
  sql(
    "UPDATE rainfall.rainfall_readings SET rainfall_mm=7 WHERE source_event_id='R10'; DELETE FROM traffic.truck_movements WHERE source_event_id='E036'; UPDATE gis.development_plans SET floor_area_m2=2500;",
  );
  const data = await (await fetch(base(0) + "/api?hour=10")).json();
  assert.deepEqual(
    [data.rainfall.rain_mm, data.traffic.crossings, data.gis.ratio],
    [7, 13, 0.5],
  );
  assert.match(
    (await (await fetch(base(0) + "/api?ask=wettest")).json()).answer,
    /7 mm.*13 crossings/,
  );
  sql("REVOKE SELECT ON rainfall.rainfall_readings FROM rainfall_reader");
  const denied = await fetch(base(1) + "/data?site_id=KP01");
  assert.equal(denied.status, 503);
  assert.deepEqual(await denied.json(), { error: "Database unavailable" });
  console.log(
    "PASS isolated roles, live PostgreSQL changes, MCP and redacted failure",
  );
} finally {
  for (const job of jobs) job.kill();
  docker("stop", "-t", "2", db);
}
