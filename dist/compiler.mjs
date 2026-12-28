// Polispec 0.3 — a human-readable, relational language for urban massing.
// All internal dimensions are feet. x points east; y points south.
import { expandProject } from './expansion.mjs';
import { footprintCorners, footprintsOverlap, halfExtents, streetAxes, streetsIntersect } from './geometry.mjs';
export { toOBJ } from './obj.mjs';

export const materials = ['glass', 'brick', 'concrete', 'limestone', 'metal', 'timber'];
const buildingUses = ['residential', 'commercial', 'office', 'hotel', 'community', 'mixed_use', 'parking'];
const spatialTypes = ['building', 'street', 'park', 'station', 'plaza'];
const directions = ['north_of', 'south_of', 'east_of', 'west_of'];
const buildingProperties = ['width', 'depth', 'setback', 'podium', 'tower', 'facade', 'residential'];
const feetPerMeter = 3.280839895;
const schema = {
    root: ['city', 'site', 'zoning', 'building'],
    city: ['site', 'zoning', 'variables', 'type', 'repeat', ...spatialTypes],
    variables: [],
    type: buildingProperties,
    repeat: [...buildingProperties, 'name', 'start_at', 'spacing', 'direction', ...directions],
    site: ['width', 'depth', 'padding', 'latitude', 'longitude'],
    zoning: ['max_far', 'max_height'],
    building: [...buildingProperties, 'at', ...directions],
    street: ['width', 'depth', 'length', 'angle', 'crosses', 'at', ...directions],
    park: ['width', 'depth', 'at', ...directions],
    station: ['width', 'depth', 'at', ...directions],
    plaza: ['width', 'depth', 'at', ...directions],
    podium: ['floors', 'floor_height', 'setback', 'use', 'material'],
    tower: ['floors', 'floor_height', 'setback', 'use', 'material'],
    facade: ['material'],
    residential: ['efficiency', 'unit_area']
};

export const examples = {
    'Repeatable neighborhood': `# Change one variable to reshape the entire row.
city "Repeatable Neighborhood":
    variables:
        apartment_width: 80 ft
        apartment_depth: 100 ft
        apartment_floors: 6
        building_gap: 20 ft
        buildings_per_row: 5

    site:
        width: 1500 ft
        depth: 525 ft
        latitude: 40.735
        longitude: -74.170

    street "Main Street":
        width: 50 ft
        depth: 460 ft
        at: center

    type "Midrise":
        width: $apartment_width
        depth: $apartment_depth
        tower:
            floors: $apartment_floors
            floor_height: 10 ft
            use: residential
            material: brick

    repeat $buildings_per_row buildings of "Midrise":
        name: "East Apartment {index}"
        start_at: "Main Street"
        direction: east
        spacing: $building_gap

    repeat $buildings_per_row buildings of "Midrise":
        name: "West Apartment {index}"
        start_at: "Main Street"
        direction: west
        spacing: $building_gap
        tower:
            material: limestone

    park "Neighborhood Garden":
        width: 70 ft
        depth: 80 ft
        north_of: "East Apartment 2" by 30 ft

    building "Corner Apartments" of "Midrise":
        south_of: "West Apartment 2" by $building_gap
        tower:
            floors: 9`,

    'Station district': `# A district organized around transit and public space.
city "Station District":
    site:
        width: 1000 ft
        depth: 800 ft
        latitude: 40.735
        longitude: -74.170

    zoning:
        max_far: 6
        max_height: 300 ft

    street "Main Street":
        width: 65 ft
        depth: 725 ft
        at: center

    station "Central Station":
        width: 150 ft
        depth: 80 ft
        west_of: "Main Street" by 16 ft

    plaza "Station Square":
        width: 115 ft
        depth: 115 ft
        east_of: "Main Street" by 13 ft

    building "Market Tower":
        width: 125 ft
        depth: 125 ft
        north_of: "Station Square" by 40 ft
        podium:
            floors: 3
            floor_height: 13 ft
            use: commercial
            material: limestone
        tower:
            floors: 18
            floor_height: 10.5 ft
            setback: 13 ft
            use: residential
            material: glass

    building "Maple Court":
        width: 150 ft
        depth: 105 ft
        south_of: "Central Station" by 45 ft
        tower:
            floors: 7
            floor_height: 10.5 ft
            use: residential
            material: brick

    park "Market Gardens":
        width: 110 ft
        depth: 125 ft
        south_of: "Station Square" by 40 ft`,
    'West Park Tower': `# The original single-building example still works.
site:
    width: 100 ft
    depth: 150 ft
zoning:
    max_far: 12
    max_height: 235 ft
building "West Park Tower":
    setback: 5 ft
    podium:
        floors: 3
        floor_height: 15 ft
        use: commercial
        material: limestone
    tower:
        floors: 18
        floor_height: 10 ft
        setback: 15 ft
        use: residential
    facade:
        material: glass
    residential:
        efficiency: 80%
        unit_area: 800 sqft`,
    'Street grid': `# A mixed-use neighborhood built around an irregular street grid.
city "Street Grid":
    site:
        width: auto
        depth: auto
        padding: 40 ft
        latitude: 41.8819
        longitude: -87.6278

    street "Main Street":
        width: 60 ft
        length: 850 ft
        at: center

    street "First Avenue":
        width: 50 ft
        length: 850 ft
        west_of: "Main Street" by 270 ft

    street "Third Avenue":
        width: 50 ft
        length: 850 ft
        east_of: "Main Street" by 270 ft

    street "Central Avenue":
        width: 55 ft
        length: 900 ft
        crosses: "Main Street"

    street "North Avenue":
        width: 50 ft
        length: 900 ft
        crosses: "Main Street" at 300 ft

    street "South Avenue":
        width: 50 ft
        length: 900 ft
        crosses: "Main Street" at -300 ft

    street "Diagonal Boulevard":
        width: 45 ft
        length: 1100 ft
        angle: 42 deg
        crosses: "Main Street" at 40 ft

    # Local lanes provide access to the interior of each block.
    street "Market Lane":
        width: 18 ft
        length: 340 ft
        crosses: "Main Street" at 140 ft

    street "Garden Lane":
        width: 18 ft
        length: 340 ft
        crosses: "Main Street" at -90 ft

    type "Row Apartments":
        width: 80 ft
        depth: 80 ft
        tower:
            floors: 6
            floor_height: 10 ft
            use: residential
            material: brick

    building "Market Apartments" of "Row Apartments":
        west_of: "Market Lane" by 15 ft

    building "Market Tower":
        width: 80 ft
        depth: 80 ft
        east_of: "Market Lane" by 15 ft
        podium:
            floors: 2
            floor_height: 14 ft
            use: commercial
            material: limestone
        tower:
            floors: 16
            floor_height: 10 ft
            setback: 8 ft
            use: residential
            material: glass

    building "Corner Shops":
        width: 70 ft
        depth: 45 ft
        south_of: "Market Apartments" by 15 ft
        tower:
            floors: 3
            floor_height: 13 ft
            use: commercial
            material: limestone

    building "Central Apartments" of "Row Apartments":
        depth: 50 ft
        south_of: "Market Tower" by 14 ft
        tower:
            floors: 9
            material: limestone

    building "Garden Apartments" of "Row Apartments":
        east_of: "Garden Lane" by 15 ft

    building "West Court" of "Row Apartments":
        west_of: "Garden Lane" by 15 ft
        tower:
            floors: 8
            material: limestone

    park "Market Pocket Park":
        width: 85 ft
        depth: 65 ft
        north_of: "Market Apartments" by 15 ft

    park "Neighborhood Garden":
        width: 100 ft
        depth: 120 ft
        south_of: "Garden Apartments" by 15 ft`,
    'Civic block': `city "Civic Block":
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
    building "Housing":
        width: 105 ft
        depth: 130 ft
        east_of: "Civic Square" by 30 ft
        tower:
            floors: 9
            floor_height: 10 ft
            material: brick
    park "Civic Garden":
        width: 115 ft
        depth: 130 ft
        west_of: "Civic Square" by 30 ft`
};

// Keep grammar recognition separate from tree construction.
function parseDeclaration(text) {
    const repeat = text.match(/^repeat\s+(\d+|\$[a-z_][a-z_0-9]*)\s+buildings(?:\s+of\s+["']([^"']+)["'])?\s*:\s*$/);
    if (repeat) return { keyword: 'repeat', repeatCount: repeat[1], templateName: repeat[2], value: '' };
    const typedBuilding = text.match(/^building\s+["']([^"']+)["']\s+of\s+["']([^"']+)["']\s*:\s*$/);
    if (typedBuilding) return { keyword: 'building', name: typedBuilding[1], templateName: typedBuilding[2], value: '' };
    const ordinary = text.match(/^([a-z_][a-z_0-9]*)(?:\s+["']([^"']+)["'])?\s*:\s*(.*)$/);
    if (!ordinary) return null;
    return { keyword: ordinary[1], name: ordinary[2], value: ordinary[3] };
}

function parseSource(source, reportIssue) {
    const root = { type: 'root', line: 1, properties: Object.create(null), children: [] };
    const blockStack = [{ indentation: -4, node: root }];
    for (const [lineIndex, originalLine] of source.split(/\r?\n/).entries()) {
        const lineNumber = lineIndex + 1;
        const content = originalLine.replace(/"[^"]*"|'[^']*'|#.*$/g, match => match.startsWith('#') ? '' : match).trimEnd();
        if (!content.trim()) continue;
        const indentation = content.length - content.trimStart().length;
        if (content.slice(0, indentation).includes('\t') || indentation % 4 !== 0) {
            reportIssue(lineNumber, 'Indent using four spaces, not tabs.');
            continue;
        }
        while (blockStack.length > 1 && blockStack.at(-1).indentation >= indentation) blockStack.pop();
        const parent = blockStack.at(-1);
        if (indentation !== parent.indentation + 4) {
            reportIssue(lineNumber, 'Unexpected indentation.');
            continue;
        }
        const declaration = parseDeclaration(content.trim());
        if (!declaration) {
            reportIssue(lineNumber, 'Expected a block or property: name: value');
            continue;
        }
        const { keyword, name, value, templateName, repeatCount } = declaration;
        const isVariable = parent.node.type === 'variables';
        if (!isVariable && !schema[parent.node.type].includes(keyword)) {
            reportIssue(lineNumber, 'Unknown property "' + keyword + '" in ' + parent.node.type + '.');
            continue;
        }
        const isBlock = !isVariable && Object.hasOwn(schema, keyword);
        const allowsName = keyword === 'city' || keyword === 'type' || spatialTypes.includes(keyword);
        if (name && !allowsName || isBlock && value || !isBlock && !value || isVariable && (name || templateName || repeatCount)) {
            reportIssue(lineNumber, 'Invalid declaration for "' + keyword + '".');
            continue;
        }
        const isRepeatedDeclaration = parent.node.type === 'city' && [...spatialTypes, 'type', 'repeat'].includes(keyword);
        if (!isRepeatedDeclaration && (Object.hasOwn(parent.node.properties, keyword) || parent.node.children.some(child => child.type === keyword))) {
            reportIssue(lineNumber, 'Duplicate "' + keyword + '".');
            continue;
        }
        const node = { type: keyword, name, line: lineNumber, value, templateName, repeatCount, properties: Object.create(null), children: [] };
        if (isBlock) {
            parent.node.children.push(node);
            blockStack.push({ indentation, node });
        } else {
            parent.node.properties[keyword] = node;
        }
    }
    return root;
}

function childBlock(node, type) {
    return node?.children.find(child => child.type === type);
}

function readValue(node, key, kind, fallback, minimum, maximum, reportIssue) {
    if (!node) return fallback;
    const property = node.properties[key];
    if (!property) {
        if (fallback === undefined) reportIssue(node.line, 'Missing required "' + key + '".');
        return fallback;
    }
    const rawValue = property.value;
    if (kind === 'use' || kind === 'material') {
        const validValues = kind === 'use' ? buildingUses : materials;
        if (validValues.includes(rawValue)) return rawValue;
        reportIssue(property.line, 'Choose one of: ' + validValues.join(', ') + '.');
        return fallback;
    }
    const numberWithUnit = rawValue.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(ft|m|sqft|sqm|%)?$/);
    let convertedValue;
    if (numberWithUnit) {
        const numericValue = Number(numberWithUnit[1]);
        const unit = numberWithUnit[2] || '';
        if (kind === 'length' && ['ft', 'm'].includes(unit)) convertedValue = numericValue * (unit === 'm' ? feetPerMeter : 1);
        if (kind === 'area' && ['sqft', 'sqm'].includes(unit)) convertedValue = numericValue * (unit === 'sqm' ? feetPerMeter ** 2 : 1);
        if (kind === 'ratio' && unit === '%') convertedValue = numericValue / 100;
        if (kind === 'number' && !unit) convertedValue = numericValue;
        if (kind === 'integer' && !unit && Number.isInteger(numericValue)) convertedValue = numericValue;
    }
    if (!Number.isFinite(convertedValue) || convertedValue < minimum || convertedValue > maximum) {
        reportIssue(property.line, 'Invalid ' + key + ': expected ' + kind + ' in range ' + minimum + ' to ' + maximum + '.');
        return fallback;
    }
    return convertedValue;
}

function createBuilding(node, width, depth, read, reportIssue) {
    const floors = [];
    const segments = [];
    let elevation = 0;
    let cumulativeSetback = read(node, 'setback', 'length', 0, 0);
    const facadeMaterial = read(childBlock(node, 'facade'), 'material', 'material', 'glass');
    const residential = childBlock(node, 'residential');
    const efficiency = read(residential, 'efficiency', 'ratio', 0.8, 0, 1);
    const unitArea = read(residential, 'unit_area', 'area', 800, 1);
    for (const segmentType of ['podium', 'tower']) {
        const segmentBlock = childBlock(node, segmentType);
        if (!segmentBlock) continue;
        const floorCount = read(segmentBlock, 'floors', 'integer', undefined, 1, 200);
        const floorHeight = read(segmentBlock, 'floor_height', 'length', undefined, 1, 300);
        const use = read(segmentBlock, 'use', 'use', segmentType === 'podium' ? 'commercial' : 'residential');
        const material = read(segmentBlock, 'material', 'material', segmentType === 'podium' ? 'limestone' : facadeMaterial);
        cumulativeSetback += read(segmentBlock, 'setback', 'length', 0, 0);
        const floorWidth = width - 2 * cumulativeSetback;
        const floorDepth = depth - 2 * cumulativeSetback;
        if (!(floorWidth > 0 && floorDepth > 0)) {
            reportIssue(segmentBlock.line, segmentType + ' setbacks leave no buildable footprint.');
            continue;
        }
        if (!floorCount || !floorHeight) continue;
        segments.push({ type: segmentType, count: floorCount, height: floorHeight, width: floorWidth, depth: floorDepth, use, material, z: elevation });
        for (let floorIndex = 0; floorIndex < floorCount; floorIndex++) {
            floors.push({ number: floors.length + 1, z: elevation, height: floorHeight, width: floorWidth, depth: floorDepth, area: floorWidth * floorDepth, use, material, type: segmentType });
            elevation += floorHeight;
        }
    }
    if (!segments.length) reportIssue(node.line, 'A building requires a valid podium or tower.');
    if (floors.length > 200) reportIssue(node.line, 'Maximum total floors per building is 200.');
    const area = floors.reduce((total, floor) => total + floor.area, 0);
    const residentialArea = floors.filter(floor => floor.use === 'residential').reduce((total, floor) => total + floor.area, 0);
    return { floors, segments, height: elevation, area, residentialArea, efficiency, unitArea, units: Math.floor(residentialArea * efficiency / unitArea + 1e-9) };
}

function resolvePlacements(objects, reportIssue) {
    const objectByName = new Map(objects.map(object => [object.name, object]));
    const visiting = new Set();
    const resolved = new Set();
    function resolve(object) {
        if (resolved.has(object.name)) return true;
        if (visiting.has(object.name)) {
            reportIssue(object.line, 'Circular spatial relationship involving "' + object.name + '".');
            return false;
        }
        visiting.add(object.name);
        const placement = object.placement;
        let success = true;
        if (placement.direction === 'center') {
            object.x = 0;
            object.y = 0;
        } else if (placement.direction === 'offset') {
            object.x = placement.east;
            object.y = -placement.north;
        } else {
            const reference = objectByName.get(placement.reference);
            if (!reference) {
                reportIssue(placement.line, 'Unknown spatial reference "' + placement.reference + '".');
                success = false;
            } else if (!resolve(reference)) {
                success = false;
            } else {
                if (placement.direction === 'crosses') {
                    if (reference.type !== 'street') {
                        reportIssue(placement.line, 'Crosses must reference another street.');
                        success = false;
                    } else if (Math.abs(placement.distance) > reference.depth / 2 + 1e-8) {
                        reportIssue(placement.line, 'Crossing offset is outside the referenced street length.');
                        success = false;
                    } else {
                        if (object.angle === null) object.angle = (reference.angle + 90) % 360;
                        const angleDifference = (object.angle - reference.angle) * Math.PI / 180;
                        if (Math.abs(Math.sin(angleDifference)) < 1e-8) {
                            reportIssue(placement.line, 'Crossing streets cannot be parallel.');
                            success = false;
                        }
                        const { forward } = streetAxes(reference.angle);
                        object.x = reference.x + forward[0] * placement.distance;
                        object.y = reference.y + forward[1] * placement.distance;
                    }
                } else {
                    const objectExtents = halfExtents(object);
                    const referenceExtents = halfExtents(reference);
                    const eastWestDistance = objectExtents.east + referenceExtents.east + placement.distance;
                    const northSouthDistance = objectExtents.south + referenceExtents.south + placement.distance;
                    object.x = reference.x;
                    object.y = reference.y;
                    if (placement.direction === 'east_of') object.x += eastWestDistance;
                    if (placement.direction === 'west_of') object.x -= eastWestDistance;
                    if (placement.direction === 'north_of') object.y -= northSouthDistance;
                    if (placement.direction === 'south_of') object.y += northSouthDistance;
                }
            }
        }
        visiting.delete(object.name);
        if (success) resolved.add(object.name);
        return success;
    }
    for (const object of objects) resolve(object);
}

export function compile(source) {
    const diagnostics = [];
    const reportIssue = (line, message, severity = 'error') => diagnostics.push({ line, message, severity });
    const hasErrors = () => diagnostics.some(diagnostic => diagnostic.severity === 'error');
    const ast = parseSource(source, reportIssue);
    const read = (node, key, kind, fallback, minimum = 0, maximum = Infinity) => readValue(node, key, kind, fallback, minimum, maximum, reportIssue);
    const city = childBlock(ast, 'city');
    if (city && ast.children.length !== 1) reportIssue(city.line, 'Place all declarations inside the city block.');
    // Desugar named types and spatial loops before the geometry pass.
    const project = expandProject(city || ast, reportIssue);
    const siteBlock = childBlock(project, 'site');
    if (!siteBlock) reportIssue(project.line, 'A site block is required.');
    const autoWidth = siteBlock?.properties.width?.value === 'auto';
    const autoDepth = siteBlock?.properties.depth?.value === 'auto';
    const automaticSite = autoWidth || autoDepth;
    if (automaticSite && !city) reportIssue(siteBlock.line, 'Automatic site dimensions require a city block.');
    if (siteBlock?.properties.padding && !automaticSite) {
        reportIssue(siteBlock.properties.padding.line, 'Site padding requires width: auto or depth: auto.');
    }
    const padding = automaticSite ? read(siteBlock, 'padding', 'length', 5 * feetPerMeter, 0, 50000) : 0;
    let width = autoWidth ? undefined : read(siteBlock, 'width', 'length', undefined, 1, 100000);
    let depth = autoDepth ? undefined : read(siteBlock, 'depth', 'length', undefined, 1, 100000);
    const latitude = read(siteBlock, 'latitude', 'number', null, -85, 85);
    const longitude = read(siteBlock, 'longitude', 'number', null, -180, 180);
    if ((latitude === null) !== (longitude === null)) reportIssue(siteBlock.line, 'Provide both latitude and longitude, or neither.');
    const zoning = childBlock(project, 'zoning');
    const heightLimit = read(zoning, 'max_height', 'length', null, 0);
    const farLimit = read(zoning, 'max_far', 'number', null, 0);
    const spatialBlocks = project.children.filter(block => spatialTypes.includes(block.type));
    if (!spatialBlocks.length) reportIssue(project.line, 'Declare at least one spatial object.');
    if (spatialBlocks.length > 100) reportIssue(project.line, 'Maximum 100 spatial objects per project.');
    if (hasErrors()) return { diagnostics, model: null, ast };
    const objects = [];
    const names = new Set();
    for (const block of spatialBlocks) {
        const name = block.name || (!city ? 'Untitled building' : '');
        if (!name || names.has(name)) {
            reportIssue(block.line, 'Each spatial object needs a unique name.');
            continue;
        }
        names.add(name);
        const objectWidth = read(block, 'width', 'length', city ? undefined : width, 1, 100000);
        if (block.type === 'street' && block.properties.length && block.properties.depth) {
            reportIssue(block.line, 'Use either street length or depth, not both.');
        }
        const objectDepth = read(block, block.type === 'street' && block.properties.length ? 'length' : 'depth', 'length', city ? undefined : depth, 1, 100000);
        let angle = 0;
        if (block.type === 'street' && block.properties.angle) {
            const angleMatch = block.properties.angle.value.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*deg$/);
            if (!angleMatch || !Number.isFinite(Number(angleMatch[1]))) {
                reportIssue(block.properties.angle.line, 'Street angle must be a finite bearing in degrees, e.g. 45 deg.');
            } else {
                angle = ((Number(angleMatch[1]) % 360) + 360) % 360;
            }
        }
        const placementProperties = ['at', 'crosses', ...directions].filter(direction => Object.hasOwn(block.properties, direction));
        let placement = { direction: 'center', line: block.line };
        if (placementProperties.length > 1 || city && placementProperties.length === 0) {
            reportIssue(block.line, 'Specify exactly one placement: at: center, a directional relationship, or street crosses.');
        } else if (placementProperties.length === 1) {
            const direction = placementProperties[0];
            const property = block.properties[direction];
            if (direction === 'at') {
                if (property.value !== 'center') {
                    // Geographic input uses explicit east/north offsets from the site anchor.
                    // This syntax is experimental and intentionally absent from the main branch.
                    const offset = property.value.match(/^([+-]?\d+(?:\.\d+)?)\s*(ft|m)\s+east,\s*([+-]?\d+(?:\.\d+)?)\s*(ft|m)\s+north$/);
                    if (!offset) {
                        reportIssue(property.line, 'Use at: center or at: 100 ft east, -50 ft north.');
                    } else {
                        const east = Number(offset[1]) * (offset[2] === 'm' ? feetPerMeter : 1);
                        const north = Number(offset[3]) * (offset[4] === 'm' ? feetPerMeter : 1);
                        if (!Number.isFinite(east) || !Number.isFinite(north) || Math.abs(east) > 100000 || Math.abs(north) > 100000) {
                            reportIssue(property.line, 'Geographic offsets must be finite and within 100,000 ft.');
                        } else {
                            placement = { direction: 'offset', east, north, line: property.line };
                        }
                    }
                }
            } else if (direction === 'crosses') {
                const crossing = property.value.match(/^["']([^"']+)["'](?:\s+at\s+([+-]?\d+(?:\.\d+)?)\s*(ft|m))?$/);
                if (!crossing) {
                    reportIssue(property.line, 'Expected crosses: "Main Street" or crosses: "Main Street" at 150 ft.');
                } else {
                    const distance = Number(crossing[2] || 0) * (crossing[3] === 'm' ? feetPerMeter : 1);
                    if (!Number.isFinite(distance) || Math.abs(distance) > 100000) {
                        reportIssue(property.line, 'Crossing offset must be finite and at most 100,000 ft.');
                    } else {
                        placement = { direction, reference: crossing[1], distance, line: property.line };
                        if (!block.properties.angle) angle = null;
                    }
                }
            } else {
                const relationship = property.value.match(/^["']([^"']+)["']\s+by\s+(\d+(?:\.\d+)?)\s*(ft|m)$/);
                if (!relationship) reportIssue(property.line, 'Expected a named reference and edge gap, e.g. "Main Street" by 5 m.');
                else {
                    const distance = Number(relationship[2]) * (relationship[3] === 'm' ? feetPerMeter : 1);
                    if (!Number.isFinite(distance) || distance > 100000) reportIssue(property.line, 'Relationship distance must be finite and at most 100,000 ft.');
                    else placement = { direction, reference: relationship[1], distance, line: property.line };
                }
            }
        }
        const object = { name, type: block.type, line: block.line, width: objectWidth, depth: objectDepth, angle, placement, x: 0, y: 0, height: 0, floors: [], segments: [] };
        if (block.type === 'building') Object.assign(object, createBuilding(block, objectWidth, objectDepth, read, reportIssue));
        objects.push(object);
    }
    if (hasErrors()) return { diagnostics, model: null, ast };
    resolvePlacements(objects, reportIssue);
    if (hasErrors()) return { diagnostics, model: null, ast };

    // Fit automatic axes to the resolved object envelopes, keeping the site origin
    // and geographic anchor unchanged. Padding is measured from the outermost edge.
    if (autoWidth) width = 2 * (Math.max(...objects.map(object => Math.abs(object.x) + halfExtents(object).east)) + padding);
    if (autoDepth) depth = 2 * (Math.max(...objects.map(object => Math.abs(object.y) + halfExtents(object).south)) + padding);
    if (autoWidth && (!Number.isFinite(width) || width > 100000)) {
        reportIssue(siteBlock.properties.width.line, 'Automatic site width exceeds 100,000 ft.');
    }
    if (autoDepth && (!Number.isFinite(depth) || depth > 100000)) {
        reportIssue(siteBlock.properties.depth.line, 'Automatic site depth exceeds 100,000 ft.');
    }
    if (hasErrors()) return { diagnostics, model: null, ast };
    for (const object of objects) {
        if (Math.abs(object.x) + halfExtents(object).east > width / 2 + 1e-8 || Math.abs(object.y) + halfExtents(object).south > depth / 2 + 1e-8) {
            reportIssue(object.line, '"' + object.name + '" extends outside the site.', 'warning');
        }
    }
    for (const [index, first] of objects.entries()) {
        for (const second of objects.slice(index + 1)) {
            const overlaps = footprintsOverlap(first, second) && !(first.type === 'street' && second.type === 'street' && streetsIntersect(first, second));
            if (overlaps) reportIssue(second.line, '"' + second.name + '" overlaps "' + first.name + '".', 'warning');
        }
    }
    const buildings = objects.filter(object => object.type === 'building');
    const floors = buildings.flatMap(building => building.floors.map(floor => ({ ...floor, x: building.x, y: building.y, buildingName: building.name })));
    const segments = buildings.flatMap(building => building.segments.map(segment => ({ ...segment, buildingName: building.name })));
    const area = buildings.reduce((total, building) => total + building.area, 0);
    const height = Math.max(0, ...buildings.map(building => building.height));
    const siteArea = width * depth;
    const far = area / siteArea;
    const checks = [];
    for (const [label, actual, limit, property] of [['FAR', far, farLimit, 'max_far'], ['Height', height, heightLimit, 'max_height']]) {
        if (limit === null) continue;
        const pass = actual <= limit + 1e-8;
        checks.push({ label, actual, limit, pass });
        if (!pass) reportIssue(zoning.properties[property].line, label + ' exceeds the specified maximum.', 'warning');
    }
    return { diagnostics, ast, model: {
        name: city?.name || objects[0].name,
        ...(source.includes('# Data source: OpenStreetMap') ? { attribution: '© OpenStreetMap contributors (ODbL): https://www.openstreetmap.org/copyright' } : {}),
        site: { width, depth, area: siteArea, latitude, longitude, autoWidth, autoDepth, padding },
        objects, buildings, floors, segments, height, area, far, checks,
        units: buildings.reduce((total, building) => total + building.units, 0)
    } };
}

// Export approximate WGS84 footprint polygons centered on the supplied geographic anchor.
// This small-area equirectangular approximation is not a survey-grade projection.
export function toGeoJSON(model) {
    const { latitude, longitude } = model.site;
    if (latitude === null || longitude === null) throw new Error('Add site latitude and longitude before exporting georeferenced GeoJSON.');
    const earthRadiusMeters = 6378137;
    const radiansToDegrees = 180 / Math.PI;
    function geographicCoordinate(eastFeet, southFeet) {
        const eastMeters = eastFeet / feetPerMeter;
        const northMeters = -southFeet / feetPerMeter;
        const rawLongitude = longitude + eastMeters / (earthRadiusMeters * Math.cos(latitude / radiansToDegrees)) * radiansToDegrees;
        const normalizedLongitude = ((rawLongitude + 180) % 360 + 360) % 360 - 180;
        return [normalizedLongitude, latitude + northMeters / earthRadiusMeters * radiansToDegrees];
    }
    return { type: 'FeatureCollection', ...(model.attribution ? { attribution: model.attribution, license: 'https://opendatacommons.org/licenses/odbl/1-0/' } : {}), features: model.objects.map(object => {
        const footprint = object.floors[0] || object;
        const corners = footprintCorners({ ...object, width: footprint.width, depth: footprint.depth });
        const ring = [corners[3], corners[2], corners[1], corners[0], corners[3]];
        const coordinates = ring.map(([eastFeet, southFeet]) => geographicCoordinate(eastFeet, southFeet));
        return { type: 'Feature', properties: { name: object.name, kind: object.type, height_m: object.height / feetPerMeter, floors: object.floors.length, use: object.segments.map(segment => segment.use).join(', '), relation: object.placement.direction, reference: object.placement.reference || null, ...(object.type === 'street' ? { angle_deg: object.angle } : {}) }, geometry: { type: 'Polygon', coordinates: [coordinates] } };
    }) };
}
