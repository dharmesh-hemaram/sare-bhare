import {resolve} from 'node:path'
import {createGameServer} from '../server/index.ts'

const app=createGameServer({distDir:resolve('dist-ssr/crazygames'),requireIdentity:true})
app.server.listen(5190,'127.0.0.1',()=>console.log('Temporary rooms at http://127.0.0.1:5190/sare-bhare/'))
