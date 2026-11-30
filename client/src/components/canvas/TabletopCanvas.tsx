'use client';

import { Environment, Lightformer } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { Physics } from '@react-three/rapier';
import {
  Component,
  type ErrorInfo,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { getClientTheme } from '../../network/mapThemes';
import { useGameStore } from '../../network/useGameStore';
import { Board3D } from './Board3D';
import { BuildingManager } from './BuildingManager';
import { CameraRig } from './CameraRig';
import { CardShowcase3D } from './CardShowcase3D';
import { resetHeroTexturePack } from './heroTextures';
import { PhysicsDice } from './PhysicsDice';
import { PlayerTokensGroup } from './PlayerToken';
import { TabletopEffects } from './TabletopEffects';
import {
  configureTextureCapabilities,
  detectMobileDevice,
  getBoardTextureBundle,
  resetBoardTextureBundle,
} from './proceduralTextures';

const FALLBACK_FACE_ROTATIONS: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  6: [Math.PI, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
  2: [-Math.PI / 2, 0, 0],
  5: [Math.PI / 2, 0, 0],
};

/**
 * Lightweight zero-WASM 3D dice fallback if Rapier Physics fails on a constrained mobile browser.
 * Ensures the 3D board, tokens, and turns NEVER crash or stall!
 */
function SimpleFallbackDice() {
  const lastRoll = useGameStore((s) => s.gameState?.lastRoll);
  const markDiceSettled = useGameStore((s) => s.markDiceSettled);
  const { diceFaces } = useMemo(() => getBoardTextureBundle(), []);

  const d1Ref = useRef<THREE.Mesh>(null);
  const d2Ref = useRef<THREE.Mesh>(null);
  const rollStartRef = useRef<{ id: string; start: number; d1: number; d2: number; settled: boolean }>({
    id: '',
    start: 0,
    d1: 6,
    d2: 6,
    settled: true,
  });

  const dieMaterials = useMemo(() => {
    const faceOrder = [3, 4, 1, 6, 2, 5];
    return faceOrder.map((v) => new THREE.MeshStandardMaterial({ map: diceFaces[v - 1].map, roughness: 0.35 }));
  }, [diceFaces]);

  useEffect(() => {
    if (!lastRoll || lastRoll.rollId === rollStartRef.current.id) return;
    rollStartRef.current = {
      id: lastRoll.rollId,
      start: performance.now(),
      d1: lastRoll.d1,
      d2: lastRoll.d2,
      settled: false,
    };
    const t = window.setTimeout(() => {
      if (rollStartRef.current.id === lastRoll.rollId && !rollStartRef.current.settled) {
        rollStartRef.current.settled = true;
        markDiceSettled(lastRoll.rollId);
      }
    }, 950);
    return () => window.clearTimeout(t);
  }, [lastRoll, markDiceSettled]);

  useFrame(() => {
    const r = rollStartRef.current;
    const m1 = d1Ref.current;
    const m2 = d2Ref.current;
    if (!m1 || !m2) return;
    const elapsed = (performance.now() - r.start) / 1000;
    if (!r.settled && elapsed < 0.85) {
      const spin = elapsed * 14;
      m1.rotation.set(spin, spin * 1.3, spin * 0.7);
      m2.rotation.set(-spin * 1.1, spin * 0.9, -spin);
      const hop = Math.abs(Math.sin(elapsed * Math.PI * 2.4)) * (1 - elapsed) * 1.4;
      m1.position.y = 0.34 + hop;
      m2.position.y = 0.34 + hop * 0.85;
    } else {
      const [rx1, ry1, rz1] = FALLBACK_FACE_ROTATIONS[r.d1] ?? [0, 0, 0];
      const [rx2, ry2, rz2] = FALLBACK_FACE_ROTATIONS[r.d2] ?? [0, 0, 0];
      m1.rotation.set(rx1, ry1, rz1);
      m2.rotation.set(rx2, ry2, rz2);
      m1.position.y = 0.34;
      m2.position.y = 0.34;
    }
  });

  return (
    <group name="fallback-dice">
      <mesh ref={d1Ref} position={[-0.65, 0.34, 0.25]} material={dieMaterials}>
        <boxGeometry args={[0.62, 0.62, 0.62]} />
      </mesh>
      <mesh ref={d2Ref} position={[0.65, 0.34, -0.25]} material={dieMaterials}>
        <boxGeometry args={[0.62, 0.62, 0.62]} />
      </mesh>
    </group>
  );
}

class PhysicsErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[PhysicsErrorBoundary] Falling back to lightweight 3D dice:', error, info);
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export default function TabletopCanvas() {
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileDevice);
  const [sceneReady, setSceneReady] = useState<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [canvasKey, setCanvasKey] = useState<number>(0);
  const mapThemeId = useGameStore((s) => s.gameState?.settings.mapThemeId ?? 'metropolis');
  const canvasBg = getClientTheme(mapThemeId).palette.canvasBg;

  useEffect(() => {
    const update = () => setIsMobile(detectMobileDevice());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const handleReloadCanvas = () => {
    resetBoardTextureBundle();
    resetHeroTexturePack();
    setContextLost(false);
    setSceneReady(false);
    setCanvasKey((k) => k + 1);
  };

  return (
    <div className="fixed inset-0 z-0 h-full w-full touch-none bg-[#0b1411]">
      <Canvas
        key={canvasKey}
        style={{ width: '100%', height: '100%' }}
        shadows={!isMobile}
        dpr={isMobile ? [1, 2.5] : [1, 2]}
        camera={{
          position: isMobile ? [0, 39.5, 11.4] : [0, 14.8, 12.4],
          fov: 40,
          near: isMobile ? 1.5 : 0.4,
          far: 250,
        }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: isMobile ? 'default' : 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: isMobile ? 1.08 : 1.02,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          configureTextureCapabilities(
            gl.capabilities.maxTextureSize,
            gl.capabilities.getMaxAnisotropy()
          );

          const dom = gl.domElement;
          dom.addEventListener(
            'webglcontextlost',
            (event) => {
              event.preventDefault();
              setContextLost(true);
            },
            false
          );
          dom.addEventListener(
            'webglcontextrestored',
            () => {
              resetBoardTextureBundle();
              setContextLost(false);
              setSceneReady(true);
            },
            false
          );

          setSceneReady(true);
        }}
      >
        <color attach="background" args={[canvasBg]} />

        {/* Luxury Tabletop Lighting Rig:
            - Desktop: Warm directional shadow light + cool rim + procedural PMREM studio Environment
            - Mobile: Bright, rock-solid 3-light studio rig with ZERO HalfFloat PMREM / shadow-map FBOs */}
        <ambientLight intensity={isMobile ? 0.92 : 0.42} color="#f7edd9" />
        <hemisphereLight
          args={['#fff6e5', isMobile ? '#1f3d32' : '#172d25', isMobile ? 0.85 : 0.52]}
        />

        <directionalLight
          position={[9.5, 14.5, 9.5]}
          intensity={isMobile ? 1.25 : 1.32}
          color="#fff4dd"
          castShadow={!isMobile}
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={2}
          shadow-camera-far={42}
          shadow-camera-left={-10.8}
          shadow-camera-right={10.8}
          shadow-camera-top={10.8}
          shadow-camera-bottom={-10.8}
          shadow-bias={-0.00035}
          shadow-normalBias={0.025}
        />

        {/* Crisp Cool Studio Rim Light for Metallic Tokens & Table Edge Definition */}
        <directionalLight
          position={[-9.5, 10, -8.5]}
          intensity={isMobile ? 0.72 : 0.62}
          color="#cce4ff"
        />

        {/* Extra Warm Front-Left Fill on Mobile (replaces PMREM reflection without HalfFloat FBOs) */}
        {isMobile && (
          <directionalLight position={[-6, 12, 10]} intensity={0.48} color="#ffe9bf" />
        )}

        {/* Procedural Studio Reflection Environment (Desktop only — avoids mobile HalfFloat PMREM blackouts) */}
        {!isMobile && (
          <Environment resolution={256} frames={1}>
            <Lightformer
              form="rect"
              intensity={1.75}
              color="#fff2d6"
              position={[0, 11, 3]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[14, 14, 1]}
            />
            <Lightformer
              form="rect"
              intensity={1.55}
              color="#d8ecff"
              position={[-10, 6, -6]}
              rotation={[0, Math.PI / 3, 0]}
              scale={[10, 6, 1]}
            />
            <Lightformer
              form="ring"
              intensity={1.35}
              color="#f5cb6e"
              position={[8, 7, 8]}
              rotation={[Math.PI / 4, -Math.PI / 4, 0]}
              scale={6}
            />
          </Environment>
        )}

        {/* 3D Board, Buildings, Die-Cast Player Tokens, VFX, Card Showcase, and Rapier Physics Dice */}
        {sceneReady && (
          <>
            <Board3D />
            <BuildingManager />
            <PlayerTokensGroup />
            <TabletopEffects />
            <CardShowcase3D />

            <PhysicsErrorBoundary fallback={<SimpleFallbackDice />}>
              <Suspense fallback={null}>
                <Physics gravity={[0, -24, 0]} timeStep="vary">
                  <PhysicsDice />
                </Physics>
              </Suspense>
            </PhysicsErrorBoundary>
          </>
        )}

        <CameraRig />

        {/* Skip extra fullscreen postprocessing pass on mobile GPUs to lock 60 FPS & prevent VRAM pressure */}
        {!isMobile && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={1.18} intensity={0.2} />
            <Vignette eskil={false} offset={0.26} darkness={0.34} />
          </EffectComposer>
        )}
      </Canvas>

      {/* Graceful WebGL Context Loss Recovery Banner on Smartphones */}
      {contextLost && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1411]/95 px-6 text-center text-amber-100">
          <p className="font-serif text-lg font-bold text-amber-300">
            3D Graphics Paused
          </p>
          <p className="mt-1.5 max-w-xs text-xs text-amber-100/75">
            Your mobile browser temporarily released the WebGL graphics context. Tap below to restore the 3D board.
          </p>
          <button
            type="button"
            onClick={handleReloadCanvas}
            className="mt-4 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-stone-950 shadow-lg"
          >
            Reload 3D Board
          </button>
        </div>
      )}
    </div>
  );
}
