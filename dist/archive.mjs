// Minimal, dependency-free binary helpers for PNG and uncompressed ZIP archives.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let crc = byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    return crc >>> 0;
});

export function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
}

export function concatBytes(parts) {
    const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

export function zipFiles(files) {
    const localParts = [], centralParts = [];
    let offset = 0;
    for (const [filename, content] of Object.entries(files)) {
        const name = encoder.encode(filename);
        const data = typeof content === 'string' ? encoder.encode(content) : content;
        const checksum = crc32(data);
        const local = new Uint8Array(30);
        const localView = new DataView(local.buffer);
        localView.setUint32(0, 0x04034b50, true);
        localView.setUint16(4, 20, true);
        localView.setUint16(6, 0x0800, true); // UTF-8
        localView.setUint16(12, 0x21, true); // 1980-01-01
        localView.setUint32(14, checksum, true);
        localView.setUint32(18, data.length, true);
        localView.setUint32(22, data.length, true);
        localView.setUint16(26, name.length, true);
        localParts.push(local, name, data);

        const central = new Uint8Array(46);
        const centralView = new DataView(central.buffer);
        centralView.setUint32(0, 0x02014b50, true);
        centralView.setUint16(4, 20, true);
        centralView.setUint16(6, 20, true);
        centralView.setUint16(8, 0x0800, true);
        centralView.setUint16(14, 0x21, true);
        centralView.setUint32(16, checksum, true);
        centralView.setUint32(20, data.length, true);
        centralView.setUint32(24, data.length, true);
        centralView.setUint16(28, name.length, true);
        centralView.setUint32(42, offset, true);
        centralParts.push(central, name);
        offset += local.length + name.length + data.length;
    }
    const centralDirectory = concatBytes(centralParts);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, Object.keys(files).length, true);
    endView.setUint16(10, Object.keys(files).length, true);
    endView.setUint32(12, centralDirectory.length, true);
    endView.setUint32(16, offset, true);
    return concatBytes([...localParts, centralDirectory, end]);
}

function bigEndian32(value) {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value);
    return bytes;
}

function pngChunk(type, data) {
    const payload = concatBytes([encoder.encode(type), data]);
    return concatBytes([bigEndian32(data.length), payload, bigEndian32(crc32(payload))]);
}

// A zlib stream containing uncompressed DEFLATE blocks. PNG decoders accept it.
function zlibStore(bytes) {
    const parts = [Uint8Array.of(0x78, 0x01)];
    let adlerA = 1, adlerB = 0;
    for (let offset = 0; offset < bytes.length; offset += 65535) {
        const block = bytes.subarray(offset, offset + 65535);
        const header = new Uint8Array(5);
        const view = new DataView(header.buffer);
        header[0] = offset + block.length === bytes.length ? 1 : 0;
        view.setUint16(1, block.length, true);
        view.setUint16(3, (~block.length) & 65535, true);
        parts.push(header, block);
        for (const byte of block) {
            adlerA = (adlerA + byte) % 65521;
            adlerB = (adlerB + adlerA) % 65521;
        }
    }
    parts.push(bigEndian32(((adlerB << 16) | adlerA) >>> 0));
    return concatBytes(parts);
}

export function rgbPNG(width, height, pixelAt) {
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    header[8] = 8; // 8-bit RGB
    header[9] = 2;
    const scanlines = new Uint8Array(height * (width * 3 + 1));
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            scanlines.set(pixelAt(x, y), y * (width * 3 + 1) + 1 + x * 3);
        }
    }
    return concatBytes([
        Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlibStore(scanlines)),
        pngChunk('IEND', new Uint8Array())
    ]);
}
