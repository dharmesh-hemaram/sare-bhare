import { build } from 'vite'
import { cp,readFile,writeFile,readdir,stat,rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import './third-party-notices.mjs'

const dir='dist-ssr/crazygames'
for(const key of Object.keys(process.env))if(key.startsWith('VITE_'))delete process.env[key]
process.env.VITE_PLATFORM='crazygames-basic'
const api=new URL(process.env.CRAZYGAMES_API_URL || 'https://sare-bhare-api-production.up.railway.app')
if(api.protocol!=='https:' || api.username || api.password || api.pathname!=='/')throw Error('Expected a public HTTPS API origin')
process.env.VITE_API_URL=api.origin
await build({base:'./',envDir:false,publicDir:false,build:{outDir:dir,emptyOutDir:true}})
for(const asset of ['brand/sare-bhare-icon.svg','brand/apple-touch-icon.png','pieces-3d','themes-3d','favicon.svg','third-party-notices.txt']){
  await cp('public/'+asset,dir+'/'+asset,{recursive:true})
}
const html=await readFile(dir+'/index.html','utf8')
await writeFile(dir+'/index.html',html.replace(/.*og:image.*\n/,'').replace('together on one device or in a private online room','against the computer, on one device or in a private online room'))
const files=(await readdir(dir,{recursive:true,withFileTypes:true})).filter(f=>f.isFile())
let bytes=0
for(const f of files)bytes+=(await stat(resolve(f.parentPath,f.name))).size
if(files.length>1500 || bytes>50000000)throw Error('Exceeds Basic Launch budget')
const zip=resolve('dist-ssr/Sare-Bhare-CrazyGames.zip')
await rm(zip,{force:true})
execFileSync('zip',['-Xqr',zip,'.'],{cwd:dir,env:{...process.env,COPYFILE_DISABLE:'1'}})
console.log(zip,files.length,'files',bytes,'bytes')
