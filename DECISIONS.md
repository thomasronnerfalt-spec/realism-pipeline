# Decisions

## P1–P2 (2026-12-05)
- **TypeScript/Node instead of Python.** The machine has neither Python nor Docker; Node is already there, the game is
  TypeScript, and the world-tile code can be shared verbatim. It still runs in Docker on the NAS (`node:22` image).
- **Separate repo, output on GitHub Pages** (`docs/v1/`), not Cloudflare: the game's rule is no paid services, and a
  home NAS is not always up. The NAS (or any machine) runs the pipeline and pushes the output.
- **Overpass for OSM at pilot scale** (cached per tile). A whole-country run should read a Geofabrik extract instead;
  not needed for 20 tiles.
- **3DBAG through its OGC API** (≈ 50 buildings per page, ~10 pages per tile), not the GeoPackage/CityJSON tile
  downloads: no GDAL needed, and the paging was checked to return every building (same set as 16 small bboxes).
  Only the compact per-building summary is cached, not the raw CityJSON (≈ 40 kB per building).
- **Keyed by OSM id** (`w…`/`r…`, exactly the game's building ids) rather than a generated building index.
- **Roof classes** from 3DBAG's per-face azimuth/slope (checked against Newell normals – identical) weighted by plan
  area: < 30 % sloped → flat; one direction > 80 % → skillion; two opposite directions ≥ 85 % → gabled (ridge across
  them); all four present → hipped; steep (≥ 55°) + shallow (< 38°) faces ≥ 20 % each → mansard. Ridge direction is
  converted from RD grid to a true bearing (grid convergence ~1°).
- **No style ids from the pipeline.** The game's style packs choose facades; the pipeline delivers measured facts
  (shape, direction, heights, build year) so the two never disagree. Build year is exported for later era rules.
- **Render only in the game.** The enrichment never touches the grid, heights used by mapgen, or the simulation, so
  gameplay, bots and replays are identical with or without it.
