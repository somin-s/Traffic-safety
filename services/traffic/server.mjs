import { database, traffic } from "../postgres.mjs";
import { serve, rows, scope, stamp } from "../common.mjs";
serve("traffic", 4002, async (q) => {
  const meta = scope(q);
  const events = (
    database ? await traffic(meta) : rows("crossings.csv", "event_id")
  ).filter(
    (e) =>
      (!q.gate || q.gate === e.gate_id) &&
      (!q.direction || q.direction === e.direction),
  );
  function tally(start, end, gate) {
    const complete = end <= meta.as_of;
    const selected = events.filter(
      (e) =>
        (!gate || gate === e.gate_id) &&
        Date.parse(e.occurred_at) >= Date.parse(start) &&
        Date.parse(e.occurred_at) < Date.parse(end) &&
        Date.parse(e.occurred_at) < Date.parse(meta.as_of),
    );
    const entries = selected.filter((e) => e.direction === "IN").length;
    return {
      start,
      end,
      gate,
      complete,
      entries: complete ? entries : null,
      exits: complete ? selected.length - entries : null,
      crossings: complete ? selected.length : null,
      ids: selected.map((e) => e.event_id),
    };
  }
  const hourly = [],
    quarters = [],
    gates = q.gate ? [q.gate] : ["A", "B"];
  for (let h = 6; h < 14; h++) {
    if (stamp(h) < meta.start || stamp(h) >= meta.end) continue;
    hourly.push(tally(stamp(h), stamp(h + 1)));
    for (let m = 0; m < 60; m += 15)
      for (const g of gates)
        quarters.push(
          tally(stamp(h, m), m === 45 ? stamp(h + 1) : stamp(h, m + 15), g),
        );
  }
  return {
    ...meta,
    origin: database
      ? "PostgreSQL traffic.truck_movements"
      : "M01/crossings.csv",
    unit: "passages",
    direction: q.direction,
    ...tally(meta.start, meta.end, q.gate),
    hourly,
    quarters,
    gates: gates.map((g) => tally(meta.start, meta.end, g)),
  };
});
