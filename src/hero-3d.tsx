import {Component,useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {TEMPLATES} from './protocol.js';

/**
 * The landing hero. This exists because `.home-intro .sample` is hidden below
 * 730px, so phones — where almost every visitor arrives from a shared link —
 * saw no product imagery at all. It is built to run there first: three cards,
 * no lights, no shadows, unlit materials, DPR capped at 1.5, and the loop
 * stopped whenever the canvas is off-screen or the tab is hidden.
 */

const CARDS = [
  {t: 7,  top: 'Mom asks how the exam went',  bottom: '"accha tha"'},
  {t: 6,  top: 'Holding it in all meeting',   bottom: 'THE 5PM VOICE NOTE'},
  {t: 11, top: 'Explaining my own joke',      bottom: 'BIG BRAIN TIME'},
];

const W = 1024, H = 672;

/** Draws the template plus its two caption bands onto a canvas, as the game renders them. */
function paint(img: HTMLImageElement, top: string, bottom: string) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  if (!x) return c;
  x.drawImage(img, 0, 0, W, H);
  x.textAlign = 'center';
  x.font = `900 ${Math.round(W * 0.055)}px Inter, system-ui, sans-serif`;
  for (const [text, atBottom] of [[top, false], [bottom, true]] as const) {
    const m = x.measureText(text), pad = W * 0.022, h = W * 0.082;
    const y = atBottom ? H - h - pad * 1.4 : pad * 1.4;
    x.fillStyle = 'rgba(22,19,32,.91)';
    x.beginPath();
    x.roundRect(W / 2 - m.width / 2 - pad, y, m.width + pad * 2, h, 10);
    x.fill();
    x.fillStyle = '#fff';
    x.fillText(text, W / 2, y + h * 0.72);
  }
  return c;
}

function useCardTextures() {
  const [maps, setMaps] = useState<THREE.CanvasTexture[]>([]);
  useEffect(() => {
    let alive = true;
    Promise.all(CARDS.map(card => new Promise<THREE.CanvasTexture | null>(resolve => {
      const img = new Image();
      // SVGs have a viewBox but no intrinsic size, so give the raster one.
      img.width = W; img.height = H;
      img.onload = () => {
        const tex = new THREE.CanvasTexture(paint(img, card.top, card.bottom));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        resolve(tex);
      };
      img.onerror = () => resolve(null);
      img.src = `/memes/${TEMPLATES[card.t]?.id ?? 'raccoon'}.svg`;
    }))).then(list => { if (alive) setMaps(list.filter(Boolean) as THREE.CanvasTexture[]); });
    return () => { alive = false; };
  }, []);
  return maps;
}

function Card({map, index, still}: {map: THREE.CanvasTexture; index: number; still: boolean}) {
  const ref = useRef<THREE.Group>(null);
  const phase = index * 2.1;
  useFrame(({clock, pointer}) => {
    const g = ref.current; if (!g) return;
    const t = still ? 0 : clock.getElapsedTime();
    g.position.y = Math.sin(t * 0.55 + phase) * 0.14 + (1 - index) * 0.06;
    g.rotation.y = Math.sin(t * 0.32 + phase) * 0.22 + pointer.x * 0.1;
    g.rotation.x = Math.cos(t * 0.27 + phase) * 0.09 - pointer.y * 0.06;
    g.rotation.z = (1 - index) * 0.13 + Math.sin(t * 0.21 + phase) * 0.03;
  });
  return <group ref={ref} position={[(index - 1) * SPREAD, 0, index === 1 ? 0.3 : -0.3]}>
    <mesh>
      <planeGeometry args={[CARD_W, CARD_W / 1.5238]}/>
      <meshBasicMaterial map={map} toneMapped={false}/>
    </mesh>
    {/* a thin lime edge, the product's accent, rather than a drop shadow */}
    <lineSegments>
      <edgesGeometry args={[new THREE.PlaneGeometry(2.34, 1.549)]}/>
      <lineBasicMaterial color="#e5ff87" transparent opacity={0.34}/>
    </lineSegments>
  </group>;
}

const SPREAD = 1.72, CARD_W = 2.3;

/** Scales the fan so its full width always fits, phone through desktop. */
function Fit({children}: {children: React.ReactNode}) {
  const {viewport} = useThree();
  const fan = 2 * (SPREAD + CARD_W / 2);
  const s = Math.min(1, (viewport.width * 0.94) / fan);
  return <group scale={[s, s, s]}>{children}</group>;
}

/** Stops the render loop when the hero is off-screen or the tab is in the background. */
function Governor({host}: {host: React.RefObject<HTMLDivElement | null>}) {
  const {invalidate, setFrameloop} = useThree();
  useEffect(() => {
    const el = host.current; if (!el) return;
    let visible = true, shown = !document.hidden;
    const apply = () => { setFrameloop(visible && shown ? 'always' : 'never'); invalidate(); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; apply(); }, {threshold: 0.01});
    io.observe(el);
    const onVis = () => { shown = !document.hidden; apply(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [host, invalidate, setFrameloop]);
  return null;
}


/**
 * Without this the page is blank, not merely un-decorated: when WebGL is
 * unavailable THREE.WebGLRenderer throws during render and React unmounts the
 * whole tree. Verified with WebGL disabled — #root came back empty.
 * Belt and braces: detect support up front, and keep a boundary for the
 * failures detection cannot see (context lost, driver crash, OOM).
 */
function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

class Boundary extends Component<{children: ReactNode}, {dead: boolean}> {
  state = {dead: false};
  static getDerivedStateFromError() { return {dead: true}; }
  componentDidCatch(err: unknown) { console.warn('hero 3d disabled:', err); }
  render() { return this.state.dead ? null : this.props.children; }
}

export default function Hero3D({still}: {still: boolean}) {
  const maps = useCardTextures();
  const host = useRef<HTMLDivElement>(null);
  const dpr = useMemo<[number, number]>(() => [1, 1.5], []);
  const [ok] = useState(webglOK);
  if (!ok || !maps.length) return null;
  return <Boundary><div className="hero3d" ref={host} aria-hidden="true">
    <Canvas dpr={dpr} camera={{position: [0, 0, 5.8], fov: 42}}
      gl={{antialias: true, powerPreference: 'low-power', alpha: true}}>
      <Governor host={host}/>
      <Fit>{maps.map((m, i) => <Card key={i} map={m} index={i} still={still}/>)}</Fit>
    </Canvas>
  </div></Boundary>;
}
