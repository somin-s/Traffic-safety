<script>
  let { gis, gate } = $props();
  let zone = $state(true),
    flood = $state(true),
    points = $state(true),
    boundary = $state(true),
    zoom = $state(1);
  let parcel = $derived(gis.parcel.features[0]);
  let layers = $derived(gis.layers.features);
  // Local equirectangular projection for the small KP01 footprint
  function xy([lon, lat]) {
    return [
      240 + (lon - 174.9205) * Math.cos((37 * Math.PI) / 180) * 220000,
      200 - (lat + 37.01005) * 220000,
    ];
  }
  const polygon = (f) => f.geometry.coordinates[0].map(xy).join(" ");
</script>

<div class="split">
  <div class="map">
    <svg
      viewBox="0 0 480 400"
      role="img"
      aria-label="KP01 parcel with north up and simulated gates"
    >
      <defs>
        <pattern id="stripe" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 8L8 0" stroke="#1a62a1" stroke-width="3" />
        </pattern>
      </defs>
      <g transform="translate(240 200) scale({zoom}) translate(-240 -200)">
        {#each layers.filter((f) => f.geometry.type === "Polygon") as f}
          {#if f.properties.id === "Z1" ? zone : flood}<polygon
              points={polygon(f)}
              fill={f.properties.id === "Z1" ? "#a8d7bb" : "url(#stripe)"}
            />{/if}
        {/each}
        {#if boundary}<polygon
            points={polygon(parcel)}
            fill="none"
            stroke="#182f38"
            stroke-width="2.5"
          />{/if}
        <text x="210" y="155">Lot 12</text>
        {#if points}
          {#each layers.filter((f) => f.geometry.type === "Point") as f}
            <g transform="translate({xy(f.geometry.coordinates).join(' ')})">
              <circle
                r={gate === f.properties.id ? 17 : 12}
                stroke="#182f38"
                stroke-width="2"
                fill={gate === f.properties.id ? "#ffd26a" : "white"}
              />
              <text
                text-anchor="middle"
                y="5"
                font-weight="bold"
                font-size="13"
              >
                {f.properties.id}
              </text>
              <text x="0" y="-22" text-anchor="middle" font-size="13">
                {f.properties.label}
              </text>
            </g>
          {/each}
        {/if}
      </g>
      <text x="18" y="30">↑ N</text>
    </svg>
    <button
      aria-label="Zoom in"
      onclick={() => (zoom = Math.min(2, zoom + 0.2))}
    >
      +
    </button>
    <button
      aria-label="Zoom out"
      onclick={() => (zoom = Math.max(0.6, zoom - 0.2))}
    >
      −
    </button>
  </div>
  <aside>
    <h2>{parcel.properties.appellation}</h2>
    <label>
      <input type="checkbox" bind:checked={boundary} /> Parcel boundary
    </label>
    <p>
      <a href="https://data.linz.govt.nz/layer/50772-nz-primary-parcels/">
        {gis.origin}
      </a><br />Edited {gis.edited} · retrieved {gis.retrieved}
    </p>
    <h3>Simulated layers</h3>
    <label>
      <input type="checkbox" bind:checked={points} /> Gates &amp; site gauge
    </label>
    <label>
      <input type="checkbox" bind:checked={zone} /> Green · Light industry
    </label>
    <label>
      <input type="checkbox" bind:checked={flood} /> Stripes · Flood overlap
    </label>
    <p>{gis.overlaySource}</p>
    {#if gis.ratio != null}<h3>
        Example floor space ratio {gis.ratio.toFixed(2)} : 1
      </h3>
      <p>{gis.floor} m² example floor area / {gis.area} m² survey area</p>{/if}
    <small>
      Illustration only. No verified hazard, access or planning determination.
    </small>
  </aside>
</div>

<style>
  .map {
    background-color: #f0f4f3;
    background-image:
      linear-gradient(#dce6e4 1px, transparent 1px),
      linear-gradient(90deg, #dce6e4 1px, transparent 1px);
    background-size: 32px 32px;
    padding: 10px;
  }
  svg {
    width: 100%;
    max-height: 490px;
  }
  label {
    display: block;
    padding: 6px;
  }
  aside {
    padding: 10px;
  }
  p {
    font-size: 14px;
    line-height: 1.5;
  }
</style>
