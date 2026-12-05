# Sources

Every source, its licence, the required attribution and how it was checked. Nothing from Google, Bing, Apple or
similar is used, and no street-level imagery (Mapillary is out of the pilot until a legal check).

| Source | Used for | Licence | Attribution (shown in the game) | Checked |
|---|---|---|---|---|
| OpenStreetMap via Overpass API (overpass-api.de, mirrors) | Building footprints, ids, `ref:bag` | ODbL 1.0 | "© OpenStreetMap contributors" | Game already credits OSM; output is a derived database → published under ODbL (DATA-LICENSE.md). 2026-12-05 |
| 3DBAG v2023.10.08 (TU Delft 3D geoinformation group + 3DGI), `api.3dbag.nl` | LoD2.2 roof faces, ridge/eave heights, build year (from BAG) | CC BY 4.0 | "3D building data © 3DBAG by tudelft3d and 3DGI" | Licence link in the API's collection metadata (`/collections/pand` → CC BY 4.0). 2026-12-05 |
| PDOK Luchtfoto RGB "Actueel_ortho25" (Beeldmateriaal Nederland), WMTS `service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0`, level 13 (0.42 m/px) | Roof colours (median inside the footprint, snapped to the game palette) | CC BY 4.0 | "Aerial photos © Beeldmateriaal.nl" | NGR metadata records bc9b2d88-9d6b-46c9-ad0e-23f0b7da657c and 7b424340-25c5-4c95-8dbf-bf1d87888566 (CSW GetRecordById): "Naamsvermelding verplicht, Beeldmateriaal.nl", CC BY 4.0, "geen condities voor toegang en gebruik"; WMTS capabilities: fees none, access constraints none. Tiles cached locally, polite rate (≥ 120 ms apart). Only a palette hex per building is published, no imagery (except small check crops in the report, credited). 2026-12-05 |
| BAG (Kadaster, via 3DBAG attributes) | `oorspronkelijkbouwjaar` (build year), pand id | CC0 (BAG is open data) | not required; covered by the 3DBAG credit | via 3DBAG. 2026-12-05 |

## Not used yet – licence to verify before use

| Source | Planned use | Status |
|---|---|---|
| Lantmäteriet historical orthophotos | Roof colours Stockholm (P3) | Verify that the historical orthophotos are CC0 and that the current ones are not used. |
| Lantmäteriet / Stockholm stad open building data | Heights, types, 3D (P4) | Check the open data portals; record licence (newer Lantmäteriet open data: CC BY 4.0). |
| Mapillary | – | Excluded (CC BY-SA + terms; commercial use of derived data unclear). |
| Google / Bing / Apple maps, Street View, Earth | – | Never (terms forbid it). |
