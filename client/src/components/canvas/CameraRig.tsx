'use client';

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../../network/useGameStore';
import { tokenWorldPositions } from './boardGeometry';

const OVERVIEW_POS = new THREE.Vector3(0, 12.6, 12.6);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0, 0.25);
const DICE_FOCUS_POS = new THREE.Vector3(0, 9.2, 7.6);
const DICE_FOCUS_TARGET = new THREE.Vector3(0, 0.2, 0);

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();

  const cameraMode = useGameStore((s) => s.cameraMode);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const activePlayerId = useGameStore((s) => s.gameState?.activePlayerId);
  const lastRollId = useGameStore((s) => s.gameState?.lastRoll?.rollId ?? null);
  const diceSettledRollId = useGameStore((s) => s.diceSettledRollId);

  const desiredPos = useRef(OVERVIEW_POS.clone());
  const desiredTarget = useRef(OVERVIEW_TARGET.clone());
  const userDraggingRef = useRef(false);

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
    const damp = 1 - Math.exp(-4.2 * delta);
    const diceRolling = Boolean(lastRollId && diceSettledRollId !== lastRollId);

    if (cameraMode === 'overview') {
      desiredPos.current.copy(OVERVIEW_POS);
      desiredTarget.current.copy(OVERVIEW_TARGET);
    } else if (cameraMode === 'follow') {
      if (diceRolling) {
        desiredPos.current.copy(DICE_FOCUS_POS);
        desiredTarget.current.copy(DICE_FOCUS_TARGET);
      } else {
        const tokenPos = activePlayerId ? tokenWorldPositions.get(activePlayerId) : null;
        if (tokenPos) {
          const dir = new THREE.Vector3(tokenPos.x, 0, tokenPos.z);
          if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
          dir.normalize();
          desiredTarget.current.set(tokenPos.x * 0.72, 0.2, tokenPos.z * 0.72);
          desiredPos.current.set(
            tokenPos.x + dir.x * 4.8,
            6.2,
            tokenPos.z + dir.z * 4.8
          );
        } else {
          desiredPos.current.copy(OVERVIEW_POS);
          desiredTarget.current.copy(OVERVIEW_TARGET);
        }
      }
    }

    camera.position.lerp(desiredPos.current, damp);
    controls.target.lerp(desiredTarget.current, damp);
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.075}
      minDistance={6.2}
      maxDistance={23.5}
      minPolarAngle={0.2}
      maxPolarAngle={Math.PI / 2.22}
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
