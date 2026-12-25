import { database, gis } from "../postgres.mjs";
import { serve, scope, fixture } from "../common.mjs";
serve("gis", 4003, async (q) => {
  const meta = scope(q),
    site = fixture("site.json"),
    { parcel, layers, floor, eligible, retrieved } = database
      ? await gis(meta, site)
      : {
          parcel: fixture("parcel.geojson"),
          layers: fixture("simulated.geojson"),
          floor: site.floor_area_m2,
          eligible: site.site_area_m2,
          retrieved: "2026-12-24",
        };
  const area = parcel.features[0].properties.survey_area;
  if (parcel.features[0].properties.id !== site.reference_linz_id)
    throw Error();
  return {
    ...meta,
    parcel,
    layers,
    origin:
      "LINZ NZ Primary Parcels 50772 · Crown copyright reserved · CC BY 4.0",
    edited: "2026-12-23",
    retrieved,
    overlaySource: database
      ? "PostGIS polygons and M01 demo markers"
      : "M01/simulated.geojson · demo only · 24 Dec 2026",
    unit: "m²",
    floor,
    area,
    ratio:
      Number.isFinite(area) &&
      area > 0 &&
      area === eligible &&
      Number.isFinite(floor) &&
      floor >= 0
        ? floor / area
        : null,
  };
});
