// Wavefront OBJ exchange adapter. The original massing API remains compatible.
// Detailed exports add UVs, material assignments and separate façade meshes.
import { addFacadePanels } from './facades.mjs';
import { footprintCorners } from './geometry.mjs';
const feetPerMeter = 3.280839895;

function formatCoordinate(value) {
    const decimal = value.toFixed(9).replace(/\.?0+$/, '');
    return decimal === '-0' ? '0' : decimal;
}

function safeObjectName(object, index) {
    const label = object.name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return object.type + '_' + (index + 1) + '_' + (label || 'unnamed');
}

export function toOBJ(model, { unit = 'm', detailed = false, materialLibrary = 'materials.mtl' } = {}) {
    if (!model || !Array.isArray(model.objects)) throw new Error('Compile a valid Polispec model before exporting OBJ.');
    if (unit !== 'm' && unit !== 'ft') throw new Error('OBJ unit must be m or ft.');
    if (detailed && !/^[a-zA-Z0-9_-]+\.mtl$/.test(materialLibrary)) throw new Error('Use a simple .mtl filename.');

    const scale = unit === 'm' ? 1 / feetPerMeter : 1;
    const output = [
        '# Polispec Wavefront OBJ',
        ...(model.attribution ? ['# ' + model.attribution] : []),
        '# Units: ' + (unit === 'm' ? 'meters (m)' : 'feet (ft)'),
        '# Coordinates: X east, Y north, Z up; origin at site center',
        detailed ? 'mtllib ' + materialLibrary : '# Geometry only; no materials or georeferencing'
    ];
    const vertexCoordinates = [];
    let textureCoordinateCount = 0;
    let currentMaterial = null;

    function addVertex(coordinates) {
        vertexCoordinates.push(coordinates);
        output.push('v ' + coordinates.map(value => formatCoordinate(value * scale)).join(' '));
        return vertexCoordinates.length;
    }

    function addRing(object, width, depth, elevation) {
        const west = object.x - width / 2;
        const east = object.x + width / 2;
        const south = -object.y - depth / 2;
        const north = -object.y + depth / 2;
        return [[west, south], [east, south], [east, north], [west, north]]
            .map(([x, y]) => addVertex([x, y, elevation]));
    }

    function addFace(vertexIndices, material) {
        if (!detailed) {
            output.push('f ' + vertexIndices.join(' '));
            return;
        }
        if (material !== currentMaterial) {
            output.push('usemtl ' + material);
            currentMaterial = material;
        }
        const points = vertexIndices.map(index => vertexCoordinates[index - 1]);
        const horizontal = points.every(point => point[2] === points[0][2]);
        const constantX = points.every(point => point[0] === points[0][0]);
        // One texture repeat per two metres; independent of selected file units.
        const tileSize = 2 * feetPerMeter;
        const faceReferences = vertexIndices.map((index, cornerIndex) => {
            const [x, y, z] = points[cornerIndex];
            const u = (constantX && !horizontal ? y : x) / tileSize;
            const v = (horizontal ? y : z) / tileSize;
            output.push('vt ' + formatCoordinate(u) + ' ' + formatCoordinate(v));
            return index + '/' + (++textureCoordinateCount);
        });
        output.push('f ' + faceReferences.join(' '));
    }

    function connectRings(lowerRing, upperRing, material) {
        for (let cornerIndex = 0; cornerIndex < 4; cornerIndex++) {
            const nextCorner = (cornerIndex + 1) % 4;
            addFace([lowerRing[cornerIndex], lowerRing[nextCorner], upperRing[nextCorner], upperRing[cornerIndex]], material);
        }
    }

    function beginObject(object, objectIndex, suffix = '') {
        output.push('', '# Name: ' + object.name.replace(/[\r\n]/g, ' '));
        output.push('o ' + safeObjectName(object, objectIndex) + suffix, 's off');
        currentMaterial = null;
    }

    for (const [objectIndex, object] of model.objects.entries()) {
        beginObject(object, objectIndex);
        if (object.type !== 'building') {
            const corners = footprintCorners(object);
            const ring = [corners[3], corners[2], corners[1], corners[0]]
                .map(([east, south, elevation]) => addVertex([east, -south, elevation]));
            addFace(ring, object.type);
            continue;
        }

        const firstSegment = object.segments[0];
        let currentRing = addRing(object, firstSegment.width, firstSegment.depth, 0);
        addFace([...currentRing].reverse(), 'roof');

        for (const [segmentIndex, segment] of object.segments.entries()) {
            const previousSegment = object.segments[segmentIndex - 1];
            if (previousSegment && (previousSegment.width !== segment.width || previousSegment.depth !== segment.depth)) {
                const setbackRing = addRing(object, segment.width, segment.depth, segment.z);
                connectRings(currentRing, setbackRing, 'roof');
                currentRing = setbackRing;
            }
            const nextSegment = object.segments[segmentIndex + 1];
            const topElevation = nextSegment ? nextSegment.z : object.height;
            const topRing = addRing(object, segment.width, segment.depth, topElevation);
            connectRings(currentRing, topRing, segment.material);
            currentRing = topRing;
        }
        addFace(currentRing, 'roof');
    }

    if (detailed) {
        addFacadePanels(model,
            (object, index) => beginObject(object, index, '_facade'),
            (points, material) => addFace(points.map(addVertex), material));
    }
    return output.join('\n') + '\n';
}
