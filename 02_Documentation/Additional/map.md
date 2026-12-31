# Nanded map sources and limits

The desktop and mobile clients bundle the same street data, photograph, outlines and town points. No map service, map token, GPS permission or tile download is needed to render the map. The regional news service still needs a connection for fresh reports, verification and votes. The map shows a synthetic service area for demonstration. Consult the relevant authorities for official boundaries or navigation.

## What the pins mean

A point marks a public town centre. Select the pin or its area to open the taluka, or choose its name from the list. Zoom centres on the selected town. Reset restores all 16 towns. Numbers inside markers are counts of active **public advisories**. They are independent of citizen reports. Desktop green dots indicate verified advisories. The active problems panel excludes sensitive, hidden and restricted cases. It suppresses each group below three reports.

No complaint, house, evidence, or user coordinates are encoded in the map files. The coordinates printed below the map refer to a town, even when a resident starts a report from that location.

## Streets and location answers

Streets opens by default. Zoom in to see villages, minor roads, railways, waterways and selected public landmarks. Use the four arrow buttons to pan. Coverage and translations vary. Zooming cannot reveal missing features or give survey accuracy.

For a supported Nanded report, chat offers a map when the next missing field is the area. Search locally, tap the map or request device location. Move the pin and confirm with **Use this location**. Confirmation sends the coordinates and detected taluka to the report draft. The citizen can also type the area without providing coordinates. Submitting a report remains a separate step.

[Street data](../../01_Source_Code/Frontend/packages/design/streets.generated.ts) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The bundled derivative is a simplified extract from [Geofabrik Western Zone, 28 December 2026](https://download.geofabrik.de/asia/india/western-zone/western-zone-261228.osm.pbf), source MD5 `f5f8311b6d5d9dac47154944e20a6179`. Place search and rendering use the bundled snapshot offline. To regenerate it from the repository root with the downloaded file, run

```sh
uv run --no-project --with osmium==4.4.0 --with shapely==2.2.0 python scripts/build_street_map.py western-zone-261228.osm.pbf
```

## Satellite layer

Imagery courtesy of NASA EOSDIS Global Imagery Browse Services (GIBS), Terra MODIS corrected reflectance in true colour, 20 January 2025. This is a static, regional image. Zoom enlarges the existing pixels. It cannot show current incidents or street-level detail.

- [NASA GIBS interface documentation](https://nasa-gibs.github.io/gibs-api-docs/access-basics/)
- [Original WMS request](https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=MODIS_Terra_CorrectedReflectance_TrueColor&STYLES=&SRS=EPSG:4326&BBOX=76.8,18.25,78.65,19.99&WIDTH=900&HEIGHT=900&FORMAT=image/jpeg&TIME=2025-01-20)
- The bundled [JPEG](../../01_Source_Code/Frontend/packages/design/nanded.jpg) measures 900 × 900 pixels. Its SHA-256 is `d236b8d59319943561697bab7476ae0ffa836bba7fa2c4a827a63a3b54f92b26`.

## Outlines and town centres

The [outline data](../../01_Source_Code/Frontend/packages/design/outlines.ts) is an adapted extract of [geoBoundaries gbOpen IND ADM3](https://www.geoboundaries.org/api/current/gbOpen/IND/ADM3/), ID `IND-ADM3-7132399`, representing 2018. Source credits go to Pathways Data Pvt. Ltd. and LG Directory. The adapted outline database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [simplified GeoJSON snapshot](https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IND/ADM3/geoBoundaries-IND-ADM3_simplified.geojson) was subset to exterior rings and rounded to SVG coordinates.

[Town coordinates](../../01_Source_Code/Frontend/packages/design/nandedMap.ts) are a selection from the [GeoNames India gazetteer](https://www.geonames.org/export/), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source IDs accompany each point. The app uses the project's spellings, localized labels and manually positioned label anchors. GeoNames lists variants such as Mukher, Kandahar and Deglur.

The bounds in EPSG:4326 are 76.80–78.65° E and 18.25–19.99° N. All layers use a square 1,000-unit viewport with north at the top. The unzoomed projection is

```text
x = (longitude − 76.80) × 1000 / 1.85
y = (19.99 − latitude) × 1000 / 1.74
```

The 16 points each fell inside a distinct polygon. The source feature labelled Biloli contained the Dharmabad town point, and the one labelled Dharmabad contained the Biloli point. The demo associates those two shapes by point containment. This is a display decision pending local administrative verification. Check containment again before updating either data source.

## Officer workspace and imagery

The public Area Map uses town markers and privacy-filtered aggregates. The signed-in officer workspace uses the scoped queue. At 1100 CSS pixels and above it opens in split view. On smaller screens use Map or List. Select a case or a cluster to zoom in. At maximum zoom, or when several reports share a coordinate, a selection list keeps every case reachable. Zone-only cases stay in the list. Select **Queue insights** for charts and regional staff tools.

Streets is the default. The desktop build loads the generated street module on demand. Expo packages the data in the native bundle for offline use. The existing MODIS photograph is only a district overview. Open the larger picker or the officer map for detailed layers.

Optional imagery uses public build configuration. For example, replace the reserved example host and credit with values for a licensed XYZ service.

```dotenv
MAP_TILE_URL=https://tiles.example.org/{z}/{x}/{y}.jpg
MAP_TILE_ATTRIBUTION=Imagery provider credit
MAP_TILE_MAX_ZOOM=18
```

Supply the same values to the web build and site server. Vite also accepts `VITE_MAP_TILE_*` overrides. Export the variables in the build environment for Expo, or set `EXPO_PUBLIC_MAP_TILE_*` in the mobile project. Restart Metro and rebuild clients after changes. An empty URL or credit disables online imagery. Select Satellite for imagery with administrative outlines, or Hybrid for projected roads and labels. A tile failure restores Streets. Zoom is bounded by the map viewport and the provider limit. Actual ground resolution depends on the provider and local coverage.

The offline projection above applies only to the bundled data. In imagery mode, `mapTiles.ts` computes XYZ world fractions with the Web Mercator forward and inverse transforms. A common origin and isotropic scale place tiles, vertices, labels, circles and case markers in the same coordinate space. Street paths encode relative segments in hundredths of a map unit. The renderer reconstructs the absolute latitude of each vertex before projecting its displacement. Taluka path moves retain independent rings, including the Nanded exclave.

For the browser smoke test, run `npm run build -w desktop` followed by `node scripts/officer-e2e.mjs`. It intercepts requests and writes synthetic screenshots in `.cache/officer-checks`. To exercise imagery without a network request, build with the example URL, set attribution to `Test imagery`, and run the test with `TEST_TILES=1`. Rebuild with the URL empty afterward.
