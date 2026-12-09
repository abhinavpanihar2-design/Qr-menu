import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { FoodIng, ModelCfg, Selection, buildStack, glbMeshVisibility } from './layers';

// ---- procedural, modular burger layers (each is its own Mesh/Group) ----
const H: Record<string, number> = { top_bun: 0.62, bottom_bun: 0.3, lettuce: 0.16, tomato: 0.1, onion: 0.1, cheese: 0.06, patty: 0.3, sauce: 0.08, pickle: 0.07, jalapeno: 0.07 };
const mat = (color: string, rough = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => <meshStandardMaterial color={color} roughness={rough} metalness={0.02} {...extra} />;

function seeded(n: number) { let s = n; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function Sesame() {
  const seeds = useMemo(() => { const r = seeded(7); return Array.from({ length: 34 }, () => { const a = r() * Math.PI * 2, t = Math.acos(0.35 + r() * 0.65); return { p: [Math.sin(t) * Math.cos(a) * 0.9, Math.cos(t) * 0.62 + 0.02, Math.sin(t) * Math.sin(a) * 0.9] as [number, number, number], r: [t * Math.cos(a), a, t * Math.sin(a)] as [number, number, number] }; }); }, []);
  return <>{seeds.map((s, i) => <mesh key={i} position={s.p} rotation={s.r} scale={[0.07, 0.035, 0.035]}><sphereGeometry args={[1, 8, 6]} />{mat('#f3e3b4', 0.5)}</mesh>)}</>;
}
function Lettuce() {
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(1.15, 64, 0, Math.PI * 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const r = Math.hypot(x, y); const a = Math.atan2(y, x); p.setZ(i, Math.sin(a * 9) * 0.07 * r + Math.sin(r * 14) * 0.03); const k = 1 + Math.sin(a * 11) * 0.06 * r; p.setX(i, x * k); p.setY(i, y * k); }
    g.computeVertexNormals(); return g;
  }, []);
  return <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>{mat('#5cbc3d', 0.7, { side: THREE.DoubleSide })}</mesh>;
}
function Rings({ color, r, tube, n = 3 }: { color: string; r: number; tube: number; n?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <mesh key={i} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} scale={1 - i * 0.22}><torusGeometry args={[r, tube, 10, 40]} />{mat(color, 0.45)}</mesh>)}</>;
}
function Layer({ k, seed }: { k: string; seed: number }) {
  switch (k) {
    case 'top_bun': return <group><mesh scale={[1, 0.64, 1]}><sphereGeometry args={[1.05, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />{mat('#d68a2a', 0.55)}</mesh><Sesame /><mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.04, 40]} />{mat('#efc47b', 0.8)}</mesh></group>;
    case 'bottom_bun': return <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[1, 0.92, 0.3, 48]} />{mat('#d99a43', 0.6)}</mesh>;
    case 'patty': return <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[1.0, 0.97, 0.3, 40]} />{mat('#4f2f1c', 0.9)}</mesh>;
    case 'cheese': return <mesh position={[0, 0.03, 0]} rotation={[0, Math.PI / 4 + seed * 0.3, 0]}><boxGeometry args={[1.9, 0.06, 1.9]} />{mat('#f8b90a', 0.35)}</mesh>;
    case 'tomato': return <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.92, 0.92, 0.1, 40]} />{mat('#d5301d', 0.35)}</mesh>;
    case 'lettuce': return <Lettuce />;
    case 'onion': return <Rings color="#b657a6" r={0.72} tube={0.055} />;
    case 'sauce': return <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.96, 0.96, 0.08, 40]} />{mat('#f0e2c2', 0.25)}</mesh>;
    case 'pickle': return <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.6, 0.6, 0.07, 28]} />{mat('#7ea530', 0.4)}</mesh>;
    case 'jalapeno': return <Rings color="#3d8c2b" r={0.55} tube={0.06} n={2} />;
    default: return null;
  }
}
function AnimLayer({ y, children }: { y: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null!); const first = useRef(true);
  useFrame((_, dt) => { if (first.current) { g.current.position.y = y; first.current = false; return; } g.current.position.y += (y - g.current.position.y) * Math.min(1, dt * 9); });
  return <group ref={g}>{children}</group>;
}
function Burger({ ings, sel, exploded }: { ings: FoodIng[]; sel: Selection; exploded: boolean }) {
  const stack = useMemo(() => buildStack(ings, sel), [ings, sel]);
  const gap = exploded ? 0.34 : 0.02;
  let y = 0; const placed = [...stack].reverse().map((l, i) => { const out = { ...l, y, seed: i }; y += (H[l.key] ?? 0.1) + gap; return out; });
  const total = y; const top = (k: string) => (k === 'top_bun' ? 0 : 0);
  return <group position={[0, -total / 2 + 0.1, 0]}>{placed.map((l) => <AnimLayer key={l.id} y={l.y + top(l.key)}><Layer k={l.key} seed={l.seed} /></AnimLayer>)}</group>;
}

// ---- GLB ----
function Glb({ url, ings, sel }: { url: string; ings: FoodIng[]; sel: Selection }) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true); const box = new THREE.Box3().setFromObject(s); const size = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
    const k = 3.2 / Math.max(size.x, size.y, size.z, 0.0001); const wrap = new THREE.Group(); s.position.sub(c); wrap.add(s); wrap.scale.setScalar(k); return wrap;
  }, [gltf]);
  const vis = useMemo(() => glbMeshVisibility(ings, sel), [ings, sel]);
  useEffect(() => { scene.traverse((o) => { if (o.name && vis.has(o.name)) o.visible = !!vis.get(o.name); else if (o.name && o.parent && vis.has(o.parent.name)) o.visible = !!vis.get(o.parent.name); }); }, [scene, vis]);
  return <primitive object={scene} />;
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { err: boolean }> {
  state = { err: false }; static getDerivedStateFromError() { return { err: true }; } componentDidCatch(e: any) { console.warn('3D view failed', e); }
  render() { return this.state.err ? this.props.fallback : this.props.children; }
}
const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };

export type FoodSceneHandle = { reset: () => void };
type Props = { model: ModelCfg; ings: FoodIng[]; sel: Selection; exploded?: boolean; autoRotate?: boolean; fallbackImage?: string | null; className?: string };

export const FoodScene = forwardRef<FoodSceneHandle, Props>(function FoodScene({ model, ings, sel, exploded = false, autoRotate = false, fallbackImage, className = '' }, ref) {
  const controls = useRef<any>(null); const [ok] = useState(webglOk);
  useImperativeHandle(ref, () => ({ reset: () => controls.current?.reset() }));
  const fb = <div className="grid h-full w-full place-items-center p-4 text-center text-sm text-mute">{fallbackImage ? <img src={fallbackImage} alt="" className="max-h-full max-w-full rounded-xl object-contain" /> : '3D preview is unavailable on this device.'}</div>;
  if (!ok || model.type === 'none') return <div className={className}>{fb}</div>;
  return (
    <div className={className} data-testid="food-canvas">
      <Boundary fallback={fb}>
        <Canvas camera={{ position: [0, 2.6, 8.6], fov: 38 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }}>
          <hemisphereLight args={['#fff4e0', '#1a1410', 0.9]} />
          <directionalLight position={[4, 6, 3]} intensity={2.1} />
          <directionalLight position={[-4, 2, -3]} intensity={0.7} color="#ffd9a0" />
          <Suspense fallback={null}>
            {model.type === 'procedural' ? <Burger ings={ings} sel={sel} exploded={exploded} /> : model.glbUrl ? <Glb url={model.glbUrl} ings={ings} sel={sel} /> : null}
            <ContactShadows position={[0, -2.1, 0]} opacity={0.5} scale={9} blur={2.6} far={4} />
          </Suspense>
          <OrbitControls ref={controls} enablePan={false} minDistance={4} maxDistance={15} minPolarAngle={0.2} maxPolarAngle={Math.PI / 1.9} autoRotate={autoRotate} autoRotateSpeed={2} makeDefault />
        </Canvas>
      </Boundary>
    </div>
  );
});

// Read mesh names from an uploaded GLB (used by the mapping UI).
export function useGlbMeshNames(url?: string | null) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!url) { setNames([]); return; }
    let live = true;
    fetch(url).then((r) => r.arrayBuffer()).then((b) => {
      const dv = new DataView(b); const len = dv.getUint32(12, true);
      const j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, len)));
      if (live) setNames([...new Set<string>((j.nodes || []).filter((n: any) => n.name && n.mesh !== undefined).map((n: any) => n.name))]);
    }).catch(() => live && setNames([]));
    return () => { live = false; };
  }, [url]);
  return names;
}
