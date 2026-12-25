# Sitewatch | M01 sample data and scope
24 December 2026 • Traffic-safety proof of concept

## TS-01 | Scope review
Reviewed the six views in Traffic-safety.pen against these fixtures. Use this baseline for the PoC. This technical review does not record separate owner sign-off on visual design.

| View | Reference behaviour |
|---|---|
| Overview | 12 March 2026, 06:00 to 14:00 NZDT. 17 mm, 37 entries and 34 exits. |
| Gate activity | Select 10:00 to 11:00. Gate A North has 4 in and 5 out. B East has 2 in and 3 out. At 10:15 to 10:30 A has 1 in and 2 out. |
| Site map | Use parcel.geojson for the real boundary. Load simulated.geojson separately with clear demo labels. |
| Site assistant | Wettest hour starts at 10:00. Cite R10 for 6 mm and the 14 crossing events for 6 in and 8 out. Gate-specific rainfall is unavailable. |
| Mobile overview | The hours starting at 09, 10 and 11 show 4, 6 and 3 mm respectively. |
| Offline recovery | Snapshot at 11:00 shows the complete 10:00 hour. Show dashes for later hours until refresh at 14:05. |

## TS-02 | Shared data contract
Use site.json for the display context and KP01 as the only site. All timestamps use ISO 8601 with the Auckland offset on the sample date. Compare instants using start inclusive, end exclusive. Group by local hour or 15-minute interval. The final observation ends at 14:00, distinct from the refresh time.

- rainfall.csv contains hourly increments in millimetres at site gauge G1. Sum complete intervals only. Do not divide an hourly record into quarters or assign it to either gate. Missing is null, measured dry is 0.
- crossings.csv contains one row per gate passage. Filter by site_id and occurred_at, optionally gate_id A or B and direction IN or OUT. Omit a filter for both values. Count passages, not distinct vehicles or current occupancy. Coverage is complete only within the simulated feed window.
- IDs are stable text keys. Replaying identical event_id or reading_id values has no effect. Reject a conflicting payload under an existing ID. Read counts as integers and mm as decimals.
- expected_hourly.csv and expected_gate_15min.csv are comparison outputs. Never ingest these as additional readings. The gate table includes empty intervals.
- scenarios.json describes changes to apply separately to the base feed. Omitting R10 leaves 11 mm observed and the complete total unknown. For offline mode use only completed intervals ending by the saved time. Array order is rain, entries, exits.

## TS-03 | Replay and GIS evidence
Run python verify.py in this folder using Python 3.9+ with assertions enabled. The checks cover the summary, selected gate interval, duplicate replay, missing rain, offline recovery and source ID. No live connection is needed.

All operational data is synthetic. Individual timestamps and gate splits outside the displayed detail are illustrative. The site name, routes, access points, 3,000 m² floor area, light industry example and flood overlay make no claims about any actual land, use, hazard or access. The illustrative ratio 0.60 uses 3,000 / 5,000. No planning compliance is inferred.

## LINZ source and attribution
Sourced from the LINZ Data Service. Crown copyright reserved. Toitū Te Whenua Land Information New Zealand, NZ Primary Parcels, layer 50772. Licensed under CC BY 4.0 https://creativecommons.org/licenses/by/4.0/
https://data.linz.govt.nz/layer/50772-nz-primary-parcels/

Retrieved 24 December 2026 NZDT. Layer data edit timestamp 23 December 2026 00:07:55 UTC. This is a current reference snapshot, not a historical March survey. Query returned one feature and selected fields in WGS 84 longitude, latitude. Preserve attribution on maps and derivatives.
https://services.arcgis.com/xdsHIIxuCWByZiCB/arcgis/rest/services/LINZ_NZ_Primary_Parcels/FeatureServer/0/query?f=geojson&where=id%3D5079129&outFields=id,appellation,survey_area,calc_area,land_district&outSR=4326&returnGeometry=true

Lot 12 DP 175945, ID 5079129, North Auckland land district, selected to match the example lot number and area. Survey area 5,000 m², LINZ calculated area 5,001 m². At preparation the polygon passed a geometry validity check and measured 5,000.65 m² after projection to NZTM2000 (EPSG:2193). The simulated file derives gate points from the northernmost and easternmost vertices, a gauge inside the polygon, an example zone from the footprint and an illustrative southern clip. No actual gates, legal boundaries for field use, council zoning or flood layers were verified.
