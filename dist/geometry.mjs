// Local coordinates are east-positive, south-positive. Street bearings are
// clockwise from north; a street's width is transverse and its depth is longitudinal.
const tolerance = 1e-8;
// Imported geographic coordinates are rounded in the source; allow a small junction tolerance.
const junctionToleranceFeet = 0.02;

export function streetAxes(angle = 0) {
    const radians = angle * Math.PI / 180;
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);
    return { across: [cosine, sine], forward: [sine, -cosine] };
}

export function halfExtents(object) {
    const { across, forward } = streetAxes(object.angle);
    return {
        east: Math.abs(across[0]) * object.width / 2 + Math.abs(forward[0]) * object.depth / 2,
        south: Math.abs(across[1]) * object.width / 2 + Math.abs(forward[1]) * object.depth / 2
    };
}

export function footprintCorners(object, elevation = 0) {
    const { across, forward } = streetAxes(object.angle);
    return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([side, end]) => [
        object.x + side * across[0] * object.width / 2 + end * forward[0] * object.depth / 2,
        object.y + side * across[1] * object.width / 2 + end * forward[1] * object.depth / 2,
        elevation
    ]);
}

export function streetCenterline(object, elevation = 0) {
    const { forward } = streetAxes(object.angle);
    return [-1, 1].map(end => [
        object.x + end * forward[0] * object.depth / 2,
        object.y + end * forward[1] * object.depth / 2,
        elevation
    ]);
}

function dot(first, second) {
    return first[0] * second[0] + first[1] * second[1];
}

function projectedRadius(object, axis) {
    const { across, forward } = streetAxes(object.angle);
    return Math.abs(dot(across, axis)) * object.width / 2 +
        Math.abs(dot(forward, axis)) * object.depth / 2;
}

// Separating-axis test for oriented rectangles. Touching is not overlap.
export function footprintsOverlap(first, second) {
    const firstAxes = streetAxes(first.angle);
    const secondAxes = streetAxes(second.angle);
    const displacement = [second.x - first.x, second.y - first.y];
    return [firstAxes.across, firstAxes.forward, secondAxes.across, secondAxes.forward].every(axis =>
        Math.abs(dot(displacement, axis)) <
        projectedRadius(first, axis) + projectedRadius(second, axis) - tolerance
    );
}

function cross(first, second) {
    return first[0] * second[1] - first[1] * second[0];
}

// A genuine at-grade junction is a permitted street overlap. Parallel or
// offset overlapping road strips still deserve an overlap warning.
export function streetsIntersect(first, second) {
    const firstForward = streetAxes(first.angle).forward;
    const secondForward = streetAxes(second.angle).forward;
    const denominator = cross(firstForward, secondForward);
    if (Math.abs(denominator) < tolerance) return false;
    const displacement = [second.x - first.x, second.y - first.y];
    const firstOffset = cross(displacement, secondForward) / denominator;
    const secondOffset = cross(displacement, firstForward) / denominator;
    return Math.abs(firstOffset) <= first.depth / 2 + junctionToleranceFeet &&
        Math.abs(secondOffset) <= second.depth / 2 + junctionToleranceFeet;
}
