// Adds reviewed Hebrew for changed library rows to src/i18n/he/corrections.ts.
//
//   node tools/rules/hebrew.mjs "<heading>" pairs.json …      pairs.json = [["English", "עברית"], …]
//
// Pairs that are already there are left out. Then run `npm run i18n`.
import fs from 'node:fs';
import { inRoot } from './lib.mjs';

const [heading, ...files] = process.argv.slice(2);
const file = inRoot('src/i18n/he/corrections.ts');
const lit = s => `\`${s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\``;
let text = fs.readFileSync(file, 'utf8');
const lines = [];
for (const f of files)
  for (const [en, he] of JSON.parse(fs.readFileSync(f, 'utf8'))) {
    if (!en || !he) throw new Error(`${f}: an empty side in ${JSON.stringify([en, he])}`);
    const head = `  [${lit(en)},`;
    if (!text.includes(head) && !lines.some(l => l.startsWith(head))) lines.push(`${head}${lit(he)}],`);
  }
if (lines.length) {
  const end = text.lastIndexOf(']);');
  text = `${text.slice(0, end)}  // ---- ${heading} ----\n${lines.join('\n')}\n${text.slice(end)}`;
  fs.writeFileSync(file, text);
}
console.log(`${lines.length} pair(s) added`);
