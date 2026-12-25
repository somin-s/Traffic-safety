import assert from "node:assert/strict";
import { rows } from "./common.mjs";
export async function verify(base, mockFoundry = false) {
  const get = async (path, i = 0) => {
    const response = await fetch(base(i) + path, {
      headers: { "x-request-id": "local-check" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-request-id"), "local-check");
    return response.json();
  };
  const day = await get("/api");
  assert.deepEqual(
    [day.rainfall.rain_mm, day.traffic.entries, day.traffic.exits],
    [17, 37, 34],
  );
  for (const [i, e] of rows("expected_hourly.csv", "start").entries()) {
    const t = day.traffic.hourly[i],
      r = day.rainfall.hourly[i];
    assert.deepEqual(
      [r.start, r.end, r.rain_mm, t.entries, t.exits],
      [e.start, e.end, +e.rain_mm, +e.entries, +e.exits],
    );
  }
  const expected = rows("expected_gate_15min.csv", (r) => r.start + r.gate_id);
  for (const e of expected) {
    const x = day.traffic.quarters.find(
      (x) => x.start === e.start && x.gate === e.gate_id,
    );
    assert.deepEqual(
      [x.entries, x.exits, x.crossings],
      [+e.entries, +e.exits, +e.crossings],
    );
  }
  const sample = await get("/api?hour=10");
  assert.deepEqual(
    [sample.rainfall.rain_mm, sample.traffic.entries, sample.traffic.exits],
    [6, 6, 8],
  );
  assert.deepEqual(
    sample.traffic.gates.map((g) => [g.entries, g.exits]),
    [
      [4, 5],
      [2, 3],
    ],
  );
  assert.equal(
    (await get("/api?hour=10&gate=A&direction=OUT")).traffic.crossings,
    5,
  );
  const gap = await get("/api?hour=10&scenario=gap");
  assert.equal(gap.rainfall.rain_mm, null);
  assert.equal(gap.rainfall.complete, false);
  assert.equal(gap.rainfall.last_reading, gap.rainfall.start);
  assert.equal((await get("/api?scenario=gap")).rainfall.observed_mm, 11);
  console.log(
    "PASS M02 sample, filters, gap, 8 hours and " +
      expected.length +
      " quarter rows",
  );
  const { gis } = day;
  assert.equal(gis.ratio, 0.6);
  const polygon = gis.parcel.features[0];
  assert.equal(polygon.properties.id, 5079129);
  for (const g of gis.layers.features.slice(0, 2))
    assert.ok(
      polygon.geometry.coordinates[0].some(
        (c) => String(c) === String(g.geometry.coordinates),
      ),
    );
  const rpc = async (method, params) =>
    fetch(base(4) + "/mcp", {
      method: "POST",
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
    }).then((r) => r.json());
  assert.ok((await rpc("initialize", {})).result.capabilities.tools);
  assert.equal((await rpc("tools/list")).result.tools.length, 3);
  for (const [name, site_id] of [
    ["gis", "KP02"],
    ["write", "KP01"],
  ])
    assert.equal(
      (await rpc("tools/call", { name, arguments: { site_id } })).error.code,
      -32602,
    );
  const reply = await get("/api?ask=wettest&hour=8");
  assert.match(reply.answer, /6 mm.*14 crossings.*6 in and 8 out/);
  assert.match(reply.sources[0], /R10/);
  assert.equal(reply.sources[1].match(/E\d+/g).length, 14);
  assert.match(
    (await get("/api?ask=wettest&scenario=gap")).answer,
    /unknown.*14 crossings/,
  );
  assert.match(
    (await get("/api?ask=rain%20at%20gate%20B")).answer,
    /Gate rainfall unavailable/,
  );
  console.log(
    "PASS M03 parcel and gate alignment, ratio, scope, local answers and evidence",
  );
  if (mockFoundry) {
    const post = (ask, query = "hour=10") =>
      fetch(base(0) + "/api?" + query, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ask }),
      });
    const cloud = await (
      await post("How busy during peak precipitation?", "hour=8")
    ).json();
    assert.equal(cloud.mode, "foundry");
    assert.match(cloud.answer, /14 crossings, 6 in and 8 out.*6 mm/);
    assert.match(cloud.sources[0], /R10/);
    assert.equal(cloud.sources[1].match(/E\d+/g).length, 14);
    const gap = await (await post("wettest", "hour=10&scenario=gap")).json();
    assert.equal(gap.mode, "foundry");
    assert.match(gap.answer, /unknown.*14 crossings.*rain unavailable/);
    for (const ask of ["rain throttle", "rain malformed", "rain forged"]) {
      const fallback = await (await post(ask)).json();
      assert.equal(fallback.mode, "local");
      assert.match(fallback.answer, /6 mm/);
    }
    assert.equal((await post("rain", "site_id=KP02")).status, 400);
    assert.equal((await post("x".repeat(201))).status, 400);
    assert.equal(
      (await (await post("rain", "scenario=offline")).json()).mode,
      "local",
    );
    console.log("PASS mock Foundry POST, citations, gaps, fallback, scope");
  }
  const saved = await get("/api?scenario=offline");
  assert.equal(saved.traffic.hourly[4].crossings, 14);
  assert.deepEqual(
    [
      saved.rainfall.hourly[5].rain_mm,
      saved.traffic.hourly[5].entries,
      saved.traffic.hourly[5].exits,
    ],
    [null, null, null],
  );
  assert.deepEqual(
    [
      day.rainfall.hourly[5].rain_mm,
      day.traffic.hourly[5].entries,
      day.traffic.hourly[5].exits,
    ],
    [3, 4, 6],
  );
  assert.equal((await fetch(base(0) + "/service-worker.js")).status, 200);
  console.log("PASS TS11 snapshot, refresh data, service worker endpoint");
}
