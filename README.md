# Polispec — OpenStreetMap experiment

**An open, human-readable programming language for the built environment and urban planning.**

Polispec lets you describe buildings, streets, parks, plazas and stations in relation to one another. Rather than drawing every object by hand or calculating its coordinates, you write a description of what you want to build and how it fits together. Polispec turns that description into a spatial model that you can explore, change and export.

[**Try Polispec in your browser**](https://irosenb.github.io/polispec/) · [Language specification](SPEC.md)

## OpenStreetMap experimental branch

This branch is isolated from the stable language. [Try the experimental browser editor](https://irosenb.github.io/polispec/experiments/openstreetmap/) or clone this branch and run `npm start`.

1. Select **Import OpenStreetMap** in the editor.
2. Enter a study center (latitude and longitude) and radius in feet. The default is downtown Chicago.
3. Select **Fetch streets** to query the public Overpass service. Or select **Load synthetic sample** to try the importer without a network request.
4. Close the dialog after the import. The new source contains ordinary named, rotated street segments; edit the dimensions, add buildings relative to streets, or export the result.

You can also use **Open Overpass JSON** with an `out geom;` JSON response from [Overpass Turbo](https://overpass-turbo.eu/). This is a replacement operation for the current editor contents; save projects first. This branch uses an independent browser storage key, so it does not overwrite projects saved in the main editor.

The importer clips road centerlines to a square study area, retains at most 80 nearest straight segments, estimates untagged road widths, and omits tunnels and bridges. It is not a cadastral survey, a route graph, or a complete representation of the road network. Live imports depend on a public service that may time out or be rate-limited. For now only streets are imported; the synthetic sample contains invented geometry, not actual map data.

Imported geographic offsets use branch-only syntax, for example `at: 100 ft east, -50 ft north`. The same source can mix imported streets and relational declarations. This offset syntax is not accepted by the main compiler.

OpenStreetMap data remains subject to the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/); credit [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The software source code remains MIT-licensed. The editor sends the entered study coordinates to Overpass only when Fetch streets is selected.

The GitHub Pages workflow on main publishes a tested copy of this branch under a separate preview path. Run the workflow from main after subsequent experimental branch changes to refresh the deployed preview.

## Getting started

You don't need any programming experience to try Polispec, and there's nothing to install.

1. Open the [online editor](https://irosenb.github.io/polispec/).
2. Choose an example from the **Examples** menu.
3. Change a building's height, the width of a street or the distance between two objects.
4. Select **Compile** to see your changes in the 3D model.

Use the 3D, top and elevation views to explore the result. You can also see estimated gross floor area, floor area ratio, housing units and other development metrics as you design.

## Describe places, not coordinates

For example, imagine a library located 25 feet north of a public square. The following Polispec code describes the square, the library and their relationship:

```polispec
city "Civic Block":
    site:
        width: 650 ft
        depth: 525 ft
    plaza "Civic Square":
        width: 130 ft
        depth: 130 ft
        at: center
    building "Library":
        width: 130 ft
        depth: 80 ft
        north_of: "Civic Square" by 25 ft
        tower:
            floors: 3
            floor_height: 13 ft
            use: community
            material: timber
```

Here, `at: center` places the square in the middle of the site. `north_of: "Civic Square" by 25 ft` places the library 25 feet from the square's edge. If you change the size of the square, the library moves to preserve that distance.

Polispec uses familiar planning terms and defaults to imperial units (feet and square feet), with metric units also supported. You can describe building heights using floor counts and floor heights, add podiums and towers, specify materials and setbacks, and set an indicative maximum height or floor area ratio.

## Design an entire neighborhood

Instead of describing each building individually, you can define a building type once and repeat it outward from a street. Change a shared value to explore a different development scenario without rewriting the whole plan.

```polispec
city "Repeatable Neighborhood":
    variables:
        apartment_width: 80 ft
        row_count: 5
        gap: 20 ft
    site:
        width: 1500 ft
        depth: 525 ft
    street "Main Street":
        width: 50 ft
        depth: 460 ft
        at: center
    type "Midrise":
        width: $apartment_width
        depth: 100 ft
        tower:
            floors: 6
            floor_height: 10 ft
            material: brick
    repeat $row_count buildings of "Midrise":
        name: "Apartment {index}"
        start_at: "Main Street"
        direction: east
        spacing: $gap
    building "Corner Apartments" of "Midrise":
        north_of: "Apartment 2" by 25 ft
        tower:
            floors: 9
```

In this example:

- **Variables** hold shared values, such as building width, the number of buildings and the gap between them.
- A **type** defines a reusable midrise building.
- A **repeat** places five copies of that building east of Main Street, with 20 feet between them.
- **Corner Apartments** uses the same building type but increases its height to nine floors.

Changing `row_count` from 5 to 6 adds another apartment building. The same approach can be used to create rows of buildings on opposite sides of a street.

## Create street grids and diagonal streets

Streets can cross other named streets. Give each street a width and length, and describe where its centerline intersects another street. Unlike ordinary object overlaps, genuine street intersections are intentional.

```polispec
city "Street Grid":
    site:
        width: auto
        depth: auto
        padding: 40 ft

    street "Main Street":
        width: 60 ft
        length: 850 ft
        at: center

    street "Central Avenue":
        width: 50 ft
        length: 900 ft
        crosses: "Main Street"

    street "North Avenue":
        width: 50 ft
        length: 900 ft
        crosses: "Main Street" at 300 ft

    street "Diagonal Boulevard":
        width: 45 ft
        length: 1000 ft
        angle: 42 deg
        crosses: "Main Street" at -100 ft
```

The cross streets default to a perpendicular intersection. The optional offset measures distance along the reference street from its midpoint; a negative value goes in the opposite direction. Set `angle` to a compass bearing in degrees to create irregular grids: 0° points north, 90° points east. Use the **Street grid** example to explore a mixed-use neighborhood with six buildings, two parks and diagonal streets. Switch between **Top** and **3D Orbit** to see the layout and massing.

`length` is an alternative to `depth` for streets. The original rectangular street syntax remains valid. Rotated street footprints are used in site sizing, overlap checks, OBJ and GeoJSON. Road intersections are conceptual overlapping surfaces, not merged pavement geometry or a routable network.

## Let the site grow with the design

If you don't know how large your site needs to be, Polispec can calculate its dimensions from the arrangement of your buildings and public spaces.

```polispec
site:
    width: auto
    depth: auto
    padding: 30 ft
```

Here, Polispec sizes the site to contain the model with at least 30 feet of extra space along each edge. You can also fix one dimension and let the other adjust automatically. This does not change the positions of objects or resolve overlaps.

## Export your work

Polispec is intended to work alongside existing planning and design tools, not replace them.

| Export | What it does |
| --- | --- |
| **GeoJSON** | Opens your building footprints, streets and public spaces as a geographic vector layer in QGIS or another compatible GIS tool. Include the site's latitude and longitude to locate the model geographically. |
| **Textured OBJ** | Exports 3D geometry with conceptual façades, windows and materials for Rhino or other compatible 3D modeling software. |
| **Massing OBJ** | Exports simplified building shapes for quick massing and volumetric studies. |

Select **Download** in the editor to choose an export format. For OBJ files, select imperial or metric units before exporting. Extract the textured OBJ ZIP together with its materials and textures, then import the OBJ with matching units and enable a textured or rendered view.

## What Polispec can do today

Polispec is an early-stage, open-source prototype (version 0.3). It is designed for conceptual studies and exploring spatial relationships, not detailed construction or regulatory compliance.

- Describe buildings, streets, parks, plazas and stations on a rectangular study site.
- Create orthogonal and diagonal street grids with named intersections.
- Reuse building types, change shared variables and generate linear rows of buildings.
- Check for overlapping or out-of-bounds objects and receive indicative height and FAR warnings.
- Explore development scenarios in 3D and export the results to other software.

Development metrics are estimates. Floor area ratio is based on total gross floor area divided by the study site's area, not local zoning definitions. Exported façades are conceptual, and GeoJSON locations use a small-area geographic approximation.

Future directions include more flexible geometry, real-world geographic data, OpenStreetMap imports, routable networks and richer spatial relationships. This experimental branch imports road centerlines; the main language remains independent of external map data.

## Learn more about the language

The [language specification](SPEC.md) explains the full supported syntax, how spatial relationships are resolved, how units work and the proposed directions for future versions.

Polispec files use the `.polispec` extension. Indent with four spaces per level, put object names in quotation marks, and use explicit units such as `ft` or `m`. Each named object has a unique name, dimensions and a placement. References to objects may appear before their definitions.

Repeats support north, south, east and west, and the current compiler supports up to 100 spatial objects in a scene. Arithmetic, nested loops, building rotation and irregular polygons are not yet supported.

## For developers

### Design

- `dist/compiler.mjs` parses four-space-indented source into an AST, validates typed properties, resolves named dependencies and produces an explicit scene model. The renderer is independent of the compiler.
- `dist/expansion.mjs` resolves variables, merges reusable types and expands spatial loops into ordinary building declarations. The original AST retains the user-authored syntax.
- `dist/geometry.mjs` computes oriented footprints, centerlines, extents and rectangle intersections.
- `dist/viewer.mjs` renders that model in a canvas with orthographic orbit, top and elevation views.
- `dist/app.mjs` connects editor, compiler, diagnostics, metrics and downloads.
- `tests.mjs` covers legacy metrics, dependency resolution, forward references, circular/invalid references, warnings and GIS export.

### Run locally

No package dependencies or build step. Use Node.js 20+ to run tests, and a local HTTP server for browser modules.

```sh
node --test tests.mjs
python3 -m http.server 8000 --directory dist
```

Open `http://localhost:8000` in your browser to use the local editor.

### Export API

The API supports `toOBJ(model, { unit: 'ft', detailed: true })` for material-linked OBJ text, and `createOBJPackage(model, { unit: 'ft', filename: 'model' })` in `dist/obj-package.mjs` for the self-contained ZIP. Use `'m'` for meters. The original `toOBJ(model)` still returns plain geometry in meters for API compatibility. Detailed export is limited to 20,000 windows. See the [language specification](SPEC.md) for model semantics and limitations.

## Contributing

Have an idea for the language, a use case from urban planning or a problem you've encountered? Open an [issue](https://github.com/irosenb/polispec/issues) or contribute via a pull request.

## License

Polispec is licensed under the [MIT License](LICENSE).
