import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {AVATARS, CAPTION_MAX, DEFAULT_SETTINGS, MODES, TEMPLATES, type ChatLine,type Meme,type Mode,type Settings} from './protocol.js';
import {downloadMeme} from './keepsake.js';

export function AvatarPicker({value,onChange}:{value:number;onChange:(i:number)=>void}){
  return <div className="avatar-grid" aria-label="Choose an avatar">{AVATARS.map((a,i)=><button className="avatar-choice" type="button" aria-label={'Avatar '+(i+1)+' '+a} aria-pressed={i===value} key={a} onClick={()=>onChange(i)}>{a}</button>)}</div>;
}
export function RoomSettings({settings,host,occupied,onSave,disabled}:{settings:Settings;host:boolean;occupied:number;onSave:(s:Settings)=>void;disabled:boolean}){
  const [draft,set]=useState(settings);
  useEffect(()=>{set(settings);},[settings.mode,settings.rounds,settings.limit,settings.writeSeconds,settings.family,settings.listed,settings.chat,settings.buddy]);
  if(!host)return <section className="panel room-settings"><div className="eyebrow">HOUSE RULES</div><h2>{MODES[settings.mode].name}</h2><p>{MODES[settings.mode].text}</p><p className="fine">{settings.limit} seats · {settings.mode==='relay'?3:settings.rounds} rounds{settings.mode!=='relay'?' · '+settings.writeSeconds+'s to caption':''}</p></section>;
  return <section className="panel room-settings"><div className="eyebrow">YOU’RE THE HOST</div><h2>Pick the game.</h2>
    <div className="mode-grid" role="group" aria-label="Mode">{(Object.entries(MODES) as [Mode,(typeof MODES)[Mode]][]).map(([k,m])=><button type="button" className="mode-option" aria-pressed={draft.mode===k} disabled={k==='relay'&&occupied>8} key={k} onClick={()=>set({...draft,mode:k,limit:k==='relay'&&occupied<=8?8:Math.max(draft.limit,occupied)})}><strong>{m.name}</strong><span>{m.text}</span></button>)}</div>
    <form onSubmit={e=>{e.preventDefault();onSave(draft);}}>
      <div className="settings-grid"><label>SEATS<input type="number" min={Math.max(2,occupied)} max={draft.mode==='relay'?8:30} value={draft.limit} onChange={e=>set({...draft,limit:Number(e.target.value)})} required/></label>
      <label>ROUNDS<input type="number" min={1} max={5} disabled={draft.mode==='relay'} value={draft.mode==='relay'?3:draft.rounds} onChange={e=>set({...draft,rounds:Number(e.target.value)})} required/></label>
      <label>CAPTION SECONDS<input type="number" min={30} max={300} disabled={draft.mode==='relay'} value={draft.writeSeconds} onChange={e=>set({...draft,writeSeconds:Number(e.target.value)})} required/></label></div>
      <div className="toggle-grid">
      <label><input type="checkbox" checked={draft.family} onChange={e=>set({...draft,family:e.target.checked})}/> Basic word filter</label>
      <label><input type="checkbox" checked={draft.listed} onChange={e=>set({...draft,listed:e.target.checked})}/> List for this private community</label>
      <label><input type="checkbox" checked={draft.chat} onChange={e=>set({...draft,chat:e.target.checked})}/> Lobby chat</label>
      <label><input type="checkbox" checked={draft.buddy} disabled={draft.mode==='relay'||draft.mode==='relaxed'} onChange={e=>set({...draft,buddy:e.target.checked})}/> Spotlight bonus</label></div>
      <button className="secondary" disabled={disabled||JSON.stringify(draft)===JSON.stringify(settings)}>Save room settings</button>
    </form>
  </section>;
}
export function LobbyChat({lines,onSend,disabled}:{lines:ChatLine[];onSend:(text:string)=>void;disabled:boolean}){
  const [line,set]=useState('');
  return <section className="panel lobby-chat"><div className="eyebrow">GROUP CHAT</div><h2>Say hi.</h2>
    <div className="chat-lines" role="log" aria-label="Recent chat">{lines.length?lines.map(l=><p key={l.id}><span aria-hidden="true">{AVATARS[l.avatar]}</span> <b>{l.name}</b> {l.text}</p>):<p>Nothing said yet.</p>}</div>
    <form onSubmit={e=>{e.preventDefault();if(!disabled&&line.trim()){onSend(line.trim());set('');}}}><label htmlFor="lobby-chat">MESSAGE</label><div className="chat-input"><input id="lobby-chat" maxLength={180} value={line} onChange={e=>set(e.target.value)} placeholder="Keep it friendly"/><button className="secondary" disabled={disabled||!line.trim()}>Send</button></div></form>
  </section>;
}

type Saved={id:string;template:number;setup:string;punch:string;image?:string};
const collectionKey='caption-relay.collection.v3';
function contents():Saved[]{try {const x=JSON.parse(localStorage.getItem(collectionKey)??'[]');return Array.isArray(x)?x:[];}catch{return [];}}
export function collect(template:number,entry:Meme,image?:string){
  const items=contents().filter(x=>x.id!==entry.id);
  const next=[{id:entry.id,template,setup:entry.setup,punch:entry.punch,image},...items].slice(0,40);
  while(next.length>1&&JSON.stringify(next).length>1_500_000)next.pop();
  localStorage.setItem(collectionKey,JSON.stringify(next));
}
export function Studio({render,onClose}:{render:(template:number,setup:string,punch:string,image?:string)=>ReactNode;onClose:()=>void}){
  const [tab,setTab]=useState<'create'|'saved'>('create'),[art,setArt]=useState(0),[top,setTop]=useState(''),[bottom,setBottom]=useState(''),[saved,setSaved]=useState(contents),[query,setQuery]=useState(''),[pick,setPick]=useState(''),[status,setStatus]=useState('');
  const [custom,setCustom]=useState<string>();
  async function useImage(file:File|undefined){
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){setStatus('Choose a PNG, JPEG or WebP under 8 MB.');return;}
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=url;await img.decode();
      if(img.naturalWidth*img.naturalHeight>25_000_000)throw Error();
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=420;
      const ctx=canvas.getContext('2d');if(!ctx)throw Error();
      ctx.fillStyle='#221c2a';ctx.fillRect(0,0,640,420);
      const ratio=Math.min(640/img.naturalWidth,420/img.naturalHeight);
      const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio;ctx.drawImage(img,(640-w)/2,(420-h)/2,w,h);
      setCustom(canvas.toDataURL('image/jpeg',.76));setStatus('Image is ready. It stays on this device.');
    }catch{setStatus('Could not read that image. Try a smaller photo.');}
    finally{URL.revokeObjectURL(url);}
  }
  const entry={id:'draft-'+Date.now(),setup:top.trim(),punch:bottom.trim()};
  async function png(t:number,m:Meme,img?:string){try {await downloadMeme(t,m,img);setStatus('PNG ready.');}catch{setStatus('Could not export this image.');}}
  return <main className="game studio"><button className="quiet" onClick={onClose}>← Back to play</button><div className="eyebrow">THE CAPTION LAB</div><h1>Meme Studio.</h1><p>Make one for fun, or revisit the memes you saved on this device.</p>
    <div className="studio-tabs"><button className="secondary" aria-pressed={tab==='create'} onClick={()=>setTab('create')}>Create</button><button className="secondary" aria-pressed={tab==='saved'} onClick={()=>setTab('saved')}>My collection ({saved.length})</button></div>
    {tab==='create'?<div className="lobby-grid"><section className="panel"><label htmlFor="studio-pick">TEMPLATE <span className="muted">· {TEMPLATES.length} ORIGINALS</span></label><input id="studio-pick" type="search" placeholder="Name or vibe…" value={pick} onChange={e=>setPick(e.target.value)}/><div className="template-grid" role="radiogroup" aria-label="Meme template">{TEMPLATES.map((m,i)=>[m,i] as const).filter(([m])=>(m.title+' '+m.vibe).toLowerCase().includes(pick.trim().toLowerCase())).map(([m,i])=><button type="button" role="radio" aria-checked={!custom&&art===i} key={m.id} className={!custom&&art===i?'template-chip chosen':'template-chip'} onClick={()=>{setArt(i);setCustom(undefined);}}><img src={'/memes/'+m.id+'.svg'} alt="" loading="lazy" draggable="false"/><b>{m.title}</b><span>{m.vibe}</span></button>)}</div>{TEMPLATES.filter(m=>(m.title+' '+m.vibe).toLowerCase().includes(pick.trim().toLowerCase())).length===0&&<p className="fine">No template with that vibe yet.</p>}<label htmlFor="studio-image">OR ADD A LOCAL IMAGE</label><input id="studio-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void useImage(e.target.files?.[0]);}}/>{custom&&<button className="quiet" onClick={()=>setCustom(undefined)}>Use bundled template</button>}<label htmlFor="studio-top">TOP CAPTION</label><textarea id="studio-top" rows={2} maxLength={CAPTION_MAX} value={top} onChange={e=>setTop(e.target.value)}/><label htmlFor="studio-bottom">BOTTOM CAPTION</label><textarea id="studio-bottom" rows={2} maxLength={CAPTION_MAX} value={bottom} onChange={e=>setBottom(e.target.value)}/><div className="actions"><button className="secondary" disabled={!entry.setup&&!entry.punch} onClick={()=>void png(art,entry,custom)}>Download PNG</button><button className="secondary" disabled={!entry.setup&&!entry.punch} onClick={()=>{try{collect(art,entry,custom);setSaved(contents());setStatus('Saved in this browser.');}catch{setStatus('Storage unavailable.');}}}>Save to collection</button></div></section><section>{render(art,top,bottom,custom)}</section></div>:<>
      <label htmlFor="gallery-search">SEARCH SAVED CAPTIONS</label><input id="gallery-search" type="search" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="ballot gallery">{saved.filter(x=>(x.setup+' '+x.punch).toLowerCase().includes(query.toLowerCase())).map(m=><article className="ballot-card" key={m.id}>{render(m.template,m.setup,m.punch,m.image)}<div className="actions"><button className="secondary" onClick={()=>void png(m.template,m,m.image)}>Download</button><button className="quiet" onClick={()=>{try{localStorage.setItem(collectionKey,JSON.stringify(saved.filter(s=>s.id!==m.id)));setSaved(contents());}catch{setStatus('Storage unavailable.');}}}>Remove</button></div></article>)}</div>
      {!saved.length&&<p className="fine">No memes saved on this device yet.</p>}
    </>}
    {status&&<p className="fine" role="status">{status}</p>}
  </main>;
}
