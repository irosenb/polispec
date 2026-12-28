# Polispec 0.2

Polispec is an open, human-readable, relational programming language for urban planning and the built environment. It describes buildings, streets, public spaces, and their spatial relationships through declarative, unit-aware syntax.

[Try Polispec in your browser](https://irosenb.github.io/polispec/).

## Run locally

No package dependencies or build step. Use Node.js 20+ to run tests, and a local HTTP server for browser modules.

```sh
node --test tests.mjs
python3 -m http.server 8000 --directory dist
```

## Design

- `dist/compiler.mjs` parses four-space-indented source into an AST, validates typed properties, resolves named dependencies and produces an explicit scene model. The renderer is independent of the compiler.
- `dist/expansion.mjs` resolves variables, merges reusable types and expands spatial loops into ordinary building declarations. The original AST retains the user-authored syntax.
- `dist/viewer.mjs` renders that model in a canvas with orthographic orbit, top and elevation views.
- `dist/app.mjs` connects editor, compiler, diagnostics, metrics and downloads.
- `tests.mjs` covers legacy metrics, dependency resolution, forward references, circular/invalid references, warnings and GIS export.

## Language

```polispec
city "Civic Block":
    site:
        width: 200 m
        depth: 160 m
    plaza "Civic Square":
        width: 40 m
        depth: 40 m
        at: center
    building "Library":
        width: 40 m
        depth: 25 m
        north_of: "Civic Square" by 8 m
        tower:
            floors: 3
            floor_height: 4 m
            use: community
            material: timber
```

Spatial objects: building, street, park, plaza, station. Each needs a unique quoted name, width, depth, and one placement. One directional relationship specifies the edge-to-edge gap and aligns centers on the perpendicular axis. Forward references resolve; cycles and missing references are errors. At center anchors to the site center. The root-level original single-building grammar remains supported.

Buildings contain a podium and/or tower, each with floors and floor_height; optional use, material, setback. Setbacks accumulate inward. Optional residential efficiency and unit_area determine estimated apartments. Site width and depth define a rectangular conceptual study area. Optional zoning max_height and max_far produce non-blocking warnings.

Lengths: ft or m; areas: sqft or sqm; ratios: percentages. The compiler uses feet internally and x east/y south. FAR is aggregate GFA divided by site area, not regulatory FAR. Site boundary/overlap warnings use declared envelopes, not actual occupied geometry.

## Variables, reusable types, and repeat rows (0.2)

```polispec
city "Repeatable Neighborhood":
    variables:
        apartment_width: 25 m
        row_count: 5
        gap: 6 m
    site:
        width: 450 m
        depth: 160 m
    street "Main Street":
        width: 16 m
        depth: 140 m
        at: center
    type "Midrise":
        width: $apartment_width
        depth: 30 m
        tower:
            floors: 6
            floor_height: 3 m
            material: brick
    repeat $row_count buildings of "Midrise":
        name: "Apartment {index}"
        start_at: "Main Street"
        direction: east
        spacing: $gap
    building "Corner Apartments" of "Midrise":
        north_of: "Apartment 2" by 8 m
        tower:
            floors: 9
```

- A city-level variables block defines names and literal values (including dimensioned values); reference them with `$name`. Forward aliases work. Unknown or cyclic variables are errors. No arithmetic or expressions in this version.
- A named `type` contains building properties without a placement. Types are reusable using `building "Instance" of "Type":` or a typed repeat. Instance values override defaults, including individual properties in a podium/tower block; semantic values are validated when instantiated.
- A repeat has a positive whole-number count (maximum 100). Set `direction` to north, south, east or west and `spacing` to a nonnegative edge gap. The first object sits one gap away from `start_at` in that direction, or at the site center when the anchor is omitted or explicitly `center`. Subsequent objects reference the preceding building by name.
- Repeat names may specify a quoted pattern containing `{index}` (one-based); otherwise names default to the type name plus the index or Building plus the index. Generated names must be unique and are ordinary spatial references.
- Inline repeat declarations omit `of "Type"` and define the building dimensions and tower directly. For either repeat form, the direction/spacing pair can be replaced by a single relationship such as `east_of: previous by 6 m`. Use one form, not both.
- The compiler preserves original source lines during expansion and caps expanded scenes at 100 spatial objects. Types and variables are scoped to one city. Repeats currently generate linear rows of buildings, not nested grids; arbitrary rotation, arithmetic and nested loops are future features.

The example selector includes Repeatable neighborhood with two five-building rows, a park, and an individually overridden building. Modify `buildings_per_row` between 2 and 6 in the example to change the number of buildings while retaining its referenced Apartment 2. All generated objects are included in metrics and GIS export.

## Automatic site dimensions

Use `auto` for either or both site dimensions. The compiler expands the repeats and resolves every object position first, then sizes each automatic axis to enclose the resolved envelopes around the existing site center. An optional `padding` adds clearance on both edges of each automatic axis (default 5 m; use 0 m for no padding).

~~~polispec
site:
    width: auto
    depth: auto
    padding: 10 m
~~~

Fixed dimensions remain fixed. The site center, object positions, and geographic anchor do not move. Automatic sizing does not resolve overlapping objects. FAR uses the calculated site area; this is a conceptual study envelope, not a legal parcel. Automatic dimensions require a city block with explicitly dimensioned objects.

## 3D model export

Choose **Metric** or **Imperial**, then **Download → Textured OBJ** to download a ZIP containing the .obj, materials.mtl, procedural PNG swatches, and import instructions. Extract everything together, import the OBJ into Rhino or another compatible tool with the matching units and materials enabled, and use rendered/textured display mode. OBJ does not standardize units. The origin is the site center, X east, Y north, Z up.

Building shells preserve the compiled setbacks and heights. Their exterior uses the declared segment materials with scaled UV coordinates. Glazing and frame panels sit just outside each façade, with bay spacing and window proportions derived from floor height, use and material. They are conceptual exterior mesh panels, not openings or construction details. Parking segments have no windows. Streets, parks, plazas and stations are textured ground faces. No site plane, individual floor slabs or geographic positioning are included.

**Download → Massing OBJ** remains available for a simpler closed-shell export, including large models exceeding the detailed export limit of 20,000 windows.

The API supports `toOBJ(model, { unit: 'm', detailed: true })` for material-linked OBJ text, and `createOBJPackage(model, { unit: 'm', filename: 'model' })` in `dist/obj-package.mjs` for the self-contained ZIP. Use `'ft'` for feet. The original `toOBJ(model)` still returns plain geometry.

## Geographic interoperability

Optional site latitude and longitude specify the center of the local model. GeoJSON export converts footprint polygons to approximate WGS84 coordinates using a small-area geographic approximation. Open the .geojson in QGIS as a vector layer. Building height in meters, floor count, use, and relation metadata are attributes. Example coordinates are illustrative. No live OSM import, reprojection engine, arbitrary polygons, rotation, parcel subdivision, or simultaneous constraint solver yet.

Potential next steps: georeferenced input adapters for existing OSM/GeoJSON features, real projected CRS support, topology and road networks, and richer constraint-solving. No engineering or legal compliance verification.

## License

Polispec is licensed under the [MIT License](LICENSE).
