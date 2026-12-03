import {randomBytes} from 'node:crypto';
import {MODES, type Settings} from '../src/protocol.js';
const alphabet='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function roomCode(){return Array.from(randomBytes(8),b=>alphabet[b%alphabet.length]).join('');}
export function isCode(s:string){return /^[23456789A-HJKMNP-Z]{8}$/.test(s);}
export function updateSettings(current:Settings,input:unknown,occupancy:number):Settings {
  if(!input||typeof input!=='object')throw Error('Invalid room settings.');
  const x=input as Partial<Settings>;
  const mode=x.mode??current.mode;
  const limit=x.limit??current.limit;
  const rounds=x.rounds??current.rounds;
  const writeSeconds=x.writeSeconds??current.writeSeconds;
  if(typeof mode!=='string'||!Object.hasOwn(MODES,mode)||!Number.isInteger(limit)||limit<2||limit>(mode==='relay'?8:30)||limit<occupancy||!Number.isInteger(rounds)||rounds<1||rounds>5||!Number.isInteger(writeSeconds)||writeSeconds<30||writeSeconds>300)throw Error('Choose a supported mode, 2–30 seats (8 in Relay), 1–5 rounds, and 30–300 seconds.');
  for(const b of ['family','listed','chat','buddy'] as const)
    if(x[b]!==undefined&&typeof x[b]!=='boolean')throw Error('Invalid room option.');
  return {mode,limit,rounds,writeSeconds,family:x.family??current.family,listed:x.listed??current.listed,chat:x.chat??current.chat,buddy:x.buddy??current.buddy};
}
export function filterText(s:string,enabled:boolean){
  // This intentionally conservative English blocklist is not a safety guarantee.
  return enabled?s.replace(/\b(?:fuck(?:er|ing)?|shit(?:ty)?|bitch(?:es)?|asshole(?:s)?|motherfucker(?:s)?|dick(?:s)?)\b/giu,w=>'•'.repeat(w.length)):s;
}
