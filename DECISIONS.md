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

## P3 – roof colours from aerial photos (2026-12-05)

- **PDOK "Actueel_ortho25" WMTS, level 13 (0.42 m/px)**, not the 8 cm imagery: a roof colour needs tens of pixels,
  not detail, and 0.42 m keeps the download small (≈ 350 tiles of 256 px for both pilot areas, cached).
  Licence checked in the NGR metadata (CC BY 4.0, credit "Beeldmateriaal.nl", no use conditions).
- **Footprint shrunk by 1 m, shadows (luma < 38) and vegetation dropped, per-channel Lab median.** Edges mix in walls,
  gutters and street; the median shrugs off skylights, solar panels and chimneys.
- **White balance per tile:** the photos carry a slight green/cyan cast (median a* ≈ −5 on bitumen roofs), which
  made every red tile roof snap to grey. Each tile measures the cast as the median a*/b* of its flat roofs (mostly
  neutral bitumen/gravel; ignored if fewer than 15 or implausibly strong), removes it and doubles the chroma (aerial
  colours are dull) before snapping. Checked against crops in `docs/report/img/colour-check-utrecht.png`.
- **Snapped to a 16-tone toy roof palette** (tiles, greys/zinc, bitumen/gravel, copper green, sedum) instead of the
  raw colour: aerial colours are dull and shadowed, and the game's look is soft and saturated. The raw median is only
  used to choose the tone. Records below colour confidence 0.4 get no colour; the game uses ≥ 0.5.
- **Flat-roof check:** 37 % of matched buildings are classed flat. An aerial mosaic of the largest flats and of the
  doubtful ones (10–30 % sloped area, large and small, in `docs/report/img/flat-check-*.png`) shows they really are
  flat: big blocks, and canal houses whose narrow pitched/mansard front is a small part of a flat roof behind. The
  < 30 % rule stays; such a front is too small to model as its own roof in the game.

## P4 – greenery, facade rules, Stockholm (2026-12-05)

- **Stockholm gets greenery only.** Every open Swedish source with real per-building value needs a login or has no
  stated licence: Lantmäteriet's orthophotos, laser/surface model and buildings are CC BY 4.0 (HVD) but download
  needs a Geotorget account (401 without one); Stockholms stad's 8 cm orthophoto WMS is public and tagged "Öppen
  data" but its metadata names no licence. OSM in Stockholm has almost no build years (2 % of buildings in
  Södermalm), so there is no year-based rule either. The 10 m public overview images of Lantmäteriet's CC BY 4.0
  orthophotos are too coarse for roofs (a Södermalm roof strip is ~1 px) but fine for a green share.
  **Owner decision needed** for real Stockholm roofs/heights: a free Geotorget account for the NAS.
- **Greenery = vegetation share of open ground per tile**, not tree positions: trees are gameplay cover in the game,
  and the enrichment stays render-only. The game uses it for the ground tint and low grass tufts/flowers.
- **Per-source vegetation thresholds** (ExG and Lab a*): PDOK has a green cast, the overviews are dull; calibrated by
  eye on `docs/report/img/green-check.png` (Jordaan canals' trees, Vondelpark, Danderyd gardens, Tensta, Gamla stan).
  The NL and SE values are each consistent within their source, not perfectly comparable across sources.
- **Facade rules stay in the game** (see P2): the pipeline delivers the build year; the game's Dutch city pack gives
  buildings from 1965 on a post-war look and the Dutch villa pack picks eras by year (P3). No style ids in the data.
