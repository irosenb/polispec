import { toOBJ } from './obj.mjs';
import { createMaterialFiles } from './materials.mjs';
import { zipFiles } from './archive.mjs';

export function createOBJPackage(model, { unit = 'm', filename = 'model' } = {}) {
    if (!/^[a-zA-Z0-9_-]+$/.test(filename)) throw new Error('Use a simple OBJ filename.');
    const geometry = toOBJ(model, { unit, detailed: true, materialLibrary: 'materials.mtl' });
    const materialNames = [...geometry.matchAll(/^usemtl (.+)$/gm)].map(match => match[1]);
    const files = {
        [filename + '.obj']: geometry,
        ...createMaterialFiles(materialNames),
        'IMPORT.txt': 'Extract every file together. Import the OBJ with materials enabled and set the model units to ' + (unit === 'm' ? 'meters' : 'feet') + '. Z is up. Use a rendered/textured display mode. The windows are conceptual exterior panels, not wall openings. Keep the MTL and textures folder next to the OBJ.\n' + (model.attribution ? model.attribution + '\n' : '')
    };
    return zipFiles(files);
}
