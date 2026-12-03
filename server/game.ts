import { randomBytes, randomInt } from 'node:crypto';
import { CAPTION_MAX, TEMPLATES, DEFAULT_SETTINGS, TOPICS, AVATARS, type Reaction, type ChatLine, type Settings, type Command, type Phase, type View, type Reveal, type Player, type Meme } from '../src/protocol.js';

import {filterText,updateSettings} from './party.js';

export const seconds = {setup:20, punch:35, vote:20, reveal:10};
type Timed = keyof typeof seconds;
type Seat = Player & {token:string; connection:string; lastSeen:number; lastChat?:number; avatar:number};
type Setup = {line:string; author:string|null};
type Entry = Meme & {writer:string; source:string|null};
const bank = [
  'When the group chat says “quick question”', 'The plan was simple until I volunteered',
  'My only job was to bring the snacks', 'Five minutes into doing it myself',
  'When your backup plan needs a backup plan', 'I said I could explain',
  'Nobody told me this was a team exercise', 'My last two brain cells on a deadline',
  'When you finally read the instructions', 'I practiced an entirely different speech',
  'Somehow I’m in charge of the slideshow', 'When the instructions say “serves four”',
  'Right after I told everyone not to panic', 'When someone says they know a shortcut',
  'This is why we have a group chat', 'When “casual” turns out to be a dress code',
];
export const secret = () => randomBytes(24).toString('base64url');
export function shuffle<T>(xs:T[]):T[] {
  for (let i=xs.length-1;i>0;i--) { const j=randomInt(i+1); [xs[i],xs[j]]=[xs[j],xs[i]]; }
  return xs;
}
export function clean(raw:unknown, limit:number):string {
  if(typeof raw!=='string'||raw.length>limit*4) return '';
  const s=raw.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu,' ').replace(/\s+/gu,' ').trim();
  return s.length<=limit ? s : '';
}
export class Game {
  phase:Phase='lobby'; deadline=0; host=''; round=0; match=0; template=0; hostSince=0;
  order:number[]=[];
  seats = new Map<string,Seat>();
  roster:string[]=[];
  setups = new Map<string,Setup>();
  assigned = new Map<string,Setup>();
  entries = new Map<string,Entry>();
  votes = new Map<string,string>();
  ballot:Entry[]=[];
  history:Reveal[][]=[];
  skipped=false;
  settings:Settings={...DEFAULT_SETTINGS};
  chat:ChatLine[]=[];
  art=new Map<string,number>();
  ratings=new Map<string,Map<string,Reaction>>();
  buddies=new Map<string,string>();
  removed=new Set<string>();
  stageSeconds=0;
  topics:string[]=[];
  get minimum(){return this.settings.mode==='relay'?3:2;}
  get roundTotal(){return this.settings.mode==='relay'?3:this.settings.rounds;}
  get isRelay(){return this.settings.mode==='relay';}
  constructor(readonly roomId:string, readonly invite=secret(), readonly scale=1, readonly grace=12000,readonly code='') {}
  get connected() { return [...this.seats.values()].filter(p=>p.online); }
  join(connection:string, token:unknown, name:unknown, now:number, avatar:unknown=0):Seat {
    const known=typeof token==='string' && token.length===32 ? [...this.seats.values()].find(p=>p.token===token) : undefined;
    if (known) {
      known.connection=connection; known.online=true; known.lastSeen=now;
      if (this.host===known.id) this.hostSince=0;
      if (!this.host) this.host=known.id;
      return known;
    }
    if(typeof token==='string'&&this.removed.has(token))throw Error('Your seat was removed by the host.');
    if(this.phase!=='lobby') throw Error('This match is locked to its original players.');
    if(this.seats.size>=this.settings.limit) throw Error('This room is full ('+this.settings.limit+' players).');
    const valid = filterText(clean(name,20),this.settings.family);
    if(!valid) throw Error('Enter a nickname (1–20 characters).');
    if([...this.seats.values()].some(x=>x.name.toLowerCase()===valid.toLowerCase())) throw Error('That nickname is taken.');
    const p={id:secret(),token:secret(),name:valid,connection,online:true,lastSeen:now,score:0,avatar:(typeof avatar==='number'&&Number.isInteger(avatar)&&avatar>=0&&avatar<AVATARS.length)?avatar:0};
    this.seats.set(p.id,p);
    if(!this.host) this.host=p.id;
    return p;
  }
  drop(connection:string,now:number,exit=false) {
    const p=this.byConnection(connection); if(!p) return;
    p.online=false; p.lastSeen=now;
    if(this.host===p.id) this.hostSince=now;
    if(exit && this.phase==='lobby') this.seats.delete(p.id);
  }
  byConnection(id:string) { return [...this.seats.values()].find(p=>p.online&&p.connection===id); }
  tick(now:number) {
    let changed=false;
    if(this.hostSince && now-this.hostSince>=this.grace) {
      const next=this.connected[0];
      if(next) { this.host=next.id; this.hostSince=0; changed=true; }
    }
    if(this.phase==='lobby') for(const [id,p] of this.seats) {
      if(!p.online && now-p.lastSeen>=60000) { this.seats.delete(id); changed=true; }
    }
    while(this.deadline && now>=this.deadline) {
      const at=this.deadline;
      if(this.phase==='setup') {
        const roster=shuffle([...this.roster]); const prompts=shuffle([...bank]);
        roster.forEach((id,i)=>{
          const from=roster[(i+1)%roster.length];
          this.assigned.set(id, this.setups.get(from) ?? {line:prompts[i],author:null});
        });
        this.enter('punch',at);
      } else if(this.phase==='punch'||this.phase==='caption') {
        this.ballot=shuffle([...this.entries.values()]);
        if(this.ballot.length<2||this.settings.mode==='relaxed') { this.skipped=this.ballot.length<2; this.reveal(at); }
        else this.enter('vote',at);
      } else if(this.phase==='vote') {
        this.reveal(at);
      } else if(this.phase==='reveal') {
        if(this.round===this.roundTotal) { this.phase='final'; this.deadline=0; }
        else this.beginRound(this.round+1,at);
      } else break;
      changed=true;
    }
    return changed;
  }
  private enter(phase:Timed|'caption',at:number) {
    this.phase=phase;
    this.stageSeconds=phase==='caption'?this.settings.writeSeconds:phase==='vote'&&!this.isRelay?Math.max(20,Math.min(180,12+this.ballot.length*5)):phase==='reveal'&&!this.isRelay?Math.max(15,Math.min(40,10+this.ballot.length)):seconds[phase];
    this.deadline=at+Math.round(this.stageSeconds*1000*this.scale);
  }
  private beginRound(round:number,at:number) {
    this.round=round; this.template=this.order[round-1];
    this.setups.clear(); this.assigned.clear(); this.entries.clear(); this.votes.clear();
    this.ballot=[]; this.skipped=false;this.ratings.clear();this.buddies.clear();this.art.clear();
    const shuffled=shuffle(TEMPLATES.map((_,i)=>i));
    this.roster.forEach((id,i)=>this.art.set(id,this.settings.mode==='same'||this.settings.mode==='relaxed'?this.template:shuffled[i%shuffled.length]));
    this.enter(this.isRelay?'setup':'caption',at);
  }
  private reveal(at:number) {
    const scores=new Map<string,number>();
    for(const id of this.votes.values()) scores.set(id,(scores.get(id)??0)+1);
    const metrics=new Map<string,{sum:number;count:number}>();
    for(const ballot of this.ratings.values())for(const [id,value] of ballot){
      const raw=metrics.get(id)??{sum:0,count:0};raw.sum+=value;raw.count++;metrics.set(id,raw);
    }
    const results=this.ballot.map(({id,setup,punch,source,writer,template})=>{
      const votes=scores.get(id)??0;const raw=metrics.get(id)??{sum:0,count:0};
      const player=this.seats.get(writer)!;
      const points=this.isRelay?votes:raw.sum;
      player.score+=points;
      return {id,setup,punch,votes,...(this.isRelay?{}:{template,ratings:raw.count,score:points}),setupAuthor:source?this.seats.get(source)!.name:this.isRelay?'Prompt bank':player.name,punchAuthor:player.name};
    }).sort((a,b)=>(b.score??b.votes)-(a.score??a.votes));
    if(this.settings.buddy&&!this.isRelay)for(const [id,pick] of this.buddies)this.seats.get(id)!.score+=(metrics.get(pick)?.sum??0)/2;
    this.history.push(results); this.enter('reveal',at);
  }
  command(connection:string, data:unknown, now:number) {
    const p=this.byConnection(connection);
    if(!p||!data||typeof data!=='object') throw Error('Invalid player or action.');
    const cmd=data as Command;
    const {kind,round,match,text,id}=cmd;
    if(round!==this.round||match!==this.match) throw Error('That round has closed.');
    if(kind==='settings'||kind==='lobby'||kind==='kick'){
      if(!['lobby','final'].includes(this.phase)||p.id!==this.host)throw Error('Only the host can manage the lobby.');
      if(kind==='settings'){
        if(this.phase!=='lobby')throw Error('Return to the lobby before changing rules.');
        const next=updateSettings(this.settings,cmd.settings,this.seats.size);
        if(next.family&&!this.settings.family){this.chat=[];for(const s of this.seats.values())s.name=filterText(s.name,true);}
        if(!next.chat)this.chat=[];
        this.settings=next;
      }else if(kind==='lobby'){
        if(this.phase==='final'){this.phase='lobby';this.round=0;this.deadline=0;this.stageSeconds=0;}
      }else{
        if(this.phase!=='lobby')throw Error('Players can be removed from the lobby.');
        const target=id?this.seats.get(id):undefined;
        if(!target||target.id===p.id)throw Error('Select another player.');
        if(this.removed.size>=128)throw Error('Start a fresh room to remove more players.');
        this.removed.add(target.token);this.seats.delete(target.id);
      }
      return;
    }
    if(kind==='avatar'){
      if(this.phase!=='lobby'||!Number.isInteger(cmd.avatar)||cmd.avatar!<0||cmd.avatar!>=AVATARS.length)throw Error('Choose a valid lobby avatar.');
      p.avatar=cmd.avatar!;return;
    }
    if(kind==='chat'){
      if(!this.settings.chat||!['lobby','final'].includes(this.phase))throw Error('Chat is available in the lobby and results.');
      if(p.lastChat&&now-p.lastChat<1000)throw Error('Wait a second before sending another message.');
      const line=filterText(clean(text,180),this.settings.family);
      if(!line)throw Error('Write a message of 1–180 characters.');
      p.lastChat=now;this.chat=[...this.chat,{id:secret(),name:p.name,text:line,avatar:p.avatar}].slice(-14);return;
    }
    if(kind==='start') {
      if(!['lobby','final'].includes(this.phase)||p.id!==this.host) throw Error('Only the host can start from the lobby or results.');
      if(this.connected.length<this.minimum) throw Error('At least '+(this.isRelay?'three':'two')+' connected players are needed.');
      for(const [key,seat] of this.seats) if(!seat.online) this.seats.delete(key); else seat.score=0;
      this.roster=this.connected.map(s=>s.id); this.history=[]; this.match++;
      this.order=shuffle(TEMPLATES.map((_,i)=>i)).slice(0,this.roundTotal);this.topics=shuffle([...TOPICS]).slice(0,this.roundTotal); this.beginRound(1,now); return;
    }
    if(kind==='rate'||kind==='buddy'){
      if(this.isRelay||this.phase!=='vote'||now>=this.deadline||!this.roster.includes(p.id))throw Error('Voting has closed.');
      const entry=this.ballot.find(x=>x.id===id);
      if(!entry||entry.writer===p.id)throw Error('Choose another player’s meme.');
      if(kind==='buddy'){
        if(!this.settings.buddy||this.buddies.has(p.id))throw Error('Your spotlight is already locked or disabled.');
        this.buddies.set(p.id,entry.id);
      }else{
        if(cmd.reaction!==-1&&cmd.reaction!==0&&cmd.reaction!==1)throw Error('Choose a valid rating.');
        const ratings=this.ratings.get(p.id)??new Map<string,Reaction>();
        if(ratings.has(entry.id))throw Error('You have already rated this meme.');
        ratings.set(entry.id,cmd.reaction);this.ratings.set(p.id,ratings);
      }
      return;
    }
    if(kind==='caption'){
      if(this.isRelay||this.phase!=='caption'||now>=this.deadline||!this.roster.includes(p.id)||this.entries.has(p.id))throw Error('Caption is already locked or closed.');
      const top=filterText(clean(cmd.top,CAPTION_MAX),this.settings.family),bottom=filterText(clean(cmd.bottom,CAPTION_MAX),this.settings.family);
      if(!top&&!bottom)throw Error('Write at least one caption.');
      this.entries.set(p.id,{id:secret(),setup:top,punch:bottom,source:p.id,writer:p.id,template:this.art.get(p.id)??this.template});
      return;
    }
    if(!['setup','punch','vote'].includes(kind)||kind!==this.phase||now>=this.deadline||!this.roster.includes(p.id)) {
      throw Error('That phase is closed.');
    }
    if(kind==='vote') {
      if(!this.isRelay)throw Error('Rate each meme instead.');
      if(this.votes.has(p.id)) throw Error('Your vote is already locked.');
      const entry=this.ballot.find(m=>m.id===id);
      if(!entry||entry.writer===p.id) throw Error('Choose another player’s meme.');
      this.votes.set(p.id,entry.id); return;
    }
    const line=filterText(clean(text,CAPTION_MAX),this.settings.family);
    if(!line) throw Error('Write a caption of 1–100 characters.');
    if(kind==='setup') {
      if(this.setups.has(p.id)) throw Error('Your setup is already locked.');
      this.setups.set(p.id,{line,author:p.id}); return;
    }
    if(this.entries.has(p.id)) throw Error('Your punchline is already locked.');
    const s=this.assigned.get(p.id)!;
    this.entries.set(p.id,{id:secret(),setup:s.line,punch:line,source:s.author,writer:p.id});
  }
  view(p:Seat, now:number):View {
    const phase=this.phase;
    return {roomId:this.roomId,invite:this.invite,you:p.id,host:this.host,
      players:[...this.seats.values()].map(({id,name,online,score,avatar})=>({id,name,online,score,avatar})),
      phase,round:this.round,match:this.match,template:phase==='caption'?(this.art.get(p.id)??this.template):this.template,deadline:this.deadline,now,
      settings:this.settings,code:this.code,stageSeconds:this.stageSeconds,
      ...(this.settings.chat&&['lobby','final'].includes(phase)?{chat:this.chat}:{}),
      ...(this.settings.mode==='topics'&&this.round?{topic:this.topics[this.round-1]}:{}),
      ...(phase==='caption'?{submittedCount:this.entries.size,rosterSize:this.roster.length,draftTop:this.entries.get(p.id)?.setup,draftBottom:this.entries.get(p.id)?.punch}:{}),
      ...(phase==='setup'?{submittedCount:this.setups.size,rosterSize:this.roster.length,setup:this.setups.get(p.id)?.line}:{}),
      ...(phase==='punch'?{submittedCount:this.entries.size,rosterSize:this.roster.length,assigned:this.assigned.get(p.id)?.line,punch:this.entries.get(p.id)?.punch}:{}),
      ...(phase==='vote'?{cards:this.ballot.map(({id,setup,punch,writer,template})=>({id,setup,punch,isMine:writer===p.id,...(this.isRelay?{}:{template})})),...(this.isRelay?{vote:this.votes.get(p.id)}:{ratings:Object.fromEntries(this.ratings.get(p.id)??[]),buddy:this.buddies.get(p.id)})}:{}),
      ...(phase==='reveal'?{reveal:this.history.at(-1),skipped:this.skipped}:{}),
      ...(phase==='final'?{history:this.history,historyTemplates:this.order}:{}),
    };
  }
}
