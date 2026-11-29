'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../../network/useGameStore';
import { getBuildingSlotPosition } from './boardGeometry';

interface BuildingItem {
  key: string;
  tileId: number;
  x: number;
  z: number;
  rotationY: number;
  isHotel: boolean;
}

function HouseMesh() {
  return (
    <group>
      {/* Foundation plinth */}
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.19, 0.04, 0.19]} />
        <meshStandardMaterial color="#134e31" roughness={0.55} metalness={0.08} />
      </mesh>
      {/* Main beveled house body */}
      <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.165, 0.145, 0.165]} />
        <meshStandardMaterial color="#1f8a4c" roughness={0.34} metalness={0.08} />
      </mesh>
      {/* Pitched gable roof */}
      <mesh position={[0, 0.225, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
        <coneGeometry args={[0.145, 0.11, 4]} />
        <meshStandardMaterial color="#176d3b" roughness={0.38} metalness={0.06} />
      </mesh>
      {/* Tiny brass chimney */}
      <mesh position={[0.045, 0.23, -0.03]} castShadow>
        <boxGeometry args={[0.032, 0.075, 0.032]} />
        <meshStandardMaterial color="#d4aa52" roughness={0.32} metalness={0.65} />
      </mesh>
    </group>
  );
}

function HotelMesh() {
  return (
    <group>
      {/* Grand plinth */}
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.05, 0.27]} />
        <meshStandardMaterial color="#6e171b" roughness={0.48} metalness={0.1} />
      </mesh>
      {/* Main Art Deco hotel body */}
      <mesh position={[0, 0.17, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.37, 0.24, 0.22]} />
        <meshStandardMaterial color="#c4272f" roughness={0.28} metalness={0.12} />
      </mesh>
      {/* Gold cornice trim */}
      <mesh position={[0, 0.295, 0]} castShadow>
        <boxGeometry args={[0.395, 0.026, 0.245]} />
        <meshStandardMaterial color="#e0b65a" roughness={0.22} metalness={0.9} />
      </mesh>
      {/* Upper penthouse crown */}
      <mesh position={[0, 0.355, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.26, 0.095, 0.16]} />
        <meshStandardMaterial color="#a61e25" roughness={0.32} metalness={0.12} />
      </mesh>
      {/* Gold entrance marquee */}
      <mesh position={[0, 0.09, 0.125]} castShadow>
        <boxGeometry args={[0.14, 0.03, 0.05]} />
        <meshStandardMaterial color="#f0c96c" roughness={0.2} metalness={0.92} />
      </mesh>
    </group>
  );
}

function SpringBuilding({
  item,
  spawnAt,
}: {
  item: BuildingItem;
  spawnAt: number | null;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    if (spawnAt === null) {
      g.position.y = 0;
      g.scale.set(1, 1, 1);
      return;
    }

    const elapsed = (performance.now() - spawnAt) / 1000;
    if (elapsed >= 0.85) {
      g.position.y = 0;
      g.scale.set(1, 1, 1);
      return;
    }

    // Drop + spring-bounce landing curve
    if (elapsed < 0.24) {
      const u = elapsed / 0.24;
      g.position.y = (1 - u * u) * 2.2;
      g.scale.set(1, 1, 1);
    } else {
      const bt = elapsed - 0.24;
      const bounce = Math.abs(Math.sin(bt * 16)) * Math.exp(-7 * bt) * 0.48;
      g.position.y = bounce;
      const squash = 1 + Math.sin(bt * 24) * Math.exp(-9 * bt) * 0.14;
      g.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    }
  });

  return (
    <group
      ref={groupRef}
      position={[item.x, spawnAt !== null ? 2.2 : 0, item.z]}
      rotation={[0, item.rotationY, 0]}
    >
      {item.isHotel ? <HotelMesh /> : <HouseMesh />}
    </group>
  );
}

export function BuildingManager() {
  const properties = useGameStore((s) => s.gameState?.properties);
  const initializedRef = useRef(false);
  const seenKeysRef = useRef<Map<string, number | null>>(new Map());

  const items = useMemo<BuildingItem[]>(() => {
    if (!properties) return [];
    const list: BuildingItem[] = [];
    for (const prop of Object.values(properties)) {
      if (!prop || prop.houses <= 0) continue;
      if (prop.houses === 5) {
        const slot = getBuildingSlotPosition(prop.tileId, 0, true);
        list.push({
          key: `${prop.tileId}_hotel`,
          tileId: prop.tileId,
          ...slot,
          isHotel: true,
        });
      } else {
        for (let i = 0; i < prop.houses; i++) {
          const slot = getBuildingSlotPosition(prop.tileId, i, false);
          list.push({
            key: `${prop.tileId}_h_${i}`,
            tileId: prop.tileId,
            ...slot,
            isHotel: false,
          });
        }
      }
    }
    return list;
  }, [properties]);

  useEffect(() => {
    const now = performance.now();
    const currentSet = new Set(items.map((i) => i.key));
    for (const k of Array.from(seenKeysRef.current.keys())) {
      if (!currentSet.has(k)) seenKeysRef.current.delete(k);
    }
    for (const item of items) {
      if (!seenKeysRef.current.has(item.key)) {
        seenKeysRef.current.set(item.key, initializedRef.current ? now : null);
      }
    }
    initializedRef.current = true;
  }, [items]);

  return (
    <group name="buildings-layer">
      {items.map((item) => (
        <SpringBuilding
          key={item.key}
          item={item}
          spawnAt={seenKeysRef.current.get(item.key) ?? null}
        />
      ))}
    </group>
  );
}
