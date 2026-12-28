import { readdir, readFile, access } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const required = ['index.html','login.html','admin.html','casino.html','app.js','admin.js','casino.js','styles.css','supabase/functions/virtual-game-play/index.ts','supabase/migrations/20261228200000_atomic_virtual_game_settlement.sql','supabase/tests/atomic_virtual_game_settlement.sql','supabase/tests/atomic_virtual_game_settlement.integration.sql','supabase/tests/fixtures/atomic_settlement_schema.sql','scripts/test-atomic-settlement.sh'];
const errors = [];
for (const file of required) {
  try { await access(join(root,file)); } catch { errors.push(`Missing required file: ${file}`); }
}
async function walk(dir) {
  const entries = await readdir(dir,{withFileTypes:true});
  const files=[];
  for (const e of entries) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p=join(dir,e.name);
    if(e.isDirectory()) files.push(...await walk(p));
    else files.push(p);
  }
  return files;
}
const files=await walk(root);
for (const file of files) {
  const rel=file.slice(root.length+1);
  if (['.js','.mjs'].includes(extname(file))) {
    const check=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
    if(check.status!==0) errors.push(`JavaScript syntax error in ${rel}: ${check.stderr||check.stdout}`);
  }
  if (['.js','.mjs','.ts','.html','.yml','.yaml','.json','.sql'].includes(extname(file))) {
    const source=await readFile(file,'utf8');
    if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(source)) errors.push(`Possible private key committed in ${rel}`);
    if (/service_role\s*[:=]\s*['"][^'"]{12,}/i.test(source)) errors.push(`Possible Supabase service-role key committed in ${rel}`);
  }
}
for (const file of files.filter(f=>f.endsWith('.html'))) {
  const html=await readFile(file,'utf8');
  const refs=[...html.matchAll(/(?:src|href)=["']([^"'#]+)["']/g)].map(m=>m[1]);
  for(const raw of refs) {
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(raw)) continue;
    const clean=decodeURIComponent(raw.split('?')[0]);
    const target=resolve(join(file,'..'),clean);
    try { await access(target); } catch { errors.push(`Broken local reference in ${file.slice(root.length+1)}: ${raw}`); }
  }
}
if(errors.length){ console.error(errors.join('\n')); process.exit(1); }
console.log(`Quality checks passed for ${files.length} repository files.`);
