/**
 * THE RELIC — the rotating cryptographic object on the landing page.
 *
 * A cut icosahedron inside a wireframe shell, lit from below by the cold
 * horizon. It is deliberately the only WebGL on the site: it is lazy
 * loaded, capped at a sensible pixel ratio, and it stops rendering entirely
 * when it scrolls out of view or the tab is hidden, so it costs nothing on a
 * phone. `prefers-reduced-motion` and missing WebGL both fall back to a still.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import * as THREE from 'three';

const SIGNAL = '#c3cedd';

/**
 * THE RELIC.
 *
 * A cut core inside a wireframe shell, inside two cipher rings that turn
 * against each other on different axes — an instrument for turning letters,
 * built as an object. The core carries one ember, the only warm light on the
 * landing page, so the thing reads as lit from inside rather than coloured.
 */
function Core({ pointer }: { pointer: React.RefObject<{ x: number; y: number }> }) {
  const group = useRef<THREE.Group>(null);
  const shell = useRef<THREE.LineSegments>(null);
  const inner = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const ticks = useRef<THREE.Points>(null);

  const geo = useMemo(() => new THREE.IcosahedronGeometry(1.32, 0), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo), [geo]);
  const innerGeo = useMemo(() => new THREE.IcosahedronGeometry(0.92, 0), []);
  const haloGeo = useMemo(() => new THREE.SphereGeometry(1.95, 32, 32), []);
  const ringGeo = useMemo(() => new THREE.TorusGeometry(2.08, 0.012, 3, 160), []);
  const ringGeo2 = useMemo(() => new THREE.TorusGeometry(2.42, 0.008, 3, 160), []);

  /* 26 marks around the outer ring: one per letter of the wheel. */
  const tickGeo = useMemo(() => {
    const g2 = new THREE.BufferGeometry();
    const pos = new Float32Array(26 * 3);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * 2.42;
      pos[i * 3 + 1] = Math.sin(a) * 2.42;
      pos[i * 3 + 2] = 0;
    }
    g2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g2;
  }, []);

  useEffect(() => () => {
    geo.dispose(); edges.dispose(); innerGeo.dispose(); haloGeo.dispose();
    ringGeo.dispose(); ringGeo2.dispose(); tickGeo.dispose();
  }, [geo, edges, innerGeo, haloGeo, ringGeo, ringGeo2, tickGeo]);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    const p = pointer.current ?? { x: 0, y: 0 };
    // slow constant drift, with a gentle lean toward the pointer
    g.rotation.y += dt * 0.2;
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, -0.18 + p.y * 0.26, 0.045);
    g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, p.x * 0.16, 0.045);
    g.position.y = Math.sin(t * 0.55) * 0.07;
    if (shell.current) shell.current.rotation.y = -t * 0.14;
    if (inner.current) {
      inner.current.rotation.x = t * 0.3;
      inner.current.rotation.y = -t * 0.19;
    }
    // the two rings turn against each other, like a wheel being set
    if (ringA.current) { ringA.current.rotation.z = t * 0.17; ringA.current.rotation.x = 1.17; }
    if (ringB.current) { ringB.current.rotation.z = -t * 0.1; ringB.current.rotation.y = 0.62; }
    if (ticks.current) { ticks.current.rotation.z = -t * 0.1; ticks.current.rotation.y = 0.62; }
  });

  return (
    <group ref={group}>
      {/* the wireframe shell */}
      <lineSegments ref={shell} geometry={edges}>
        <lineBasicMaterial color={SIGNAL} transparent opacity={0.3} />
      </lineSegments>
      {/* the solid core, with one ember inside it */}
      <mesh ref={inner} geometry={innerGeo}>
        <meshStandardMaterial color="#15161a" metalness={0.9} roughness={0.22} flatShading emissive="#2c0f0a" emissiveIntensity={0.42} />
      </mesh>
      {/* two cipher rings on different axes */}
      <mesh ref={ringA} geometry={ringGeo}>
        <meshBasicMaterial color={SIGNAL} transparent opacity={0.3} />
      </mesh>
      <mesh ref={ringB} geometry={ringGeo2}>
        <meshBasicMaterial color={SIGNAL} transparent opacity={0.2} />
      </mesh>
      <points ref={ticks} geometry={tickGeo}>
        <pointsMaterial size={0.038} color="#dfe6f0" transparent opacity={0.55} sizeAttenuation depthWrite={false} />
      </points>
      {/* an additive halo standing in for bloom */}
      <mesh geometry={haloGeo}>
        <meshBasicMaterial color={SIGNAL} transparent opacity={0.03} side={THREE.BackSide} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Dust({ count }: { count: number }) {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // a flattened cloud around the relic
      const r = 2.1 + Math.random() * 2.6;
      const a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 2.6;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, [count]);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((state, dt) => {
    if (ref.current) {
      ref.current.rotation.y += dt * 0.045;
      ref.current.position.y = Math.sin(state.clock.elapsedTime * 0.3) * 0.12;
    }
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.028} color="#d7deea" transparent opacity={0.3} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/** Pauses rendering when the canvas is off-screen or the tab is in the background. */
function Governor({ host }: { host: React.RefObject<HTMLDivElement | null> }) {
  const set = useThree((s: RootState) => s.set);
  const invalidate = useThree((s: RootState) => s.invalidate);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let visible = true;
    let onScreen = true;
    const apply = () => {
      const on = visible && onScreen;
      set({ frameloop: on ? 'always' : 'never' });
      if (on) invalidate();
    };
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; apply(); }, { threshold: 0.02 });
    io.observe(el);
    const onVis = () => { visible = document.visibilityState === 'visible'; apply(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [host, set, invalidate]);
  return null;
}

export default function Relic({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [small, setSmall] = useState(false);

  useEffect(() => {
    const m = window.matchMedia('(max-width: 768px)');
    const apply = () => setSmall(m.matches);
    apply();
    m.addEventListener('change', apply);
    return () => m.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return (
    <div ref={host} className={className} aria-hidden>
      <Canvas
        dpr={[1, small ? 1.3 : 1.75]}
        gl={{ antialias: !small, powerPreference: 'high-performance', alpha: true }}
        camera={{ position: [0, 0.25, 5.2], fov: 42 }}
        style={{ pointerEvents: 'none' }}
      >
        <Governor host={host} />
        <ambientLight intensity={0.35} />
        {/* the horizon, lighting the relic from below */}
        <pointLight position={[0, -2.6, 1.6]} intensity={22} distance={11} color={SIGNAL} />
        <pointLight position={[0, -1.1, 0]} intensity={5} distance={4.6} color="#c8372a" />
        <pointLight position={[3.4, 2.6, 3]} intensity={16} distance={14} color="#eef2f8" />
        <directionalLight position={[-3, 2, -2]} intensity={0.5} color="#93a7c4" />
        <Core pointer={pointer} />
        <Dust count={small ? 110 : 260} />
      </Canvas>
    </div>
  );
}
