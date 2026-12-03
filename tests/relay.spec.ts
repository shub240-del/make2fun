import {test,expect,type Browser,type BrowserContext,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {Client,type Room} from '@colyseus/sdk';
import {ABI,type View} from '../src/protocol.js';

const base=`http://127.0.0.1:${process.env.TEST_PORT||3184}`;
async function enter(browser:Browser,name:string,contexts:BrowserContext[],link=base,mobile=false){
  const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,permissions:['clipboard-read','clipboard-write']});
  contexts.push(c);
  const p=await c.newPage();
  await p.goto(mobile&&link.includes('#join=')?base:link);
  if(mobile&&link.includes('#join=')){
    await p.getByRole('button',{name:'Join with code or link'}).click();
    await p.getByLabel('FRIEND’S CODE OR INVITE LINK').fill(link);
    await p.getByRole('button',{name:'Use code or link'}).click();
  }
  await p.getByLabel('YOUR NICKNAME').fill(name);
  if(!link.includes('#join='))await p.getByLabel('STARTING MODE').selectOption('relay');
  await p.getByRole('button',{name:link.includes('#join=')?'Join room':'Create private room'}).click();
  return p;
}
const H=(p:Page,name:string)=>p.getByRole('heading',{name,exact:true});
async function write(p:Page,phase:'setup'|'punchline',line:string){
  await p.getByRole('textbox',{name:phase==='setup'?'SETUP LINE':'PUNCHLINE',exact:true}).fill(line);
  await p.getByRole('button',{name:'Lock '+phase}).click();
  await expect(p.getByRole('button',{name:'Submitted ✓'})).toBeVisible();
}
test('three independent browsers: complete match, fallbacks, anonymity, scoring, reconnect and shared-win rematch',async({browser})=>{
  const ctxs:BrowserContext[]=[];
  try {
    const a=await enter(browser,'Ari',ctxs);
    await expect(H(a,'The green room')).toBeVisible();
    await expect(a.getByRole('button',{name:'Start match'})).toBeDisabled();
    await a.getByRole('button',{name:'Copy invite link'}).click();
    await expect(a.getByRole('button',{name:'Link copied ✓'})).toBeVisible();
    const link=await a.evaluate(()=>navigator.clipboard.readText());
    expect(link).toBe(a.url());
    const [b,c]=await Promise.all([enter(browser,'Bo',ctxs,link,true),enter(browser,'Cam',ctxs,link)]);
    await expect(a.getByRole('heading',{name:'3 / 8 connected'})).toBeVisible();
    await expect(b.getByRole('button',{name:'Start match'})).toHaveCount(0);
    await expect(b.getByRole('status')).toHaveText('Waiting for the host to start.');
    await a.getByRole('button',{name:'Start match'}).click();
    const all=[a,b,c];
    await Promise.all(all.map(p=>expect(H(p,'Set the scene.')).toBeVisible()));
    const urls=await Promise.all(all.map(p=>p.locator('.meme img').getAttribute('src')));
    expect(new Set(urls).size).toBe(1);
    expect(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await b.getByRole('textbox',{name:'SETUP LINE',exact:true}).fill('A saved unsent draft');
    await b.reload();
    await expect(b.getByRole('textbox',{name:'SETUP LINE',exact:true})).toHaveValue('A saved unsent draft');
    await Promise.all([write(a,'setup','Ari opened the wrong door'),write(b,'setup','Bo packed one tiny snack'),write(c,'setup','Cam called a team meeting')]);
    await Promise.all(all.map(p=>expect(H(p,'Land the punchline.')).toBeVisible()));
    const assignments=await Promise.all(all.map(p=>p.locator('blockquote').textContent()));
    expect(new Set(assignments).size).toBe(3);
    expect(assignments[0]).not.toContain('Ari');
    expect(assignments[1]).not.toContain('Bo');
    expect(assignments[2]).not.toContain('Cam');
    await Promise.all([write(a,'punchline','Ari punch'),write(b,'punchline','Bo punch'),write(c,'punchline','Cam punch')]);
    await b.reload();
    await expect(b.getByRole('textbox',{name:'PUNCHLINE',exact:true})).toHaveValue('Bo punch');
    await Promise.all(all.map(p=>expect(H(p,'What made you laugh?')).toBeVisible()));
    await expect(b.getByRole('button',{name:'Your meme'})).toBeDisabled();
    await expect(b.locator('.credit')).toHaveCount(0);
    await Promise.all(all.map((p,i)=>p.locator('article',{hasText:['Bo punch','Cam punch','Ari punch'][i]}).getByRole('button',{name:'Vote for this'}).click()));
    await expect(b.getByRole('status')).toContainText('Vote locked');
    await b.reload();
    await expect(b.getByRole('button',{name:'Voted ✓'})).toBeVisible();
    await expect(H(a,'Meet the writers.')).toBeVisible();
    for(const name of ['Ari','Bo','Cam']) await expect(a.locator('article',{hasText:name+' punch'}).locator('.credit')).toContainText('1 vote');
    await expect(H(a,'Set the scene.')).toBeVisible();
    await expect(H(a,'Land the punchline.')).toBeVisible();
    await expect(a.locator('blockquote')).not.toBeEmpty();
    await write(a,'punchline','Only one meme');
    await expect(H(a,'Meet the writers.')).toBeVisible();
    await expect(a.getByText('Voting skipped.',{exact:false})).toBeVisible();
    await expect(a.locator('.credit')).toContainText('Prompt bank');
    await expect(H(a,'Set the scene.')).toBeVisible();
    await expect(H(a,'Land the punchline.')).toBeVisible();
    await expect(H(a,'Meet the writers.')).toBeVisible();
    await expect(a.getByText('No punchlines were submitted this round.')).toBeVisible();
    await expect(H(a,'That’s a wrap.')).toBeVisible();
    await expect(a.getByText('SHARED WIN',{exact:true})).toBeVisible();
    expect(await a.locator('.leaderboard strong').allTextContents()).toEqual(['1 pt','1 pt','1 pt']);
    const [download]=await Promise.all([a.waitForEvent('download'),a.getByRole('button',{name:'Save highlight PNG'}).click()]);
    expect(download.suggestedFilename()).toMatch(/^caption-relay-.*\.png$/);
    const png=await readFile(await download.path());
    expect(png.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1280,840]);
    await a.getByLabel('WHICH SETUP AND PUNCHLINE DO YOU REMEMBER?').fill('The tiny snack');
    await a.getByRole('button',{name:'Save note on this device'}).click();
    await expect(a.getByRole('button',{name:'Saved on this device ✓'})).toBeDisabled();
    await a.getByRole('button',{name:'Start rematch'}).click();
    await expect(H(b,'Set the scene.')).toBeVisible();
    await expect(b.getByText('ROUND 1 OF 3')).toBeVisible();
    await a.close();
    const old=await b.evaluate(()=>JSON.parse(localStorage.getItem('caption-relay.active')!));
    // A new, unrelated browser is rejected even with the link after the match starts.
    const visitor=await enter(browser,'Visitor',ctxs,link);
    await expect(visitor.getByRole('alert')).toContainText(/locked|could not|failed/i);
    expect(old.token).toMatch(/^[\w-]{32}$/);
  }finally{await Promise.all(ctxs.map(c=>c.close()));}
});
function observe(r:Room){
  let view:View|undefined;let rejection='';
  r.onMessage('seat',()=>{});r.onMessage('accepted',()=>{});
  r.onMessage('view',(v:View)=>{view=v;});
  r.onMessage('rejected',({message}:{message:string})=>{rejection=message;});
  r.send('sync');
  return {get view(){return view!;},get rejection(){return rejection;},act(kind:string,args:Record<string,unknown>={}){if(!view)throw Error('No view');rejection='';r.send('action',{kind,match:view.match,round:view.round,...args});}};
}
test('websocket edge cases: invite and capacity, authority, anonymous payload and illegal votes, host handoff',async()=>{
  const net=new Client(base);
  const rooms:Room[]=[];
  const keep=(r:Room)=>{r.reconnection.enabled=false;rooms.push(r);return observe(r);};
  try {
    const h=await net.create(ABI,{name:'Host'});const a=keep(h);
    await expect.poll(()=>a.view?.phase).toBe('lobby');
    a.act('start');await expect.poll(()=>a.rejection).toMatch(/three/);
    const invite=a.view.invite;
    await expect(net.joinById(h.roomId,{name:'Fake',invite:'wrong'})).rejects.toThrow();
    for(let i=0;i<7;i++) keep(await net.joinById(h.roomId,{name:'Fill '+i,invite}));
    await expect.poll(()=>a.view.players.length).toBe(8);
    await expect(net.joinById(h.roomId,{name:'Ninth',invite})).rejects.toThrow();
    const r=await net.create(ABI,{name:'Anchor'}); const host=keep(r);
    await expect.poll(()=>host.view?.phase).toBe('lobby');
    const b=keep(await net.joinById(r.roomId,{name:'Pilot',invite:host.view.invite}));
    const c=keep(await net.joinById(r.roomId,{name:'Crew',invite:host.view.invite}));
    await expect.poll(()=>c.view?.players.length).toBe(3);
    b.act('start');await expect.poll(()=>b.rejection).toMatch(/Only the host/);
    host.act('start');
    await expect.poll(()=>b.view.phase).toBe('setup');
    host.act('setup',{text:'The first line'});b.act('setup',{text:'The second line'});c.act('setup',{text:'The third line'});
    await expect.poll(()=>b.view.phase).toBe('punch');
    expect(Object.keys(b.view).filter(k=>/assign|setup|entry/i.test(k))).toEqual(['assigned']);
    b.act('setup',{text:'Too late'});await expect.poll(()=>b.rejection).toMatch(/closed/);
    b.act('punch',{text:'This is mine'});c.act('punch',{text:'Another punch'});
    await r.leave();
    await expect.poll(()=>b.view.host).toBe(b.view.you);
    await expect.poll(()=>b.view.phase).toBe('vote');
    expect(Object.keys(b.view.cards![0]).sort()).toEqual(['id','isMine','punch','setup']);
    const mine=b.view.cards!.find(x=>x.isMine)!;
    const other=b.view.cards!.find(x=>!x.isMine)!;
    b.act('vote',{id:mine.id});await expect.poll(()=>b.rejection).toMatch(/another player/);
    b.act('vote',{id:other.id});await expect.poll(()=>b.view.vote).toBe(other.id);
    b.act('vote',{id:other.id});await expect.poll(()=>b.rejection).toMatch(/already locked/);
    await expect.poll(()=>b.view.phase).toBe('reveal');
    expect(b.view.reveal?.[0].votes).toBe(1);
    b.act('vote',{id:other.id});await expect.poll(()=>b.rejection).toMatch(/closed/);
  } finally {await Promise.allSettled(rooms.filter(r=>r.connection?.isOpen).map(r=>r.leave()));}
});
