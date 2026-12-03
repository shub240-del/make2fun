export const phases = ['lobby', 'setup', 'punch', 'caption', 'vote', 'reveal', 'final'] as const;
export type Phase = typeof phases[number];
export const TEMPLATES = [
  {id:'raccoon', title:'The Midnight Snack', vibe:'caught in the act', alt:'A startled raccoon caught in the refrigerator light'},
  {id:'pigeon', title:'The Status Meeting', vibe:'corporate theatre', alt:'A pigeon in a red tie behind an office desk'},
  {id:'frog', title:'The Backup Plan', vibe:'barely holding on', alt:'A frog in a rain hat on a tiny raft'},
  {id:'hamster', title:'Big Ideas', vibe:'punching above your weight', alt:'A tiny orange hamster at a huge podium'},
  {id:'octopus', title:'On Hold', vibe:'drowning in tabs', alt:'A purple octopus trying to answer four telephones'},
  {id:'cat', title:'Personal Space', vibe:'leave me alone', alt:'A grumpy cat peering from a very small cardboard box'},
  {id:'seagull', title:'Deep Breath', vibe:'building up to a rant', alt:'A seagull on a pier taking a huge breath before shrieking'},
  {id:'capybara', title:'Totally Fine', vibe:'forced smile', alt:'A capybara holding a rigid, unconvincing grin'},
  {id:'duckling', title:'No Comment', vibe:'smug chaos', alt:'A smirking duckling with a bonfire burning behind it'},
  {id:'tortoise', title:'The Fork', vibe:'two paths, no good one', alt:'A tortoise stopped at a signpost where the road splits'},
  {id:'flamingo', title:'Didn’t See It', vibe:'blissfully ignoring', alt:'A flamingo absorbed in its phone while something splashes behind it'},
  {id:'goat', title:'Big Brain Time', vibe:'escalating self-regard', alt:'A goat haloed by glowing rings, extremely pleased with itself'},
] as const;
export type Meme = {id:string; setup:string; punch:string; template?:number};
export type Reveal = Meme & {setupAuthor:string; punchAuthor:string; votes:number; ratings?:number; score?:number};
export type Player = {id:string; name:string; online:boolean; score:number; avatar?:number};
export type View = {
  roomId:string; invite:string; you:string; host:string; players:Player[];
  phase:Phase; round:number; match:number; template:number; deadline:number; now:number;
  setup?:string; punch?:string; assigned?:string; vote?:string;
  cards?: (Meme & {isMine:boolean})[]; reveal?:Reveal[]; history?:Reveal[][]; historyTemplates?:number[];
  settings?:Settings; code?:string; chat?:ChatLine[]; topic?:string; draftTop?:string; draftBottom?:string;
  ratings?:Record<string,Reaction>; buddy?:string; stageSeconds?:number;
  skipped?:boolean; submittedCount?:number; rosterSize?:number;
};
export type PrivateView = {
  invite: string;
  you: string;
  now: number;
  setup?: string;
  punch?: string;
  assigned?: string;
  vote?: string;
  myCardId?: string;
  ratings?: Record<string, Reaction>;
  buddy?: string;
  draftTop?: string;
  draftBottom?: string;
};
export type Command = {kind:'start'|'setup'|'punch'|'caption'|'vote'|'rate'|'buddy'|'settings'|'chat'|'kick'|'avatar'|'lobby'; match:number; round:number; text?:string; id?:string; top?:string; bottom?:string; reaction?:Reaction; settings?:Partial<Settings>; avatar?:number};
export const CAPTION_MAX = 100;
export const ABI = 'caption-relay';

export const MODES = {
  normal:{name:'Classic',text:'Different images. Write the funniest caption.'},
  topics:{name:'Topics',text:'Different images, one theme for everyone.'},
  same:{name:'Same Image',text:'Everyone captions the exact same image.'},
  relaxed:{name:'Relaxed',text:'Create and reveal memes without scores.'},
  relay:{name:'Caption Relay',text:'Write the setup, then finish someone else’s.'},
} as const;
export type Mode=keyof typeof MODES;
export type Settings={mode:Mode;limit:number;rounds:number;writeSeconds:number;family:boolean;listed:boolean;chat:boolean;buddy:boolean};
export const DEFAULT_SETTINGS:Settings={mode:'relay',limit:8,rounds:3,writeSeconds:90,family:false,listed:false,chat:true,buddy:true};
export type Reaction=-1|0|1;
export type ChatLine={id:string;name:string;text:string;avatar:number};
export const AVATARS=['🦝','🐸','🐱','🦄','🐙','🐼','🦊','🐥','👾','🍄','🐹','🐧'];
export const TOPICS=['A group chat out of control','The least helpful coworker','When the plan changes','Someone said “quick meeting”','An unreasonable amount of confidence','A very normal family dinner','When the Wi-Fi goes out','The worst possible first impression'];
