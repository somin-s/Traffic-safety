import { stamp, fixture } from "./common.mjs";

export const database = Boolean(process.env.PGHOST);
let pool;
async function select(sql, args) {
  try {
    if (!pool) {
      const { Pool } = await import("pg");
      pool ??= new Pool({
        database: process.env.PGDATABASE || "sitewatch",
        max: 4,
        connectionTimeoutMillis: 800,
        statement_timeout: 1200,
        options: "-c default_transaction_read_only=on",
      }).on("error", () => console.warn("Database connection interrupted"));
    }
    return (await pool.query(sql, args)).rows;
  } catch {
    throw Object.assign(Error("Database unavailable"), { status: 503 });
  }
}

export function rainfall(meta) {
  // Include earlier hours for last_reading during a gap.
  return select(
    `
    SELECT r.source_event_id AS reading_id, r.rainfall_mm::text AS rain_mm,
      to_char(r.interval_start AT TIME ZONE s.timezone,'YYYY-MM-DD"T"HH24:MI:SS"+13:00"') AS start,
      to_char(r.interval_end AT TIME ZONE s.timezone,'YYYY-MM-DD"T"HH24:MI:SS"+13:00"') AS "end"
    FROM core.sites s JOIN rainfall.rain_gauges g USING(site_id)
    JOIN rainfall.rainfall_readings r USING(gauge_id)
    WHERE s.site_code=$1 AND g.gauge_code='G1' AND r.quality_status='complete'
      AND s.simulated AND g.simulated AND r.simulated
      AND r.interval_start >= $2 AND r.interval_end <= $3`,
    [meta.site_id, stamp(6), meta.end],
  );
}

export function traffic(meta) {
  return select(
    `
    SELECT m.source_event_id AS event_id, g.gate_code AS gate_id, m.direction, m.occurred_at
    FROM core.sites s JOIN traffic.gates g USING(site_id)
    JOIN traffic.truck_movements m USING(gate_id)
    WHERE s.site_code=$1 AND g.gate_code IN ('A','B')
      AND s.simulated AND g.simulated AND m.simulated
      AND m.occurred_at >= $2 AND m.occurred_at < $3
    ORDER BY m.occurred_at,m.source_event_id`,
    [meta.site_id, meta.start, meta.end],
  );
}

export async function gis(meta, site) {
  const records = await select(
    `
    SELECT p.parcel_id::int AS id,p.appellation,p.land_district,
      p.survey_area_m2::float8 AS survey_area,p.calculated_area_m2::float8 AS calc_area,
      d.floor_area_m2::float8 AS floor,d.eligible_site_area_m2::float8 AS eligible,
      ST_AsGeoJSON(ST_Transform(ST_GeometryN(p.boundary,1),4326),14)::json AS boundary,
      z.zone_name,ST_AsGeoJSON(ST_Transform(ST_GeometryN(z.boundary,1),4326),14)::json AS zone,
      h.hazard_type,ST_AsGeoJSON(ST_Transform(ST_GeometryN(h.boundary,1),4326),14)::json AS flood,
      to_char(p.retrieved_at AT TIME ZONE s.timezone,'YYYY-MM-DD') AS retrieved
    FROM core.sites s JOIN core.site_parcels sp USING(site_id)
    JOIN gis.parcels p USING(parcel_id)
    JOIN gis.development_plans d USING(parcel_id)
    JOIN gis.zoning z ON z.simulated AND z.zone_code='Z1' AND ST_Intersects(p.boundary,z.boundary)
    JOIN gis.flood_hazards h ON h.simulated AND ST_Intersects(p.boundary,h.boundary)
    WHERE s.site_code=$1 AND p.parcel_id=$2 AND s.simulated AND d.simulated
      AND ST_NumGeometries(p.boundary)=1 AND ST_NumGeometries(z.boundary)=1
      AND ST_NumGeometries(h.boundary)=1 LIMIT 2`,
    [meta.site_id, site.reference_linz_id],
  );
  if (records.length !== 1)
    throw Error("Expected one KP01 parcel and overlay set");
  const {
    boundary,
    zone,
    flood,
    zone_name,
    hazard_type,
    floor,
    eligible,
    retrieved,
    ...properties
  } = records[0];
  // Marker coordinates belong to other schemas. Retain the demo markers
  // and match coincident vertices within projection round-trip tolerance.
  const points = fixture("simulated.geojson").features.filter(
    (f) => f.geometry.type === "Point" && f.properties.site_id === meta.site_id,
  );
  for (const point of points) {
    const [x, y] = point.geometry.coordinates;
    const vertex = boundary.coordinates[0].find(
      ([a, b]) => Math.hypot(a - x, b - y) < 1e-8,
    );
    if (vertex) point.geometry.coordinates = vertex;
  }
  const overlay = (id, label, geometry) => ({
    type: "Feature",
    geometry,
    properties: { site_id: meta.site_id, id, label, simulated: true },
  });
  return {
    parcel: {
      type: "FeatureCollection",
      crs: fixture("parcel.geojson").crs,
      features: [{ type: "Feature", properties, geometry: boundary }],
    },
    layers: {
      type: "FeatureCollection",
      features: [
        ...points,
        overlay("Z1", zone_name, zone),
        overlay("F1", hazard_type, flood),
      ],
    },
    floor,
    eligible,
    retrieved,
  };
}
