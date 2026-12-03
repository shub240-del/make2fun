import {TEMPLATES,type Meme} from './protocol.js';

function wrap(ctx:CanvasRenderingContext2D,text:string,width:number):string[]{
  const lines:string[]=[];
  const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  let line='';
  for(const word of text.split(' ')){
    const candidate=line?line+' '+word:word;
    if(ctx.measureText(candidate).width<=width){line=candidate;continue;}
    if(line) lines.push(line);
    line='';
    for(const {segment} of segmenter.segment(word)){
      if(line&&ctx.measureText(line+segment).width>width){lines.push(line);line='';}
      line+=segment;
    }
  }
  if(line)lines.push(line);
  return lines;
}

/** Render only the two captions and bundled art. No names, room links or remote requests. */
export async function downloadMeme(template:number,entry:Meme,customImage?:string){
  const art=TEMPLATES[template]??TEMPLATES[0];
  const image=new Image();
  image.src=customImage??'/memes/'+art.id+'.svg';
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=1280;canvas.height=840;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('This browser could not render a PNG.');
  ctx.drawImage(image,0,0,1280,840);
  const paint=(text:string,bottom:boolean)=>{
    let font=59,lines:string[];
    do {ctx.font='900 '+font+'px system-ui, sans-serif';lines=wrap(ctx,text,1120);if(lines.length<=4||font<=31)break;font-=4;} while(true);
    const lineHeight=Math.round(font*1.19);
    const height=lines.length*lineHeight+26;
    const y=bottom?806-height:32;
    ctx.fillStyle='rgba(20,16,30,.94)';
    ctx.beginPath();ctx.roundRect(52,y,1176,height,17);ctx.fill();
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
    lines.forEach((line,i)=>ctx.fillText(line,640,y+13+(i+.5)*lineHeight,1120));
  };
  if(entry.setup)paint(entry.setup,false);if(entry.punch)paint(entry.punch,true);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error('This browser could not save a PNG.');
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download='caption-relay-'+(customImage?'custom':art.id)+'.png';
  document.body.append(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60_000);
}
