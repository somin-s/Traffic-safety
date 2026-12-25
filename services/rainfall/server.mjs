import { database, rainfall } from "../postgres.mjs";
import { serve, rows, scope, stamp } from "../common.mjs";
serve("rainfall", 4001, async (q) => {
  const meta = scope(q);
  const readings = (
    database ? await rainfall(meta) : rows("rainfall.csv", "reading_id")
  ).filter(
    (r) =>
      r.end <= meta.as_of && !(q.scenario === "gap" && r.reading_id === "R10"),
  );
  const hourly = [];
  for (let h = 6; h < 14; h++) {
    const start = stamp(h),
      end = stamp(h + 1);
    if (start < meta.start || end > meta.end) continue;
    const r = readings.find((x) => x.start === start && x.end === end);
    const mm = r?.rain_mm?.trim() ? Number(r.rain_mm) : null;
    hourly.push({
      start,
      end,
      rain_mm: Number.isFinite(mm) && mm >= 0 ? mm : null,
      id: r?.reading_id ?? null,
    });
  }
  const complete = hourly.every((r) => r.rain_mm != null);
  const observed_mm = hourly.reduce((a, r) => a + (r.rain_mm ?? 0), 0);
  return {
    ...meta,
    origin: database
      ? "PostgreSQL rainfall.rainfall_readings"
      : "M01/rainfall.csv",
    unit: "mm",
    gauge: "G1",
    complete,
    last_reading:
      readings
        .filter((r) => r.end <= meta.end && r.rain_mm)
        .map((r) => r.end)
        .sort()
        .at(-1) ?? null,
    observed_mm,
    rain_mm: complete ? observed_mm : null,
    hourly,
  };
});
