// Wavefront OBJ exchange adapter for the resolved Polispec city model.
// OBJ has no standard unit field. Numeric coordinates use the requested unit.
// Convert the compiler's east/south/up frame to east/north/up (right-handed Z-up).
const feetPerMeter = 3.280839895;

function formatCoordinate(value) {
    const decimal = value.toFixed(9).replace(/\.?0+$/, '');
    return decimal === '-0' ? '0' : decimal;
}

function safeObjectName(object, index) {
    const label = object.name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return object.type + '_' + (index + 1) + '_' + (label || 'unnamed');
}

export function toOBJ(model, { unit = 'm' } = {}) {
    if (!model || !Array.isArray(model.objects)) throw new Error('Compile a valid Polispec model before exporting OBJ.');
    if (unit !== 'm' && unit !== 'ft') throw new Error('OBJ unit must be m or ft.');

    const scale = unit === 'm' ? 1 / feetPerMeter : 1;
    const output = [
        '# Polispec Wavefront OBJ',
        '# Units: ' + (unit === 'm' ? 'meters (m)' : 'feet (ft)'),
        '# Coordinates: X east, Y north, Z up; origin at site center',
        '# Geometry only; no materials or georeferencing'
    ];
    let vertexCount = 0;

    function addRing(object, width, depth, elevation) {
        const west = object.x - width / 2;
        const east = object.x + width / 2;
        const south = -object.y - depth / 2;
        const north = -object.y + depth / 2;
        const corners = [[west, south], [east, south], [east, north], [west, north]];
        return corners.map(([x, y]) => {
            const coordinates = [x, y, elevation].map(value => formatCoordinate(value * scale));
            output.push('v ' + coordinates.join(' '));
            return ++vertexCount;
        });
    }

    function addFace(vertexIndices) {
        output.push('f ' + vertexIndices.join(' '));
    }

    function connectRings(lowerRing, upperRing) {
        // Counterclockwise rings produce outward walls and upward-facing ledges.
        for (let cornerIndex = 0; cornerIndex < 4; cornerIndex++) {
            const nextCorner = (cornerIndex + 1) % 4;
            addFace([lowerRing[cornerIndex], lowerRing[nextCorner], upperRing[nextCorner], upperRing[cornerIndex]]);
        }
    }

    for (const [objectIndex, object] of model.objects.entries()) {
        output.push('', '# Name: ' + object.name.replace(/[\r\n]/g, ' '));
        output.push('o ' + safeObjectName(object, objectIndex), 's off');

        if (object.type !== 'building') {
            // Streets, parks, plazas and stations have no modeled thickness.
            addFace(addRing(object, object.width, object.depth, 0));
            continue;
        }

        const firstSegment = object.segments[0];
        let currentRing = addRing(object, firstSegment.width, firstSegment.depth, 0);
        addFace([...currentRing].reverse()); // Base faces down.

        for (const [segmentIndex, segment] of object.segments.entries()) {
            const previousSegment = object.segments[segmentIndex - 1];
            if (previousSegment && (previousSegment.width !== segment.width || previousSegment.depth !== segment.depth)) {
                const setbackRing = addRing(object, segment.width, segment.depth, segment.z);
                connectRings(currentRing, setbackRing); // Exposed roof/ledge, no internal face.
                currentRing = setbackRing;
            }
            const nextSegment = object.segments[segmentIndex + 1];
            const topElevation = nextSegment ? nextSegment.z : object.height;
            const topRing = addRing(object, segment.width, segment.depth, topElevation);
            connectRings(currentRing, topRing);
            currentRing = topRing;
        }
        addFace(currentRing); // Roof faces up.
    }

    return output.join('\n') + '\n';
}
