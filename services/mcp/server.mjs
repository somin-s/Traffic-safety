import { serve, scope } from "../common.mjs";
const names = ["rainfall", "traffic", "gis"];
const tools = names.map((name) => ({
  name,
  description:
    "Read KP01 " +
    name +
    " for 12 March 2026 NZDT. Gate and direction filter traffic only.",
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: "object",
    required: ["site_id"],
    additionalProperties: false,
    properties: {
      site_id: { const: "KP01", type: "string" },
      hour: { type: "integer", minimum: 6, maximum: 13 },
      gate: { type: "string", enum: ["A", "B"] },
      direction: { type: "string", enum: ["IN", "OUT"] },
      scenario: { type: "string", enum: ["offline", "gap"] },
    },
  },
}));
serve("mcp", 4004, async (_, req, res, requestId) => {
  if (req.headers.origin) {
    res.statusCode = 403;
    return;
  }
  let body = "",
    id = null;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const error = (code, message) => ({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16384) {
      res.statusCode = 413;
      return;
    }
  }
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return error(-32700, "Parse error");
  }
  if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return error(-32600, "Invalid request");
  id = msg.id;
  if (id === undefined) {
    res.statusCode = 202;
    return;
  }
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "sitewatch", version: "1.0.0" },
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools });
    case "tools/call": {
      const { name, arguments: q } = msg.params || {};
      try {
        if (
          !names.includes(name) ||
          !q ||
          ("hour" in q && !Number.isInteger(q.hour))
        )
          throw Error();
        scope(q);
      } catch {
        return error(-32602, "Tool or scope denied");
      }
      const base =
        process.env[name.toUpperCase() + "_URL"] ||
        "http://127.0.0.1:" + (4001 + names.indexOf(name));
      try {
        const data = await fetch(base + "/data?" + new URLSearchParams(q), {
          signal: AbortSignal.timeout(2500),
          headers: { "x-request-id": requestId },
        });
        if (!data.ok) throw Error();
        return reply({ content: [{ type: "text", text: await data.text() }] });
      } catch {
        return reply({
          isError: true,
          content: [{ type: "text", text: name + " unavailable" }],
        });
      }
    }
    default:
      return error(-32601, "Method not found");
  }
});
