// Experimental OpenStreetMap input adapter. This module is independent of the UI.
const feetPerMeter = 3.280839895;
const earthRadiusMeters = 6378137;
const radiansPerDegree = Math.PI / 180;
const acceptedHighways = new Set([
    'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
    'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified',
    'residential', 'living_street', 'service'
]);
export const maximumImportedSegments = 80;

export function validateStudyArea(latitude, longitude, radiusFeet) {
    if (![latitude, longitude, radiusFeet].every(Number.isFinite)) {
        throw new Error('Enter valid coordinates and a study radius.');
    }
    if (Math.abs(latitude) > 84 || Math.abs(longitude) > 179.9) {
        throw new Error('The experimental local projection supports latitudes ±84° and longitudes ±179.9°.');
    }
    if (radiusFeet < 100 || radiusFeet > 2000) throw new Error('Choose a radius from 100 to 2,000 ft.');
}

export function buildOverpassQuery(latitude, longitude, radiusFeet) {
    validateStudyArea(latitude, longitude, radiusFeet);
    const radiusMeters = Math.ceil(radiusFeet / feetPerMeter * Math.SQRT2);
    const roadClasses = [...acceptedHighways].join('|');
    return '[out:json][timeout:25][maxsize:8388608];\n' +
        'way["highway"~"^(' + roadClasses + ')$"]["area"!="yes"]' +
        '(around:' + radiusMeters + ',' + latitude + ',' + longitude + ');\nout geom;';
}

function localCoordinate(point, latitude, longitude) {
    return {
        east: (point.lon - longitude) * radiansPerDegree * earthRadiusMeters * Math.cos(latitude * radiansPerDegree) * feetPerMeter,
        north: (point.lat - latitude) * radiansPerDegree * earthRadiusMeters * feetPerMeter
    };
}

// Liang–Barsky line clipping against a square centered on the study origin.
function clipSegment(start, end, radius) {
    const eastDelta = end.east - start.east;
    const northDelta = end.north - start.north;
    let lower = 0;
    let upper = 1;
    const edges = [
        [-eastDelta, start.east + radius], [eastDelta, radius - start.east],
        [-northDelta, start.north + radius], [northDelta, radius - start.north]
    ];
    for (const [direction, distance] of edges) {
        if (Math.abs(direction) < 1e-10) {
            if (distance < 0) return null;
            continue;
        }
        const position = distance / direction;
        if (direction < 0) lower = Math.max(lower, position);
        else upper = Math.min(upper, position);
        if (lower > upper) return null;
    }
    return [
        {east: start.east + eastDelta * lower, north: start.north + northDelta * lower},
        {east: start.east + eastDelta * upper, north: start.north + northDelta * upper}
    ];
}

function estimatedWidth(tags) {
    const taggedWidth = String(tags.width || '').match(/^([0-9]+(?:\.[0-9]+)?)\s*(m|ft)?$/);
    if (taggedWidth) {
        const width = Number(taggedWidth[1]) * (taggedWidth[2] === 'ft' ? 1 : feetPerMeter);
        if (width >= 6 && width <= 180) return {feet: width, estimated: false};
    }
    const lanes = Number(tags.lanes);
    if (Number.isInteger(lanes) && lanes >= 1 && lanes <= 12) return {feet: lanes * 11, estimated: true};
    const defaults = {motorway: 48, trunk: 44, primary: 40, secondary: 36, tertiary: 32, service: 16, living_street: 20};
    return {feet: defaults[tags.highway] || 26, estimated: true};
}

function sanitizedName(value) {
    return String(value || 'Unnamed road').replace(/["'\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Unnamed road';
}

function rounded(value, digits = 2) {
    return Number(value.toFixed(digits)).toString();
}

export function osmToPolispec(data, {latitude, longitude, radiusFeet, synthetic = false}) {
    validateStudyArea(latitude, longitude, radiusFeet);
    if (!Array.isArray(data?.elements)) throw new Error('Expected Overpass JSON containing an elements array.');
    const segments = [];
    let skippedGradeSeparated = 0;
    for (const way of data.elements) {
        const tags = way.tags || {};
        if (way.type !== 'way' || !Number.isSafeInteger(way.id) || !acceptedHighways.has(tags.highway) || tags.area === 'yes' || !Array.isArray(way.geometry)) continue;
        if ((tags.bridge && tags.bridge !== 'no') || (tags.tunnel && tags.tunnel !== 'no') || (tags.layer && Number(tags.layer) !== 0)) {
            skippedGradeSeparated++;
            continue;
        }
        const width = estimatedWidth(tags);
        for (let index = 1; index < way.geometry.length; index++) {
            const first = way.geometry[index - 1];
            const second = way.geometry[index];
            if (![first?.lat, first?.lon, second?.lat, second?.lon].every(Number.isFinite)) continue;
            const clipped = clipSegment(localCoordinate(first,latitude,longitude), localCoordinate(second,latitude,longitude), radiusFeet);
            if (!clipped) continue;
            const [start,end] = clipped;
            const eastDelta = end.east - start.east;
            const northDelta = end.north - start.north;
            const length = Math.hypot(eastDelta,northDelta);
            if (length < 1) continue;
            const east = (start.east + end.east) / 2;
            const north = (start.north + end.north) / 2;
            const angle = (Math.atan2(eastDelta,northDelta) / radiansPerDegree + 360) % 360;
            segments.push({wayId:way.id, segmentIndex:index, name:sanitizedName(tags.name), width, length, east, north, angle});
        }
    }
    segments.sort((first,second) => Math.hypot(first.east,first.north) - Math.hypot(second.east,second.north) || first.wayId - second.wayId || first.segmentIndex - second.segmentIndex);
    const selected = segments.slice(0, maximumImportedSegments);
    if (!selected.length) throw new Error('No usable at-grade road segments in the selected study area.');
    const lines = [
        ...(synthetic ? ['# Synthetic sample, not actual OpenStreetMap data.'] :
            ['# Data source: OpenStreetMap', '# © OpenStreetMap contributors (ODbL) — https://www.openstreetmap.org/copyright']),
        '# Conceptual road centerlines; untagged widths are estimates.',
        '# ' + selected.length + ' of ' + segments.length + ' clipped segments; bridges/tunnels omitted.',
        'city "' + (synthetic ? 'Synthetic Street Sample' : 'OpenStreetMap Study') + '":',
        '    site:', '        width: auto', '        depth: auto', '        padding: 20 ft',
        '        latitude: ' + latitude, '        longitude: ' + longitude
    ];
    for (const segment of selected) {
        const identifier = (synthetic ? 'sample ' : 'OSM ') + segment.wayId + '.' + segment.segmentIndex;
        lines.push('', '    street "' + segment.name + ' [' + identifier + ']":',
            '        width: ' + rounded(segment.width.feet) + ' ft',
            '        length: ' + rounded(segment.length, 4) + ' ft',
            '        angle: ' + rounded(segment.angle, 5) + ' deg',
            '        at: ' + rounded(segment.east, 4) + ' ft east, ' + rounded(segment.north, 4) + ' ft north');
    }
    return {source:lines.join('\n') + '\n', segmentCount:selected.length, totalSegments:segments.length, skippedGradeSeparated,
        estimatedWidths:selected.filter(segment => segment.width.estimated).length};
}

// Deterministic synthetic example for trying the importer while offline.
export function syntheticStreetData(latitude, longitude) {
    function point(east,north) {
        return {lat:latitude + north / (feetPerMeter * earthRadiusMeters * radiansPerDegree),
            lon:longitude + east / (feetPerMeter * earthRadiusMeters * Math.cos(latitude * radiansPerDegree) * radiansPerDegree)};
    }
    return {elements:[
        {type:'way',id:1,tags:{highway:'residential',name:'Sample Main Street',lanes:'2'},geometry:[point(0,-800),point(0,800)]},
        {type:'way',id:2,tags:{highway:'secondary',name:'Sample Cross Avenue',width:'40 ft'},geometry:[point(-800,100),point(800,100)]},
        {type:'way',id:3,tags:{highway:'tertiary',name:'Sample Diagonal',lanes:'2'},geometry:[point(-500,-500),point(500,500)]}
    ]};
}
