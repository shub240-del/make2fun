import {expect,test} from '@playwright/test';
test('classic: private code, listing, chat, timed editor, blind ratings, showcase save and rematch',async({browser,request})=>{
  const aContext=await browser.newContext({viewport:{width:1100,height:850}});
  const bContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const a=await aContext.newPage(),b=await bContext.newPage();
  try{
    await a.goto('/');await a.getByLabel('YOUR NICKNAME').fill('Cap Host');await a.getByRole('button',{name:'Create private room'}).click();
    await expect(a.getByRole('heading',{name:'1 / 12 connected'})).toBeVisible();
    expect(await (await request.get('/api/rooms')).json()).toEqual({rooms:[]});
    await a.getByLabel('ROUNDS',{exact:true}).fill('1');
    await a.getByLabel('CAPTION SECONDS').fill('30');
    await a.getByLabel('List for this private community').check();
    await a.getByLabel('Basic word filter').check();
    await a.getByRole('button',{name:'Save room settings'}).click();
    await expect(a.getByRole('button',{name:'Save room settings'})).toBeDisabled();
    const code=(await a.getByLabel('Room code').textContent())!;
    await b.goto('/');await b.getByRole('button',{name:'Browse lobbies'}).click();
    await expect(b.getByRole('button',{name:/Classic 1 \/ 12 players/})).toBeVisible();
    await b.getByRole('button',{name:'Join with code or link'}).click();await b.getByLabel('FRIEND’S CODE OR INVITE LINK').fill(code.replace('–','-'));
    await b.getByRole('button',{name:'Use code or link'}).click();await b.getByLabel('YOUR NICKNAME').fill('Guest');
    await b.getByRole('button',{name:'Join room'}).click();
    await expect(a.getByRole('heading',{name:'2 / 12 connected'})).toBeVisible();
    await b.getByLabel('MESSAGE',{exact:true}).fill('oh shit');await b.getByRole('button',{name:'Send',exact:true}).click();
    await expect(a.getByRole('log')).toContainText('oh ••••');
    await a.getByRole('button',{name:'Start match'}).click();
    await Promise.all([a.getByLabel('TOP CAPTION').fill('The first meme'),b.getByLabel('BOTTOM CAPTION').fill('The second meme')]);
    await Promise.all([a.getByRole('button',{name:'Lock meme'}).click(),b.getByRole('button',{name:'Lock meme'}).click()]);
    await expect(a.getByRole('button',{name:'Funny',exact:true})).toBeVisible();
    await expect(a.locator('.rating-panel')).toContainText('The second meme');
    await expect(a.locator('.rating-panel')).not.toContainText('Guest');
    await a.getByRole('button',{name:'Funny',exact:true}).click();await a.getByRole('button',{name:/^✦ Spotlight$/}).click();
    await b.getByRole('button',{name:'Not for me'}).click();
    await expect(a.getByText('THE WINNER')).toBeVisible();
    await expect(a.getByRole('heading',{name:'Guest',exact:true})).toBeVisible();
    await expect(a.locator('.leaderboard strong').first()).toHaveText('1 pt');
    await a.getByRole('button',{name:'Save to collection'}).click();
    await expect(a.getByText('Saved to My collection on this device.')).toBeVisible();
    await a.getByRole('button',{name:'Back to lobby'}).click();
    await expect(b.getByRole('heading',{name:'The green room'})).toBeVisible();
    await a.getByRole('button',{name:'Leave room'}).click();
    await a.getByRole('button',{name:'Meme Studio'}).click();
    await a.getByRole('button',{name:'My collection (1)'}).click();
    await expect(a.locator('.gallery')).toContainText('The second meme');
  }finally{await aContext.close();await bContext.close();}
});

test('studio: a photo stays local and survives in the searchable collection',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Meme Studio'}).click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=60;const p=c.getContext('2d')!;p.fillStyle='#ea6';p.fillRect(0,0,80,60);return c.toDataURL('image/png').split(',')[1];});
  await page.getByLabel('OR ADD A LOCAL IMAGE').setInputFiles({name:'local.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(page.getByRole('status')).toContainText('stays on this device');
  expect(await page.getByRole('img',{name:'Your uploaded template'}).getAttribute('src')).toMatch(/^data:image\/jpeg/);
  await page.getByLabel('TOP CAPTION').fill('Only on this device');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download PNG'}).click();
  expect((await download).suggestedFilename()).toBe('caption-relay-custom.png');
  await page.getByRole('button',{name:'Save to collection'}).click();
  await page.reload();await page.getByRole('button',{name:'Meme Studio'}).click();
  await page.getByRole('button',{name:'My collection (1)'}).click();
  await page.getByLabel('SEARCH SAVED CAPTIONS').fill('only on');
  await expect(page.locator('.gallery')).toContainText('Only on this device');
  await page.getByRole('button',{name:'Remove',exact:true}).click();
  await expect(page.getByText('No memes saved on this device yet.')).toBeVisible();
});

test('private lobby: host removal ends the seat and leaves the room unlisted',async({browser,request})=>{
  const hostCtx=await browser.newContext(),guestCtx=await browser.newContext();
  const host=await hostCtx.newPage(),guest=await guestCtx.newPage();
  try{
    await host.goto('/');await host.getByLabel('YOUR NICKNAME').fill('Door Host');await host.getByRole('button',{name:'Create private room'}).click();
    await expect(host.getByRole('heading',{name:'1 / 12 connected'})).toBeVisible();
    expect(await (await request.get('/api/rooms')).json()).toEqual({rooms:[]});
    await guest.goto(host.url());await guest.getByLabel('YOUR NICKNAME').fill('Door Guest');await guest.getByRole('button',{name:'Join room'}).click();
    await expect(host.getByRole('heading',{name:'2 / 12 connected'})).toBeVisible();
    host.once('dialog',d=>void d.accept());await host.getByRole('button',{name:'Remove',exact:true}).click();
    await expect(host.getByRole('heading',{name:'1 / 12 connected'})).toBeVisible();
    await expect(guest.getByRole('alert')).toContainText('removed your seat');
  }finally{await hostCtx.close();await guestCtx.close();}
});
