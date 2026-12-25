import { serve, scope, fixture } from "../common.mjs";
serve("gis", 4003, (q) => {
  const meta = scope(q),
    site = fixture("site.json"),
    parcel = fixture("parcel.geojson"),
    layers = fixture("simulated.geojson");
  const area = parcel.features[0].properties.survey_area,
    floor = site.floor_area_m2;
  if (parcel.features[0].properties.id !== site.reference_linz_id)
    throw Error();
  return {
    ...meta,
    parcel,
    layers,
    origin:
      "LINZ NZ Primary Parcels 50772 · Crown copyright reserved · CC BY 4.0",
    edited: "2026-12-23",
    retrieved: "2026-12-24",
    overlaySource: "M01/simulated.geojson · demo only · 24 Dec 2026",
    unit: "m²",
    floor,
    area,
    ratio:
      Number.isFinite(area) &&
      area > 0 &&
      area === site.site_area_m2 &&
      Number.isFinite(floor) &&
      floor >= 0
        ? floor / area
        : null,
  };
});
