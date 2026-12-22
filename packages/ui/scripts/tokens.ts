import { writeFileSync } from 'node:fs';
import { tokensCss } from '../src/tokens.js';

const out = new URL('../src/styles/tokens.css', import.meta.url);
writeFileSync(out, tokensCss());
console.log(`wrote ${out.pathname}`);
