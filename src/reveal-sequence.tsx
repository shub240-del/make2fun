import {useEffect,useRef,useState} from 'react';
import {motion,useReducedMotion} from 'motion/react';
import gsap from 'gsap';
import type {Reveal} from './protocol.js';

/**
 * The reveal is the payoff of a round, and the phase that carries it is short:
 * 10s flat in relay today, 18s once the ballot-scaling fix lands. So the whole
 * sequence is budgeted to finish inside 3.5s however many cards there are, and
 * the per-card stagger shrinks as the roster grows rather than the total growing.
 */
const BUDGET = 2.2;
const MAX_STAGGER = 0.28;

/** Counts up to `to` on the element, driven by GSAP. Respects reduced motion. */
function Tally({to,label,delay,still}:{to:number;label:string;delay:number;still:boolean}){
  const el=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    const node=el.current; if(!node) return;
    if(still||to===0){ node.textContent=`${to} ${label}`; return; }
    const box={v:0};
    const tween=gsap.to(box,{v:to,duration:.5,delay,ease:'power2.out',
      onUpdate(){ node.textContent=`${Math.round(box.v)} ${label}`; },
      onComplete(){ node.textContent=`${to} ${label}`; }});
    node.textContent=`0 ${label}`;
    return ()=>{ tween.kill(); };
  },[to,label,delay,still]);
  return <b className="vote-chip" ref={el}>{`${to} ${label}`}</b>;
}

export function RevealSequence({entries,render,tally}:{
  entries:Reveal[];
  /** receives the tally chip so the card can place it inside its own .credit row */
  render:(e:Reveal,chip:React.ReactNode)=>React.ReactNode;
  /** null hides the chip (Relaxed has no scores); Classic counts points, relay counts votes. */
  tally:(e:Reveal)=>{value:number;label:string}|null;
}){
  const still=useReducedMotion()??false;
  // Lowest score first so the round's winner lands last. Ties keep server order.
  const scoreOf=(e:Reveal)=>tally(e)?.value??0;
  const ordered=[...entries].sort((a,b)=>scoreOf(a)-scoreOf(b));
  const stagger=Math.min(MAX_STAGGER,BUDGET/Math.max(1,ordered.length));
  const topScore=Math.max(0,...ordered.map(scoreOf));
  /* `entries` is a fresh array on every render (the server pushes a state update
     each second for the timer), so the sequence keys off the round's card ids
     instead. Depending on the array identity restarted the run every tick. */
  const sig=ordered.map(e=>e.id).join(',');
  const [done,setDone]=useState(still);
  const stage=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    if(still){ setDone(true); return; }
    setDone(false);
    const t=setTimeout(()=>setDone(true),(stagger*ordered.length+.7)*1000);
    return ()=>clearTimeout(t);
  },[sig,stagger,ordered.length,still]);
  useEffect(()=>{
    if(!done||topScore===0) return;
    /* Queried rather than held on a ref: the cards are motion components and
       the ref did not reach the DOM node. The container is a plain div. */
    const node=stage.current?.querySelector('.ballot-card.winner');
    node?.scrollIntoView({behavior:still?'auto':'smooth',block:'center'});
  },[done,topScore,still]);
  let crowned=false;
  return <div className="ballot reveal-stage" ref={stage}>
    {ordered.map((e,i)=>{
      const chip=tally(e);
      const winner=done&&topScore>0&&scoreOf(e)===topScore;
      const first=winner&&!crowned&&(crowned=true);
      return <motion.article key={e.id}
        className={first?'ballot-card revealed winner':winner?'ballot-card revealed tied':'ballot-card revealed'}
        initial={still?false:{opacity:0,rotateY:-78,y:18}}
        animate={{opacity:1,rotateY:0,y:0}}
        transition={still?{duration:0}:{delay:i*stagger,duration:.52,type:'spring',bounce:.28}}>
        {render(e,chip&&<Tally to={chip.value} label={chip.label} delay={i*stagger+.3} still={still}/>)}
      </motion.article>;
    })}
  </div>;
}
