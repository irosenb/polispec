import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, examples, toGeoJSON, toOBJ } from './dist/compiler.mjs';

test('all examples compile cleanly', () => {
    for (const [name, source] of Object.entries(examples)) {
        const result = compile(source);
        assert.ok(result.model, name);
        assert.deepEqual(result.diagnostics, [], name);
    }
});
test('built-in examples use imperial lengths and areas', () => {
    for (const [name, source] of Object.entries(examples)) {
        assert.match(source, /\b\d+(?:\.\d+)? ft\b/, name);
        assert.doesNotMatch(source, /\b\d+(?:\.\d+)? (?:m|sqm)\b/, name);
    }
});
test('the original tower retains its exact metrics', () => {
    const { model } = compile(examples['West Park Tower']);
    assert.equal(model.floors.length, 21);
    assert.equal(model.height, 225);
    assert.equal(model.area, 156600);
    assert.equal(model.far, 10.44);
    assert.equal(model.units, 118);
});
test('east and north placements measure gaps between object edges', () => {
    const { model } = compile(examples['Station district']);
    const square = model.objects.find(object => object.name === 'Station Square');
    const street = model.objects.find(object => object.name === 'Main Street');
    const tower = model.objects.find(object => object.name === 'Market Tower');
    assert.ok(Math.abs(square.x - square.width/2 - street.x - street.width/2 - 13)<1e-8);
    assert.ok(Math.abs(square.y - square.depth/2 - tower.y - tower.depth/2 - 40)<1e-8);
    assert.equal(tower.x,square.x);
});
test('forward references are resolved independent of declaration order', () => {
    const source = `city "Test":
    site:
        width: 100 m
        depth: 100 m
    park "A":
        width: 10 m
        depth: 10 m
        east_of: "B" by 2 m
    plaza "B":
        width: 10 m
        depth: 10 m
        at: center`;
    const result = compile(source);
    assert.equal(result.diagnostics.length,0);
    assert.ok(Math.abs(result.model.objects[0].x/3.280839895-12)<1e-9);
    assert.equal(compile(source.replace('at: center','west_of: "A" by 2 m')).model,null);
    assert.equal(compile(source.replace('east_of: "B"','east_of: "Missing"')).model,null);
    assert.equal(compile(source.replace('plaza "B"','plaza "A"')).model,null);
});
test('overlap, boundary and zoning failures are warnings', () => {
    const overlap = compile(examples['Station district'].replace('width: 110 ft','width: 170 ft'));
    assert.ok(overlap.model);
    assert.ok(overlap.diagnostics.some(diagnostic=>diagnostic.message.includes('overlaps')));
    const zoning=compile(examples['West Park Tower'].replace('235 ft','100 ft'));
    assert.ok(zoning.model);
    assert.equal(zoning.diagnostics[0].severity,'warning');
    const boundary=compile(examples['Civic block'].replace('by 30 ft','by 1000 ft'));
    assert.ok(boundary.diagnostics.some(diagnostic=>diagnostic.message.includes('outside')));
});
test('invalid values, indentation, and setbacks fail safely', () => {
    const original=examples['West Park Tower'];
    for(const invalidSource of [
        original.replace('    width','   width'),
        original.replace('width:','widht:'),
        original.replace('100 ft','100'),
        original.replace('width: 100 ft','width: 100 ft\n    width: 20 ft'),
        original.replace('floors: 18','floors: 1.5'),
        original.replace('setback: 15 ft','setback: 60 ft')
    ]) assert.equal(compile(invalidSource).model,null);
});
test('GeoJSON contains closed WGS84 footprints with properties', () => {
    const { model }=compile(examples['Station district']);
    const geojson=toGeoJSON(model);
    assert.equal(geojson.type,'FeatureCollection');
    assert.equal(geojson.features.length,6);
    for(const feature of geojson.features){
        const ring=feature.geometry.coordinates[0];
        assert.deepEqual(ring[0],ring.at(-1));
        assert.ok(ring.every(([longitude,latitude])=>Math.abs(longitude+74.17)<0.01&&Math.abs(latitude-40.735)<0.01));
    }
    assert.throws(()=>toGeoJSON(compile(examples['Civic block']).model),/latitude and longitude/);
});

test('repeat rows resolve against the named street and previous buildings', () => {
    const { model } = compile(examples['Repeatable neighborhood']);
    assert.equal(model.objects.length, 13);
    const street = model.objects.find(object => object.name === 'Main Street');
    const east = model.objects.filter(object => object.name.startsWith('East Apartment'));
    const west = model.objects.filter(object => object.name.startsWith('West Apartment'));
    assert.equal(east.length, 5);
    assert.equal(west.length, 5);
    assert.equal(east[0].placement.reference, street.name);
    assert.equal(east[1].placement.reference, east[0].name);
    assert.equal(west[1].placement.reference, west[0].name);
    const edgeGap = (first, second) => Math.abs(second.x - first.x) - (first.width + second.width) / 2;
    assert.ok(Math.abs(edgeGap(street, east[0]) - 20) < 1e-8);
    assert.ok(Math.abs(edgeGap(east[0], east[1]) - 20) < 1e-8);
    assert.ok(Math.abs(edgeGap(west[0], west[1]) - 20) < 1e-8);
    assert.ok(east[4].x > east[0].x);
    assert.ok(west[4].x < west[0].x);
});
test('template and per-instance overrides are independent', () => {
    const { model } = compile(examples['Repeatable neighborhood']);
    const east = model.objects.find(object => object.name === 'East Apartment 1');
    const west = model.objects.find(object => object.name === 'West Apartment 1');
    const corner = model.objects.find(object => object.name === 'Corner Apartments');
    assert.equal(east.floors.length, 6);
    assert.equal(west.floors.length, 6);
    assert.equal(corner.floors.length, 9);
    assert.equal(east.floors[0].material, 'brick');
    assert.equal(west.floors[0].material, 'limestone');
    assert.equal(corner.floors[0].material, 'brick');
});
test('variables alter all matching objects and spacing, including count', () => {
    const source = examples['Repeatable neighborhood']
        .replace('apartment_width: 80 ft', 'apartment_width: 65 ft')
        .replace('buildings_per_row: 5', 'buildings_per_row: 3')
        .replace('building_gap: 20 ft', 'building_gap: 30 ft');
    const { model } = compile(source);
    assert.equal(model.objects.length, 9);
    const east = model.objects.find(object => object.name === 'East Apartment 2');
    const west = model.objects.find(object => object.name === 'West Apartment 3');
    assert.ok(Math.abs(east.width - 65) < 1e-8);
    assert.ok(Math.abs(west.width - 65) < 1e-8);
    assert.ok(Math.abs(east.placement.distance - 30) < 1e-8);
});
test('inline repeats support previous relationships and center anchor', () => {
    const source = `city "Inline":
    site:
        width: 200 m
        depth: 200 m
    repeat 3 buildings:
        name: "House {index}"
        width: 10 m
        depth: 12 m
        north_of: previous by 3 m
        tower:
            floors: 2
            floor_height: 3 m
    park "Garden":
        width: 10 m
        depth: 12 m
        east_of: "House 3" by 1 m`;
    const {model, diagnostics} = compile(source);
    assert.deepEqual(diagnostics, []);
    assert.equal(model.objects[0].placement.direction, 'center');
    assert.ok(Math.abs(model.objects[2].y / 3.280839895 + 30) < 1e-8);
    assert.equal(model.objects[3].placement.reference, 'House 3');
});
test('invalid repetition and definitions fail with source line diagnostics', () => {
    const source = examples['Repeatable neighborhood'];
    const invalidCases = [
        [source.replace('buildings_per_row: 5','buildings_per_row: 101'), 'Repeat count'],
        [source.replace('buildings_per_row: 5','buildings_per_row: 51'), 'Maximum 100'],
        [source.replace('of "Midrise"', 'of "Unknown"'), 'Unknown building type'],
        [source.replace('name: "East Apartment {index}"','name: "East Apartment"'), 'contain {index}'],
        [source.replace('direction: east','direction: northeast'), 'Repeat direction'],
        [source.replace('spacing: $building_gap','spacing: -4 m'), 'Repeat spacing'],
        [source.replace('start_at: "Main Street"','start_at: "Unknown"'), 'Unknown spatial reference'],
        [source.replace('width: $apartment_width','width: $unknown'), 'Unknown variable'],
        [source.replace('apartment_width: 80 ft','apartment_width: $apartment_depth').replace('apartment_depth: 100 ft','apartment_depth: $apartment_width'), 'Circular variable'],
        [source.replace('name: "West Apartment {index}"','name: "East Apartment {index}"'), 'unique name']
    ];
    for (const [invalidSource, expectedMessage] of invalidCases) {
        const result = compile(invalidSource);
        assert.equal(result.model, null, expectedMessage);
        assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes(expectedMessage) && diagnostic.line > 0), expectedMessage);
    }
});
test('forward type and variable references resolve without mutating raw AST', () => {
    const source = `city "Forward":
    site:
        width: 100 m
        depth: 100 m
    building "One" of "Small":
        at: center
    type "Small":
        width: $size
        depth: $size
        tower:
            floors: 2
            floor_height: 3 m
    variables:
        size: $dimension
        dimension: 15 m`;
    const result = compile(source);
    assert.deepEqual(result.diagnostics, []);
    assert.ok(Math.abs(result.model.objects[0].width / 3.280839895 - 15) < 1e-8);
    assert.equal(result.ast.children[0].children.find(child=>child.type==='type').properties.width.value,'$size');
});
test('GeoJSON includes every generated building and its resolved relation', () => {
    const { model } = compile(examples['Repeatable neighborhood']);
    const features = toGeoJSON(model).features;
    assert.equal(features.length, 13);
    const building = features.find(feature => feature.properties.name === 'East Apartment 4');
    assert.equal(building.properties.reference, 'East Apartment 3');
    assert.equal(building.properties.floors, 6);
});

// Parse the exported subset of OBJ to verify its geometry without a renderer.
function readOBJ(source) {
    const vertices = [];
    const meshes = [];
    for (const line of source.split('\n')) {
        const [keyword, ...values] = line.trim().split(/\s+/);
        if (keyword === 'v') vertices.push(values.map(Number));
        if (keyword === 'o') meshes.push({ name: values.join(' '), faces: [] });
        if (keyword === 'f') meshes.at(-1).faces.push(values.map(Number));
    }
    return { vertices, meshes };
}

function meshVertices(mesh, vertices) {
    return [...new Set(mesh.faces.flat())].map(index => vertices[index - 1]);
}

function extent(vertices, axis) {
    const coordinates = vertices.map(vertex => vertex[axis]);
    return [Math.min(...coordinates), Math.max(...coordinates)];
}

function assertClosedMesh(mesh) {
    const edges = new Map();
    for (const face of mesh.faces) {
        for (const [index, start] of face.entries()) {
            const end = face[(index + 1) % face.length];
            const key = [Math.min(start, end), Math.max(start, end)].join(':');
            const edge = edges.get(key) || { count: 0, direction: 0 };
            edge.count++;
            edge.direction += start < end ? 1 : -1;
            edges.set(key, edge);
        }
    }
    for (const edge of edges.values()) assert.deepEqual(edge, { count: 2, direction: 0 });
}

function signedMeshVolume(mesh, vertices) {
    let volume = 0;
    for (const face of mesh.faces) {
        const origin = vertices[face[0] - 1];
        for (let index = 1; index < face.length - 1; index++) {
            const second = vertices[face[index] - 1];
            const third = vertices[face[index + 1] - 1];
            const cross = [
                second[1] * third[2] - second[2] * third[1],
                second[2] * third[0] - second[0] * third[2],
                second[0] * third[1] - second[1] * third[0]
            ];
            volume += origin.reduce((sum, coordinate, axis) => sum + coordinate * cross[axis], 0) / 6;
        }
    }
    return volume;
}

test('OBJ exports every spatial object, valid indices, and no geographic anchor requirement', () => {
    for (const source of Object.values(examples)) {
        const { model } = compile(source);
        const exported = readOBJ(toOBJ(model));
        assert.equal(exported.meshes.length, model.objects.length);
        assert.equal(new Set(exported.meshes.map(mesh => mesh.name)).size, model.objects.length);
        assert.ok(exported.vertices.flat().every(Number.isFinite));
        for (const mesh of exported.meshes) {
            for (const face of mesh.faces) {
                assert.equal(face.length, 4);
                assert.ok(face.every(index => Number.isInteger(index) && index > 0 && index <= exported.vertices.length));
            }
        }
    }
});

test('OBJ building shells are closed, outward-facing and preserve massing volume and setbacks', () => {
    for (const source of Object.values(examples)) {
        const { model } = compile(source);
        const { vertices, meshes } = readOBJ(toOBJ(model, { unit: 'ft' }));
        for (const [index, object] of model.objects.entries()) {
            const mesh = meshes[index];
            if (object.type !== 'building') continue;
            assertClosedMesh(mesh);
            const expectedVolume = object.segments.reduce((total, segment) =>
                total + segment.width * segment.depth * segment.height * segment.count, 0);
            assert.ok(Math.abs(signedMeshVolume(mesh, vertices) - expectedVolume) < expectedVolume * 1e-8);
            const coordinates = meshVertices(mesh, vertices);
            const [base, roof] = extent(coordinates, 2);
            assert.equal(base, 0);
            assert.ok(Math.abs(roof - object.height) < 1e-8);
            const roofVertices = coordinates.filter(vertex => Math.abs(vertex[2] - roof) < 1e-8);
            const [west, east] = extent(roofVertices, 0);
            assert.ok(Math.abs(east - west - object.segments.at(-1).width) < 1e-8);
        }
    }
});

test('OBJ uses Z-up, north-positive coordinates, and selected units', () => {
    const { model } = compile(examples['Civic block']);
    const metricSource = toOBJ(model);
    const imperialSource = toOBJ(model, { unit: 'ft' });
    assert.match(metricSource, /Units: meters/);
    assert.match(imperialSource, /Units: feet/);
    const metric = readOBJ(metricSource);
    const imperial = readOBJ(imperialSource);
    assert.equal(metric.vertices.length, imperial.vertices.length);
    for (const [index, vertex] of metric.vertices.entries()) {
        for (const [axis, coordinate] of vertex.entries()) {
            assert.ok(Math.abs(coordinate * 3.280839895 - imperial.vertices[index][axis]) < 1e-7);
        }
    }
    const libraryIndex = model.objects.findIndex(object => object.name === 'Library');
    const library = meshVertices(metric.meshes[libraryIndex], metric.vertices);
    assert.ok(extent(library, 1)[0] > 0, 'Library is north of the plaza');
    const gardenIndex = model.objects.findIndex(object => object.type === 'park');
    assert.equal(metric.meshes[gardenIndex].faces.length, 1);
    assert.ok(meshVertices(metric.meshes[gardenIndex], metric.vertices).every(vertex => vertex[2] === 0));
    assert.throws(() => toOBJ(null), /valid Polispec model/);
    assert.throws(() => toOBJ(model, { unit: 'cm' }), /unit must be/);
});

test('detailed OBJ includes material-linked UVs and glazing with distinct frame geometry', () => {
    const {model} = compile(examples['Station district']);
    const source = toOBJ(model, { detailed: true });
    assert.match(source, /^mtllib materials\.mtl$/m);
    for (const material of ['glass', 'brick', 'limestone', 'window_glass', 'window_frame', 'park', 'street']) {
        assert.match(source, new RegExp('^usemtl ' + material + '$', 'm'));
    }
    let vertices = 0, textureCoordinates = 0, facade = false, facadeFaces = 0;
    for (const line of source.split('\n')) {
        if (line.startsWith('v ')) vertices++;
        if (line.startsWith('vt ')) textureCoordinates++;
        if (line.startsWith('o ')) facade = line.endsWith('_facade');
        if (line.startsWith('f ')) {
            if (facade) facadeFaces++;
            for (const reference of line.slice(2).split(' ')) {
                const [vertex, uv] = reference.split('/').map(Number);
                assert.ok(vertex > 0 && vertex <= vertices);
                assert.ok(uv > 0 && uv <= textureCoordinates);
            }
        }
    }
    assert.ok(facadeFaces > 100);
    assert.equal(toOBJ(model, { detailed: true }), source);
});

test('detailed export has a self-contained ZIP with all referenced materials and PNG textures', async () => {
    const { createOBJPackage } = await import('./dist/obj-package.mjs');
    const { crc32 } = await import('./dist/archive.mjs');
    const {model} = compile(examples['Station district']);
    const archive = createOBJPackage(model, { filename: 'district' });
    const view = new DataView(archive.buffer);
    const decoder = new TextDecoder();
    const entries = new Map();
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034b50) {
        const size = view.getUint32(offset + 18, true);
        const nameSize = view.getUint16(offset + 26, true);
        const extraSize = view.getUint16(offset + 28, true);
        const name = decoder.decode(archive.subarray(offset + 30, offset + 30 + nameSize));
        const start = offset + 30 + nameSize + extraSize;
        const bytes = archive.subarray(start, start + size);
        assert.equal(crc32(bytes), view.getUint32(offset + 14, true));
        entries.set(name, bytes);
        offset = start + size;
    }
    const geometry = decoder.decode(entries.get('district.obj'));
    const materials = decoder.decode(entries.get('materials.mtl'));
    for (const match of geometry.matchAll(/^usemtl (.+)$/gm)) assert.ok(materials.includes('newmtl ' + match[1] + '\n'));
    for (const match of materials.matchAll(/^map_Kd (.+)$/gm)) {
        const bytes = entries.get(match[1]);
        assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    }
    assert.ok(entries.has('IMPORT.txt'));
    assert.ok(entries.has('textures/brick.png'));
});

test('automatic site dimensions enclose repeat rows and grow with the count', () => {
    const source = examples['Repeatable neighborhood']
        .replace('width: 1500 ft', 'width: auto')
        .replace('depth: 525 ft', 'depth: auto');
    const first = compile(source);
    const expanded = compile(source.replace('buildings_per_row: 5', 'buildings_per_row: 8'));
    for (const result of [first, expanded]) {
        assert.ok(result.model);
        assert.deepEqual(result.diagnostics, []);
        const {site, objects, area, far} = result.model;
        assert.equal(site.autoWidth, true);
        assert.equal(site.autoDepth, true);
        assert.ok(Math.abs(site.width / 2 - Math.max(...objects.map(object => Math.abs(object.x) + object.width / 2)) - 5 * 3.280839895) < 1e-8);
        assert.ok(Math.abs(site.depth / 2 - Math.max(...objects.map(object => Math.abs(object.y) + object.depth / 2)) - 5 * 3.280839895) < 1e-8);
        assert.equal(far, area / (site.width * site.depth));
    }
    assert.ok(expanded.model.site.width > first.model.site.width);
    const fixed = compile(examples['Repeatable neighborhood']).model;
    assert.deepEqual(first.model.objects.map(({x,y}) => [x,y]), fixed.objects.map(({x,y}) => [x,y]));
    assert.equal(first.model.site.latitude, fixed.site.latitude);
    assert.equal(first.model.site.longitude, fixed.site.longitude);
});

test('auto site supports independent axes, padding and preserved fixed-axis warnings', () => {
    const source = examples['Civic block'].replace('width: 650 ft', 'width: auto\n        padding: 0 m');
    const {model, diagnostics} = compile(source);
    assert.deepEqual(diagnostics, []);
    assert.equal(model.site.autoWidth, true);
    assert.equal(model.site.autoDepth, false);
    assert.equal(model.site.padding, 0);
    assert.ok(Math.abs(model.site.depth - 525) < 1e-8);
    const padded = compile(source.replace('padding: 0 m', 'padding: 10 m')).model;
    assert.ok(Math.abs(padded.site.width - model.site.width - 20 * 3.280839895) < 1e-8);
    assert.equal(padded.site.depth, model.site.depth);
    const narrow = compile(source.replace('depth: 525 ft', 'depth: 20 m'));
    assert.ok(narrow.diagnostics.some(diagnostic => diagnostic.severity === 'warning' && diagnostic.message.includes('outside')));
});

test('auto site rejects invalid padding, legacy circular sizing and excessive extents', () => {
    const example = examples['Civic block'];
    const cases = [
        example.replace('width: 650 ft', 'width: auto\n        padding: -5 m'),
        example.replace('width: 650 ft', 'width: 650 ft\n        padding: 5 ft'),
        examples['West Park Tower'].replace('width: 100 ft', 'width: auto'),
        example.replace('width: 650 ft', 'width: auto\n        padding: 49999 ft')
    ];
    for (const source of cases) assert.equal(compile(source).model, null);
});

test('cross streets resolve perpendicular bearings, signed offsets, and forward references', () => {
    const source = `city "Intersection":
    site:
        width: auto
        depth: auto
        padding: 20 ft
        latitude: 41.8819
        longitude: -87.6278
    street "Cross":
        width: 40 ft
        length: 400 ft
        crosses: "Main" at -100 ft
    street "Main":
        width: 60 ft
        depth: 600 ft
        angle: 30 deg
        at: center
    street "Diagonal":
        width: 20 ft
        length: 300 ft
        crosses: "Main" at 100 ft
        angle: 60 deg`;
    const { model, diagnostics } = compile(source);
    assert.deepEqual(diagnostics, []);
    const [crossStreet, mainStreet, diagonal] = model.objects;
    assert.equal(crossStreet.angle, 120);
    assert.equal(mainStreet.angle, 30);
    assert.equal(diagonal.angle, 60);
    assert.ok(Math.abs(crossStreet.x + 50) < 1e-8);
    assert.ok(Math.abs(crossStreet.y - 100 * Math.cos(Math.PI / 6)) < 1e-8);
    assert.ok(Math.abs(diagonal.x - 50) < 1e-8);
    assert.ok(Math.abs(diagonal.y + 100 * Math.cos(Math.PI / 6)) < 1e-8);
    const invalid = [
        source.replace('crosses: "Main" at -100 ft','crosses: "Missing"'),
        source.replace('crosses: "Main" at -100 ft','crosses: "Main" at 301 ft'),
        source.replace('angle: 60 deg','angle: 210 deg'),
        source.replace('angle: 60 deg','angle: 60 ft'),
        source.replace('length: 400 ft','length: 400 ft\n        depth: 400 ft'),
        source.replace('at: center','crosses: "Cross"')
    ];
    for (const invalidSource of invalid) assert.equal(compile(invalidSource).model,null);
});

test('rotated bounds are used for auto sizing, cardinal placement, warnings, and overlap checks', async () => {
    const { footprintCorners } = await import('./dist/geometry.mjs');
    const source = `city "Diagonal":
    site:
        width: auto
        depth: auto
        padding: 10 ft
    street "Diagonal":
        width: 40 ft
        length: 200 ft
        angle: 45 deg
        at: center
    park "Adjacent Park":
        width: 20 ft
        depth: 20 ft
        east_of: "Diagonal" by 10 ft`;
    const {model, diagnostics} = compile(source);
    assert.deepEqual(diagnostics, []);
    const [street, park] = model.objects;
    const expectedHalfExtent = 120 / Math.sqrt(2);
    assert.ok(Math.abs(park.x - expectedHalfExtent - 20) < 1e-8);
    assert.ok(Math.abs(model.site.depth / 2 - expectedHalfExtent - 10) < 1e-8);
    for (const object of model.objects) {
        for (const [x,y] of footprintCorners(object)) {
            assert.ok(Math.abs(x) <= model.site.width / 2 - 10 + 1e-8);
            assert.ok(Math.abs(y) <= model.site.depth / 2 - 10 + 1e-8);
        }
    }
    const overlapping = compile(source.replace('east_of: "Diagonal" by 10 ft','at: center'));
    assert.ok(overlapping.diagnostics.some(diagnostic => diagnostic.message.includes('overlaps')));
    const outside = compile(source.replace('width: auto','width: 100 ft'));
    assert.ok(outside.diagnostics.some(diagnostic => diagnostic.message.includes('outside')));
    const parallel = compile(source.replace('park "Adjacent Park":','street "Parallel":').replace('width: 20 ft\n        depth: 20 ft\n        east_of: "Diagonal" by 10 ft','width: 20 ft\n        length: 100 ft\n        angle: 45 deg\n        at: center'));
    assert.ok(parallel.diagnostics.some(diagnostic => diagnostic.message.includes('overlaps')));
});

test('GeoJSON and OBJ preserve rotated streets and upward-facing geometry', async () => {
    const { footprintCorners } = await import('./dist/geometry.mjs');
    const {model} = compile(examples['Street grid']);
    const streetIndex = model.objects.findIndex(object => object.name === 'Diagonal Boulevard');
    const street = model.objects[streetIndex];
    const corners = footprintCorners(street);
    const geojson = toGeoJSON(model).features[streetIndex];
    assert.equal(geojson.properties.angle_deg, 42);
    const coordinates = geojson.geometry.coordinates[0];
    assert.deepEqual(coordinates[0],coordinates.at(-1));
    assert.notEqual(coordinates[0][0], coordinates[1][0]);
    assert.notEqual(coordinates[0][1], coordinates[1][1]);
    const {vertices, meshes} = readOBJ(toOBJ(model,{unit:'ft'}));
    const points = meshVertices(meshes[streetIndex], vertices);
    assert.equal(points.length, 4);
    for (const [x,y] of corners) assert.ok(points.some(vertex => Math.hypot(vertex[0]-x,vertex[1]+y) < 1e-7));
    const [first,second,third] = points;
    const upwardNormal = (second[0]-first[0])*(third[1]-first[1])-(second[1]-first[1])*(third[0]-first[0]);
    assert.ok(upwardNormal > 0);
});

test('experimental OSM importer clips, orients, and compiles synthetic road segments', async () => {
    const { osmToPolispec, syntheticStreetData, buildOverpassQuery } = await import('./dist/osm-import.mjs');
    const area = {latitude:41.8819,longitude:-87.6278,radiusFeet:400};
    const data = syntheticStreetData(area.latitude,area.longitude);
    const result = osmToPolispec(data,{...area,synthetic:true});
    assert.equal(result.segmentCount,3);
    const {model,diagnostics} = compile(result.source);
    assert.deepEqual(diagnostics,[]);
    const main = model.objects.find(object => object.name.startsWith('Sample Main'));
    const crossStreet = model.objects.find(object => object.name.startsWith('Sample Cross'));
    const diagonal = model.objects.find(object => object.name.startsWith('Sample Diagonal'));
    assert.ok(Math.abs(main.depth-800)<0.02);
    assert.ok(Math.abs(main.angle)<1e-4);
    assert.ok(Math.abs(crossStreet.angle-90)<1e-4);
    assert.ok(Math.abs(crossStreet.y+100)<0.001);
    assert.ok(Math.abs(diagonal.angle-45)<1e-4);
    assert.equal(model.attribution,undefined);
    assert.match(buildOverpassQuery(area.latitude,area.longitude,area.radiusFeet),/out geom;/);
    assert.throws(()=>buildOverpassQuery(91,0,400),/projection/);
});

test('experimental OSM source and exports retain attribution, omit grade separation, and cap imports', async () => {
    const { osmToPolispec, syntheticStreetData, maximumImportedSegments } = await import('./dist/osm-import.mjs');
    const area = {latitude:41.8819,longitude:-87.6278,radiusFeet:600};
    const sample = syntheticStreetData(area.latitude,area.longitude);
    const original = sample.elements[0];
    const data = {elements:Array.from({length:100},(_,index)=>({...original,id:index+1}))};
    data.elements.push({...original,id:101,tags:{...original.tags,bridge:'yes'}});
    const result = osmToPolispec(data,area);
    assert.equal(result.segmentCount,maximumImportedSegments);
    assert.equal(result.totalSegments,100);
    assert.equal(result.skippedGradeSeparated,1);
    assert.match(result.source,/© OpenStreetMap contributors/);
    const {model} = compile(result.source);
    assert.equal(model.objects.length,maximumImportedSegments);
    assert.match(toGeoJSON(model).attribution,/OpenStreetMap/);
    assert.match(toOBJ(model),/OpenStreetMap/);
    assert.throws(()=>osmToPolispec({elements:[]},area),/No usable/);
});

test('street grid places its buildings and parks without overlaps', () => {
    const { model, diagnostics } = compile(examples['Street grid']);
    assert.deepEqual(diagnostics, []);
    assert.equal(model.objects.filter(object => object.type === 'street').length, 9);
    assert.equal(model.objects.filter(object => object.type === 'building').length, 6);
    assert.equal(model.objects.filter(object => object.type === 'park').length, 2);
    assert.equal(model.objects.find(object => object.name === 'Market Tower').height, 188);
});
