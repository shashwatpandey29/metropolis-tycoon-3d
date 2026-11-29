'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { tabletopAudio } from '../../audio/tabletopAudio';
import type { SpeedDieFace } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { getBoardTextureBundle } from './proceduralTextures';

const DIE_SIZE = 0.62;
const DIE_HALF = DIE_SIZE / 2;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Three.js BoxGeometry face material order:
 * 0:+X -> 3, 1:-X -> 4, 2:+Y -> 1, 3:-Y -> 6, 4:+Z -> 2, 5:-Z -> 5 (opposite faces sum to 7)
 * Speed Die mapping uses the exact same 1..6 slot indices:
 *   1 -> '1', 2 -> '2', 3 -> '3', 4 -> 'MR_MONOPOLY', 5 -> 'MR_MONOPOLY', 6 -> 'BUS'
 */
const BOX_FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;

function speedFaceToSlot(face?: SpeedDieFace): number {
  if (face === 1) return 1;
  if (face === 2) return 2;
  if (face === 3) return 3;
  if (face === 'MR_MONOPOLY') return 4;
  if (face === 'BUS') return 6;
  return 1;
}

const FACE_LOCAL_NORMALS: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  3: new THREE.Vector3(1, 0, 0),
  4: new THREE.Vector3(-1, 0, 0),
  2: new THREE.Vector3(0, 0, 1),
  5: new THREE.Vector3(0, 0, -1),
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function computeFaceUpQuaternion(currentQuat: THREE.Quaternion, faceValue: number): THREE.Quaternion {
  const localNormal = FACE_LOCAL_NORMALS[faceValue] ?? FACE_LOCAL_NORMALS[1];
  const currentWorldNormal = localNormal.clone().applyQuaternion(currentQuat).normalize();
  const dot = currentWorldNormal.dot(WORLD_UP);

  let correction: THREE.Quaternion;
  if (dot < -0.999) {
    correction = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    correction = new THREE.Quaternion().setFromUnitVectors(currentWorldNormal, WORLD_UP);
  }

  return correction.multiply(currentQuat.clone()).normalize();
}

export function PhysicsDice() {
  const lastRoll = useGameStore((s) => s.gameState?.lastRoll);
  const speedDieEnabled = useGameStore((s) => Boolean(s.gameState?.settings.speedDieEnabled));
  const mapThemeId = useGameStore((s) => s.gameState?.settings.mapThemeId ?? 'metropolis');
  const markDiceSettled = useGameStore((s) => s.markDiceSettled);
  const { diceFaces, speedDiceFaces } = useMemo(
    () => getBoardTextureBundle(mapThemeId),
    [mapThemeId]
  );

  const die1BodyRef = useRef<RapierRigidBody>(null);
  const die2BodyRef = useRef<RapierRigidBody>(null);
  const speedBodyRef = useRef<RapierRigidBody>(null);

  const rollAnimRef = useRef<{
    rollId: string;
    d1: number;
    d2: number;
    speedSlot: number;
    hasSpeed: boolean;
    startedAt: number;
    settled: boolean;
    qTarget1: THREE.Quaternion | null;
    qTarget2: THREE.Quaternion | null;
    qTargetS: THREE.Quaternion | null;
  }>({
    rollId: '',
    d1: 6,
    d2: 6,
    speedSlot: 1,
    hasSpeed: false,
    startedAt: 0,
    settled: true,
    qTarget1: null,
    qTarget2: null,
    qTargetS: null,
  });

  const dieMaterials = useMemo(() => {
    return BOX_FACE_VALUES.map((faceVal) => {
      const tex = diceFaces[faceVal - 1];
      return new THREE.MeshStandardMaterial({
        map: tex.map,
        bumpMap: tex.bumpMap,
        bumpScale: 0.018,
        roughness: 0.26,
        metalness: 0.06,
      });
    });
  }, [diceFaces]);

  const speedDieMaterials = useMemo(() => {
    return BOX_FACE_VALUES.map((faceVal) => {
      const tex = speedDiceFaces[faceVal - 1];
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.24,
        metalness: 0.22,
      });
    });
  }, [speedDiceFaces]);

  useEffect(() => {
    if (!lastRoll || lastRoll.rollId === rollAnimRef.current.rollId) return;

    const { rollId, d1, d2, speedDie } = lastRoll;
    const s1 = hashSeed(rollId + '_1');
    const s2 = hashSeed(rollId + '_2');
    const s3 = hashSeed(rollId + '_3');
    const s4 = hashSeed(rollId + '_4');

    rollAnimRef.current = {
      rollId,
      d1,
      d2,
      speedSlot: speedFaceToSlot(speedDie),
      hasSpeed: Boolean(speedDie !== undefined),
      startedAt: performance.now(),
      settled: false,
      qTarget1: null,
      qTarget2: null,
      qTargetS: null,
    };

    tabletopAudio.playDiceRattle();

    const b1 = die1BodyRef.current;
    const b2 = die2BodyRef.current;
    const bs = speedBodyRef.current;
    if (b1 && b2) {
      b1.wakeUp();
      b2.wakeUp();

      b1.setTranslation({ x: -1.1 + (s1 - 0.5) * 0.6, y: 2.55, z: 0.45 + (s2 - 0.5) * 0.5 }, true);
      b2.setTranslation({ x: 1.05 + (s3 - 0.5) * 0.6, y: 2.75, z: -0.45 + (s4 - 0.5) * 0.5 }, true);

      const qInit1 = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(s1 * Math.PI * 2, s2 * Math.PI * 2, s3 * Math.PI * 2)
      );
      const qInit2 = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(s4 * Math.PI * 2, s1 * Math.PI * 2, s2 * Math.PI * 2)
      );
      b1.setRotation({ x: qInit1.x, y: qInit1.y, z: qInit1.z, w: qInit1.w }, true);
      b2.setRotation({ x: qInit2.x, y: qInit2.y, z: qInit2.z, w: qInit2.w }, true);

      b1.setLinvel({ x: 2.4 + s1 * 1.8, y: -1.8, z: -1.6 + (s2 - 0.5) * 2.4 }, true);
      b2.setLinvel({ x: -2.4 - s3 * 1.8, y: -1.5, z: 1.6 + (s4 - 0.5) * 2.4 }, true);

      b1.setAngvel({ x: 11 + s1 * 7, y: 8 + s2 * 8, z: -10 - s3 * 6 }, true);
      b2.setAngvel({ x: -12 - s4 * 7, y: -9 - s1 * 6, z: 11 + s2 * 7 }, true);
    }

    if (bs && speedDie !== undefined) {
      bs.wakeUp();
      bs.setTranslation({ x: (s2 - 0.5) * 0.8, y: 2.95, z: 1.15 + (s3 - 0.5) * 0.4 }, true);
      const qInitS = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(s3 * Math.PI * 2, s4 * Math.PI * 2, s1 * Math.PI * 2)
      );
      bs.setRotation({ x: qInitS.x, y: qInitS.y, z: qInitS.z, w: qInitS.w }, true);
      bs.setLinvel({ x: (s1 - 0.5) * 2.8, y: -2.1, z: -2.2 - s4 * 1.4 }, true);
      bs.setAngvel({ x: 13 + s3 * 6, y: -11 - s2 * 6, z: 9 + s1 * 7 }, true);
    }

    const safeguard = setTimeout(() => {
      if (rollAnimRef.current.rollId === rollId && !rollAnimRef.current.settled) {
        rollAnimRef.current.settled = true;
        markDiceSettled(rollId);
      }
    }, 2100);

    return () => clearTimeout(safeguard);
  }, [lastRoll, markDiceSettled]);

  useFrame((_, rawDelta) => {
    const anim = rollAnimRef.current;
    if (anim.settled || !anim.rollId) return;

    const b1 = die1BodyRef.current;
    const b2 = die2BodyRef.current;
    const bs = speedBodyRef.current;
    if (!b1 || !b2) return;

    const elapsed = (performance.now() - anim.startedAt) / 1000;
    const delta = Math.min(rawDelta, 0.05);

    if (elapsed < 0.78) return;

    const guide = (body: RapierRigidBody, faceValue: number, slot: 1 | 2 | 3) => {
      const r = body.rotation();
      const qCurr = new THREE.Quaternion(r.x, r.y, r.z, r.w);

      let qTarget = slot === 1 ? anim.qTarget1 : slot === 2 ? anim.qTarget2 : anim.qTargetS;
      if (!qTarget) {
        qTarget = computeFaceUpQuaternion(qCurr, faceValue);
        if (slot === 1) anim.qTarget1 = qTarget;
        else if (slot === 2) anim.qTarget2 = qTarget;
        else anim.qTargetS = qTarget;
      }

      const blend = 1 - Math.exp(-12 * delta);
      const qNext = qCurr.slerp(qTarget, blend).normalize();
      body.setRotation({ x: qNext.x, y: qNext.y, z: qNext.z, w: qNext.w }, true);

      const lv = body.linvel();
      const av = body.angvel();
      const damp = Math.max(0.75, 1 - delta * 6.5);
      body.setLinvel({ x: lv.x * damp, y: Math.min(lv.y, 0.2), z: lv.z * damp }, true);
      body.setAngvel({ x: av.x * 0.65, y: av.y * 0.65, z: av.z * 0.65 }, true);
    };

    guide(b1, anim.d1, 1);
    guide(b2, anim.d2, 2);
    if (bs && anim.hasSpeed) guide(bs, anim.speedSlot, 3);

    if (elapsed >= 1.46) {
      const lock = (body: RapierRigidBody, qTarget: THREE.Quaternion | null) => {
        if (qTarget) {
          body.setRotation({ x: qTarget.x, y: qTarget.y, z: qTarget.z, w: qTarget.w }, true);
        }
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        const pos = body.translation();
        body.setTranslation(
          {
            x: THREE.MathUtils.clamp(pos.x, -2.5, 2.5),
            y: DIE_HALF + 0.025,
            z: THREE.MathUtils.clamp(pos.z, -2.5, 2.5),
          },
          true
        );
      };
      lock(b1, anim.qTarget1);
      lock(b2, anim.qTarget2);
      if (bs && anim.hasSpeed) lock(bs, anim.qTargetS);
      anim.settled = true;
      markDiceSettled(anim.rollId);
    }
  });

  const handleImpact = () => {
    if (!rollAnimRef.current.settled) {
      tabletopAudio.playDiceClack(0.72);
    }
  };

  return (
    <group name="physics-dice-arena">
      <RigidBody type="fixed" restitution={0.42} friction={0.55}>
        <CuboidCollider args={[3.4, 0.1, 3.4]} position={[0, -0.078, 0]} />
        <CuboidCollider args={[3.4, 0.1, 3.4]} position={[0, 4.7, 0]} />
        <CuboidCollider args={[0.12, 2.4, 3.4]} position={[3.15, 2.3, 0]} />
        <CuboidCollider args={[0.12, 2.4, 3.4]} position={[-3.15, 2.3, 0]} />
        <CuboidCollider args={[3.4, 2.4, 0.12]} position={[0, 2.3, 3.15]} />
        <CuboidCollider args={[3.4, 2.4, 0.12]} position={[0, 2.3, -3.15]} />
      </RigidBody>

      <RigidBody
        ref={die1BodyRef}
        position={[-0.65, DIE_HALF + 0.025, 0.25]}
        colliders="cuboid"
        restitution={0.44}
        friction={0.48}
        linearDamping={0.35}
        angularDamping={0.25}
        onCollisionEnter={handleImpact}
      >
        <mesh castShadow receiveShadow material={dieMaterials}>
          <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
        </mesh>
      </RigidBody>

      <RigidBody
        ref={die2BodyRef}
        position={[0.65, DIE_HALF + 0.025, -0.25]}
        colliders="cuboid"
        restitution={0.44}
        friction={0.48}
        linearDamping={0.35}
        angularDamping={0.25}
        onCollisionEnter={handleImpact}
      >
        <mesh castShadow receiveShadow material={dieMaterials}>
          <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
        </mesh>
      </RigidBody>

      {/* 3rd Gleaming Gold Speed Die (when Speed Die Turbo Mode is enabled) */}
      {speedDieEnabled && (
        <RigidBody
          ref={speedBodyRef}
          position={[0, DIE_HALF + 0.025, 0.85]}
          colliders="cuboid"
          restitution={0.44}
          friction={0.48}
          linearDamping={0.35}
          angularDamping={0.25}
          onCollisionEnter={handleImpact}
        >
          <mesh castShadow receiveShadow material={speedDieMaterials}>
            <boxGeometry args={[DIE_SIZE * 0.96, DIE_SIZE * 0.96, DIE_SIZE * 0.96]} />
          </mesh>
        </RigidBody>
      )}
    </group>
  );
}
