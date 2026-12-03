import { Server, Room, ServerError, type Client, createRouter, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { ABI, type PrivateView, type Reaction } from '../src/protocol.js';
import { ChatLineState, MemeState, PlayerState, RelayState, RevealState, RoundHistoryState, type RelayStateInstance } from '../src/schema.js';
import {roomCode,isCode} from './party.js';
import { Game, clean, secret } from './game.js';

const RELEASE='3.0.0';
const port=Number(process.env.PORT||3000);
const host=process.env.HOST||'127.0.0.1';
const publicOrigin=process.env.PUBLIC_ORIGIN;
if(!Number.isInteger(port)||port<1||port>65535) throw Error('PORT must be an integer from 1 to 65535.');
if(publicOrigin && !/^https?:\/\//.test(publicOrigin)) throw Error('PUBLIC_ORIGIN must be an HTTP(S) origin.');
if(publicOrigin && new URL(publicOrigin).origin!==publicOrigin) throw Error('PUBLIC_ORIGIN must be an origin with no trailing slash or path.');
const origins=new Set(publicOrigin?[publicOrigin]:['http://127.0.0.1:'+port,'http://localhost:'+port,'http://[::1]:'+port]);
const originOK=(origin:string|null|undefined)=>!origin||origins.has(origin);
const roomLimit=Number(process.env.MAX_ROOMS||64);
if(!Number.isInteger(roomLimit)||roomLimit<1||roomLimit>256) throw Error('MAX_ROOMS must be an integer from 1 to 256.');
let activeRooms=0;
const rooms=new Map<string,Game>();
let draining=false;
let quotaEpoch=0, quotaHits=0;
const event=(name:string,details:Record<string,unknown>={})=>console.log(JSON.stringify({ts:new Date().toISOString(),event:name,...details}));

const scale=process.env.NODE_ENV==='test' ? Math.min(1,Math.max(.025,Number(process.env.TEST_SPEED)||1)) : 1;
class RelayRoom extends Room<{ state: RelayStateInstance }> {
  maxClients=64; // Reservations leave room for reconnects at the 30-seat limit.
  autoDispose=false;
  maxMessagesPerSecond=12;
  seatReservationTimeout=10;
  private counted=false;
  private game!:Game;
  private idleSince=0;
  private claimed=false;
  private schemaClients=new Set<string>();
  private reconnections=new Map<string, ReturnType<Room['allowReconnection']>>();
  onCreate() {
    if(draining || activeRooms>=roomLimit) throw new ServerError(503,'Server is at capacity. Try again shortly.');
    activeRooms++;
    this.counted=true;
    let code=roomCode();while(rooms.has(code))code=roomCode();
    this.game=new Game(this.roomId,secret(),scale,scale===1?12000:600,code);
    rooms.set(code,this.game);
    this.setState(new RelayState());
    this.idleSince=Date.now();
    this.syncState();
    event('room.opened',{activeRooms});
    this.onMessage('sync', (client)=>{
      if(this.advance(Date.now())) this.broadcastViews();
      else this.sendView(client);
    });
    this.onMessage('action',(client,data:unknown)=>{
      const now=Date.now();
      if(this.advance(now)) this.broadcastViews();
      try {
        this.game.command(client.sessionId,data,now);
        const kind=(data as {kind:string}).kind;
        if(kind==='kick')for(const peer of this.clients)if(!this.game.byConnection(peer.sessionId))peer.leave(4410,'Seat removed by host');
        if(kind==='rate'||kind==='buddy'){this.sendView(client);client.send('accepted',{});return;}
        if(kind==='start') event('match.started',{players:this.game.roster.length});
        this.broadcastViews();client.send('accepted',{});
      }
      catch(e) { client.send('rejected',{message:e instanceof Error?e.message:'Action rejected.'}); this.sendView(client); }
    });
    this.clock.setInterval(()=>{
      const now=Date.now();
      if(this.advance(now)) this.broadcastViews();
      if(this.idleSince&&now-this.idleSince>(this.claimed?10*60_000:15_000)) void this.disconnect();
    },100);
  }
  onAuth(_client:Client, options:{invite?:string;token?:string;name?:string;avatar?:number;mode?:unknown}) {
    if(draining) throw new ServerError(503,'Server is restarting. Try again shortly.');
    const creating=this.game.seats.size===0 && this.game.phase==='lobby' && !this.game.host;
    if(!creating&&options?.invite!==this.game.invite) throw new ServerError(4403,'This invite is invalid.');
    if(creating&&!clean(options?.name,20)) throw new ServerError(4400,'Enter a nickname (1–20 characters).');
    return true;
  }
  onJoin(client:Client, options:{invite?:string;token?:string;name?:string;avatar?:number;mode?:unknown;schema?:boolean}) {
    const creating=this.game.seats.size===0 && this.game.phase==='lobby' && !this.game.host;
    if(creating&&typeof options.mode==='string'&&['normal','topics','same','relaxed'].includes(options.mode)) this.game.settings={...this.game.settings,mode:options.mode as 'normal'|'topics'|'same'|'relaxed',limit:12};
    const now=Date.now();
    this.advance(now);
    try {
      const previous=this.game.connected.find(p=>p.token===options?.token)?.connection;
      const p=this.game.join(client.sessionId,options?.token,options?.name,now,options?.avatar);
      this.reconnections.get(p.id)?.reject();
      this.reconnections.delete(p.id);
      if(options?.schema) this.schemaClients.add(client.sessionId);
      this.idleSince=0;this.claimed=true;
      if(previous && previous!==client.sessionId) this.clients.getById(previous)?.leave(4409,'Seat opened in another tab');
      client.send('seat',p.token);
      this.broadcastViews();
    } catch(e) { throw new ServerError(4400,e instanceof Error?e.message:'Could not join this room.'); }
  }
  private advance(now:number){
    const before=this.game.phase;
    const changed=this.game.tick(now);
    if(this.game.phase==='final'&&before!=='final')event('match.completed',{players:this.game.roster.length,rounds:this.game.history.length});
    return changed;
  }
  onDispose(){
    for(const r of this.reconnections.values()) r.reject();
    this.reconnections.clear();
    if(this.counted){rooms.delete(this.game?.code);activeRooms--;this.counted=false;event('room.closed',{activeRooms});}
  }
  onDrop(client:Client) {
    const seat=this.game.byConnection(client.sessionId);
    this.markOffline(client,false);
    if(seat){
      const reconnection=this.allowReconnection(client,30);
      this.reconnections.set(seat.id,reconnection);
      void reconnection.then(()=>{this.reconnections.delete(seat.id);},()=>{this.reconnections.delete(seat.id);});
    }
  }
  onReconnect(client:Client) {
    const seat=this.game.byConnection(client.sessionId);
    if(seat){
      seat.online=true;seat.lastSeen=Date.now();
      if(this.game.host===seat.id) this.game.hostSince=0;
      this.idleSince=0;
    }
    this.broadcastViews();
  }
  onLeave(client:Client, code?:number) {
    this.schemaClients.delete(client.sessionId);
    this.markOffline(client,code===4000||code===1000);
  }
  private markOffline(client:Client, exit:boolean) {
    const now=Date.now();
    this.game.drop(client.sessionId,now,exit);
    if(!this.game.connected.length&&!this.idleSince) this.idleSince=now;
    this.broadcastViews();
  }
  private syncListing() {
    const isListed=this.game.settings.listed && this.game.phase==='lobby' && this.game.connected.length>0 && this.game.seats.size<this.game.settings.limit;
    void this.setPrivate(!isListed);
    void this.setMetadata({code:this.game.code,mode:this.game.settings.mode,players:this.game.connected.length,limit:this.game.settings.limit,family:this.game.settings.family});
  }
  private syncState() {
    const s=this.state, g=this.game, phase=g.phase;
    s.roomId=g.roomId; s.host=g.host; s.phase=phase; s.round=g.round; s.match=g.match;
    s.template=g.template; s.deadline=g.deadline; s.code=g.code;
    s.topic=(g.settings.mode==='topics'&&g.round)?(g.topics[g.round-1]??''):'';
    s.stageSeconds=g.stageSeconds; s.skipped=g.skipped;
    s.submittedCount=phase==='setup'?g.setups.size:(phase==='punch'||phase==='caption'?g.entries.size:0);
    s.rosterSize=g.roster.length;
    s.settings.mode=g.settings.mode; s.settings.limit=g.settings.limit; s.settings.rounds=g.settings.rounds;
    s.settings.writeSeconds=g.settings.writeSeconds; s.settings.family=g.settings.family;
    s.settings.listed=g.settings.listed; s.settings.chat=g.settings.chat; s.settings.buddy=g.settings.buddy;

    const seats=[...g.seats.values()];
    if(s.players.length!==seats.length || seats.some((p,i)=>s.players[i]?.id!==p.id)){
      s.players.clear();
      for(const p of seats) s.players.push(new PlayerState({id:p.id,name:p.name,online:p.online,score:p.score,avatar:p.avatar}));
    } else {
      for(let i=0;i<seats.length;i++){
        const p=seats[i], ps=s.players[i];
        ps.name=p.name; ps.online=p.online; ps.score=p.score; ps.avatar=p.avatar;
      }
    }

    const chat=g.settings.chat&&['lobby','final'].includes(phase)?g.chat:[];
    if(s.chat.length>chat.length || (chat.length>0&&s.chat.length>0&&s.chat[0].id!==chat[0].id)){
      s.chat.clear();
      for(const c of chat) s.chat.push(new ChatLineState(c));
    } else {
      for(let i=s.chat.length;i<chat.length;i++) s.chat.push(new ChatLineState(chat[i]));
    }

    const cards=phase==='vote'?g.ballot:[];
    if(s.cards.length!==cards.length || cards.some((c,i)=>s.cards[i]?.id!==c.id)){
      s.cards.clear();
      for(const c of cards) s.cards.push(new MemeState({id:c.id,setup:c.setup,punch:c.punch,template:g.isRelay?-1:(c.template??-1)}));
    }

    const reveal=phase==='reveal'?(g.history.at(-1)??[]):[];
    if(s.reveal.length!==reveal.length || reveal.some((r,i)=>s.reveal[i]?.id!==r.id)){
      s.reveal.clear();
      for(const r of reveal) s.reveal.push(new RevealState({id:r.id,setup:r.setup,punch:r.punch,template:r.template??-1,setupAuthor:r.setupAuthor,punchAuthor:r.punchAuthor,votes:r.votes,ratings:r.ratings??0,score:r.score??0}));
    }

    const hist=phase==='final'?g.history:[];
    if(s.history.length!==hist.length){
      s.history.clear();
      for(const round of hist){
        const rh=new RoundHistoryState();
        for(const r of round) rh.entries.push(new RevealState({id:r.id,setup:r.setup,punch:r.punch,template:r.template??-1,setupAuthor:r.setupAuthor,punchAuthor:r.punchAuthor,votes:r.votes,ratings:r.ratings??0,score:r.score??0}));
        s.history.push(rh);
      }
    }
    const hTemplates=phase==='final'?g.order:[];
    if(s.historyTemplates.length!==hTemplates.length || hTemplates.some((t,i)=>s.historyTemplates[i]!==t)){
      s.historyTemplates.clear();
      for(const t of hTemplates) s.historyTemplates.push(t);
    }
    this.syncListing();
  }
  private privateView(p:ReturnType<Game['join']>, now:number):PrivateView {
    const g=this.game, phase=g.phase;
    const priv:PrivateView={invite:g.invite,you:p.id,now};
    if(phase==='caption'){
      priv.draftTop=g.entries.get(p.id)?.setup;
      priv.draftBottom=g.entries.get(p.id)?.punch;
      const art=g.art.get(p.id);
      if(art!==undefined) (priv as PrivateView & {template?:number}).template=art;
    }
    if(phase==='setup') priv.setup=g.setups.get(p.id)?.line;
    if(phase==='punch'){priv.assigned=g.assigned.get(p.id)?.line;priv.punch=g.entries.get(p.id)?.punch;}
    if(phase==='vote'){
      priv.myCardId=g.ballot.find(m=>m.writer===p.id)?.id;
      if(g.isRelay) priv.vote=g.votes.get(p.id);
      else{
        priv.ratings=Object.fromEntries(g.ratings.get(p.id)??[]) as Record<string,Reaction>;
        priv.buddy=g.buddies.get(p.id);
      }
    }
    return priv;
  }
  private sendView(client:Client) {
    const p=this.game.byConnection(client.sessionId);
    if(!p) return;
    client.send('seat',p.token);
    if(this.schemaClients.has(client.sessionId)) client.send('private',this.privateView(p,Date.now()));
    else client.send('view',this.game.view(p,Date.now()));
  }
  private broadcastViews() {
    this.syncState();
    for(const client of this.clients) this.sendView(client);
  }
}

const app=express();
app.disable('x-powered-by');
app.use((_req,res,next)=>{
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  const sockets=[...origins].map(o=>o.replace(/^http/,'ws')).join(' ');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' "+sockets+"; img-src 'self' data: blob:; object-src 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  next();
});
function noStore(res:express.Response){res.set('Cache-Control','no-store');}
app.get('/api/rooms',async(req,res)=>{
  noStore(res);
  if(!originOK(req.get('origin')))return res.status(403).json({error:'Use the game from its configured address.'});
  const listings=await matchMaker.query({name:ABI,private:false});
  return res.json({rooms:listings.slice(0,64).map(r=>r.metadata)});
});
let lookupWindow=0,lookupHits=0;
app.get('/api/code/:code',(req,res)=>{
  noStore(res);
  if(!originOK(req.get('origin')))return res.status(403).json({error:'Use the game from its configured address.'});
  const now=Date.now();if(now-lookupWindow>=10_000){lookupWindow=now;lookupHits=0;}
  if(++lookupHits>120)return res.status(429).json({error:'Too many code attempts. Try again shortly.'});
  const code=req.params.code.toUpperCase();
  const game=isCode(code)?rooms.get(code):undefined;
  if(!game||!game.connected.length||game.phase!=='lobby')return res.status(404).json({error:'Room unavailable. Check the code or ask the host for a new link.'});
  return res.json({id:game.roomId,secret:game.invite});
});
app.get('/healthz',(_req,res)=>res.set('Cache-Control','no-store').status(draining?503:200).json({ok:!draining,release:RELEASE}));
app.use('/assets',express.static(resolve('dist/assets'),{index:false,immutable:true,maxAge:'1y'}));
app.use(express.static(resolve('dist'),{index:'index.html',maxAge:0,setHeaders(res){res.setHeader('Cache-Control','no-cache');}}));
app.use((_req,res)=>res.status(404).type('text').send('Not found.'));
const http=createServer({headersTimeout:10000,requestTimeout:12000,keepAliveTimeout:5000},app);
const router=createRouter({},{
  onRequest(req){
    if(!new URL(req.url).pathname.startsWith('/matchmake/')) return;
    const answer=(status:number,error:string)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
    if(!originOK(req.headers.get('origin'))) return answer(403,'Use the game from its configured address.');
    if(draining) return answer(503,'Server is restarting. Try again shortly.');
    if(!/^\/matchmake\/(?:create|joinById)\/[\w-]+$/.test(new URL(req.url).pathname)) return answer(404,'Matchmaking method not available.');
    const size=Number(req.headers.get('content-length'));
    if(!req.headers.has('content-length')||!Number.isSafeInteger(size)||size<0||size>2048) return answer(413,'Matchmaking request is too large.');
    const now=Date.now();
    if(now-quotaEpoch>=10_000){quotaEpoch=now;quotaHits=0;}
    if(++quotaHits>Math.max(200,roomLimit*36)) return answer(429,'Too many join attempts. Try again shortly.');
  },
  onResponse(res){res.headers.set('Cache-Control','no-store');res.headers.set('X-Content-Type-Options','nosniff');return res;}
});
matchMaker.controller.getCorsHeaders=(headers)=>({
  'Access-Control-Allow-Origin':originOK(headers.get('origin'))?(headers.get('origin')||'null'):'null',
  'Access-Control-Allow-Credentials':'false',
  'Vary':'Origin',
});
const transport=new WebSocketTransport({
  server:http,maxPayload:4096,pingInterval:3000,pingMaxRetries:2,
  verifyClient:({origin},done)=>done(!draining&&originOK(origin),draining?503:403),
});
const gameServer=new Server({transport,greet:false,gracefullyShutdown:false});
gameServer.router=router;
gameServer.define(ABI,RelayRoom);
await gameServer.listen(port,host);
event('server.ready',{release:RELEASE,port,roomLimit});
const monitor=setInterval(()=>event('server.pulse',{activeRooms,rssMb:Math.round(process.memoryUsage().rss/1048576)}),60_000);
monitor.unref();
function stop(){
  if(draining)return;
  draining=true;
  clearInterval(monitor);
  event('server.draining',{activeRooms});
  const hardStop=setTimeout(()=>process.exit(1),12000);hardStop.unref();
  // Give the private gateway time to observe failed readiness before closing game rooms.
  setTimeout(()=>void gameServer.gracefullyShutdown(true),1500);
}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
