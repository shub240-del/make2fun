import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../server/game.js';
import {isCode,roomCode} from '../server/party.js';
import type {Command,Settings} from '../src/protocol.js';
function room(){
  const g=new Game('room','invite',1,12000,'TEST2345');
  const a=g.join('a',null,'Ada',1000,2),b=g.join('b',null,'Ben',1000,3);
  const act=(who:string,kind:Command['kind'],data:Partial<Command>={},now=2000)=>g.command(who,{kind,match:g.match,round:g.round,...data},now);
  const config=(settings:Partial<Settings>)=>act('a','settings',{settings});
  return {g,a,b,act,config};
}
test('classic uses per-player art; anonymous per-entry votes, negative score, spotlight, and round reset',()=>{
  const {g,a,b,act,config}=room();
  config({mode:'normal',rounds:1,writeSeconds:30});
  act('a','start');assert.equal(g.phase,'caption');assert.notEqual(g.view(a,2000).template,g.view(b,2000).template);
  act('a','caption',{top:'One caption'});act('b','caption',{bottom:'Two'});
  const other=g.view(b,2000);
  assert.equal(other.draftTop,'');assert.equal(other.draftBottom,'Two');assert.equal(other.cards,undefined);
  g.tick(32000);assert.equal(g.phase,'vote');assert.equal(g.stageSeconds,22);
  const ballotA=g.view(a,32000).cards!;
  assert(ballotA.every(card=>!Object.hasOwn(card,'punchAuthor')&&!Object.hasOwn(card,'writer')));
  const mine=ballotA.find(c=>c.isMine)!,theirs=ballotA.find(c=>!c.isMine)!;
  assert.throws(()=>act('a','rate',{id:mine.id,reaction:1},32001),/another/);
  act('a','rate',{id:theirs.id,reaction:1},32002);
  assert.throws(()=>act('a','rate',{id:theirs.id,reaction:0},32003),/already rated/);
  act('a','buddy',{id:theirs.id},32004);
  act('b','rate',{id:mine.id,reaction:-1},32005);
  assert.deepEqual(g.view(b,32007).ratings,{[mine.id]:-1});
  g.tick(54000);assert.equal(g.phase,'reveal');assert.equal(a.score,-.5);assert.equal(b.score,1);
  g.tick(69000);assert.equal(g.phase,'final');act('a','lobby',{},69001);assert.equal(g.phase,'lobby');
  act('a','start',{},69003);assert.equal(g.match,2);assert.equal(a.score,0);
});
test('topics and same image vary independently; relaxed mode never awards scores',()=>{
  for(const mode of ['topics','same','relaxed'] as const){
    const {g,a,b,act,config}=room();config({mode,rounds:2,writeSeconds:30});act('a','start');
    assert.equal(g.view(a,2000).template===g.view(b,2000).template,mode!=='topics');
    assert.equal(Boolean(g.view(a,2000).topic),mode==='topics');
    act('a','caption',{top:'First'});act('b','caption',{top:'Second'});
    g.tick(32000);
    assert.equal(g.phase,mode==='relaxed'?'reveal':'vote');
    assert.equal(a.score+b.score,0);
  }
});
test('bounded settings, host-only moderation, and basic filter',()=>{
  const {g,b,act,config}=room();
  assert.throws(()=>act('b','settings',{settings:{listed:true}}),/Only the host/);
  assert.throws(()=>config({limit:31}),/seats/);
  assert.throws(()=>config({limit:10}),/8 in Relay/);
  assert.throws(()=>config({mode:'normal',rounds:0}),/rounds/);
  config({mode:'normal',limit:30,listed:true,family:true});
  act('b','chat',{text:'oh shit'});
  assert.equal(g.chat[0].text,'oh ••••');
  assert.throws(()=>act('b','chat',{text:'Another'},2400),/Wait/);
  act('a','kick',{id:b.id});
  assert.throws(()=>g.join('again',b.token,'Ben',5000),/removed/);
  assert(isCode(roomCode()));
});
