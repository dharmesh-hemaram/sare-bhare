import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const port=process.env.RELEASE_PORT||'3107',url=`http://127.0.0.1:${port}`;
// Refuse to test some other process accidentally if the chosen port is occupied.
try {await fetch(`${url}/api/health`);throw new Error(`Port ${port} is in use; choose RELEASE_PORT`)} catch(e) {if(!e.cause)throw e}
const server=spawn(process.execPath,['--import','tsx','server/index.ts'],{stdio:'inherit',env:{...process.env,NODE_ENV:'production',ALLOW_EPHEMERAL_STORAGE:'true',DATABASE_URL:'',HOST:'127.0.0.1',PORT:port}});
function run(file){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[file],{stdio:'inherit',env:{...process.env,GAME_URL:`${url}/sare-bhare/`}});p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(new Error(`${file} exited ${code}`)))})}
try{
 let ready=false;
 for(let i=0;i<100;i++){if(server.exitCode!==null)throw new Error('Production server stopped before health check');try{const r=await fetch(`${url}/api/health`);if(r.ok){ready=true;break}}catch{/* Starting. */}await delay(100)}
 if(!ready)throw new Error('Production health check timed out');
 for(const file of ['tests/browser/pieces.mjs','tests/browser/themes.mjs','tests/browser/audio.mjs','tests/browser/accounts.mjs','tests/browser/email.mjs','tests/browser/flows.mjs','tests/browser/identity-flow.mjs'])await run(file);
 console.log('PASS production build, health check, gameplay, themes, multiplayer and audio');
}finally{server.kill('SIGTERM');await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once('exit',resolve)})}
