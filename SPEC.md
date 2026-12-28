# Polispec Language Specification

**Status:** Draft for review · **Language version:** 0.3 · **Specification revision:** 2

Polispec is a declarative, relational, unit-aware language for describing the built environment. Its primary subject is the relationship between spatial objects, rather than the sequence of drawing commands used to construct them.

Part I specifies the supported v0.3 language and its semantics. Part II records proposed design rules and syntax for subsequent versions. The proposals are not yet supported by the compiler and may change through review.

## Experimental branch extension (not part of main v0.3)

The OpenStreetMap experiment accepts explicit signed geographic offsets from the site anchor: `at: 100 ft east, -50 ft north`. These are converted into internal x east and y south coordinates. The importer transforms bounded Overpass way geometry into approximate local coordinates, clips segments to a study square, and emits editable streets with bearings. The total imported segment count is capped at 80. No external data is fetched during compilation; only the import dialog fetches data. The main compiler does not accept this experimental placement. Data attribution in source and exports identifies the ODbL source.

## 1. Design principles

1. **Relationships first.** Describe a building in relation to a street, parcel, station, park, or other named object. Coordinates are an implementation detail unless explicitly needed for geographic anchoring.
2. **Declarative and deterministic.** Source expresses what exists and how it relates. The same source and external input data must produce equivalent models, independently of declaration order where references permit.
3. **Human-readable.** Prefer full, meaningful names, explicit units, and familiar planning terminology. Keep compiler and standard-library source readable too: no minification, cryptic identifiers, or unnecessary abstractions.
4. **Dimensionally sound.** A length is not an area, and a percentage is not a distance. Unit conversion is part of language semantics, not a rendering concern.
5. **Composable.** Reusable types, variables, and bounded repetitions should allow neighborhoods to be described without duplicating building definitions.
6. **Model before renderer.** The language produces a semantic city model. Web, GIS, CAD, and other viewers are interchangeable consumers of that model.
7. **Explicit uncertainty.** Planning metrics are estimates unless accompanied by the required data and regulatory definitions. Missing data, unsatisfied constraints, and approximations must be visible.

# Part I — Implemented language (v0.3)

## 2. Document structure

A program describes one rectangular study site. The preferred program form is a city block with a site and one or more named spatial objects. A city is a logical study area, not necessarily a municipal boundary.

~~~polispec
city "Station District":
    site:
        width: 300 m
        depth: 200 m
    street "Main Street":
        width: 18 m
        depth: 180 m
        at: center
    building "Library":
        width: 30 m
        depth: 20 m
        east_of: "Main Street" by 5 m
        tower:
            floors: 3
            floor_height: 4 m
            use: community
            material: timber
    park "Civic Garden":
        width: 30 m
        depth: 25 m
        south_of: "Library" by 8 m
~~~

A source file uses UTF-8 text. The recommended file extension is .polispec; the v0.3 browser compiler also accepts source text directly. No file-system imports are defined.

The legacy form takes one root-level building, site and optional zoning block, without a city wrapper. The building defaults to the site's width and depth and to center placement if omitted; its name may be omitted. Legacy programs remain valid in v0.3. New programs should use the city form.

## 3. Lexical conventions and grammar

- Keywords and variable identifiers are case-sensitive, lower-case ASCII letters, digits and underscores; the first character is a letter or underscore.
- Indentation is exactly four spaces per level. Tabs are not allowed for indentation. Siblings have equal indentation.
- Each declaration or property occupies one line. A colon separates a key from its value, or terminates a block header.
- Blank lines and comments are ignored. A hash character starts a comment outside quoted text.
- Object and type names are nonempty quoted strings, compared case-sensitively. Use matching single or double quotes; embedded quotes and escape sequences are not supported.
- A property or singleton block cannot be duplicated within the same parent. City-level object, type and repeat declarations can occur multiple times.
- Whitespace inside a literal name is significant. A city label is recommended; the prototype also accepts an unnamed city and derives a model name from its first object.

### 3.1 Structural EBNF

The following grammar describes supported, canonical syntax. NEWLINE, INDENT, and DEDENT are layout tokens; braces mean repetition, brackets mean optional content, and a vertical bar means alternatives. Context-specific property rules and semantic checks in sections 4–9 further restrict these productions.

~~~ebnf
program          = city | legacy_program ;
city             = "city", [name], ":", NEWLINE, INDENT,
                   {city_member}, DEDENT ;
city_member      = site | zoning | variables | type | repeat | spatial_object ;
legacy_program   = legacy_member, {legacy_member} ;
legacy_member    = site | zoning | legacy_building ;
site             = "site", block_body ;
zoning           = "zoning", block_body ;
variables        = "variables", block_body ;
type             = "type", name, block_body ;
spatial_object   = building | ground_object ;
building         = "building", name, ["of", name], block_body ;
legacy_building  = "building", [name], block_body ;
ground_object    = ("street" | "park" | "plaza" | "station"), name, block_body ;
repeat           = "repeat", (unsigned_integer | variable_ref),
                   "buildings", ["of", name], block_body ;
block_body       = ":", NEWLINE, INDENT, {member}, DEDENT ;
member           = property | child_block ;
child_block      = ("podium" | "tower" | "facade" | "residential"), block_body ;
property         = identifier, ":", value_text, NEWLINE ;
placement        = "at", ":", "center" |
                   direction, ":", name, "by", gap |
                   "crosses", ":", name, ["at", signed_length] ;
direction        = "north_of" | "south_of" | "east_of" | "west_of" ;
variable_ref     = "$", identifier ;
name             = double_quoted_text | single_quoted_text ;
identifier       = (lowercase_letter | "_"),
                   {lowercase_letter | digit | "_"} ;
~~~

value_text represents one nonempty line of scalar or relationship text, validated against its property's expected type after substitution. This structural grammar is intentionally not a promise that parser quirks outside the documented syntax are stable.

## 4. Values and units

| Kind | Examples | Meaning |
| --- | --- | --- |
| Length | 12 m, 40 ft | Linear distance |
| Area | 80 sqm, 800 sqft | Surface area |
| Integer | 6 | Whole-number count |
| Number | 4.5, -74.17 | Unitless scalar; geography uses decimal degrees |
| Ratio | 80% | Fraction represented as a percentage |
| Enum | residential, brick | Case-sensitive member of an allowed vocabulary |
| Name | "Main Street" | Reference or declaration label |
| Variable reference | $building_width | Substituted before validation |

Numeric literals use decimal notation, not scientific notation. Ordinary scalar quantities accept signed decimals where the property's domain permits them. Relationship and repeat gaps use unsigned digits with an optional fractional part. The canonical style is one space between a magnitude and its unit.

The reference implementation normalizes lengths to feet, areas to square feet, ratios to fractions, using 1 m = 3.280839895 ft. Validity bounds below are expressed in the normalized units. A numeric value cannot silently stand for a length or area.

## 5. Object schema

### 5.1 Site and zoning

Exactly one site is required. Zoning is optional and can appear at most once.

| Block | Property | Type | Required or default |
| --- | --- | --- | --- |
| site | width, depth | length or auto | Required; resolved dimensions 1–100,000 ft each |
| site | padding | length | Optional for auto axes only; default 5 m, nonnegative, at most 50,000 ft |
| site | latitude | number | Optional; -85 to 85 |
| site | longitude | number | Optional; -180 to 180 |
| zoning | max_height | length | Optional; nonnegative |
| zoning | max_far | number | Optional; nonnegative |

Latitude and longitude must be supplied together or omitted together. They are the geographic anchor of the site's center. The site is a rectangular study envelope, not a cadastral parcel or legal boundary.

For a city site, either or both dimensions may be set to auto. Resolve all objects, including repeated objects, before calculating the site dimensions. For an automatic width, use twice the maximum of abs(object.x) + object.width / 2 across all objects, plus twice the padding, replacing object.width / 2 with the eastward projected half-extent for angled streets. For depth, use the analogous y/southward projected half-extent formula. The site stays centered at the original origin, including its geographic anchor, and fixed axes retain their declared dimensions. Padding defaults to 5 m, is permitted only if at least one axis is automatic, and applies only to automatic axes. A resolved dimension greater than 100,000 ft is an error. Auto is not available in the legacy root-level form because its building dimensions may depend on site dimensions. Automatic sizing does not move objects or eliminate overlaps. All derived metrics and export operations use the resolved site dimensions.

### 5.2 Spatial objects

| Kind | Supported geometry | Additional blocks |
| --- | --- | --- |
| building | Rectangular envelope with stacked floor segments | podium, tower, facade, residential |
| street | Oriented ground rectangle with width and longitudinal depth or length | None |
| park | Ground rectangle | None |
| plaza | Ground rectangle | None |
| station | Ground rectangle | None |

Every city object must have a unique quoted name across all spatial kinds, width and depth (1–100,000 ft), and exactly one placement. All non-building objects have zero modeled height. Streets can intersect geometrically but are not routable network edges, and stations do not yet contain platforms, lines or service data.

### 5.3 Building properties

A building must have at least one valid podium or tower. Each block may appear at most once.

| Block | Property | Type | Required or default |
| --- | --- | --- | --- |
| building | setback | length | 0; nonnegative |
| podium / tower | floors | integer | Required; 1–200 |
| podium / tower | floor_height | length | Required; 1–300 ft |
| podium / tower | setback | length | 0; nonnegative |
| podium | use | enum | commercial |
| tower | use | enum | residential |
| podium | material | enum | limestone |
| tower | material | enum | facade.material or glass |
| facade | material | enum | glass |
| residential | efficiency | ratio | 80%; 0%–100% |
| residential | unit_area | area | 800 sqft; minimum 1 sqft |

Allowed uses: residential, commercial, office, hotel, community, mixed_use, parking.

Allowed materials: glass, brick, concrete, limestone, metal, timber.

Podium floors are always below tower floors, regardless of source order. Each segment is a stack of identical rectangular floors. Total floor count cannot exceed 200 per building.

The building-level setback applies on all four sides. Segment setbacks are cumulative: the podium and then tower each add their own setback to the preceding setback. A segment floor's width and depth equal the building envelope dimensions minus twice the cumulative setback. Both resulting dimensions must be positive. Setbacks describe massing, not compliance with any jurisdiction's setback rules.

## 6. Spatial relationships

A city's objects form a named spatial dependency graph. Site center is its implicit anchor at local (0, 0). Local x increases eastward, y southward, and z upwards. Non-street objects are axis-aligned. Streets may have a bearing.

| Placement | Definition |
| --- | --- |
| at: center | Object center equals site center |
| north_of: "Anchor" by 5 m | Object south edge is 5 m north of anchor north edge; x centers align |
| south_of: "Anchor" by 5 m | Object north edge is 5 m south of anchor south edge; x centers align |
| east_of: "Anchor" by 5 m | Object west edge is 5 m east of anchor east edge; y centers align |
| west_of: "Anchor" by 5 m | Object east edge is 5 m west of anchor west edge; y centers align |

Gaps measure **declared envelope edges**, not the setback building footprint, and must be nonnegative and no greater than 100,000 ft. A zero gap permits touching envelopes.

For an object B east of A, for example:

    B.x = A.x + A.eastHalfExtent + B.eastHalfExtent + gap
    B.y = A.y

For axis-aligned rectangles the half-extents are half the width and depth. For rotated streets they are the half-extents of the axis-aligned bounding envelope. The other directions use the analogous equation and the appropriate sign. A named reference can point to any spatial object in the same city, including an object generated by a repeat. Forward references are allowed. Missing names and cycles are errors. Multiple placements on one object are errors; v0.3 is a directed dependency resolver, not a simultaneous constraint solver.

### 6.1 Street bearings and intersections

A street accepts either `length` or `depth` (not both) for its longitudinal dimension. Its width is perpendicular to that dimension. A finite `angle` in `deg` is a compass bearing, normalized modulo 360°, clockwise from north. Without an explicit bearing, a street is oriented north–south unless it has a crossing placement.

The street-only placement `crosses: "Main Street"` sets the new street's center equal to the referenced street's centerline midpoint. An optional signed length, as in `crosses: "Main Street" at -200 ft`, moves its center along the referenced street's bearing; negative values move backward. The offset must lie within the referenced street's finite length. If no explicit angle is given, a crossing street's bearing is 90° clockwise from the referenced bearing. A parallel crossing or a non-street reference is an error. Crossings resolve via the same named dependency graph as other placements. A street cannot specify two placements.

Overlap tests use oriented rectangular footprints via separating axes; boundary tests and auto sizing use projected half-extents. Street–street overlaps are permitted when their nonparallel finite centerlines intersect. Parallel overlapping strips, buildings overlapping streets, and other overlapping footprints create warnings. Touching edges are not overlaps. Ground geometry remains separate rectangles; no polygon union, junction topology, lane routing or grade separation is implied.

Overlapping footprints and footprints extending outside the site are warnings, not errors. Geometry is never moved silently to satisfy an overlap or zoning check.

## 7. Definitions and repetitions

### 7.1 Variables

One optional city-level variables block defines scalar text values by identifier. References use a dollar prefix, for example $building_width. Substitution precedes property validation; an alias may reference another variable declared later. Names inside quotes are literal and are not interpolated. Unknown or circular variables are errors.

Variables in v0.3 are textual substitutions, not evaluated expressions. The expected type belongs to the consuming property.

### 7.2 Types

A type is a named reusable building definition. Its allowed properties and nested blocks match the building schema, excluding placements. It is not itself a spatial object.

A building or repeat can instantiate a type with the of keyword. Instance properties override matching type properties, including nested properties. Unspecified properties and blocks are inherited. Types and variables have city scope; type names are unique in their own namespace, separate from spatial object names. Types cannot inherit other types. Required geometry is validated after instantiation, so a partial type can be completed by an instance.

### 7.3 Repeat rows

~~~polispec
city "Housing Row":
    variables:
        building_width: 15 m
        building_count: 4
        building_gap: 3 m
    site:
        width: 200 m
        depth: 120 m
    street "Main Street":
        width: 14 m
        depth: 100 m
        at: center
    type "Townhouse":
        width: $building_width
        depth: 20 m
        tower:
            floors: 3
            floor_height: 3 m
            use: residential
            material: brick
    repeat $building_count buildings of "Townhouse":
        name: "Townhouse {index}"
        start_at: "Main Street"
        direction: east
        spacing: $building_gap
    building "Corner House" of "Townhouse":
        north_of: "Townhouse 2" by 5 m
        tower:
            floors: 4
~~~

A repeat generates a linear row of buildings, optionally based on a type. It accepts ordinary building properties and the following controls:

| Control | Semantics |
| --- | --- |
| count (header) | Whole number 1–100; a variable may supply it |
| name | Quoted pattern; {index} is replaced by each one-based index |
| start_at | Quoted anchor name or center; defaults to center |
| direction | north, south, east or west |
| spacing | Nonnegative gap, at most 100,000 ft |

When count exceeds one, an explicit name pattern must include {index}. The default pattern is the type name plus a space and {index}, or "Building {index}" if no type is specified.

When anchored to a named object, the first building is placed one gap away in the chosen direction. When anchored to center, the first building is centered. Each later building is positioned relative to the previous building, using the same direction and gap. Generated names must be unique in the city.

Instead of direction and spacing, the repeat may use exactly one relationship of the form east_of: previous by 3 m (or one of the other cardinal directions). The two forms cannot be combined. Inline repeats without a type must provide their own building properties. Nested repeats, automatic grid generation, conditional generation, arbitrary iteration, and index arithmetic are not supported in v0.3. Street grids may be declared explicitly using crossings and bearings.

The city may contain no more than 100 spatial objects after expansion, including explicitly declared objects.

## 8. Compilation and diagnostics

The reference compiler exposes compile(source), returning an abstract syntax tree (AST), diagnostics, and a resolved model or null.

1. Parse source into an AST with one-based source-line information.
2. Resolve variables, collect type definitions, expand instances and repeats into ordinary spatial declarations without mutating the original AST.
3. Validate object attributes, types, names, dimensions, and building geometry.
4. Resolve placement dependencies and derive local coordinates.
5. Compute metrics and check site containment, overlap and declared zoning limits.
6. Return the semantic model and diagnostics. Render or export it independently.

Errors prevent model output. Warnings retain the model. Diagnostics include a line number, severity and human-readable message. Expansion retains source lines so errors in generated geometry can be traced to the source definition.

A compiler should never silently accept unsupported syntax, repair an invalid dependency, or imply that a warning constitutes planning approval.

## 9. Metrics and exchange

### 9.1 Derived metrics

- Gross floor area (GFA): sum of each modeled floor's rectangular area after setbacks.
- Site area: site width multiplied by site depth.
- Illustrative floor area ratio (FAR): total GFA divided by site area. This is not a jurisdiction-specific regulatory FAR calculation.
- Building height: sum of floor heights; city height: maximum building height, or zero when there are no buildings.
- Estimated dwellings: for each building, floor(residential GFA × efficiency / unit_area), with a small numeric tolerance; city total is the sum of building estimates. Only floors explicitly classified residential count toward residential GFA. mixed_use has no implicit residential allocation.
- Zoning: max_height compares with maximum building height; max_far compares with illustrative city FAR. Exceeding either generates a warning.

Metrics are conceptual estimates, not survey-grade geometry, construction quantities, statutory zoning determinations or engineering verification.

### 9.2 Model and GIS output

The model contains site dimensions and anchor, spatial objects, named placement references, building floors and segments, metrics and checks. It retains object names and relationships alongside resolved coordinates. The language does not require a particular renderer.

The v0.3 GeoJSON adapter requires a geographic anchor and emits a FeatureCollection with a closed Polygon for each spatial object. For buildings it exports the lowest floor footprint; for other objects the declared rectangle, rotated by its street bearing where applicable. Each feature includes name, kind, height in meters, floor count, use and placement metadata; streets also include angle_deg. Coordinates are longitude, latitude in WGS84, using an approximate local equirectangular calculation. The result can be opened as a vector layer in QGIS. Large-area, antimeridian-crossing or survey-grade work needs more robust projection and geometry handling.

There is no live OpenStreetMap input, GeoJSON import, arbitrary polygon support, projected CRS engine or QGIS plugin in the main v0.3 compiler.

### 9.3 Wavefront OBJ export

The massing adapter emits Wavefront OBJ with one named mesh per spatial object. Building geometry is a closed, outward-oriented rectangular mass following segment setbacks and elevations. Ground objects are upward-facing flat quadrilaterals; rotated street footprints preserve their bearing. Intersections retain separate coplanar faces. The site boundary and individual floor slabs are not emitted.

The detailed adapter preserves those shells and assigns the declared segment materials with physical-scale UV coordinates. It adds named exterior façade panel meshes with glazing and frame geometry based on segment floor count, dimensions, use and material. These are conceptual applied window panels, not apertures or detailed assemblies; parking segments omit windows. A 20,000-window limit bounds detailed exports. The companion MTL and deterministic procedural PNG textures travel in the same ZIP; extract them together to resolve relative material paths.

Coordinates are local to site center in a right-handed coordinate frame (X east, Y north, Z up). The default API unit is meters; feet are optional. The web viewer uses its selected display unit. OBJ has no standardized unit metadata, so the unit is recorded in a comment and must be selected correctly at import. A geographic anchor is not required. This is a geometry exchange format, not a semantic city-model round trip. The exporter does not introduce additional source-language syntax.

# Part II — Proposed language evolution (not implemented)

## 10. Design decisions to review

These proposals should be reviewed and tested before becoming supported grammar.

### 10.1 Expressions and derived properties

Extend variables from textual aliases to typed, immutable values. Support arithmetic with precedence and parentheses, unit conversion, and explicit property references to named spatial objects. Prefer quoted-name property references to preserve the existing naming model:

~~~text
width: "Library".width * 2
floor_height: $standard_floor_height + 0.5 m
~~~

These are proposals, not valid v0.3 examples. A future type system should reject incompatible addition/subtraction, support dimensionless scaling, and explicitly define products and quotients (length × length = area). Property references must be resolvable without mutating the referenced object. Distinguish authored attributes from derived attributes such as height and GFA. Cyclic dependencies are errors unless a separately specified constraint system can solve them.

### 10.2 Collections and scoped generation

Extend repeat with deterministic collections and bounded nested generation. Define lexical scope, loop indices, explicit name generation, stable object identity, and total expansion limits before choosing syntax. Inner loops must not overwrite an outer index. Objects generated in each block must remain individually referenceable. Existing repeat rows should continue to work.

### 10.3 Rich spatial relationships

Candidate relationships include alignment, frontage, facing, along, containment, adjacency, and distance to a named feature. They describe different concepts: for example, frontage is not the same as merely being near a street.

~~~text
within: "Residential Parcel"
facing: "Main Street"
setback: 3 m
~~~

This syntax is illustrative. Before implementing, define the referenced geometry (edge, centerline, polygon, point, or network), distance metric, orientation, whether the relationship is a placement or a constraint, and conflict behavior. Generalizing center-aligned cardinal placements must not redefine their v0.2 meaning.

### 10.4 Constraints and alternatives

Separate hard requirements, soft objectives, and advisory planning checks. A model with multiple spatial constraints needs explicit handling of unsatisfiable and underdetermined systems. Never silently discard a hard constraint or choose an arbitrary layout without reporting that choice.

Potential future objectives include dwelling capacity, open-space share, height, FAR, and transit accessibility. Accessibility must distinguish straight-line distance from network distance or travel time. Constraints should have units, scope (parcel, building, district, city), and provenance where relevant. A solver is a future optional component, not a requirement for the current compiler.

### 10.5 Real-world geography and GIS

Introduce geometry adapters before binding language semantics to any individual GIS product. Distinguish imported existing conditions from proposed objects. Give imported objects stable identifiers, preserve their coordinate reference system, source dataset, date/version, and attributes.

Potential pathways:
- GeoJSON input and export, including points, lines and arbitrary polygons.
- Projected CRS support for distance/area calculations, with explicit geographic transformation.
- OpenStreetMap ingestion using an external adapter, attribution, and appropriate data licensing; never fabricate a missing feature.
- QGIS integration through an adapter/provider or plugin once the semantic model and exchange schema are stable.

Core compilation should remain deterministic and work without internet access given the same frozen input datasets. External fetching belongs outside the pure compile step.

## 11. Implementation priorities

1. Establish a grammar and typed-value test suite covering every supported declaration and error case.
2. Introduce a typed expression parser and dependency graph without breaking valid v0.2 source.
3. Specify and implement scoped collections and nested generation.
4. Introduce richer geometries, relationships and geographic input adapters.
5. Evaluate constraint-solving and domain-specific planning analyses on representative real datasets.

No proposal becomes implemented language merely by appearing here. A change should define syntax, semantics, units, scope, errors and compatibility impact, then add executable examples and regression tests. Update this specification and the compiler together when behavior changes.

The v0.3 web viewer is the reference demonstration, not the definition of Polispec.
