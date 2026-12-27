// Generate deterministic architectural façade panels in feet, independent of export units.
// Panels sit just outside the massing shell. These are not structural openings.
const feetPerMeter = 3.280839895;
const maximumWindows = 20000;

export function addFacadePanels(model, beginObject, addPanel) {
    let windowCount = 0;
    for (const [objectIndex, object] of model.objects.entries()) {
        if (object.type !== 'building') continue;
        beginObject(object, objectIndex);
        for (const segment of object.segments) {
            if (segment.use === 'parking') continue;
            const west = object.x - segment.width / 2;
            const east = object.x + segment.width / 2;
            const south = -object.y - segment.depth / 2;
            const north = -object.y + segment.depth / 2;
            const corners = [[west, south], [east, south], [east, north], [west, north]];
            const curtainWall = segment.material === 'glass';
            const commercial = ['commercial', 'office', 'community'].includes(segment.use);
            const targetBay = (curtainWall ? 1.6 : commercial ? 3 : 2.7) * feetPerMeter;
            for (let sideIndex = 0; sideIndex < 4; sideIndex++) {
                const start = corners[sideIndex];
                const end = corners[(sideIndex + 1) % 4];
                const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
                if (length < 2 || segment.height < 2) continue;
                const along = [(end[0] - start[0]) / length, (end[1] - start[1]) / length];
                const outward = [along[1], -along[0]];
                const bayCount = Math.max(1, Math.min(64, Math.floor(length / targetBay)));
                const bayWidth = length / bayCount;
                const windowWidth = bayWidth * (curtainWall ? 0.92 : commercial ? 0.77 : 0.64);
                const windowHeight = segment.height * (curtainWall ? 0.88 : commercial ? 0.73 : 0.60);
                const frameWidth = Math.min(0.16, windowWidth * 0.09, windowHeight * 0.09);
                const frameOffset = 0.05;
                const glazingOffset = 0.025;
                function panel(left, right, bottom, top, offset, material) {
                    function point(distance, elevation) {
                        return [start[0] + along[0] * distance + outward[0] * offset,
                            start[1] + along[1] * distance + outward[1] * offset, elevation];
                    }
                    addPanel([point(left, bottom), point(right, bottom), point(right, top), point(left, top)], material);
                }
                for (let floorIndex = 0; floorIndex < segment.count; floorIndex++) {
                    const floorBase = segment.z + floorIndex * segment.height;
                    const bottom = floorBase + (segment.height - windowHeight) / 2;
                    const top = bottom + windowHeight;
                    for (let bayIndex = 0; bayIndex < bayCount; bayIndex++) {
                        if (++windowCount > maximumWindows) throw new Error('Detailed OBJ exceeds 20,000 windows. Export massing OBJ for large models.');
                        const left = (bayIndex + 0.5) * bayWidth - windowWidth / 2;
                        const right = left + windowWidth;
                        panel(left + frameWidth, right - frameWidth, bottom + frameWidth, top - frameWidth, glazingOffset, 'window_glass');
                        panel(left, right, bottom, bottom + frameWidth, frameOffset, 'window_frame');
                        panel(left, right, top - frameWidth, top, frameOffset, 'window_frame');
                        panel(left, left + frameWidth, bottom + frameWidth, top - frameWidth, frameOffset, 'window_frame');
                        panel(right - frameWidth, right, bottom + frameWidth, top - frameWidth, frameOffset, 'window_frame');
                        if (commercial && !curtainWall && windowWidth > 5) {
                            const middle = (left + right) / 2;
                            panel(middle - frameWidth / 2, middle + frameWidth / 2, bottom + frameWidth, top - frameWidth, frameOffset, 'window_frame');
                        }
                    }
                }
            }
        }
    }
    return windowCount;
}
