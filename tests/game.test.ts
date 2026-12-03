import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game,clean} from '../server/game.js';
import type {Command} from '../src/protocol.js';
function lobby(n=3) {
  const g=new Game('test-room','test-invite');
  const seats=Array.from({length:n},(_,i)=>g.join('c'+i,null,'Player '+i,999));
  const act=(i:number,kind:Command['kind'],data:Partial<Command>={},now=1000)=>g.command('c'+i,{kind,match:g.match,round:g.round,...data},now);
  return {g,seats,act};
}
test('exact production deadlines, one-to-one derangement, deadline and match validation',()=>{
  const {g,seats,act}=lobby(8);act(0,'start');
  assert.equal(g.deadline,21000);
  for(let i=0;i<8;i++) act(i,'setup',{text:'Line '+i},20999);
  assert.throws(()=>act(3,'setup',{text:'Another'},20999),/already/);
  assert.throws(()=>act(3,'setup',{text:'Late'},21000),/closed/);
  assert.equal(g.tick(20999),false);
  g.tick(21000);
  assert.equal(g.deadline,56000);
  const assigned=seats.map(s=>g.view(s,21000).assigned);
  assert.equal(new Set(assigned).size,8);
  assert(assigned.every((v,i)=>v!=='Line '+i));
  for(let i=0;i<8;i++) act(i,'punch',{text:'Punch '+i},55599);
  g.tick(56000);
  assert.equal(g.deadline,76000);
  assert.throws(()=>act(2,'vote',{match:99}),/round has closed/);
  assert.equal(g.view(seats[0],56000).cards?.length,8);
  g.tick(76000);assert.equal(g.deadline,86000);
  g.tick(86000);assert.equal(g.round,2);assert.equal(g.deadline,106000);
});
test('missing entries, fallback bank, and full three-round bound',()=>{
  const {g,seats,act}=lobby();act(0,'start');g.tick(21000);
  assert(seats.every(p=>g.view(p,21000).assigned));
  act(0,'punch',{text:'Only punch'},22000);
  g.tick(56000);assert.equal(g.phase,'reveal');
  assert.equal(g.view(seats[0],56000).skipped,true);
  assert.equal(g.view(seats[0],56000).reveal?.[0].setupAuthor,'Prompt bank');
  assert.equal(g.view(seats[0],56000).reveal?.[0].votes,0);
  g.tick(256000);assert.equal(g.phase,'final');assert.equal(g.history.length,3);
  assert.deepEqual(seats.map(s=>s.score),[0,0,0]);
  act(0,'start',{},260000);
  assert.equal(g.match,2);assert.equal(g.round,1);assert.equal(g.history.length,0);
});
test('locked seats, reconnect within grace, then host transfer while clock runs',()=>{
  const {g,seats,act}=lobby(); act(0,'start');
  g.drop('c0',3000);g.tick(7000);
  assert.equal(g.host,seats[0].id);
  assert.throws(()=>g.join('new','fake','Outsider',7100),/locked/);
  assert.equal(g.join('back',seats[0].token,'',7200).id,seats[0].id);
  g.drop('back',8000);
  g.tick(20000);assert.equal(g.host,seats[1].id);
  g.tick(21000);assert.equal(g.phase,'punch');
  const p=g.join('back-again',seats[0].token,'',22000);
  assert.equal(p.id,seats[0].id);assert.equal(g.host,seats[1].id);
  assert.throws(()=>act(0,'punch',{text:'From stale socket'},23000),/Invalid player/);
});
test('minimum and cap, trimming, control-character removal and bounds',()=>{
  const {g,act}=lobby(2);
  assert.throws(()=>act(0,'start'),/three/);
  assert.throws(()=>act(1,'start'),/Only the host/);
  const full=lobby(8).g;
  assert.throws(()=>full.join('ninth',null,'Ninth',1000),/full/);
  assert.equal(clean('  hi\n\u0000 world  ',20),'hi world');
  assert.equal(clean('a'.repeat(101),100),'');
});
test('round handoffs are one-to-one with distinct art per match',()=>{
  const {g,seats,act}=lobby(8);act(0,'start');
  assert.equal(new Set(g.order).size,3);
  for(let i=0;i<8;i++)act(i,'setup',{text:'Setup '+i});
  assert.equal(g.view(seats[3],1050).submittedCount,8);
  assert.equal(g.view(seats[3],1050).rosterSize,8);
  g.tick(21000);
  assert.equal(new Set(seats.map(s=>g.view(s,21000).assigned)).size,8);
  g.tick(256000);
  assert.deepEqual(g.view(seats[0],256000).historyTemplates,g.order);
});
