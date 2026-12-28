import {existsSync} from 'node:fs';

/**
 * Lite release (docs/lite/README.md): the large model files (HD guns, FORM STUDY rifles, baked map surfaces, the body's PNG maps
 * and its 2048 px level), the map pictures and the fonts are left out of public/, and the game falls back to its built-in
 * models and maps, a plain field and the system font.
 * Tests that read those files skip when they are missing; everything else runs as on production.
 */
export const shipped=(path:string)=>existsSync(path);
