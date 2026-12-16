import { readFile, writeFile } from 'node:fs/promises';
const packages=['react','react-dom','scheduler','three','@supabase/supabase-js','@supabase/auth-js','@supabase/functions-js','@supabase/postgrest-js','@supabase/realtime-js','@supabase/storage-js','@supabase/phoenix','iceberg-js'];
const notices=['Sare Bhare — third-party browser software notices\n\nThe proprietary project license does not restrict rights granted by these licenses.\nRuntime Node dependencies also retain the licenses distributed in node_modules.'];
for(const name of packages){const root=new URL(`../node_modules/${name}/`,import.meta.url),pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8')),license=await readFile(new URL(name==='@supabase/phoenix'?'LICENSE.md':'LICENSE',root),'utf8');notices.push(`${name} ${pkg.version}\n${license.trim()}`)}
await writeFile(new URL('../public/third-party-notices.txt',import.meta.url),notices.join('\n\n------------------------------\n\n')+'\n');
