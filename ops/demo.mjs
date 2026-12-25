// Run from repository root. Only child processes started here can be stopped.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createInterface } from 'node:readline'

const mode = process.argv[2] || 'local'
assert(['local','online','degraded','burst'].includes(mode))
const names = ['web','rainfall','traffic','gis','mcp']
const children = new Map()
const port = Number(mode === 'local' ? 5320 : process.env.SITEWATCH_PORT || 5300)
const url = name => 'http://127.0.0.1:' + (port + names.indexOf(name))
const endpoints = Object.fromEntries(names.slice(1).map(n => [n.toUpperCase()+'_URL',url(n)]))
const trace = 'demo-'+crypto.randomUUID()
const logs = []
async function start(name) {
  const web = name === 'web'
  const child = spawn(process.execPath,[web?'build':'services/'+name+'/server.mjs'],{
    cwd: web ? 'web' : '.', stdio:['ignore','pipe','inherit'],
    env:{...endpoints,HOST:'127.0.0.1',PORT:String(port+names.indexOf(name)),
      DATA_DIR:resolve('M01'),NODE_ENV:'production',SystemRoot:process.env.SystemRoot || ''}
  })
  children.set(name,child)
  createInterface({input:child.stdout}).on('line',line=>{
    if(line.includes(trace)) logs.push(JSON.parse(line))
  })
  for(let i=0;i<80;i++){
    await sleep(100)
    assert.equal(child.exitCode,null,name+' exited')
    if((await fetch(url(name)+'/health',{signal:AbortSignal.timeout(500)}).catch(()=>null))?.ok) return
  }
  throw Error(name+' not ready')
}
async function stop(name){
  const child=children.get(name)
  if(child?.exitCode==null && child && !child.signalCode){
    const done=once(child,'exit')
    child.kill()
    await done
  }
}
const get=(path,id=crypto.randomUUID())=>fetch(url('web')+path,{headers:{'x-request-id':id},signal:AbortSignal.timeout(6000)})
async function direct(id){
  const r=await get('/api?hour=10',id)
  assert.equal(r.status,200)
  if(id) assert.equal(r.headers.get('x-request-id'),id)
  const d=await r.json()
  assert.deepEqual(d.errors,[])
  assert.deepEqual([d.rainfall.rain_mm,d.traffic.entries,d.traffic.exits],[6,6,8])
  assert.equal(Number(d.gis.parcel.features[0].properties.id),5079129)
}
async function smoke(off=false){
  assert.equal((await get('/health')).status,200)
  assert.equal((await get('/')).status,200)
  await direct(off ? undefined : trace+'-read')
  const r=await get('/api?hour=10&ask=wettest',off?trace:undefined)
  assert.equal(r.status,off?503:200)
  if(!off){
    const d=await r.json()
    assert.match(d.answer,/10:00.*6 mm.*6 in and 8 out/)
    assert.match(JSON.stringify(d.sources),/R10/)
  }
  console.log('PASS KP01 10:00 NZDT 6 mm, 6 in, 8 out, parcel 5079129, assistant HTTP',r.status)
}
async function burst(){
  const before=performance.now()
  for(let i=0;i<5;i++) await Promise.all(Array.from({length:8},()=>direct()))
  console.log('PASS 40 reads, concurrency 8, elapsed ms',Math.round(performance.now()-before))
}
if(mode==='local'){
  try{
    for(const n of names.slice(1).concat('web')) await start(n)
    await smoke()
    await burst()
    await stop('mcp')
    await smoke(true)
    await start('mcp')
    await smoke()
    const bad=await fetch(url('traffic')+'/data?site_id=denied',{headers:{'x-request-id':trace}})
    assert.equal(bad.status,403)
    const metrics=await (await fetch(url('traffic')+'/metrics')).text()
    assert.match(metrics,/sitewatch_errors_total [1-9]/)
    await sleep(150)
    for(const n of ['traffic','rainfall','gis']) assert(logs.some(x=>x.service===n && x.request_id===trace+'-read'))
    assert(logs.some(x=>x.status===403 && x.request_id===trace))
    console.log('PASS MCP-only restart, rejected site trace',logs,metrics)
  }finally{await Promise.all([...children.keys()].map(stop))}
}else if(mode==='burst') await burst()
else await smoke(mode==='degraded')
