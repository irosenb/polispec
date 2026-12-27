// Polispec language expansion: variables, reusable building types and repeat rows.
// The geometry compiler receives only ordinary, named spatial declarations.
// Source lines remain attached to each generated property for useful diagnostics.

const directionNames = ['north', 'south', 'east', 'west'];
const placementKeys = ['north_of', 'south_of', 'east_of', 'west_of'];
const repeatKeys = ['name', 'start_at', 'direction', 'spacing', ...placementKeys];
const maximumSpatialObjects = 100;

function cloneNode(node) {
    return {
        ...node,
        properties: Object.assign(Object.create(null), Object.fromEntries(
            Object.entries(node.properties).map(([key, property]) => [key, { ...property }])
        )),
        children: node.children.map(cloneNode)
    };
}

function quotedValue(rawValue) {
    const match = rawValue?.match(/^["']([^"']+)["']$/);
    return match ? match[1] : null;
}

function readVariables(project, reportIssue) {
    const variableBlock = project.children.find(child => child.type === 'variables');
    const definitions = variableBlock?.properties || {};
    const resolved = new Map();
    const resolving = new Set();

    function lookup(name, line) {
        if (resolved.has(name)) return resolved.get(name);
        if (!Object.hasOwn(definitions, name)) {
            reportIssue(line, 'Unknown variable $' + name + '.');
            return '';
        }
        if (resolving.has(name)) {
            reportIssue(line, 'Circular variable definition involving $' + name + '.');
            return '';
        }
        resolving.add(name);
        const definition = definitions[name];
        const value = substitute(definition.value, definition.line);
        resolving.delete(name);
        resolved.set(name, value);
        return value;
    }

    function substitute(value, line) {
        // Quoted names are literal; replace dollar-prefixed tokens elsewhere.
        return value.replace(/"[^"]*"|'[^']*'|\$([a-z_][a-z_0-9]*)/g, (match, variableName) =>
            variableName ? lookup(variableName, line) : match
        );
    }

    for (const name of Object.keys(definitions)) lookup(name, definitions[name].line);
    return substitute;
}

function substituteNode(node, substitute) {
    const result = cloneNode(node);
    for (const property of Object.values(result.properties)) {
        property.value = substitute(property.value, property.line);
    }
    if (result.repeatCount) result.repeatCount = substitute(result.repeatCount, result.line);
    result.children = result.children.map(child => substituteNode(child, substitute));
    return result;
}

// Merge a template into an instance. Instance properties win, including properties
// within a podium/tower. The original template is never mutated.
function mergeNodes(template, instance) {
    const merged = cloneNode(instance);
    if (!template) return merged;
    merged.properties = Object.assign(Object.create(null), cloneNode(template).properties, merged.properties);
    const childByType = new Map(merged.children.map(child => [child.type, child]));
    merged.children = template.children.map(templateChild =>
        childByType.has(templateChild.type)
            ? mergeNodes(templateChild, childByType.get(templateChild.type))
            : cloneNode(templateChild)
    );
    for (const instanceChild of instance.children) {
        if (!template.children.some(child => child.type === instanceChild.type)) merged.children.push(cloneNode(instanceChild));
    }
    return merged;
}

function expandRepeat(repeat, templates, remainingCapacity, reportIssue) {
    const count = Number(repeat.repeatCount);
    if (!/^\d+$/.test(repeat.repeatCount) || !Number.isSafeInteger(count) || count < 1 || count > maximumSpatialObjects) {
        reportIssue(repeat.line, 'Repeat count must be a whole number from 1 to 100.');
        return [];
    }
    if (count > remainingCapacity) {
        reportIssue(repeat.line, 'Maximum 100 spatial objects per project after expanding repeats.');
        return [];
    }

    const template = repeat.templateName ? templates.get(repeat.templateName) : null;
    if (repeat.templateName && !template) {
        reportIssue(repeat.line, 'Unknown building type "' + repeat.templateName + '".');
        return [];
    }

    const properties = repeat.properties;
    const namePattern = properties.name ? quotedValue(properties.name.value) : (repeat.templateName || 'Building') + ' {index}';
    if (!namePattern || (count > 1 && !namePattern.includes('{index}'))) {
        reportIssue(properties.name?.line || repeat.line, 'Repeat name must be quoted and contain {index} if repeating more than once.');
        return [];
    }
    const startProperty = properties.start_at;
    const startReference = !startProperty || startProperty.value === 'center' ? null : quotedValue(startProperty.value);
    if (startProperty && startProperty.value !== 'center' && !startReference) {
        reportIssue(startProperty.line, 'start_at must be center or a quoted object name.');
        return [];
    }

    const directionalKeys = placementKeys.filter(key => Object.hasOwn(properties, key));
    let direction, spacing, spacingLine;
    if (directionalKeys.length) {
        if (directionalKeys.length !== 1 || properties.direction || properties.spacing) {
            reportIssue(repeat.line, 'Use either direction and spacing, or one previous relationship, not both.');
            return [];
        }
        const key = directionalKeys[0];
        const relationship = properties[key].value.match(/^previous\s+by\s+(.+)$/);
        if (!relationship) {
            reportIssue(properties[key].line, 'A repeat relationship must use previous, e.g. east_of: previous by 6 m.');
            return [];
        }
        direction = key.slice(0, -3);
        spacing = relationship[1];
        spacingLine = properties[key].line;
    } else {
        direction = properties.direction?.value;
        spacing = properties.spacing?.value;
        spacingLine = properties.spacing?.line || repeat.line;
    }
    if (!directionNames.includes(direction)) {
        reportIssue(properties.direction?.line || repeat.line, 'Repeat direction must be north, south, east, or west.');
        return [];
    }
    const lengthMatch = spacing?.match(/^(\d+(?:\.\d+)?)\s*(ft|m)$/);
    if (!lengthMatch || !Number.isFinite(Number(lengthMatch[1])) || Number(lengthMatch[1]) * (lengthMatch[2] === 'm' ? 3.280839895 : 1) > 100000) {
        reportIssue(spacingLine, 'Repeat spacing must be a nonnegative length, e.g. 6 m.');
        return [];
    }

    const instance = cloneNode(repeat);
    instance.type = 'building';
    delete instance.repeatCount;
    delete instance.templateName;
    for (const key of repeatKeys) delete instance.properties[key];
    const prototype = mergeNodes(template, instance);
    const buildings = [];
    let previousName = startReference;
    for (let index = 1; index <= count; index++) {
        const building = cloneNode(prototype);
        building.name = namePattern.replaceAll('{index}', String(index));
        // The first building is centered if no named anchor was supplied.
        // Otherwise every step uses the exact same edge-to-edge relationship.
        if (previousName === null) {
            building.properties.at = { type: 'at', value: 'center', line: startProperty?.line || repeat.line };
        } else {
            const key = direction + '_of';
            building.properties[key] = { type: key, value: '"' + previousName + '" by ' + spacing, line: spacingLine };
        }
        buildings.push(building);
        previousName = building.name;
    }
    return buildings;
}

export function expandProject(project, reportIssue) {
    const substitute = readVariables(project, reportIssue);
    const expandedProject = substituteNode(project, substitute);
    const templates = new Map();

    // Collect all definitions before expanding any references (forward references work).
    for (const declaration of expandedProject.children) {
        if (declaration.type !== 'type') continue;
        if (!declaration.name || templates.has(declaration.name)) {
            reportIssue(declaration.line, 'Each building type needs a unique quoted name.');
            continue;
        }
        templates.set(declaration.name, declaration);
    }

    const declarations = [];
    let spatialCount = expandedProject.children.filter(child =>
        ['building', 'street', 'park', 'station', 'plaza'].includes(child.type)
    ).length;
    for (const declaration of expandedProject.children) {
        if (declaration.type === 'type' || declaration.type === 'variables') continue;
        if (declaration.type === 'repeat') {
            const buildings = expandRepeat(declaration, templates, maximumSpatialObjects - spatialCount, reportIssue);
            declarations.push(...buildings);
            spatialCount += buildings.length;
        } else if (declaration.type === 'building' && declaration.templateName) {
            const template = templates.get(declaration.templateName);
            if (!template) {
                reportIssue(declaration.line, 'Unknown building type "' + declaration.templateName + '".');
            } else {
                declarations.push(mergeNodes(template, declaration));
            }
        } else {
            declarations.push(declaration);
        }
    }
    return { ...expandedProject, children: declarations };
}
