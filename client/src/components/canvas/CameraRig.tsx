'use client';

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../../network/useGameStore';
import { FRAME_OUTER, tokenWorldPositions } from './boardGeometry';

const DESKTOP_OVERVIEW_POS = new THREE.Vector3(0, 14.8, 12.4);
const DESKTOP_OVERVIEW_TARGET = new THREE.Vector3(0, 0, 0.55);

const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(40 / 2)); // ~0.36397
const BOARD_HALF_WITH_MARGIN = FRAME_OUTER / 2 + 0.14; // 7.29 units (edge-to-edge crisp mobile portrait fit)

/**
 * Computes exact portrait overview camera coordinates so the entire 14.3-unit
 * mahogany frame fills ~97% of smartphone width at a steep 74° top-down angle,
 * eliminating perspective blur and maximizing tile text resolution in overview.
 */
function computePortraitOverview(aspect: number): { pos: THREE.Vector3; dist: number } {
  const safeAspect = Math.max(aspect, 0.38);
  const tanHalfH = TAN_HALF_FOV * safeAspect;
  // Steep 74° elevation minimizes foreshortening & keeps far tiles razor-sharp on phones
  const elevY = 0.961;
  const elevZ = 0.276;
  const dist = BOARD_HALF_WITH_MARGIN / tanHalfH + 1.0;
  return {
    pos: new THREE.Vector3(0, dist * elevY, dist * elevZ),
    dist,
  };
}

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();

  const cameraMode = useGameStore((s) => s.cameraMode);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const activePlayerId = useGameStore((s) => s.gameState?.activePlayerId);
  const lastRollId = useGameStore((s) => s.gameState?.lastRoll?.rollId ?? null);
  const diceSettledRollId = useGameStore((s) => s.diceSettledRollId);
  const cameraShakeSignal = useGameStore((s) => s.cameraShakeSignal);

  const desiredPos = useRef(DESKTOP_OVERVIEW_POS.clone());
  const desiredTarget = useRef(DESKTOP_OVERVIEW_TARGET.clone());
  const userDraggingRef = useRef(false);
  const shakeRef = useRef({ id: 0, start: 0, intensity: 0 });

  useEffect(() => {
    if (cameraShakeSignal.id > shakeRef.current.id && cameraShakeSignal.intensity > 0) {
      shakeRef.current = {
        id: cameraShakeSignal.id,
        start: performance.now(),
        intensity: Math.min(0.35, cameraShakeSignal.intensity),
      };
    }
  }, [cameraShakeSignal]);

  const aspect = size.height > 0 ? size.width / size.height : 1.6;
  const isPortrait = aspect < 0.95;
  const portraitFit = computePortraitOverview(aspect);

  // Immediately snap initial camera & aim cleanly on portrait phones
  useEffect(() => {
    if (cameraMode === 'overview') {
      if (isPortrait) {
        camera.position.copy(portraitFit.pos);
        camera.lookAt(0, 0, 0.25);
        camera.updateProjectionMatrix();
        if (controlsRef.current) {
          controlsRef.current.target.set(0, 0, 0.25);
          controlsRef.current.update();
        }
      } else {
        camera.position.copy(DESKTOP_OVERVIEW_POS);
        camera.lookAt(DESKTOP_OVERVIEW_TARGET);
        camera.updateProjectionMatrix();
        if (controlsRef.current) {
          controlsRef.current.target.copy(DESKTOP_OVERVIEW_TARGET);
          controlsRef.current.update();
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPortrait, size.width, size.height]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1') setCameraMode('overview');
      else if (e.key === '2') setCameraMode('follow');
      else if (e.key === '3') setCameraMode('free');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCameraMode]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (cameraMode === 'free' || userDraggingRef.current) {
      controls.update();
      return;
    }

    const delta = Math.min(rawDelta, 0.05);
    const damp = 1 - Math.exp(-4.6 * delta);
    const diceRolling = Boolean(lastRollId && diceSettledRollId !== lastRollId);

    if (cameraMode === 'overview') {
      if (isPortrait) {
        desiredPos.current.copy(portraitFit.pos);
        desiredTarget.current.set(0, 0, 0.25);
      } else {
        desiredPos.current.copy(DESKTOP_OVERVIEW_POS);
        desiredTarget.current.copy(DESKTOP_OVERVIEW_TARGET);
      }
    } else if (cameraMode === 'follow') {
      if (diceRolling) {
        const diceScale = isPortrait ? 1.5 : 1;
        desiredPos.current.set(0, 9.8 * diceScale, 7.2 * diceScale);
        desiredTarget.current.set(0, 0.2, 0);
      } else {
        const tokenPos = activePlayerId ? tokenWorldPositions.get(activePlayerId) : null;
        if (tokenPos) {
          const dir = new THREE.Vector3(tokenPos.x, 0, tokenPos.z);
          if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
          dir.normalize();
          const chaseScale = isPortrait ? 1.45 : 1;
          desiredTarget.current.set(tokenPos.x * 0.72, 0.2, tokenPos.z * 0.72);
          desiredPos.current.set(
            tokenPos.x + dir.x * 4.8 * chaseScale,
            6.8 * chaseScale,
            tokenPos.z + dir.z * 4.8 * chaseScale
          );
        } else if (isPortrait) {
          desiredPos.current.copy(portraitFit.pos);
          desiredTarget.current.set(0, 0, 0.25);
        } else {
          desiredPos.current.copy(DESKTOP_OVERVIEW_POS);
          desiredTarget.current.copy(DESKTOP_OVERVIEW_TARGET);
        }
      }
    }

    camera.position.lerp(desiredPos.current, damp);
    controls.target.lerp(desiredTarget.current, damp);

    // Subtle damped camera punch on major rents, hotel/skyscraper slams, or jail arrests
    if (shakeRef.current.intensity > 0) {
      const elapsed = (performance.now() - shakeRef.current.start) / 1000;
      if (elapsed < 0.42) {
        const decay = Math.exp(-9.5 * elapsed) * shakeRef.current.intensity;
        camera.position.x += Math.sin(elapsed * 58) * decay;
        camera.position.y += Math.cos(elapsed * 47) * decay * 0.7;
      } else {
        shakeRef.current.intensity = 0;
      }
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={isPortrait ? 0.72 : 0.9}
      zoomSpeed={0.95}
      minDistance={isPortrait ? 7.5 : 6.2}
      maxDistance={isPortrait ? Math.max(66, portraitFit.dist + 14) : 24.5}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2.22}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      onStart={() => {
        userDraggingRef.current = true;
        if (cameraMode === 'overview') {
          setCameraMode('free');
        }
      }}
      onEnd={() => {
        userDraggingRef.current = false;
      }}
    />
  );
}
