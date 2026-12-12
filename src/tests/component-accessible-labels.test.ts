import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {describe,expect,it} from 'vitest';

// The localized JSX runtime translates accessible text on DOM elements only;
// arguments to components (icons from lucide-react, our own components) pass
// through untouched. A Korean accessible label on a component therefore stays
// Korean in the English interface.
const files=(dir:string):string[]=>readdirSync(dir).flatMap(name=>{const path=join(dir,name);
 return statSync(path).isDirectory()?(name==='tests'?[]:files(path)):path.endsWith('.tsx')?[path]:[];});
const COMPONENT_LABEL=/<([A-Z][A-Za-z.]*)\b[^<>]*?\b(aria-label|aria-description|aria-valuetext|alt|placeholder)="([^"]*[가-힣][^"]*)"/g;

describe('accessible labels in the English interface',()=>{
 it('keeps Korean accessible labels on DOM elements, where they are translated',()=>{
  const found=files('src').flatMap(file=>[...readFileSync(file,'utf8').matchAll(COMPONENT_LABEL)].map(m=>`${file}: <${m[1]} ${m[2]}="${m[3]}">`));
  expect(found).toEqual([]);
 });
});
