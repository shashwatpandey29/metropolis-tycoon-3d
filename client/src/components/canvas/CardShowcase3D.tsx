'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CardDrawEvent } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { createCardFaceTexture, getBoardTextureBundle } from './proceduralTextures';

const SHOWCASE_DURATION = 3.6;

/**
 * Dramatic 3D flipping Chance / Community Chest card that rises out of its deck,
 * rotates 180 degrees to face the camera with gilded typography, and tucks cleanly away.
 */
export function CardShowcase3D() {
  const lastCard = useGameStore((s) => s.gameState?.lastCard);
  const { camera } = useThree();
  const { chanceCardBack, chestCardBack } = useMemo(() => getBoardTextureBundle(), []);

  const [activeCard, setActiveCard] = useState<CardDrawEvent | null>(null);
  const seenCardIdRef = useRef<string>(lastCard?.eventId ?? '');
  const startedAtRef = useRef<number>(0);
  const dismissedRef = useRef<boolean>(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const targetVec = useMemo(() => new THREE.Vector3(), []);
  const forwardVec = useMemo(() => new THREE.Vector3(), []);
  const startVec = useMemo(() => new THREE.Vector3(), []);
  const targetQuat = useMemo(() => new THREE.Quaternion(), []);
  const startQuat = useMemo(() => new THREE.Quaternion(), []);
  const flipQuat = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    if (!lastCard || lastCard.eventId === seenCardIdRef.current) return;
    seenCardIdRef.current = lastCard.eventId;
    startedAtRef.current = performance.now();
    dismissedRef.current = false;
    setActiveCard(lastCard);
  }, [lastCard]);

  const faceTexture = useMemo(() => {
    if (!activeCard) return null;
    return createCardFaceTexture(activeCard.deck, activeCard.title, activeCard.description);
  }, [activeCard]);

  useEffect(() => {
    return () => {
      faceTexture?.dispose();
    };
  }, [faceTexture]);

  const materials = useMemo(() => {
    if (!activeCard || !faceTexture) return null;
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#d8b057', roughness: 0.35, metalness: 0.4 });
    const backTex = activeCard.deck === 'chance' ? chanceCardBack : chestCardBack;
    // BoxGeometry faces: +X, -X, +Y, -Y, +Z (front face toward camera), -Z (back)
    return [
      edgeMat,
      edgeMat,
      edgeMat,
      edgeMat,
      new THREE.MeshBasicMaterial({ map: faceTexture, toneMapped: false }),
      new THREE.MeshBasicMaterial({ map: backTex, toneMapped: false }),
    ];
  }, [activeCard, faceTexture, chanceCardBack, chestCardBack]);

  useEffect(() => {
    return () => {
      if (!materials) return;
      const unique = new Set(materials);
      unique.forEach((m) => m.dispose());
    };
  }, [materials]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh || !activeCard) return;

    const elapsed = (performance.now() - startedAtRef.current) / 1000;
    const totalDur = dismissedRef.current ? 0.35 : SHOWCASE_DURATION;
    if (elapsed >= totalDur) {
      setActiveCard(null);
      return;
    }

    // Deck origin on the board
    const isChance = activeCard.deck === 'chance';
    startVec.set(isChance ? 2.75 : -2.75, 0.16, isChance ? 2.75 : -2.75);

    // Float cleanly in front of the active camera (scaled gently for both desktop and portrait mobile)
    camera.getWorldDirection(forwardVec);
    const camDist = camera.position.length();
    const floatDist = Math.min(7.8, Math.max(5.4, camDist * 0.28));
    targetVec.copy(camera.position).addScaledVector(forwardVec, floatDist);

    // Phase curve: 0..0.55s rise & flip, 0.55..3.05s showcase hold, 3.05..3.6s tuck away
    let tPos = 1;
    let tFlip = 1;
    let scaleMult = 1;
    if (dismissedRef.current) {
      const u = Math.min(1, elapsed / 0.35);
      tPos = 1 - u * u;
      tFlip = 1 - u;
      scaleMult = Math.max(0.2, 1 - u * 0.7);
    } else if (elapsed < 0.55) {
      const u = elapsed / 0.55;
      const ease = 1 - Math.pow(1 - u, 3);
      tPos = ease;
      tFlip = ease;
      scaleMult = 0.65 + ease * 0.35;
    } else if (elapsed > SHOWCASE_DURATION - 0.5) {
      const u = (elapsed - (SHOWCASE_DURATION - 0.5)) / 0.5;
      const ease = u * u;
      tPos = 1 - ease;
      tFlip = 1 - ease;
      scaleMult = Math.max(0.45, 1 - ease * 0.55);
    }

    mesh.position.lerpVectors(startVec, targetVec, tPos);

    // Lay flat on deck initially, flip smoothly to face camera cleanly
    startQuat.setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI / 4, 0));
    targetQuat.copy(camera.quaternion);
    // Add dramatic 180-degree spin during entry
    flipQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (1 - tFlip) * Math.PI);
    targetQuat.multiply(flipQuat);
    mesh.quaternion.slerpQuaternions(startQuat, targetQuat, tPos);

    // Adapt size smoothly to camera distance so card fits cleanly on both desktop and narrow portrait phones
    const baseScale = floatDist * 0.255 * scaleMult;
    mesh.scale.set(baseScale * 1.6, baseScale, 1);
  });

  if (!activeCard || !materials) return null;

  return (
    <mesh
      ref={meshRef}
      material={materials}
      renderOrder={20}
      onClick={(e) => {
        e.stopPropagation();
        dismissedRef.current = true;
        startedAtRef.current = performance.now();
      }}
    >
      <boxGeometry args={[1, 1, 0.035]} />
    </mesh>
  );
}
