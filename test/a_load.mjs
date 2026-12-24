// CITY=<file.bin> lets the validators read a baked city instead of generating it (much faster on the big maps)
import { generateCity } from '../src/city/gen.js'; import { unpack } from '../src/shared/pack.js'; import zlib from 'zlib'; import fs from 'fs';
export const cityOf = seed => process.env.CITY ? unpack(new Uint8Array(zlib.gunzipSync(fs.readFileSync(process.env.CITY)))) : generateCity(seed);
