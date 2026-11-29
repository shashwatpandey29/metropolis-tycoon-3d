'use client';

import { Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { Physics } from '@react-three/rapier';
import { Suspense, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Board3D } from './Board3D';
import { BuildingManager } from './BuildingManager';
import { CameraRig } from './CameraRig';
import { PhysicsDice } from './PhysicsDice';
import { PlayerTokensGroup } from './PlayerToken';

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 768 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export default function TabletopCanvas() {
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileViewport);

  useEffect(() => {
    const update = () => setIsMobile(detectMobileViewport());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const shadowSize = isMobile ? 1024 : 2048;

  return (
    <div className="fixed inset-0 z-0 h-full w-full touch-none bg-[#091210]">
      <Canvas
        shadows
        dpr={isMobile ? [1, 1.25] : [1, 1.5]}
        camera={{
          position: isMobile ? [0, 44, 17.8] : [0, 14.8, 12.4],
          fov: 40,
          near: 0.2,
          far: 160,
        }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.02,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        <color attach="background" args={['#0b1411']} />
        <fog attach="fog" args={['#0b1411', isMobile ? 75 : 28, isMobile ? 150 : 62]} />

        {/* Warm Luxury Tabletop Lighting Rig (Glare-free matte print + gleaming brass & tokens) */}
        <ambientLight intensity={0.42} color="#f7edd9" />
        <hemisphereLight args={['#fff5e2', '#172d25', 0.52]} />

        <directionalLight
          position={[9.5, 14.5, 9.5]}
          intensity={1.32}
          color="#fff4dd"
          castShadow
          shadow-mapSize-width={shadowSize}
          shadow-mapSize-height={shadowSize}
          shadow-camera-near={2}
          shadow-camera-far={42}
          shadow-camera-left={-10.8}
          shadow-camera-right={10.8}
          shadow-camera-top={10.8}
          shadow-camera-bottom={-10.8}
          shadow-bias={-0.00035}
          shadow-normalBias={0.025}
        />

        {/* Crisp Cool Studio Rim Light for Die-Cast Metallic Tokens & Walnut Edge Definition */}
        <directionalLight position={[-9.5, 9.5, -8.5]} intensity={0.62} color="#c5e0ff" />

        {/* Procedural Studio Reflection Environment (Zero External HDRI Assets) */}
        <Environment resolution={isMobile ? 128 : 256} frames={1}>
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

        {/* 3D Board, Buildings, Die-Cast Player Tokens, and Rapier Physics Dice */}
        <Board3D />
        <BuildingManager />
        <PlayerTokensGroup />

        <Suspense fallback={null}>
          <Physics gravity={[0, -24, 0]} timeStep="vary">
            <PhysicsDice />
          </Physics>
        </Suspense>

        <CameraRig />

        {/* Skip extra fullscreen postprocessing pass on mobile GPUs to lock 60 FPS & prevent iOS VRAM pressure */}
        {!isMobile && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={1.18} intensity={0.2} />
            <Vignette eskil={false} offset={0.26} darkness={0.34} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
