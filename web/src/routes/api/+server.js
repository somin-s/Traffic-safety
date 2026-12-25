import { interpret } from "$lib/server/foundry.js";
import { json } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
const names = ["rainfall", "traffic", "gis", "mcp"];
const base = (name) =>
  env[name.toUpperCase() + "_URL"] ||
  "http://127.0.0.1:" + (4001 + names.indexOf(name));
export function GET(event) {
  return handle(event);
}

export async function POST(event) {
  const { request, url } = event;
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== url.origin) ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return json({ error: "Invalid request" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    typeof body?.ask !== "string" ||
    !body.ask.trim() ||
    body.ask.length > 200 ||
    url.searchParams.has("ask")
  )
    return json({ error: "Invalid question" }, { status: 400 });
  return handle(event, body.ask.trim());
}

async function handle({ url, locals }, question) {
  const {
    ask = question,
    hour,
    site_id = "KP01",
    gate,
    direction,
    scenario,
    ...rest
  } = Object.fromEntries(url.searchParams);
  if (
    site_id !== "KP01" ||
    Object.keys(rest).length ||
    (hour !== undefined && !/^(6|7|8|9|10|11|12|13)$/.test(hour)) ||
    (gate !== undefined && !["A", "B"].includes(gate)) ||
    (direction !== undefined && !["IN", "OUT"].includes(direction)) ||
    (scenario !== undefined && !["gap", "offline"].includes(scenario))
  )
    return json({ error: "Invalid scope" }, { status: 400 });
  const q = { site_id };
  if (gate) q.gate = gate;
  if (direction) q.direction = direction;
  if (scenario) q.scenario = scenario;
  if (hour) q.hour = Number(hour);
  const headers = { "x-request-id": locals.id };
  const errors = [];
  const protocol = "2025-06-18";
  async function rpc(method, params, id) {
    const response = await fetch(base("mcp") + "/mcp", {
      method: "POST",
      signal: AbortSignal.timeout(3500),
      headers: {
        ...headers,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": protocol,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw Error();
    if (id === undefined) return;
    const message = await response.json();
    if (message.id !== id || !message.result || message.result.isError)
      throw Error();
    return message.result;
  }
  if (ask) {
    try {
      const init = await rpc(
        "initialize",
        {
          protocolVersion: protocol,
          capabilities: {},
          clientInfo: { name: "sitewatch-web", version: "1.0.0" },
        },
        10,
      );
      if (init.protocolVersion !== protocol || !init.capabilities.tools)
        throw Error();
      await rpc("notifications/initialized", {});
    } catch {
      return json(
        { error: "Assistant unavailable", errors: ["mcp"] },
        { status: 503 },
      );
    }
  }
  async function read(name) {
    try {
      if (ask) {
        const result = await rpc(
          "tools/call",
          { name, arguments: q },
          names.indexOf(name),
        );
        return JSON.parse(result.content[0].text);
      }
      const r = await fetch(base(name) + "/data?" + new URLSearchParams(q), {
        headers,
        signal: AbortSignal.timeout(3500),
      });
      if (!r.ok) throw Error();
      return await r.json();
    } catch {
      errors.push(name);
      return null;
    }
  }
  if (!ask) {
    const [rainfall, traffic, gis] = await Promise.all(
      names.slice(0, 3).map((n) => read(n)),
    );
    return json({
      rainfall,
      traffic,
      gis,
      errors,
      foundryEnabled: env.SITEWATCH_FOUNDRY_ENABLED === "true",
    });
  }
  const selected = q.hour ?? 10;
  const requestedGate = ask.match(/\bgate\s+([ab])\b/i)?.[1].toUpperCase();
  if (requestedGate) q.gate = requestedGate;
  delete q.hour;
  const [rain, traffic] = await Promise.all([
    read("rainfall"),
    read("traffic"),
  ]);
  if (!rain && !traffic)
    return json({ error: "Assistant unavailable", errors }, { status: 503 });
  const best = rain?.complete
    ? rain.hourly.reduce((a, b) => (a.rain_mm >= b.rain_mm ? a : b))
    : null;
  const snapshot = (h) => ({
    hourNZDT: h,
    siteRainMm: rain?.hourly[h - 6]?.rain_mm ?? null,
    crossings: traffic?.hourly[h - 6]?.complete
      ? traffic.hourly[h - 6].crossings
      : null,
  });
  const plan =
    question && scenario !== "offline"
      ? await interpret(env, {
          question,
          site: q.site_id,
          date: "2026-03-12",
          gate: q.gate || "both",
          direction: q.direction || "both",
          selected: snapshot(selected),
          wettest: best ? snapshot(Number(best.start.slice(11, 13))) : null,
        })
      : null;
  const wet = plan?.interval === "wettest" || /wettest|highest rain/i.test(ask);
  const gateRain =
    plan?.focus === "gateRain" ||
    /rain.*(?:at|for) gate|gate [ab].*rain/i.test(ask);
  const h = wet && best ? Number(best.start.slice(11, 13)) : selected;
  const r = rain?.hourly[h - 6],
    t = traffic?.hourly[h - 6];
  const sources = [];
  if (rain)
    sources.push(
      rain.origin +
        " · " +
        (r?.id || "missing interval") +
        " · G1" +
        (wet ? " · compared 06:00–14:00 NZDT" : ""),
    );
  if (t)
    sources.push(traffic.origin + " · " + (t.ids.join(", ") || "no events"));
  let answer =
    (wet
      ? best
        ? "Wettest hour. "
        : "Incomplete rainfall coverage. Wettest hour unknown. Showing selected hour. "
      : "") +
    String(h).padStart(2, "0") +
    ":00–" +
    String(h + 1).padStart(2, "0") +
    ":00 NZDT · " +
    (q.gate ? "Gate " + q.gate : "Both gates") +
    ". ";
  if (gateRain)
    answer += "Gate rainfall unavailable. Only the site gauge reports. ";
  const rainText =
    r?.rain_mm == null
      ? "Site rain unavailable. "
      : r.rain_mm + " mm site rain. ";
  const trafficText = t?.complete
    ? t.crossings + " crossings, " + t.entries + " in and " + t.exits + " out."
    : "Traffic unavailable.";
  const counts =
    trafficText + (direction ? " Filtered to " + direction + " only." : "");
  answer +=
    plan?.focus === "traffic"
      ? counts + " " + rainText.trim()
      : rainText + counts;
  if (
    plan?.focus === "unsupported" ||
    (!plan &&
      !/wettest|rain|truck|gate|traffic|crossing|hour|busy|entries|exits/i.test(
        ask,
      ))
  )
    answer =
      "I can summarise rainfall and traffic for the selected or wettest hour only.";
  return json({ mode: plan ? "foundry" : "local", answer, sources, errors });
}
