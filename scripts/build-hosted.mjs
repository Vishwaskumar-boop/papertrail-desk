import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'

execFileSync('npm',['run','build'],{stdio:'inherit'})
const files = {'/index.html':{type:'text/html; charset=utf-8',content:readFileSync('dist/index.html','utf8')}}
for(const name of readdirSync('dist/assets')){
 const type=name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'
 files['/assets/'+name]={type,content:readFileSync(resolve('dist/assets',name),'utf8')}
}
writeFileSync('worker/generated-assets.ts','export const assets: Record<string,{type:string,content:string}> = '+JSON.stringify(files)+'\n')
try {
 mkdirSync('dist/server',{recursive:true})
 await build({ entryPoints:['worker/index.ts'], outfile:'dist/server/index.js', bundle:true, format:'esm', platform:'browser',target:'es2022', minify:true })
 if (existsSync('.openai/hosting.json')) {
   mkdirSync('dist/.openai',{recursive:true});cpSync('.openai/hosting.json','dist/.openai/hosting.json')
 }
 // The Sites packager also copies the versioned migrations.
} finally {rmSync('worker/generated-assets.ts',{force:true})}
