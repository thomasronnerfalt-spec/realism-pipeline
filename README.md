# realism-pipeline

Enriches OpenStreetMap buildings with **open** 3D data so levels in *Not on my street: Alien Invasion* look more like
the real place. The game only consumes the output: one small JSON file per ~400 m world tile, served as static files.

Pilot: the Netherlands (3DBAG) now; Stockholm next (needs the Lantmäteriet licence check first – see SOURCES.md).

## What it produces

`docs/v1/index.json` – format version, attribution, list of tile ids that exist.
`docs/v1/tiles/<tileId>.json` – per OSM building id (`w123`, `r456`, same ids as the game's mapgen):

```json
{ "roofShape": "gabled", "ridgeDir": 92.4, "eaveHeightM": 11.2, "ridgeHeightM": 15.8, "yearBuilt": 1665, "confidence": 0.86 }
```

- `roofShape`: flat | gabled | hipped | mansard | skillion | complex
- `ridgeDir`: ridge direction as a true bearing, 0–180° (0 = north–south ridge)
- heights are metres above ground; `confidence` 0–1 (the game ignores < 0.5)

Tile ids are the game's fixed world grid (`src/worldTiles.ts` is a copy – `tests/` pins known ids).
`docs/` is published with GitHub Pages: `https://thomasronnerfalt-spec.github.io/realism-pipeline/v1/…`.

## Run

```
npm install
npm test
npm run run-all -- amsterdam-canals utrecht-centre   # fetch (cached in cache/) → match → classify → docs/v1
```

Areas are in `areas.json`. Everything fetched is cached under `cache/`, so an interrupted run resumes where it
stopped and re-runs cost nothing. Requests go one at a time with an identifying User-Agent.

On the NAS: `docker compose run --rm pipeline npm run run-all` (see `docker-compose.yml`; mounts `cache/` and `docs/`).

## Steps

1. **Fetch** – OSM buildings per tile (Overpass, pilot scale) and 3DBAG CityJSON features per tile (OGC API, RD bbox).
2. **Match** – OSM `ref:bag` = BAG pand id (≈ 99 % in Amsterdam); otherwise footprint overlap ≥ 70 % / 50 %.
3. **Roof shape** – LoD2.2 roof faces (3DBAG's azimuth + slope per face, plan area) → flat / gabled / hipped /
   mansard / skillion / complex, ridge direction (RD grid → true bearing), eave and ridge height.
4. **Roof colour** (P3) – PDOK aerial photo pixels inside the footprint (shrunk 1 m), shadows and vegetation dropped,
   Lab median, snapped to the game's 16-tone roof palette; `roofColor` + `roofColorConfidence` per building
   (`RP_AERIAL=0` skips it).
5. **Greenery** (P4) – share of open (non-building) ground that is vegetation, sampled on a 10 m grid: PDOK photos in
   the Netherlands, Lantmäteriet's public 10 m orthophoto overviews in Sweden. Per tile: `green` (0–1).
6. **Sweden** (P4) – areas with region `se` get greenery only (no open per-building data without a login).
7. **Export** – per world tile JSON + index + `docs/v1/metrics.json`.

`scripts/flat-check.ts` makes an aerial mosaic of roofs classified flat (used to check the flat rule).

Not yet (later milestones): report +
nightly job (P5).

## Quality report

`docs/report/index.html` (on Pages: `/realism-pipeline/report/`) – the game rendered plain vs enriched, same camera, per pilot place (made by the game repo's
`scripts/dev/enrich-compare.ts`), plus the metrics.

## Licences

See `SOURCES.md` and `DATA-LICENSE.md`. Output data: ODbL (derived from OSM) with 3DBAG attribution (CC BY 4.0).
