'use client';

import { Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { Physics } from '@react-three/rapier';
import { Suspense } from 'react';
import * as THREE from 'three';
import { Board3D } from './Board3D';
import { BuildingManager } from './BuildingManager';
import { CameraRig } from './CameraRig';
import { PhysicsDice } from './PhysicsDice';
import { PlayerTokensGroup } from './PlayerToken';

export default function TabletopCanvas() {
  return (
    <div className="fixed inset-0 z-0 h-full w-full bg-[#091210]">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: [0, 12.6, 12.6], fov: 40, near: 0.2, far: 80 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        <color attach="background" args={['#091210']} />
        <fog attach="fog" args={['#091210', 22, 46]} />

        {/* Warm Luxury Tabletop Lighting Rig (2048x2048 Soft PCF Shadows) */}
        <ambientLight intensity={0.42} color="#f6ecd9" />
        <hemisphereLight args={['#fff5df', '#10241d', 0.45]} />

        <directionalLight
          position={[7.5, 16, 8.5]}
          intensity={1.65}
          color="#fff4dd"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={2}
          shadow-camera-far={38}
          shadow-camera-left={-9.5}
          shadow-camera-right={9.5}
          shadow-camera-top={9.5}
          shadow-camera-bottom={-9.5}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
        />

        {/* Subtle Cool Studio Rim Light for Metallic Highlights */}
        <directionalLight position={[-9, 9, -8]} intensity={0.55} color="#b7d8f7" />

        {/* Procedural Studio Reflection Environment (Zero External HDRI Assets) */}
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="rect"
            intensity={2.4}
            color="#fff2d6"
            position={[0, 10, 2]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[14, 14, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.4}
            color="#d2e7ff"
            position={[-10, 6, -6]}
            rotation={[0, Math.PI / 3, 0]}
            scale={[10, 6, 1]}
          />
          <Lightformer
            form="ring"
            intensity={1.2}
            color="#f5c969"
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

        {/* Lightweight Postprocessing within 4GB VRAM Budget */}
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur luminanceThreshold={1.12} intensity={0.24} />
          <Vignette eskil={false} offset={0.22} darkness={0.44} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
