import React,{useEffect,useRef,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {Client,type Room} from '@colyseus/sdk';
import {RevealSequence} from './reveal-sequence.js';
import {lazy,Suspense} from 'react';
const Hero3D=lazy(()=>import('./hero-3d.js'));
import {ABI,AVATARS,CAPTION_MAX,DEFAULT_SETTINGS,MODES,TEMPLATES,type Mode,type Phase,type PrivateView,type Reaction,type Command,type Reveal,type View} from './protocol.js';
import type {RelayStateInstance} from './schema.js';
import './style.css';
import {downloadMeme} from './keepsake.js';
import {AvatarPicker,collect,LobbyChat,RoomSettings,Studio} from './party-ui.js';

const key='caption-relay.active';
const net=new Client(location.origin);
type Invite={id:string; secret:string};
type Resume=Invite & {token:string};
function parseInvite(hash=location.hash):Invite|null {
  const m=/^#join=([\w-]{5,40})\.([\w-]{32})$/.exec(hash);
  return m?{id:m[1],secret:m[2]}:null;
}
function stored():Resume|null {
  try {
    const v=JSON.parse(localStorage.getItem(key)||'null');
    return v&&typeof v.id==='string'&&typeof v.secret==='string'&&typeof v.token==='string'&&
      parseInvite('#join='+v.id+'.'+v.secret)&&/^[\w-]{32}$/.test(v.token)?v:null;
  } catch {return null;}
}
function draftKey(v:View){return 'caption-relay.draft.'+v.roomId+'.'+v.match+'.'+v.round+'.'+v.phase;}
function loadDraft(v:View){
  if(v.phase!=='setup'&&v.phase!=='punch')return '';
  try{return (sessionStorage.getItem(draftKey(v))??'').slice(0,CAPTION_MAX);}catch{return '';}
}
function saveDraft(v:View,value:string){
  try{if(value) sessionStorage.setItem(draftKey(v),value);else sessionStorage.removeItem(draftKey(v));}catch{}
}
function remember(v:Resume|null) {
  try {if(v) localStorage.setItem(key,JSON.stringify(v)); else localStorage.removeItem(key);} catch { /* private storage unavailable */ }
}
const str=(ex:unknown)=>ex instanceof Error?ex.message:'Try again in a moment.';
const inviteURL=(v:View)=>location.origin+'/#join='+v.roomId+'.'+v.invite;
const steps=[['01','Write a setup','Same image for everyone. Give it a first line.'],['02','Pass it on','Finish someone else’s setup with a punchline.'],['03','Pick the funniest','Vote blind. Each vote earns the writer a point.']];
const shortcuts={caption:'01 / CAPTION',lobby:'01 / THE LOBBY',setup:'01 / SETUP',punch:'02 / PUNCHLINE',vote:'03 / VOTE',reveal:'04 / REVEAL',final:'FINAL / SCOREBOARD'};
const phaseTitle={caption:'Make it funny.',lobby:'The green room',setup:'Set the scene.',punch:'Land the punchline.',vote:'What made you laugh?',reveal:'Meet the writers.',final:'That’s a wrap.'};
const phaseHint={caption:'Write either caption, or both. The room sees your meme after the timer.',lobby:'Send the invite to your friends. The host can start with three.',setup:'Write the first line. Another player will finish it.',punch:'This setup came from the room. Give it a twist.',vote:'Authors are hidden until the reveal. Pick one meme that isn’t yours.',reveal:'One vote, one point for the punchline writer.',final:'Three rounds, one scoreboard. A tie means a shared win.'};
function Mark(){return <div className="brand"><span className="logo" aria-hidden="true"><svg viewBox="0 0 28 28" width="22"><path d="M5 6h18v13H12l-5 4v-4H5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><path d="M10 13h2m4 0h2" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg></span><span>Caption<span className="brand-accent"> Relay</span></span></div>}
function Arrow(){return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M4 12 12 4m-6 0h6v6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>}
function Meme({template,setup,punch,preview=false,image}:{template:number;setup?:string;punch?:string;preview?:boolean;image?:string}){
  const t=TEMPLATES[template]??TEMPLATES[0];
  return <figure className="meme"><img src={image??'/memes/'+t.id+'.svg'} alt={image?'Your uploaded template':t.alt} draggable="false"/><figcaption><span className={!setup?'placeholder':''}>{setup||(preview?'Your setup goes here':'')}</span><span className={!punch?'placeholder':''}>{punch||(preview?'PUNCHLINE GOES HERE':'')}</span></figcaption></figure>;
}
function Details({entry,template,classic=false,chip}:{entry:Reveal;template:number;classic?:boolean;chip?:React.ReactNode}){
  return <><Meme template={entry.template??template} setup={entry.setup} punch={entry.punch}/><div className="credit">{classic?<span><span className="muted">By</span> {entry.punchAuthor}</span>:<><span><span className="muted">Setup</span> {entry.setupAuthor}</span><span><span className="muted">Punchline</span> {entry.punchAuthor}</span></>}{chip}</div></>
}

function App(){
  const initial=useRef(parseInvite());
  const route=useRef<Invite|null>(initial.current);
  const [joining,setJoining]=useState(Boolean(initial.current));
  const [view,setView]=useState<View>();
  const [nick,setNick]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [lost,setLost]=useState(false);
  const [copied,setCopied]=useState(false);
  const [draft,setDraft]=useState('');
  const [pending,setPending]=useState(false);
  const [remaining,setRemaining]=useState(0);
  const [memory,setMemory]=useState('');
  const [feedbackSaved,setFeedbackSaved]=useState(false);
  const live=useRef<Room<RelayStateInstance>|null>(null);
  const resume=useRef<Resume|null>(null);
  const generation=useRef(0);
  const session=useRef<View|undefined>(undefined);
  const title=useRef<HTMLHeadingElement|null>(null);
  const timer=useRef<number|undefined>(undefined);
  const ackTimer=useRef<number|undefined>(undefined);
  const offset=useRef(0);
  const ready=useRef(false);
  const phaseStamp=useRef('');
  const lastFocus=useRef('');
  const [showLink,setShowLink]=useState(false);
  const [paste,setPaste]=useState(false);
  const [pasted,setPasted]=useState('');
  const [saveStatus,setSaveStatus]=useState('');
  const [avatar,setAvatar]=useState(0);
  const [top,setTop]=useState(''),[bottom,setBottom]=useState('');
  const [studio,setStudio]=useState(false),[browse,setBrowse]=useState(false);
  const [rooms,setRooms]=useState<{code:string;mode:Mode;players:number;limit:number;family:boolean}[]>([]);
  const [cardIndex,setCardIndex]=useState(0);
  const [newMode,setNewMode]=useState<Mode>('normal');
  const settings=view?.settings??DEFAULT_SETTINGS,relay=settings.mode==='relay',minimum=relay?3:2,roundTotal=relay?3:settings.rounds;
  function editCaption(field:'top'|'bottom',value:string){
    if(!view)return;
    if(field==='top')setTop(value);else setBottom(value);
    try{sessionStorage.setItem(draftKey(view)+'.'+field,value);}catch{}
  }
  function clearCaption(v:View){
    if(v.phase==='caption')try{for(const field of ['top','bottom'])sessionStorage.removeItem(draftKey(v)+'.'+field);}catch{}
  }
  function saveCollection(template:number,entry:Reveal){
    try{collect(template,entry);setSaveStatus('Saved to My collection on this device.');}catch{setSaveStatus('Could not save to your collection.');}
  }
  function setInvite(target:Invite){
    route.current=target;setJoining(true);setPaste(false);setBrowse(false);setError('');
    history.replaceState(null,'','/#join='+target.id+'.'+target.secret);
  }
  async function chooseCode(value:string){
    try{
      const code=value.replace(/[-\s]/g,'').toUpperCase();
      if(!/^[23456789A-HJKMNP-Z]{8}$/.test(code))throw Error('Enter an eight-character room code.');
      const r=await fetch('/api/code/'+encodeURIComponent(code));const data=await r.json();
      if(!r.ok)throw Error(data.error);setInvite({id:data.id,secret:data.secret});
    }catch(e){setError(str(e));}
  }
  async function findRooms(quick=false){
    if(busy)return;setBusy(true);setError('');
    try{const r=await fetch('/api/rooms');if(!r.ok)throw Error('Could not load community rooms.');const data=await r.json();
      setRooms(data.rooms);if(quick&&data.rooms.length)await chooseCode(data.rooms[0].code);else setBrowse(true);
    }catch(e){setError(str(e));}finally{setBusy(false);}
  }
  function clearAck(){window.clearTimeout(ackTimer.current);setPending(false);}
  async function useInvite(e:FormEvent){
    e.preventDefault();
    if(!pasted.includes('://')){await chooseCode(pasted);return;}
    try{
      const url=new URL(pasted.trim());
      const target=parseInvite(url.hash);
      if(url.origin!==location.origin||!target)throw Error();
      setInvite(target);
    }catch{setError('Paste a full invite link from this Caption Relay address.');}
  }
  async function saveMeme(template:number,entry:Reveal){
    try{setSaveStatus('');await downloadMeme(template,entry);setSaveStatus('PNG ready. Share only with your group.');}
    catch{setSaveStatus('Couldn’t save the PNG on this device.');}
  }

  function forget(){
    generation.current++; window.clearTimeout(timer.current);clearAck();
    if(session.current){saveDraft(session.current,'');clearCaption(session.current);}
    const old=live.current; live.current=null; void old?.leave(true);
    remember(null); resume.current=null; session.current=undefined; phaseStamp.current='';
    route.current=null; history.replaceState(null,'','/');
    setView(undefined);setDraft('');setPending(false);setMemory('');setFeedbackSaved(false);
    setLost(false);setJoining(false);setBusy(false);setError('');setCopied(false);setShowLink(false);setPaste(false);setPasted('');setSaveStatus('');
  }
  async function connect(invite:Invite|null,name:string,previous:Resume|null=null,attempt=0){
    const serial=++generation.current;
    setBusy(true);
    if(!attempt) setError('');
    try {
      const opts={name,invite:invite?.secret,token:previous?.token,avatar,mode:newMode,schema:true};
      const room=invite?await net.joinById<RelayStateInstance>(invite.id,opts):await net.create<RelayStateInstance>(ABI,opts);
      if(serial!==generation.current){void room.leave();return;}
      live.current=room;
      ready.current=false;
      let token=previous?.token??'';
      let latest:View|undefined;
      let latestPriv:(PrivateView&{template?:number})|undefined;
      let latestState:RelayStateInstance|undefined;
      const persist=()=>{
        if(!latest||!token) return;
        const value={id:latest.roomId,secret:latest.invite,token};
        resume.current=value; remember(value);
        route.current=value;
        history.replaceState(null,'', '/#join='+value.id+'.'+value.secret);
      };
      const applyView=(value:View)=>{
        const prior=session.current;latest=value;session.current=value;persist();
        const stamp=value.match+'/'+value.round+'/'+value.phase;
        if(stamp!==phaseStamp.current){
          phaseStamp.current=stamp;if(prior){saveDraft(prior,'');clearCaption(prior);}setDraft(loadDraft(value));setCardIndex(0);
          try{setTop(value.phase==='caption'?sessionStorage.getItem(draftKey(value)+'.top')??'':'');setBottom(value.phase==='caption'?sessionStorage.getItem(draftKey(value)+'.bottom')??'':'');}catch{setTop('');setBottom('');}setError('');clearAck();setSaveStatus('');
          if(value.phase==='final'){
            let note='';try{note=localStorage.getItem('caption-relay.playtest.'+value.roomId+'.'+value.match)??'';}catch{}
            setMemory(note);setFeedbackSaved(Boolean(note));
          }else{setMemory('');setFeedbackSaved(false);}
        }
        offset.current=value.now-Date.now();
        setRemaining(Math.max(0,Math.ceil((value.deadline-value.now)/1000)));
        if(value.setup||value.punch||value.vote||value.draftTop!==undefined||value.draftBottom!==undefined){clearAck();saveDraft(value,'');clearCaption(value);}
        ready.current=true;window.clearTimeout(timer.current);setView(value);setLost(false);setBusy(false);
      };
      const compose=()=>{
        if(!latestState||!latestPriv||!latestState.roomId)return;
        const s=latestState, p=latestPriv, phase=s.phase as Phase;
        const v:View={
          roomId:s.roomId,invite:p.invite,you:p.you,host:s.host,
          players:[...s.players].map(({id,name,online,score,avatar})=>({id,name,online,score,avatar})),
          phase,round:s.round,match:s.match,template:p.template??s.template,deadline:s.deadline,now:p.now,
          settings:{mode:s.settings.mode as Mode,limit:s.settings.limit,rounds:s.settings.rounds,writeSeconds:s.settings.writeSeconds,family:s.settings.family,listed:s.settings.listed,chat:s.settings.chat,buddy:s.settings.buddy},
          code:s.code,stageSeconds:s.stageSeconds,
          ...(s.settings.chat&&['lobby','final'].includes(phase)?{chat:[...s.chat].map(({id,name,text,avatar})=>({id,name,text,avatar}))}:{}),
          ...(s.topic?{topic:s.topic}:{}),
          ...(phase==='caption'?{submittedCount:s.submittedCount,rosterSize:s.rosterSize,draftTop:p.draftTop,draftBottom:p.draftBottom}:{}),
          ...(phase==='setup'?{submittedCount:s.submittedCount,rosterSize:s.rosterSize,setup:p.setup}:{}),
          ...(phase==='punch'?{submittedCount:s.submittedCount,rosterSize:s.rosterSize,assigned:p.assigned,punch:p.punch}:{}),
          ...(phase==='vote'?{cards:[...s.cards].map(({id,setup,punch,template})=>({id,setup,punch,isMine:id===p.myCardId,...(template>=0?{template}:{})})),vote:p.vote,ratings:p.ratings,buddy:p.buddy}:{}),
          ...(phase==='reveal'?{reveal:[...s.reveal].map(({id,setup,punch,template,setupAuthor,punchAuthor,votes,ratings,score})=>({id,setup,punch,...(template>=0?{template}:{}),setupAuthor,punchAuthor,votes,ratings,score})),skipped:s.skipped}:{}),
          ...(phase==='final'?{history:[...s.history].map(r=>[...r.entries].map(({id,setup,punch,template,setupAuthor,punchAuthor,votes,ratings,score})=>({id,setup,punch,...(template>=0?{template}:{}),setupAuthor,punchAuthor,votes,ratings,score}))),historyTemplates:[...s.historyTemplates]}:{}),
        };
        applyView(v);
      };
      const disconnected=(code?:number)=>{
        if(serial!==generation.current||live.current!==room) return;
        live.current=null;setLost(true);clearAck();setBusy(false);
        if(code===4410){forget();setError('The host removed your seat.');return;}
        if(code===4409){setError('Your seat is open in another tab.');return;}
        if(resume.current) retry(resume.current,0);
        else setError('Connection lost. Try joining again.');
      };
      room.onDrop(()=>{if(serial===generation.current&&live.current===room){setLost(true);clearAck();}});
      room.onReconnect(()=>{if(serial===generation.current&&live.current===room){setLost(false);room.send('sync');}});
      room.onLeave(disconnected);
      room.onStateChange((state)=>{if(serial!==generation.current)return;latestState=state;compose();});
      room.onMessage('seat',(value:string)=>{token=value;persist();});
      room.onMessage('accepted',()=>{if(serial===generation.current)clearAck();});
      room.onMessage('rejected',({message}:{message:string})=>{if(serial===generation.current){clearAck();setError(message);}});
      room.onMessage('private',(priv:PrivateView&{template?:number})=>{if(serial!==generation.current)return;latestPriv=priv;compose();});
      room.onMessage('view',(value:View)=>{if(serial===generation.current)applyView(value);});
      room.send('sync');
      window.clearTimeout(timer.current);
      timer.current=window.setTimeout(()=>{
        if(serial===generation.current&&!ready.current){
          live.current=null;void room.leave(false);setLost(Boolean(previous));setBusy(false);
          if(previous&&attempt<5) retry(previous,attempt+1);else setError('No response from the room. Try again.');
        }
      },7000);
    } catch(e) {
      if(serial!==generation.current)return;
      const msg=str(e);
      if(previous&&attempt<5&&!/invalid|locked|full|not found|not exist|nickname/i.test(msg)) {retry(previous,attempt+1);return;}
      setBusy(false);setPending(false);setError(previous?'Could not reclaim your seat. The room may have expired or your connection may be offline.':msg);
      if(previous)setLost(true);
    }
  }
  function retry(p:Resume,attempt:number){
    setBusy(true);
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{void connect(p,'',p,attempt);},Math.min(5000,400*Math.pow(2,attempt)));
  }
  useEffect(()=>{
    const saved=stored();const link=initial.current;
    if(saved?.token&&(!link||(saved.id===link.id&&saved.secret===link.secret))){
      resume.current=saved;route.current=saved;void connect(saved,'',saved);
    }
    const id=window.setInterval(()=>{
      const end=session.current?.deadline??0;
      setRemaining(end?Math.max(0,Math.ceil((end-Date.now()-offset.current)/1000)):0);
    },125);
    const refresh=()=>{if(document.visibilityState==='visible') live.current?.send('sync');};
    document.addEventListener('visibilitychange',refresh);
    return ()=>{document.removeEventListener('visibilitychange',refresh);window.clearInterval(id);window.clearTimeout(timer.current);window.clearTimeout(ackTimer.current);generation.current++;void live.current?.leave(false);};
  },[]);
  useEffect(()=>{
    if(!view)return;
    const stamp=view.match+'/'+view.round+'/'+view.phase;
    if(stamp!==lastFocus.current){lastFocus.current=stamp;title.current?.focus({preventScroll:true});window.scrollTo({top:0});}
  },[view?.match,view?.round,view?.phase]);

  function action(kind:Command['kind'],value?:string,extra:Partial<Command>={}){
    if(!view||!live.current||lost||pending)return;
    setError('');setPending(true);
    live.current.send('action',{kind,round:view.round,match:view.match,...(['vote','rate','buddy','kick'].includes(kind)?{id:value}:{text:value}),...extra});
    ackTimer.current=window.setTimeout(()=>{
      live.current?.send('sync');
      ackTimer.current=window.setTimeout(()=>{setPending(false);setError('No confirmation yet. Check your connection and try again.');},2000);
    },2400);
  }
  function enter(e:FormEvent){e.preventDefault();if(!busy&&nick.trim()) void connect(joining?route.current:null,nick.trim());}
  async function copy(){
    if(!view)return;
    try{await navigator.clipboard.writeText(inviteURL(view));setCopied(true);window.setTimeout(()=>setCopied(false),2200);}
    catch{setShowLink(true);}
  }
  function saveFeedback(e:FormEvent){
    e.preventDefault();
    try{localStorage.setItem('caption-relay.playtest.'+view?.roomId+'.'+view?.match,memory.trim());setFeedbackSaved(true);}
    catch{setError('This browser could not save your answer.');}
  }
  const playerCount=view?.players.filter(p=>p.online).length??0;
  const progress=view?.stageSeconds||10;
  return <div className="shell">
    <header className="topbar"><Mark/><div className="top-right"><span className="edition"><i/> PRIVATE PARTY GAME</span>{view&&<button className="quiet" onClick={()=>{if(view.phase==='lobby'||view.phase==='final'||window.confirm('Leave this match? Your friends can keep playing.'))forget();}}>Leave room</button>}</div></header>
    {!view&&studio?<Studio render={(t,s,p,image)=><Meme template={t} setup={s} punch={p} preview image={image}/>} onClose={()=>setStudio(false)}/>:!view?<main className="home">
      <section className="home-intro">
        <div className="eyebrow"><span>THE MEME PARTY GAME</span><span className="slash">///</span></div>
        <h1>Same image.<br/>Different <em>chaos.</em></h1>
        <p>A multiplayer meme night. Caption the picture, rate the room’s jokes, and crown the funniest.</p>
        <div className="tags"><span>2–30 FRIENDS</span><span>5 WAYS TO PLAY</span><span>NO ACCOUNTS</span></div>
        <div className="hero-stage"><div className="sample"><div className="sample-label">01 / EXHIBIT A</div><Meme template={0} setup="Me: I’ll just have one snack" punch="Also me at 2:13 a.m."/><div className="sample-credit">SETUP → PUNCHLINE → CHAOS</div></div><Suspense fallback={null}><Hero3D still={window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false}/></Suspense></div>
      </section>
      <section className="entry-panel">
        <div className="eyebrow"><span>{joining?'YOU’RE INVITED':'OPEN A ROOM'}</span></div>
        <h2>{lost?'Rejoin your seat':joining?'Join the relay.':'Start the relay.'}</h2>
        {lost?<><p>Your seat is saved in this browser.</p><button className="primary" disabled={busy} onClick={()=>resume.current&&void connect(resume.current,'',resume.current)}>{busy?'Reconnecting…':'Try reconnecting'}</button><button className="quiet" onClick={forget}>Start over</button></>:<form onSubmit={enter}>
          <label htmlFor="nickname">YOUR NICKNAME</label><input id="nickname" maxLength={20} value={nick} onChange={e=>setNick(e.target.value)} placeholder="e.g. Snack Bandit" autoComplete="off" required/>
          <details className="avatar-details"><summary>Choose avatar {AVATARS[avatar]}</summary><AvatarPicker value={avatar} onChange={setAvatar}/></details>
          {!joining&&<label>STARTING MODE<select value={newMode} onChange={e=>setNewMode(e.target.value as Mode)}>{Object.entries(MODES).map(([id,m])=><option value={id} key={id}>{m.name}</option>)}</select></label>}
          <button className="primary" type="submit"  disabled={busy||!nick.trim()}>{busy?'Connecting…':joining?'Join room':'Create private room'} <Arrow/></button>
          {joining&&<button className="quiet" type="button" onClick={forget}>Create a different room</button>}
        </form>}
        {!joining&&!lost&&(paste?<form className="paste-form" onSubmit={useInvite}><label htmlFor="invite-paste">FRIEND’S CODE OR INVITE LINK</label><input id="invite-paste" placeholder="ABCD-2345 or invite link" type="text" value={pasted} onChange={e=>setPasted(e.target.value)} required/><button className="secondary">Use code or link</button></form>:<button className="quiet join-paste" onClick={()=>setPaste(true)}>Join with code or link</button>)}
        {!joining&&!lost&&<><div className="home-tools"><button className="secondary" disabled={busy} onClick={()=>void findRooms(true)}>Quick play</button><button className="secondary" disabled={busy} onClick={()=>void findRooms()}>Browse lobbies</button><button className="quiet" onClick={()=>setStudio(true)}>Meme Studio</button></div>
        {browse&&<div className="community-rooms"><div className="eyebrow">LISTED FOR THIS PRIVATE COMMUNITY</div>{rooms.length?rooms.map(r=><button className="mode-option" key={r.code} onClick={()=>void chooseCode(r.code)}><strong>{MODES[r.mode].name}</strong><span>{r.players} / {r.limit} players{r.family?' · Filter on':''}</span></button>):<p>No joinable lobbies. Create a room or ask a host to share a code.</p>}</div>}</>}
        {error&&<div className="notice" role="alert">{error}</div>}
        <div className="rules"><div className="eyebrow">HOW IT WORKS</div>{steps.map(([n,t,d])=><div className="rule" key={n}><span>{n}</span><div><b>{t}</b><p>{d}</p></div></div>)}</div>
      </section>
    </main>:<main className="game">
      <div className="phase-head">
        <div><div className="eyebrow"><span>{shortcuts[view.phase]}</span>{view.round>0&&view.phase!=='final'&&<span className="round">ROUND {view.round} OF {roundTotal}</span>}</div><h1 ref={title} tabIndex={-1}>{phaseTitle[view.phase]}</h1><p>{view.phase==='lobby'?'Invite your friends. The host can start with '+minimum+'.':view.phase==='vote'&&!relay?'Rate the other memes. Nobody sees who rated them.':view.phase==='final'&&!relay?'See how the room rated the memes, or play again.':phaseHint[view.phase]}</p></div>
        {view.deadline>0&&<div className={'timer'+(remaining<=5?' urgent':'')} aria-label={remaining+' seconds remaining'}><span>{String(remaining).padStart(2,'0')}</span><small>SEC LEFT</small><div className="timer-track" aria-hidden="true"><i style={{width:Math.min(100,remaining/progress*100)+'%'}}/></div></div>}
      </div>
      {view.round>0&&view.phase!=='final'&&<div className="relay-strip" aria-label="Round stages">{(relay?['setup','punch','vote','reveal']:settings.mode==='relaxed'?['caption','reveal']:['caption','vote','reveal']).map((p,i)=><span className={view.phase===p?'current':''} key={p}><b>{i+1}</b> {p==='punch'?'Punchline':p[0].toUpperCase()+p.slice(1)}</span>)}</div>}
      {lost&&<div className="notice connection" role="status">{busy?'Connection lost. Reconnecting…':error||'Connection lost.'}{!busy&&<button className="quiet" onClick={()=>resume.current&&void connect(resume.current,'',resume.current)}>Try reconnecting</button>}</div>}
      {error&&!lost&&<div className="notice" role="alert">{error}</div>}
      {view.phase==='lobby'&&<div className="lobby-grid">
        <section className="panel"><div className="eyebrow">THE LINEUP</div><h2>{playerCount} / {settings.limit} connected</h2><ul className="players">{view.players.map(p=><li key={p.id}><span className={'dot '+(p.online?'online':'')}/><b><span aria-hidden="true">{AVATARS[p.avatar??0]}</span> {p.name}</b>{p.id===view.you&&<span className="muted">You</span>}{p.id===view.host&&<span className="host-label">HOST</span>}{!p.online&&<span className="muted">Offline</span>}{view.you===view.host&&p.id!==view.you&&<button className="quiet kick" onClick={()=>{if(confirm('Remove '+p.name+'?'))action('kick',p.id);}}>Remove</button>}</li>)}</ul></section>
        <section className="panel"><div className="eyebrow">THE INVITE</div><h2>Get the group in.</h2><div className="room-code" aria-label="Room code">{view.code?.slice(0,4)}<span>–</span>{view.code?.slice(4)}</div><p>Anyone with the link can join this room until the match starts. Share it only with your group.</p><button className="secondary" onClick={()=>void copy()}>{copied?'Link copied ✓':'Copy invite link'}</button>{showLink&&<label>INVITE LINK<input aria-label="Invite link" value={inviteURL(view)} readOnly onFocus={e=>e.target.select()}/></label>}
        <div className="divider"/>{view.you===view.host?<><button className="primary" disabled={playerCount<minimum||pending||lost} onClick={()=>action('start')}>Start match <Arrow/></button><p className="fine">{playerCount<minimum?'At least '+minimum+' players are needed.':'New seats will lock when you start.'}</p></>:<p role="status">Waiting for the host to start.</p>}</section>
        <RoomSettings settings={settings} host={view.you===view.host} occupied={view.players.length} onSave={s=>action('settings',undefined,{settings:s})} disabled={pending||lost}/>
        {settings.chat&&<LobbyChat lines={view.chat??[]} onSend={text=>action('chat',text)} disabled={pending||lost}/>}
      </div>}
      {(view.phase==='setup'||view.phase==='punch')&&(()=>{
        const isSetup=view.phase==='setup';
        const submitted=isSetup?view.setup:view.punch;
        return <div className="write-grid">
          <section className="panel writing"><div className="eyebrow">{isSetup?'YOUR LINE':'YOUR ASSIGNMENT'}</div>
            {!isSetup&&<blockquote>{view.assigned}</blockquote>}
            <form onSubmit={e=>{e.preventDefault();action(isSetup?'setup':'punch',draft.trim());}}>
              <label htmlFor="caption">{isSetup?'SETUP LINE':'PUNCHLINE'}</label>
              <textarea id="caption" maxLength={CAPTION_MAX} value={submitted??draft} onChange={e=>{setDraft(e.target.value);saveDraft(view,e.target.value);}} readOnly={Boolean(submitted)} placeholder={isSetup?'The plan was simple until…':'Give it a twist…'} rows={3}/>
              <div className="form-note"><span role="status">{submitted?'Locked in ✓':remaining===0?'Time’s up. Next stage loading…':'One line. Make it count.'}</span><span>{(submitted??draft).length}/{CAPTION_MAX}</span></div>
              <button className="primary" disabled={!draft.trim()||Boolean(submitted)||pending||lost||remaining===0}>{submitted?'Submitted ✓':pending?'Submitting…':isSetup?'Lock setup':'Lock punchline'}</button>
            </form>
            <p className="write-meter">{view.submittedCount} of {view.rosterSize} locked in</p>
          </section>
          <section className="preview"><div className="eyebrow">LIVE PREVIEW <span className="muted">{TEMPLATES[view.template]?.title}</span></div><Meme template={view.template} setup={isSetup?submitted??draft:view.assigned} punch={isSetup?undefined:submitted??draft} preview/></section>
        </div>;
      })()}
      {view.phase==='caption'&&<div className="write-grid classic-write">
        <section className="panel writing"><div className="eyebrow">{view.topic?'THIS ROUND’S TOPIC':'MEME EDITOR'}</div>{view.topic&&<h2>{view.topic}</h2>}
        <form onSubmit={e=>{e.preventDefault();action('caption',undefined,{top,bottom});}}>
          <label htmlFor="top-caption">TOP CAPTION</label><textarea id="top-caption" rows={2} maxLength={CAPTION_MAX} value={view.draftTop??top} readOnly={view.draftTop!==undefined} onChange={e=>editCaption('top',e.target.value)} placeholder="Set it up…"/>
          <label htmlFor="bottom-caption">BOTTOM CAPTION</label><textarea id="bottom-caption" rows={2} maxLength={CAPTION_MAX} value={view.draftBottom??bottom} readOnly={view.draftBottom!==undefined} onChange={e=>editCaption('bottom',e.target.value)} placeholder="Add a twist…"/>
          <button className="primary" disabled={view.draftTop!==undefined||(!top.trim()&&!bottom.trim())||lost||pending||remaining===0}>{view.draftTop!==undefined?'Submitted ✓':'Lock meme'}</button>
        </form><p className="write-meter">{view.submittedCount} of {view.rosterSize} locked in</p></section>
        <section className="preview"><div className="eyebrow">LIVE PREVIEW <span className="muted">{TEMPLATES[view.template]?.title}</span></div><Meme template={view.template} setup={view.draftTop??top} punch={view.draftBottom??bottom} preview/></section>
      </div>}
      {view.phase==='vote'&&!relay&&(()=>{
        const ballot=(view.cards??[]).filter(c=>!c.isMine);
        const card=ballot[Math.min(cardIndex,ballot.length-1)];
        if(!card)return <p>No other memes to rate this round.</p>;
        const rated=view.ratings?.[card.id];
        return <section className="panel rating-panel"><div className="rating-head"><span>MEME {cardIndex+1} / {ballot.length}</span><span>{Object.keys(view.ratings??{}).length} rated</span></div>
        <Meme template={card.template??view.template} setup={card.setup} punch={card.punch}/>
        <div className="rating-buttons" role="group" aria-label="Rate this meme">{([-1,0,1] as Reaction[]).map(r=><button className="secondary" aria-pressed={rated===r} disabled={rated!==undefined||remaining===0||lost||pending} key={r} onClick={()=>action('rate',card.id,{reaction:r})}><span aria-hidden="true">{r===-1?'👎':r===0?'😐':'😂'}</span> {r===-1?'Not for me':r===0?'Neutral':'Funny'}</button>)}</div>
        <div className="rating-nav"><button className="quiet" disabled={cardIndex===0} onClick={()=>setCardIndex(i=>i-1)}>← Previous</button>
        {settings.buddy&&<button className="quiet" aria-pressed={view.buddy===card.id} disabled={Boolean(view.buddy)||pending||lost||remaining===0} onClick={()=>action('buddy',card.id)}>✦ {view.buddy===card.id?'Spotlight picked':'Spotlight'}</button>}
        <button className="quiet" disabled={cardIndex>=ballot.length-1} onClick={()=>setCardIndex(i=>i+1)}>Next →</button></div>
        {settings.buddy&&<p className="fine">Spotlight earns half of the selected meme’s score, positive or negative.</p>}
        </section>;
      })()}
      {view.phase==='vote'&&relay&&<>
        <div className="vote-status" role="status">{view.vote?'Vote locked in ✓':'One vote per player.'}</div>
        <div className="ballot ballot-voting">{view.cards?.map(c=><article className="ballot-card" key={c.id}><Meme template={view.template} setup={c.setup} punch={c.punch}/><button className={view.vote===c.id?'secondary chosen':'secondary'} disabled={c.isMine||Boolean(view.vote)||pending||lost||remaining===0} onClick={()=>action('vote',c.id)}>{c.isMine?'Your meme':view.vote===c.id?'Voted ✓':'Vote for this'}</button></article>)}</div>
      </>}
      {view.phase==='reveal'&&<>
        {view.skipped&&<div className="vote-status">Voting skipped. At least two memes are needed to award points.</div>}
        {view.reveal?.length===0?<p>No punchlines were submitted this round.</p>:<RevealSequence entries={view.reveal??[]} render={(c,chip)=><Details entry={c} template={view.template} classic={!relay} chip={chip}/>} tally={c=>settings.mode==='relaxed'?null:relay?{value:c.votes??0,label:(c.votes??0)===1?'vote':'votes'}:{value:c.score??0,label:'pts'}}/>}
      </>}
      {view.phase==='final'&&(()=>{
        const ranked=[...view.players].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
        const scored=settings.mode!=='relaxed'&&(ranked.some(p=>p.score!==0)||(!relay&&Boolean(view.history?.some(entries=>entries.some(e=>e.ratings)))));
        const winners=ranked.filter(p=>p.score===ranked[0]?.score);
        const highlights=(view.history??[]).flatMap((entries,i)=>entries.map(entry=>({entry,template:entry.template??view.historyTemplates?.[i]??view.template}))).sort((a,b)=>(b.entry.score??b.entry.votes)-(a.entry.score??a.entry.votes));
        const highlight=highlights[0];
        return <div className="final-grid"><section className="panel"><div className="eyebrow">{settings.mode==='relaxed'?'THE SHOWCASE':!scored?'NO VOTES CAST':winners.length>1?'SHARED WIN':'THE WINNER'}</div><h2>{settings.mode==='relaxed'?'Just for laughs.':scored?winners.map(p=>p.name).join(' · '):'No winner this time.'}</h2>
          {settings.mode!=='relaxed'&&<ol className="leaderboard">{ranked.map(p=><li key={p.id}><span>{ranked.findIndex(q=>q.score===p.score)+1}</span><b>{p.name}</b><strong>{p.score} {p.score===1?'pt':'pts'}</strong></li>)}</ol>}
          <details className="recap"><summary>Round-by-round votes</summary>{view.history?.map((items,i)=><div key={i}><b>Round {i+1}</b>{items.length?items.map(c=><p key={c.id}>{c.punchAuthor}: {relay?c.votes+' '+(c.votes===1?'vote':'votes'):settings.mode==='relaxed'?'Showcase':(c.score??0)+' pts'}<br/><span className="muted">{c.setup} / {c.punch}</span> <button className="quiet save-small" aria-label={'Save meme by '+c.punchAuthor+' from round '+(i+1)} onClick={()=>void saveMeme(c.template??view.historyTemplates?.[i]??view.template,c)}>Save PNG</button></p>):<p>No submissions.</p>}</div>)}</details>
        </section><section className="panel"><div className="eyebrow">RUN IT BACK?</div><h2>Same friends. New jokes.</h2>{view.you===view.host?<><button className="primary" disabled={playerCount<minimum||lost||pending} onClick={()=>action('start')}>Start rematch <Arrow/></button>{playerCount<minimum&&<p className="fine">{minimum} connected players are needed.</p>}<button className="quiet" disabled={pending||lost} onClick={()=>action('lobby')}>Back to lobby</button></>:<p>Waiting for your host to start a rematch.</p>}
        {highlight&&<div className="keepsake"><div className="eyebrow">{scored?'MATCH HIGHLIGHT':'FROM THIS MATCH'}</div><Meme template={highlight.template} setup={highlight.entry.setup} punch={highlight.entry.punch}/><button className="secondary" onClick={()=>void saveMeme(highlight.template,highlight.entry)}>Save highlight PNG</button><button className="quiet" onClick={()=>saveCollection(highlight.template,highlight.entry)}>Save to collection</button><p className="fine">The PNG contains the art and captions, not player names or the invite.</p></div>}
        {saveStatus&&<p className="fine" role="status">{saveStatus}</p>}
        <div className="divider"/><form onSubmit={saveFeedback}><label htmlFor="feedback">WHICH SETUP AND PUNCHLINE DO YOU REMEMBER?</label><textarea id="feedback" disabled={feedbackSaved} maxLength={240} value={memory} onChange={e=>setMemory(e.target.value)} rows={2} placeholder="Optional playtest note"/><button className="secondary" disabled={feedbackSaved||!memory.trim()}>{feedbackSaved?'Saved on this device ✓':'Save note on this device'}</button><p className="fine">This answer stays on your device. Share it with your playtest host if you want.</p></form>
        </section></div>;
      })()}
    </main>}
    <footer><span>CAPTION RELAY <span className="muted">/ PARTY PLATFORM</span></span><span>GOOD JOKES TRAVEL.</span></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
