// Original, repeatable procedural swatches. No network requests or external assets.
import { rgbPNG } from './archive.mjs';

const surfaceMaterials = {
    brick: { color: [166, 99, 78], pattern: 'brick' },
    concrete: { color: [167, 168, 164], pattern: 'grain' },
    limestone: { color: [205, 193, 169], pattern: 'stone' },
    timber: { color: [160, 119, 80], pattern: 'timber' },
    metal: { color: [148, 157, 166], pattern: 'metal' },
    glass: { color: [94, 137, 157], pattern: 'glass' },
    roof: { color: [126, 130, 131], pattern: 'grain' },
    street: { color: [76, 81, 85], pattern: 'grain' },
    park: { color: [94, 133, 72], pattern: 'grass' },
    plaza: { color: [181, 178, 164], pattern: 'stone' },
    station: { color: [172, 153, 119], pattern: 'stone' },
    window_glass: { color: [64, 110, 139], shiny: true },
    window_frame: { color: [50, 56, 59] }
};

function noise(x, y) {
    let hash = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295;
}
function tint(color, delta) {
    return color.map(channel => Math.max(0, Math.min(255, Math.round(channel + delta))));
}
function texturePixel(material, x, y) {
    const grain = (noise(x, y) - 0.5) * 18;
    const color = material.color;
    switch (material.pattern) {
        case 'brick': {
            const row = Math.floor(y / 8);
            const staggeredX = (x + (row % 2) * 8) % 128;
            if (y % 8 === 0 || staggeredX % 16 === 0) return tint([190, 179, 163], grain);
            return tint(color, grain + (noise(Math.floor(staggeredX / 16), row) - 0.5) * 28);
        }
        case 'stone':
            return x % 32 === 0 || y % 16 === 0 ? tint(color, -27) : tint(color, grain + (noise(Math.floor(x / 32), Math.floor(y / 16)) - 0.5) * 16);
        case 'timber':
            return x % 16 === 0 ? tint(color, -34) : tint(color, grain + Math.sin(x * Math.PI / 4) * 11);
        case 'metal':
            return x % 32 < 2 ? tint(color, -30) : tint(color, grain * 0.35);
        case 'glass':
            return tint(color, Math.sin(y * Math.PI / 64) * 8 + grain * 0.15);
        case 'grass':
            return tint(color, grain * 2.9 + (noise(Math.floor(x / 4), Math.floor(y / 4)) - 0.5) * 18);
        default:
            return tint(color, grain * 1.4);
    }
}

export function createMaterialFiles(materialNames) {
    const files = {};
    const definitions = ['# Polispec materials — conceptual architectural swatches'];
    for (const name of [...new Set(materialNames)].sort()) {
        const material = surfaceMaterials[name];
        if (!material) throw new Error('Unknown OBJ material: ' + name);
        const diffuse = material.color.map(channel => (channel / 255).toFixed(3)).join(' ');
        // Textures contain their own colors. White Kd avoids multiplying the swatch color twice.
        definitions.push('', 'newmtl ' + name, 'Ka 0.2 0.2 0.2', 'Kd ' + (material.pattern ? '1 1 1' : diffuse),
            'Ks ' + (material.shiny ? '0.6 0.6 0.6' : '0.08 0.08 0.08'),
            'Ns ' + (material.shiny ? 100 : 12), 'd 1', 'illum 2');
        if (material.pattern) {
            const path = 'textures/' + name + '.png';
            definitions.push('map_Kd ' + path);
            files[path] = rgbPNG(128, 128, (x, y) => texturePixel(material, x, y));
        }
    }
    files['materials.mtl'] = definitions.join('\n') + '\n';
    return files;
}
