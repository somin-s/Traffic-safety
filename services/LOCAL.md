# Sitewatch local demonstration

From the project root in PowerShell with Node 22.12+ or Node 24 and npm installed, run the following. npm ci needs registry access or a populated package cache. After installation the app works entirely on this computer.

```powershell
npm.cmd --prefix web ci
npm.cmd --prefix web run check
npm.cmd --prefix web run build
node services/local.mjs --test
node services/local.mjs
```

Open [Sitewatch](http://127.0.0.1:5310/). Stop the launcher with Ctrl+C. To change the five consecutive loopback ports, set `$env:SITEWATCH_PORT='5410'` first. Rebuild after web changes. Close any prior Sitewatch tabs and reopen to activate an updated offline app.

## Local contract

| Port | Component | Example |
|---|---|---|
|5310|SvelteKit|GET /api?hour=10 or /api?hour=10&ask=wettest|
|5311|Rainfall|GET /data?site_id=KP01&hour=10|
|5312|Traffic|GET /data?site_id=KP01&hour=10&gate=A&direction=IN|
|5313|GIS|GET /data?site_id=KP01|
|5314|Read-only MCP|POST /mcp with JSON-RPC initialize, notifications/initialized, tools/list or tools/call|

Use hour 6 through 13 for 12 March 2026 NZDT. Omission returns 06:00 inclusive through 14:00 exclusive. Gate A or B and direction IN or OUT affect traffic only. Omit for all. The site is fixed. Service reads use M01 directly. Expected CSV files only enter the checks. DATA_DIR can point to a copy of M01. The MCP tools rainfall, traffic and gis take these same filters with a numeric hour and required site_id KP01. See the [MCP transport specification](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). Local stateless JSON responses only. Local mode requires no identity service. See [Foundry setup](FOUNDRY.md) for optional server-side inference. Keep private. Each process exposes /health and the four services expose /metrics. The x-request-id header links service logs.

## Acceptance walkthrough

- **TS04–06** Select 10:00. Expect 6 mm, 6 in and 8 out. Gate activity breaks this into four 15-minute intervals per gate. Select A North to highlight it on the map. The hour stays selected.
- **TS07–08** Compare the north and east gate points with the LINZ parcel vertices. The SVG uses a local longitude adjustment at 37° south. Source, dates and limitations are in M01/README.md. All overlays and floor area are illustrative. No legal or planning assessment.
- **TS09–10** Ask the default question under Assistant. The local rules query MCP, cite R10 and list 14 event IDs for both gates. Choose Missing rain to omit R10. The wettest hour becomes unknown and the selected hour retains its counts. Refresh to restore. The fallback supports sample intents only. Use the selectors for time and direction. No Microsoft Foundry integration was exercised.
- **TS11** Load the production build once at localhost or 127.0.0.1 with storage enabled. Choose 11:00 and Offline at 11:00. Later readings are dashes. Try again restores 3 mm, 4 in and 6 out for both gates. A service worker caches the app shell. Browser storage holds the last complete service response or explicitly simulated snapshot and filter choices. A real connection loss reuses the last saved data. Reconnection retries automatically. A first visit offline has no cache.
- **Degradation** The automated check terminates its own MCP child and verifies a 503 for chat while direct dashboard reads still return 14 passages. This does not test cloud replicas or monitoring.

