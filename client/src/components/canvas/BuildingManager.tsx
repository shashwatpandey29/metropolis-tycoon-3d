'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getClientTheme, type BuildingStyle } from '../../network/mapThemes';
import { useGameStore } from '../../network/useGameStore';
import { getBuildingSlotPosition } from './boardGeometry';

interface BuildingItem {
  key: string;
  tileId: number;
  x: number;
  z: number;
  rotationY: number;
  tier: 'house' | 'hotel' | 'skyscraper';
}

function HouseMesh({ style }: { style: BuildingStyle }) {
  const bodyColor =
    style === 'cyber_neon'
      ? '#0ea5e9'
      : style === 'palace_dome'
        ? '#d97706'
        : style === 'riviera_villa'
          ? '#f8fafc'
          : '#22b05a';
  const roofColor =
    style === 'cyber_neon'
      ? '#0f172a'
      : style === 'palace_dome'
        ? '#f59e0b'
        : style === 'riviera_villa'
          ? '#c2410c'
          : '#167c41';
  const accentColor = style === 'cyber_neon' ? '#22d3ee' : '#e5bd5e';

  return (
    <group scale={[1.14, 1.32, 1.14]}>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.19, 0.04, 0.19]} />
        <meshStandardMaterial color="#14532d" roughness={0.5} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.165, 0.145, 0.165]} />
        <meshStandardMaterial
          color={bodyColor}
          emissive={bodyColor}
          emissiveIntensity={style === 'cyber_neon' ? 0.32 : 0.14}
          roughness={0.32}
          metalness={0.08}
        />
      </mesh>
      <mesh position={[0, 0.184, 0]} castShadow>
        <boxGeometry args={[0.182, 0.018, 0.182]} />
        <meshStandardMaterial
          color={style === 'cyber_neon' ? '#22d3ee' : '#f8fafc'}
          emissive={style === 'cyber_neon' ? '#22d3ee' : '#000000'}
          emissiveIntensity={style === 'cyber_neon' ? 0.85 : 0}
          roughness={0.35}
        />
      </mesh>
      {style === 'palace_dome' ? (
        <mesh position={[0, 0.225, 0]} castShadow>
          <sphereGeometry args={[0.092, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={roofColor} roughness={0.28} metalness={0.45} />
        </mesh>
      ) : (
        <mesh position={[0, 0.235, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
          <coneGeometry args={[0.148, 0.115, 4]} />
          <meshStandardMaterial color={roofColor} roughness={0.35} metalness={0.06} />
        </mesh>
      )}
      <mesh position={[0.045, 0.24, -0.03]} castShadow>
        <boxGeometry args={[0.032, 0.075, 0.032]} />
        <meshStandardMaterial color={accentColor} roughness={0.28} metalness={0.65} />
      </mesh>
    </group>
  );
}

function HotelMesh({ style }: { style: BuildingStyle }) {
  const bodyColor =
    style === 'cyber_neon'
      ? '#db2777'
      : style === 'palace_dome'
        ? '#be123c'
        : style === 'riviera_villa'
          ? '#0284c7'
          : '#dc2626';
  const trimColor = style === 'cyber_neon' ? '#22d3ee' : '#f0c75e';

  return (
    <group scale={[1.22, 1.28, 1.22]}>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.05, 0.27]} />
        <meshStandardMaterial color="#3b1118" roughness={0.45} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.17, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.37, 0.24, 0.22]} />
        <meshStandardMaterial
          color={bodyColor}
          emissive={bodyColor}
          emissiveIntensity={style === 'cyber_neon' ? 0.3 : 0.16}
          roughness={0.28}
          metalness={0.1}
        />
      </mesh>
      <mesh position={[0, 0.295, 0]} castShadow>
        <boxGeometry args={[0.398, 0.028, 0.248]} />
        <meshStandardMaterial
          color={trimColor}
          emissive={trimColor}
          emissiveIntensity={style === 'cyber_neon' ? 0.85 : 0.15}
          roughness={0.22}
          metalness={0.55}
        />
      </mesh>
      {style === 'palace_dome' ? (
        <mesh position={[0, 0.34, 0]} castShadow>
          <sphereGeometry args={[0.13, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.24} metalness={0.55} />
        </mesh>
      ) : (
        <mesh position={[0, 0.355, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.26, 0.095, 0.16]} />
          <meshStandardMaterial color={bodyColor} roughness={0.3} metalness={0.12} />
        </mesh>
      )}
      <mesh position={[0, 0.09, 0.125]} castShadow>
        <boxGeometry args={[0.145, 0.032, 0.052]} />
        <meshStandardMaterial color={trimColor} roughness={0.2} metalness={0.6} />
      </mesh>
    </group>
  );
}

/**
 * Level 6 Landmark Skyscraper Spire (Milestone 4 Skyscrapers toggle!)
 */
function SkyscraperMesh({ style }: { style: BuildingStyle }) {
  const spireColor =
    style === 'cyber_neon'
      ? '#38bdf8'
      : style === 'palace_dome'
        ? '#f59e0b'
        : style === 'riviera_villa'
          ? '#60a5fa'
          : '#facc15';

  return (
    <group scale={[1.28, 1.38, 1.28]}>
      <mesh position={[0, 0.03, 0]} castShadow>
        <boxGeometry args={[0.46, 0.06, 0.3]} />
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.24, 0]} castShadow>
        <boxGeometry args={[0.36, 0.38, 0.24]} />
        <meshStandardMaterial
          color="#1e293b"
          emissive={spireColor}
          emissiveIntensity={0.22}
          roughness={0.22}
          metalness={0.45}
        />
      </mesh>
      {/* Glowing horizontal glass floor bands */}
      {[0.14, 0.26, 0.38].map((yPos, idx) => (
        <mesh key={idx} position={[0, yPos, 0]}>
          <boxGeometry args={[0.38, 0.025, 0.26]} />
          <meshBasicMaterial color={spireColor} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 0.52, 0]} castShadow>
        <boxGeometry args={[0.24, 0.2, 0.17]} />
        <meshStandardMaterial
          color="#334155"
          emissive={spireColor}
          emissiveIntensity={0.28}
          roughness={0.2}
          metalness={0.5}
        />
      </mesh>
      {/* Crown beacon spire */}
      <mesh position={[0, 0.72, 0]}>
        <coneGeometry args={[0.06, 0.22, 6]} />
        <meshStandardMaterial
          color={spireColor}
          emissive={spireColor}
          emissiveIntensity={0.9}
          roughness={0.18}
          metalness={0.5}
        />
      </mesh>
    </group>
  );
}

function SpringBuilding({
  item,
  spawnAt,
  style,
}: {
  item: BuildingItem;
  spawnAt: number | null;
  style: BuildingStyle;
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
      {item.tier === 'skyscraper' ? (
        <SkyscraperMesh style={style} />
      ) : item.tier === 'hotel' ? (
        <HotelMesh style={style} />
      ) : (
        <HouseMesh style={style} />
      )}
    </group>
  );
}

export function BuildingManager() {
  const properties = useGameStore((s) => s.gameState?.properties);
  const mapThemeId = useGameStore((s) => s.gameState?.settings.mapThemeId ?? 'metropolis');
  const style = getClientTheme(mapThemeId).buildingStyle;
  const initializedRef = useRef(false);
  const seenKeysRef = useRef<Map<string, number | null>>(new Map());

  const items = useMemo<BuildingItem[]>(() => {
    if (!properties) return [];
    const list: BuildingItem[] = [];
    for (const prop of Object.values(properties)) {
      if (!prop || prop.houses <= 0) continue;
      if (prop.houses >= 6) {
        const slot = getBuildingSlotPosition(prop.tileId, 0, true);
        list.push({
          key: `${prop.tileId}_skyscraper`,
          tileId: prop.tileId,
          ...slot,
          tier: 'skyscraper',
        });
      } else if (prop.houses === 5) {
        const slot = getBuildingSlotPosition(prop.tileId, 0, true);
        list.push({
          key: `${prop.tileId}_hotel`,
          tileId: prop.tileId,
          ...slot,
          tier: 'hotel',
        });
      } else {
        for (let i = 0; i < prop.houses; i++) {
          const slot = getBuildingSlotPosition(prop.tileId, i, false);
          list.push({
            key: `${prop.tileId}_h_${i}`,
            tileId: prop.tileId,
            ...slot,
            tier: 'house',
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
    <group name="buildings-layer" position={[0, 0.025, 0]}>
      {items.map((item) => (
        <SpringBuilding
          key={item.key}
          item={item}
          spawnAt={seenKeysRef.current.get(item.key) ?? null}
          style={style}
        />
      ))}
    </group>
  );
}
