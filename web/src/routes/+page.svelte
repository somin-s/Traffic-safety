<script>
  import { onMount } from "svelte";
  import Map from "./Map.svelte";
  import "./style.css";
  const tabs = ["Overview", "Gate activity", "Site map", "Assistant"],
    hours = [6, 7, 8, 9, 10, 11, 12, 13],
    clock = (h) => String(h).padStart(2, "0") + ":00";
  let tab = $state(0),
    hour = $state(10),
    gate = $state(""),
    direction = $state(""),
    data = $state(null),
    offline = $state(false),
    scenario = $state(""),
    table = $state(false),
    loading = $state(true),
    result = $state(null),
    question = $state("How busy were the gates in the wettest hour?"),
    asking = $state(false),
    seq = 0,
    chat = 0,
    storage = $state(true);
  const show = (n) => n ?? "–";
  const key = "sitewatch-v1";
  function save(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      storage = false;
    }
  }
  function load(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      storage = false;
      return null;
    }
  }
  function reset() {
    result = null;
    asking = false;
    chat++;
  }
  async function refresh(mode = "") {
    const ticket = ++seq;
    reset();
    loading = true;
    try {
      const response = await fetch("/api" + (mode ? "?scenario=" + mode : ""), {
        cache: "no-store",
      });
      const next = await response.json();
      if (ticket !== seq) return;
      if (!response.ok || next.errors.length === 3) throw Error();
      data = next;
      scenario = mode;
      offline = mode === "offline";
      if (!next.errors.length && mode !== "gap") save(key, data);
    } catch {
      if (ticket === seq) {
        data = load(key);
        offline = true;
        scenario = "";
      }
    } finally {
      if (ticket === seq) loading = false;
    }
  }
  onMount(() => {
    const saved = load(key + "-filters");
    if (saved) {
      hour = saved.hour;
      gate = saved.gate;
      direction = saved.direction;
    }
    refresh();
    const online = () => refresh(),
      disconnect = () => {
        seq++;
        loading = false;
        offline = true;
        reset();
        data = load(key) || data;
      };
    window.addEventListener("online", online);
    window.addEventListener("offline", disconnect);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", disconnect);
    };
  });
  $effect(() => {
    if (data) {
      save(key + "-filters", { hour, gate, direction });
      reset();
    }
  });
  function summarize(list) {
    const total = (k) =>
      list.length && list.every((x) => x[k] != null)
        ? list.reduce((a, x) => a + x[k], 0)
        : null;
    return {
      rain: total("rain"),
      entries: total("entries"),
      exits: total("exits"),
      crossings: total("crossings"),
    };
  }
  let quarters = $derived(
    (data?.traffic?.quarters || [])
      .filter((x) => !gate || x.gate === gate)
      .map((x) => {
        const entries = direction === "OUT" && x.complete ? 0 : x.entries,
          exits = direction === "IN" && x.complete ? 0 : x.exits;
        return {
          ...x,
          entries,
          exits,
          crossings: x.complete ? entries + exits : null,
        };
      }),
  );
  let rows = $derived(
    hours.map((h, i) => ({
      ...summarize(quarters.filter((x) => +x.start.slice(11, 13) === h)),
      rain: data?.rainfall?.hourly[i]?.rain_mm ?? null,
      h,
    })),
  );
  let totals = $derived(summarize(rows));
  let current = $derived(rows[hour - 6]);
  let savedAt = $derived(
    (data?.traffic || data?.rainfall || data?.gis)?.as_of.slice(11, 16),
  );
  let wet = $derived(
    totals.rain != null &&
      current.rain === Math.max(...rows.map((x) => x.rain)),
  );
  async function ask() {
    const n = ++chat;
    asking = true;
    result = null;
    const params = new URLSearchParams({ hour });
    if (gate) params.set("gate", gate);
    if (direction) params.set("direction", direction);
    if (scenario) params.set("scenario", scenario);
    try {
      const r = await fetch("/api?" + params, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ask: question.trim() }),
      });
      const reply = await r.json();
      if (n === chat) result = reply;
    } catch {
      if (n === chat) result = { error: "Assistant unavailable" };
    } finally {
      if (n === chat) asking = false;
    }
  }
</script>

<svelte:head><title>Sitewatch · Kōwhai Park</title></svelte:head>
<header>
  <div>
    <strong>◩ Sitewatch</strong>
    <nav>
      {#each tabs as name, i}<button
          aria-pressed={tab === i}
          onclick={() => (tab = i)}
        >
          {name}
        </button>{/each}
    </nav>
    <mark>Simulated data</mark>
  </div>
</header>
<main>
  <div class="filters">
    <div>
      <small>Development · KP01</small>
      <h2>Kōwhai Park, Auckland</h2>
      <span>12 Mar 2026 · 06:00–14:00 NZDT</span>
    </div>
    <label>
      Gate<select bind:value={gate}>
        <option value="">Both gates</option><option value="A">
          A · North
        </option><option value="B">B · East</option>
      </select>
    </label>
    <label>
      Direction<select bind:value={direction}>
        <option value="">Both directions</option><option value="IN">
          In only
        </option><option value="OUT">Out only</option>
      </select>
    </label>
    <label>
      Selected hour<select bind:value={hour}>
        {#each hours as h}<option value={h}>
            {clock(h)} – {clock(h + 1)}
          </option>{/each}
      </select>
    </label>
    <div>
      <small>
        Last rain reading {show(data?.rainfall?.last_reading?.slice(11, 16))}
      </small><br />{offline ? "Saved" : "Refreshed"}
      {show(savedAt)} NZDT
    </div>
  </div>
  {#if loading}<p role="status">Loading observations…</p>{/if}
  {#if offline || data?.errors.length || data?.rainfall?.complete === false}<div
      class="warning"
      role="status"
    >
      {offline
        ? data
          ? "Offline · Saved at " + savedAt + " NZDT"
          : "Offline · No saved observations"
        : data?.rainfall?.complete === false
          ? "Missing R10 · 11 mm observed"
          : "Unavailable · " + data.errors.join(", ")}. A dash means
      unavailable, not zero.
      <button onclick={() => refresh()}>Try again</button>
    </div>{/if}
  {#if !storage}<p>
      Device storage unavailable. Offline recovery may be limited.
    </p>{/if}
  {#if data}
    <h1>
      {[
        "Rainfall and truck movements",
        "Gate activity",
        "Site map",
        "Site assistant",
      ][tab]}
    </h1>
    {#if tab < 2}
      <div class="stats">
        {#each [["rain", "Site rainfall"], ["entries", "Trucks in"], ["exits", "Trucks out"], ["crossings", "Total crossings"]] as [k, title]}
          <div>
            {title}<b>
              {show((tab === 0 ? totals : current)[k])}{k === "rain"
                ? " mm"
                : ""}
            </b>
          </div>{/each}
      </div>
    {/if}
    {#if tab === 0}
      <section>
        <div class="line">
          <h2>Hourly readings</h2>
          <button class="switch" onclick={() => (table = !table)}>
            {table ? "View charts" : "View as table"}
          </button>
        </div>
        {#if !table}
          <div class="chart">
            {#each [["rain", "Rain (mm)", "#1a62a1"], ["entries", "Trucks in", "#006554"], ["exits", "Trucks out", "#9c461d"]] as [k, label, color]}
              <strong>{label}</strong>
              {#each rows as row}<button
                  class={hour === row.h ? "active" : ""}
                  aria-label={label + " " + clock(row.h) + " " + show(row[k])}
                  onclick={() => (hour = row.h)}
                >
                  {show(row[k])}<i
                    style:background={color}
                    style:height={(row[k] || 0) * 6 + "px"}
                  ></i>
                </button>{/each}
            {/each}<span></span>{#each hours as h}<button
                onclick={() => (hour = h)}
              >
                {clock(h)}
              </button>{/each}
          </div>
        {/if}
        <table class={!table ? "mobile" : ""}>
          <thead>
            <tr><th>Start</th><th>Rain (mm)</th><th>In</th><th>Out</th></tr>
          </thead><tbody>
            {#each rows as row}<tr class={hour === row.h ? "active" : ""}>
                <td>
                  <button onclick={() => (hour = row.h)}>
                    {clock(row.h)}
                  </button>
                </td><td>{show(row.rain)}</td><td>{show(row.entries)}</td><td>
                  {show(row.exits)}
                </td>
              </tr>{/each}
          </tbody>
        </table>
      </section>
      <div class="line detail">
        <div>
          <strong>
            {clock(hour)} – {clock(hour + 1)}
            {wet ? " · Wettest hour" : ""}
          </strong>
          <p>
            {show(current.rain)} mm site rain · {show(current.entries)} in · {show(
              current.exits,
            )} out · {show(current.crossings)} crossings
          </p>
        </div>
        <button onclick={() => (tab = 3)}>Ask assistant</button><button
          class="primary"
          onclick={() => (tab = 1)}
        >
          Review gates
        </button>
      </div>
    {:else if tab === 1}
      <section>
        <div class="line">
          <h2>{clock(hour)} – {clock(hour + 1)}</h2>
          <button onclick={() => (tab = 2)}>Locate on site map</button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Interval</th><th>Gate</th><th>In</th><th>Out</th><th>
                Total
              </th>
            </tr>
          </thead><tbody>
            {#each quarters.filter((x) => +x.start.slice(11, 13) === hour) as x}
              <tr>
                <td>{x.start.slice(11, 16)}–{x.end.slice(11, 16)}</td><td>
                  <button
                    onclick={() => {
                      gate = x.gate;
                      tab = 2;
                    }}
                  >
                    {x.gate === "A" ? "A North" : "B East"}
                  </button>
                </td><td>{show(x.entries)}</td><td>{show(x.exits)}</td><td>
                  {show(x.crossings)}
                </td>
              </tr>{/each}
            <tr class="active">
              <th colspan="2">Hour total</th><td>
                {show(current.entries)}
              </td><td>{show(current.exits)}</td><td>
                {show(current.crossings)}
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          Each entry or exit counts as one crossing. Rain is measured at the
          site gauge only.
        </p>
      </section>
    {:else if tab === 2}
      <section>
        {#if data.gis}<Map gis={data.gis} {gate} />{:else}Map unavailable{/if}<button
          onclick={() => (tab = 1)}
        >
          View gate activity
        </button>
      </section>
    {:else}
      <section>
        <h2>
          {offline
            ? "Offline"
            : data?.foundryEnabled
              ? "Microsoft Foundry enabled"
              : "Local fallback"} · Read-only MCP
        </h2>
        <p>
          Simulated records · {data?.foundryEnabled && !offline
            ? "Questions and simulated hourly summaries go to Microsoft Foundry. Avoid personal details."
            : "Local data only."} Ask about the wettest hour, selected hour or gate
          rainfall.
        </p>
        <form
          onsubmit={(event) => {
            event.preventDefault();
            ask();
          }}
        >
          <input
            aria-label="Question"
            maxlength="200"
            bind:value={question}
          /><button
            class="primary"
            disabled={offline || asking || !question.trim()}
          >
            {asking ? "Checking…" : "Ask"}
          </button>
        </form>
        <button onclick={() => (question = "How much rain fell at Gate B?")}>
          Gate B rainfall
        </button>
        <button
          onclick={() =>
            (question = "How busy were the gates in the wettest hour?")}
        >
          Wettest hour
        </button>
        {#if offline}<p>Reconnect to ask.</p>{/if}
        {#if result}<article aria-live="polite">
            {#if result.mode}<p>
                {result.mode === "foundry"
                  ? "Microsoft Foundry · MCP figures"
                  : "Local fallback · Read-only MCP"}
              </p>{/if}
            <h2>{result.answer || result.error}</h2>
            {#each result.sources || [] as source}<p>{source}</p>{/each}<button
              onclick={() => {
                tab = 0;
                table = true;
              }}
            >
              View rainfall table
            </button><button onclick={() => (tab = 1)}>
              View gate activity
            </button>
          </article>{/if}
      </section>
    {/if}
  {/if}
  <footer>
    Local demo <button disabled={loading} onclick={() => refresh("offline")}>
      Offline at 11:00
    </button><button disabled={loading} onclick={() => refresh("gap")}>
      Missing rain
    </button><button disabled={loading} onclick={() => refresh()}>
      Refresh at 14:05
    </button>
  </footer>
</main>
