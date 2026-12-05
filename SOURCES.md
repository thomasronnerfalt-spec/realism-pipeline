# Sources

Every source, its licence, the required attribution and how it was checked. Nothing from Google, Bing, Apple or
similar is used, and no street-level imagery (Mapillary is out of the pilot until a legal check).

| Source | Used for | Licence | Attribution (shown in the game) | Checked |
|---|---|---|---|---|
| OpenStreetMap via Overpass API (overpass-api.de, mirrors) | Building footprints, ids, `ref:bag` | ODbL 1.0 | "© OpenStreetMap contributors" | Game already credits OSM; output is a derived database → published under ODbL (DATA-LICENSE.md). 2026-12-05 |
| 3DBAG v2023.10.08 (TU Delft 3D geoinformation group + 3DGI), `api.3dbag.nl` | LoD2.2 roof faces, ridge/eave heights, build year (from BAG) | CC BY 4.0 | "3D building data © 3DBAG by tudelft3d and 3DGI" | Licence link in the API's collection metadata (`/collections/pand` → CC BY 4.0). 2026-12-05 |
| BAG (Kadaster, via 3DBAG attributes) | `oorspronkelijkbouwjaar` (build year), pand id | CC0 (BAG is open data) | not required; covered by the 3DBAG credit | via 3DBAG. 2026-12-05 |

## Not used yet – licence to verify before use

| Source | Planned use | Status |
|---|---|---|
| PDOK Luchtfoto (Beeldmateriaal Nederland) | Roof colours, greenery (P3) | Verify the licence on PDOK before P3. |
| Lantmäteriet historical orthophotos | Roof colours Stockholm (P3) | Verify that the historical orthophotos are CC0 and that the current ones are not used. |
| Lantmäteriet / Stockholm stad open building data | Heights, types, 3D (P4) | Check the open data portals; record licence (newer Lantmäteriet open data: CC BY 4.0). |
| Mapillary | – | Excluded (CC BY-SA + terms; commercial use of derived data unclear). |
| Google / Bing / Apple maps, Street View, Earth | – | Never (terms forbid it). |
