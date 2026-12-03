/** Controlled localhost smoke test: clean users, isolated rooms, no external target. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client,type Room} from '@colyseus/sdk';
import {ABI,type View} from '../src/protocol.js';

const classic=process.env.TEST_MODE==='classic';
const seats=classic?30:8;
const capacity=Number(process.env.TEST_ROOMS||(classic?4:16));
assert(Number.isInteger(capacity)&&capacity>=1&&capacity<=32,'TEST_ROOMS must be 1–32');
const reservation=createServer().listen(0,'127.0.0.1');
await once(reservation,'listening');
const address=reservation.address();
assert(address&&typeof address!=='string');
const {port}=address;
await new Promise<void>((ok,reject)=>reservation.close(err=>err?reject(err):ok()));
const base='http://127.0.0.1:'+port;
const env={...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),MAX_ROOMS:String(capacity),TEST_SPEED:classic?'.4':'.25',PUBLIC_ORIGIN:base};
const server=spawn(process.execPath,['build/server/index.js'],{env});
let logs='';
server.stdout.on('data',b=>{logs=(logs+b).slice(-65536);});
server.stderr.on('data',b=>{logs=(logs+b).slice(-65536);});
type Player={room:Room;view?:View;error?:string};
const all:Player[]=[];
async function wait(label:string,fn:()=>boolean|Promise<boolean>,timeout=12000){
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await fn())return;await sleep(30);}
  throw Error('Timed out: '+label);
}
async function join(route:Promise<Room>){
  const room=await route;
  const player:Player={room};
  all.push(player);room.reconnection.enabled=false;
  room.onMessage('seat',()=>{});room.onMessage('accepted',()=>{});
  room.onMessage('view',(v:View)=>{player.view=v;});
  room.onMessage('rejected',(v:{message:string})=>{player.error=v.message;});
  room.send('sync');
  await wait('initial room state',()=>!!player.view);
  return player;
}
function act(p:Player,kind:string,extra:object={}){
  const {round,match}=p.view!;
  p.room.send('action',{kind,round,match,...extra});
}
try{
  await wait('ready',async()=>{try{return (await fetch(base+'/healthz')).ok;}catch{return false;}});
  const headers=await fetch(base);
  assert.equal(headers.status,200);assert.equal(headers.headers.get('referrer-policy'),'no-referrer');
  const net=new Client(base);
  const entered=Date.now();
  const hosts=await Promise.all(Array.from({length:capacity},(_,i)=>join(net.create(ABI,{name:'Host '+i,mode:classic?'normal':'relay'}))));
  await assert.rejects(net.create(ABI,{name:'Over capacity'}),/at capacity/);
  const groups=await Promise.all(hosts.map(async host=>{
    if(classic){act(host,'settings',{settings:{limit:30,rounds:1,writeSeconds:30}});await wait('30-seat settings',()=>host.view?.settings?.limit===30);}
    const {roomId,invite}=host.view!;
    const rest=await Promise.all(Array.from({length:seats-1},(_,i)=>join(net.joinById(roomId,{name:'Player '+i,invite}))));
    const group=[host,...rest];
    await wait('independent seats',()=>group.every(p=>p.view?.players.length===seats));
    return group;
  }));
  const joinedMs=Date.now()-entered;
  const started=Date.now();
  for(const group of groups)act(group[0],'start');
  if(classic){
    await wait('classic editor',()=>all.every(p=>p.view?.phase==='caption'));
    groups.forEach(group=>group.forEach((p,i)=>act(p,'caption',{top:'Classic '+i})));
    await wait('classic vote',()=>all.every(p=>p.view?.phase==='vote'),18000);
    for(const p of all){assert.equal(p.view?.cards?.length,seats);act(p,'rate',{id:p.view!.cards!.find(c=>!c.isMine)!.id,reaction:1});}
    await wait('classic reveal',()=>all.every(p=>p.view?.phase==='reveal'),75000);
    for(const g of groups)assert.equal(g[0].view!.reveal!.reduce((n,x)=>n+(x.score??0),0),seats);
    await wait('classic final',()=>all.every(p=>p.view?.phase==='final'),22000);
    for(const g of groups)assert.equal(g[0].view?.players.reduce((n,p)=>n+p.score,0),seats);
  }else{
  for(let round=1;round<=3;round++){
    await wait('setup '+round,()=>all.every(p=>p.view?.round===round&&p.view.phase==='setup'));
    groups.forEach(group=>group.forEach((p,i)=>act(p,'setup',{text:'Setup '+i})));
    await wait('punch '+round,()=>all.every(p=>p.view?.phase==='punch'&&p.view.round===round));
    groups.forEach(group=>group.forEach((p,i)=>{assert.notEqual(p.view?.assigned,'Setup '+i);act(p,'punch',{text:'Punch '+i});}));
    await wait('vote '+round,()=>all.every(p=>p.view?.phase==='vote'&&p.view.round===round));
    for(const p of all){assert.equal(p.view?.cards?.length,8);act(p,'vote',{id:p.view!.cards!.find(c=>!c.isMine)!.id});}
    await wait('reveal '+round,()=>all.every(p=>p.view?.phase==='reveal'&&p.view.round===round));
    for(const g of groups)assert.equal(g[0].view!.reveal!.reduce((n,x)=>n+x.votes,0),8);
  }
  await wait('final',()=>all.every(p=>p.view?.phase==='final'));
  for(const g of groups){
    assert.equal(g[0].view?.players.reduce((n,p)=>n+p.score,0),24);
    assert.equal(new Set(g[0].view?.historyTemplates).size,3);
  }
  }
  assert(all.every(p=>!p.error),all.find(p=>p.error)?.error);
  assert.equal((logs.match(/"event":"match.completed"/g)||[]).length,capacity);
  console.log(JSON.stringify({status:'passed',mode:classic?'classic':'relay',activeRooms:capacity,simulatedPlayers:all.length,joinedMs,acceleratedMatchMs:Date.now()-started}));
}catch(error){console.error(logs);throw error;}
finally{
  await Promise.allSettled(all.map(p=>p.room.leave()));
  if(server.exitCode===null){
    const exited=once(server,'exit');
    server.kill('SIGTERM');
    const [code]=await exited;
    assert.equal(code,0,'Graceful shutdown exit code');
  }
}
