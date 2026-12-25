import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const read = (name) =>
  readFileSync(
    join(
      process.env.DATA_DIR ||
        fileURLToPath(new URL("../M01/", import.meta.url)),
      name,
    ),
    "utf8",
  );
export const fixture = (name) => JSON.parse(read(name));
export function rows(file, key) {
  const [head, ...body] = read(file).trim().split(/\r?\n/);
  const records = new Map();
  for (const line of body) {
    const values = line.split(",");
    const record = Object.fromEntries(
      head.split(",").map((k, i) => [k, values[i]]),
    );
    if (record.site_id !== "KP01") continue;
    const id = typeof key === "function" ? key(record) : record[key];
    if (
      !id ||
      (records.has(id) &&
        JSON.stringify(records.get(id)) !== JSON.stringify(record))
    )
      throw Error("Conflicting record");
    records.set(id, record);
  }
  return [...records.values()];
}
export const stamp = (h, m = 0) =>
  "2026-03-12T" +
  String(h).padStart(2, "0") +
  ":" +
  String(m).padStart(2, "0") +
  ":00+13:00";
export function scope(q) {
  if (q.site_id !== "KP01")
    throw Object.assign(Error("Site denied"), { status: 403 });
  if (
    Object.keys(q).some(
      (k) => !["site_id", "hour", "gate", "direction", "scenario"].includes(k),
    ) ||
    (q.hour != null && !/^(6|7|8|9|10|11|12|13)$/.test(String(q.hour))) ||
    (q.gate != null && !["A", "B"].includes(q.gate)) ||
    (q.direction != null && !["IN", "OUT"].includes(q.direction)) ||
    (q.scenario != null && !["offline", "gap"].includes(q.scenario))
  )
    throw Object.assign(Error("Invalid filter"), { status: 400 });
  return {
    site_id: "KP01",
    start: stamp(Number(q.hour ?? 6)),
    end: stamp(q.hour == null ? 14 : Number(q.hour) + 1),
    as_of:
      fixture("site.json")[
        q.scenario === "offline" ? "offline_as_of" : "refreshed_at"
      ],
    simulated: true,
  };
}
export function serve(name, port, handler) {
  let count = 0,
    errors = 0,
    duration = 0;
  createServer(async (req, res) => {
    const before = performance.now();
    const id = /^[\w.-]{1,80}$/.test(req.headers["x-request-id"] || "")
      ? req.headers["x-request-id"]
      : crypto.randomUUID();
    res.setHeader("x-request-id", id);
    res.setHeader("content-type", "application/json");
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/metrics") {
        res.setHeader("content-type", "text/plain; version=0.0.4");
        return res.end(
          "sitewatch_requests_total " +
            count +
            "\nsitewatch_errors_total " +
            errors +
            "\nsitewatch_duration_seconds_sum " +
            duration +
            "\n",
        );
      }
      if (url.pathname === "/health") return res.end('{"ok":true}');
      if (url.pathname !== (name === "mcp" ? "/mcp" : "/data")) {
        res.statusCode = 404;
        return res.end();
      }
      if (req.method !== (name === "mcp" ? "POST" : "GET")) {
        res.statusCode = 405;
        return res.end();
      }
      const q = Object.fromEntries(url.searchParams);
      const out = await handler(q, req, res, id);
      res.end(JSON.stringify(out));
    } catch (e) {
      res.statusCode = e.status || 500;
      res.end(
        JSON.stringify({ error: e.status ? e.message : "Service unavailable" }),
      );
    } finally {
      // Health probes and Prometheus scrapes are not application requests.
      if (!/^\/(health|metrics)(?:\?|$)/.test(req.url)) {
        count++;
        if (res.statusCode >= 400) errors++;
        const ms = performance.now() - before;
        duration += ms / 1000;
        console.log(
          JSON.stringify({
            service: name,
            request_id: id,
            status: res.statusCode,
            ms: Math.round(ms),
          }),
        );
      }
    }
  }).listen(Number(process.env.PORT || port), process.env.HOST || "0.0.0.0");
}
