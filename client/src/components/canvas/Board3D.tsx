'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../../network/useGameStore';
import {
  BOARD_HALF,
  BOARD_SIZE,
  FRAME_OUTER,
  TILE_TRANSFORMS,
} from './boardGeometry';
import { getBoardTextureBundle } from './proceduralTextures';

const FRAME_THICKNESS = (FRAME_OUTER - BOARD_SIZE) / 2; // 0.65
const FRAME_HEIGHT = 0.48;

export function Board3D() {
  const textures = useMemo(() => getBoardTextureBundle(), []);
  const properties = useGameStore((s) => s.gameState?.properties);
  const players = useGameStore((s) => s.gameState?.players);
  const activePlayerId = useGameStore((s) => s.gameState?.activePlayerId);
  const lastCard = useGameStore((s) => s.gameState?.lastCard);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredPlayerId = useGameStore((s) => s.hoveredPlayerId);
  const setSelectedTileId = useGameStore((s) => s.setSelectedTileId);

  const [hoveredTileId, setHoveredTileId] = useState<number | null>(null);

  const activeRingRef = useRef<THREE.Mesh>(null);
  const chanceTopCardRef = useRef<THREE.Mesh>(null);
  const chestTopCardRef = useRef<THREE.Mesh>(null);
  const cardLiftState = useRef<{ deck: 'chance' | 'community_chest' | null; start: number; id: string }>({
    deck: null,
    start: 0,
    id: '',
  });

  if (lastCard && lastCard.eventId !== cardLiftState.current.id) {
    cardLiftState.current = {
      deck: lastCard.deck,
      start: performance.now(),
      id: lastCard.eventId,
    };
  }

  const playerColorMap = useMemo(() => {
    const m = new Map<string, string>();
    if (players) {
      for (const p of players) m.set(p.id, p.color);
    }
    return m;
  }, [players]);

  const activePlayer = players?.find((p) => p.id === activePlayerId);
  const activeTileTf = activePlayer ? TILE_TRANSFORMS[activePlayer.position] : null;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (activeRingRef.current) {
      const pulse = 1 + Math.sin(t * 3.6) * 0.045;
      activeRingRef.current.scale.set(pulse, pulse, 1);
    }

    const elapsed = (performance.now() - cardLiftState.current.start) / 1000;
    const lift =
      cardLiftState.current.deck && elapsed < 1.35
        ? Math.sin((elapsed / 1.35) * Math.PI) * 0.55
        : 0;

    if (chanceTopCardRef.current) {
      const targetY = 0.095 + (cardLiftState.current.deck === 'chance' ? lift : 0);
      chanceTopCardRef.current.position.y = THREE.MathUtils.lerp(
        chanceTopCardRef.current.position.y,
        targetY,
        0.2
      );
    }
    if (chestTopCardRef.current) {
      const targetY = 0.095 + (cardLiftState.current.deck === 'community_chest' ? lift : 0);
      chestTopCardRef.current.position.y = THREE.MathUtils.lerp(
        chestTopCardRef.current.position.y,
        targetY,
        0.2
      );
    }
  });

  const frameCenterDist = BOARD_HALF + FRAME_THICKNESS / 2;
  const brassInlayOffset = FRAME_OUTER / 2 - 0.34;
  const outerTrimDist = FRAME_OUTER / 2 + 0.04;

  return (
    <group name="metropolis-board-root">
      {/* ================================================================= */}
      {/* SCULPTED PARLOR GAMING TABLE & EMERALD BAIZE MAT                  */}
      {/* ================================================================= */}
      {/* Warm Walnut Parlor Tabletop */}
      <mesh position={[0, -0.62, 0]} receiveShadow>
        <boxGeometry args={[24, 0.5, 24]} />
        <meshStandardMaterial
          map={textures.parlorWalnut}
          roughness={0.62}
          metalness={0.04}
          envMapIntensity={0.45}
        />
      </mesh>

      {/* Recessed Deep Emerald Table Felt Mat Beneath Board */}
      <mesh position={[0, -0.355, 0]} receiveShadow>
        <boxGeometry args={[17.2, 0.04, 17.2]} />
        <meshStandardMaterial color="#0f2c24" roughness={0.94} metalness={0.02} envMapIntensity={0.2} />
      </mesh>

      {/* Brass Perimeter Trim Framing the Emerald Table Felt Mat */}
      {[
        { pos: [0, -0.33, 8.62] as [number, number, number], size: [17.36, 0.035, 0.08] as [number, number, number] },
        { pos: [0, -0.33, -8.62] as [number, number, number], size: [17.36, 0.035, 0.08] as [number, number, number] },
        { pos: [8.62, -0.33, 0] as [number, number, number], size: [0.08, 0.035, 17.2] as [number, number, number] },
        { pos: [-8.62, -0.33, 0] as [number, number, number], size: [0.08, 0.035, 17.2] as [number, number, number] },
      ].map((m, i) => (
        <mesh key={`mat-trim-${i}`} position={m.pos}>
          <boxGeometry args={m.size} />
          <meshStandardMaterial color="#b38938" metalness={0.85} roughness={0.28} />
        </mesh>
      ))}

      {/* Stepped Lower Mahogany Board Plinth (Creates crisp shadow step!) */}
      <mesh position={[0, -0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[FRAME_OUTER + 0.42, 0.2, FRAME_OUTER + 0.42]} />
        <meshStandardMaterial
          map={textures.mahogany.map}
          roughnessMap={textures.mahogany.roughnessMap}
          normalMap={textures.mahogany.normalMap}
          color="#7e4a34"
          roughness={0.36}
          metalness={0.08}
        />
      </mesh>

      {/* Solid Sub-Board Core Slab */}
      <mesh position={[0, -0.16, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_SIZE + 0.14, 0.3, BOARD_SIZE + 0.14]} />
        <meshStandardMaterial
          map={textures.mahogany.map}
          roughnessMap={textures.mahogany.roughnessMap}
          normalMap={textures.mahogany.normalMap}
          roughness={0.4}
          metalness={0.06}
        />
      </mesh>

      {/* 4 Raised Beveled Dark Mahogany Outer Frame Rails */}
      {[
        { pos: [0, -0.02, frameCenterDist] as [number, number, number], size: [FRAME_OUTER, FRAME_HEIGHT, FRAME_THICKNESS] as [number, number, number] },
        { pos: [0, -0.02, -frameCenterDist] as [number, number, number], size: [FRAME_OUTER, FRAME_HEIGHT, FRAME_THICKNESS] as [number, number, number] },
        { pos: [frameCenterDist, -0.02, 0] as [number, number, number], size: [FRAME_THICKNESS, FRAME_HEIGHT, BOARD_SIZE] as [number, number, number] },
        { pos: [-frameCenterDist, -0.02, 0] as [number, number, number], size: [FRAME_THICKNESS, FRAME_HEIGHT, BOARD_SIZE] as [number, number, number] },
      ].map((rail, i) => (
        <mesh key={i} position={rail.pos} castShadow receiveShadow>
          <boxGeometry args={rail.size} />
          <meshStandardMaterial
            map={textures.mahogany.map}
            roughnessMap={textures.mahogany.roughnessMap}
            normalMap={textures.mahogany.normalMap}
            normalScale={new THREE.Vector2(0.75, 0.75)}
            roughness={0.32}
            metalness={0.08}
          />
        </mesh>
      ))}

      {/* Outer Brushed Brass Edge Molding (sharply defines outer silhouette of board!) */}
      {[
        { pos: [0, 0.19, outerTrimDist] as [number, number, number], size: [FRAME_OUTER + 0.14, 0.08, 0.07] as [number, number, number] },
        { pos: [0, 0.19, -outerTrimDist] as [number, number, number], size: [FRAME_OUTER + 0.14, 0.08, 0.07] as [number, number, number] },
        { pos: [outerTrimDist, 0.19, 0] as [number, number, number], size: [0.07, 0.08, FRAME_OUTER + 0.06] as [number, number, number] },
        { pos: [-outerTrimDist, 0.19, 0] as [number, number, number], size: [0.07, 0.08, FRAME_OUTER + 0.06] as [number, number, number] },
      ].map((trim, i) => (
        <mesh key={`outer-brass-${i}`} position={trim.pos} castShadow>
          <boxGeometry args={trim.size} />
          <meshStandardMaterial
            color="#dfba64"
            roughnessMap={textures.brushedMetal.roughnessMap}
            normalMap={textures.brushedMetal.normalMap}
            metalness={0.93}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* Inner Continuous Brushed Brass Bezel Trim */}
      {[
        { pos: [0, 0.075, BOARD_HALF + 0.045] as [number, number, number], size: [BOARD_SIZE + 0.18, 0.15, 0.09] as [number, number, number] },
        { pos: [0, 0.075, -(BOARD_HALF + 0.045)] as [number, number, number], size: [BOARD_SIZE + 0.18, 0.15, 0.09] as [number, number, number] },
        { pos: [BOARD_HALF + 0.045, 0.075, 0] as [number, number, number], size: [0.09, 0.15, BOARD_SIZE] as [number, number, number] },
        { pos: [-(BOARD_HALF + 0.045), 0.075, 0] as [number, number, number], size: [0.09, 0.15, BOARD_SIZE] as [number, number, number] },
      ].map((trim, i) => (
        <mesh key={`inner-brass-${i}`} position={trim.pos} castShadow receiveShadow>
          <boxGeometry args={trim.size} />
          <meshStandardMaterial
            color="#e3bc66"
            roughnessMap={textures.brushedMetal.roughnessMap}
            normalMap={textures.brushedMetal.normalMap}
            metalness={0.94}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* 4 Polished Brass Corner Inlay Plates + Decorative Rivets */}
      {[
        [-brassInlayOffset, -brassInlayOffset],
        [brassInlayOffset, -brassInlayOffset],
        [-brassInlayOffset, brassInlayOffset],
        [brassInlayOffset, brassInlayOffset],
      ].map(([cx, cz], i) => (
        <group key={i} position={[cx, 0.225, cz]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.045, 0.78]} />
            <meshStandardMaterial
              color="#ebc670"
              roughnessMap={textures.brushedMetal.roughnessMap}
              normalMap={textures.brushedMetal.normalMap}
              metalness={0.96}
              roughness={0.16}
            />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <cylinderGeometry args={[0.085, 0.085, 0.032, 16]} />
            <meshStandardMaterial color="#f8db8e" metalness={0.96} roughness={0.14} />
          </mesh>
        </group>
      ))}

      {/* Master 40-Tile Board Surface (Matte, low envMapIntensity so ink NEVER washes out!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[BOARD_SIZE, BOARD_SIZE]} />
        <meshStandardMaterial
          map={textures.board.map}
          roughnessMap={textures.board.roughnessMap}
          normalMap={textures.board.normalMap}
          normalScale={new THREE.Vector2(0.22, 0.22)}
          roughness={0.94}
          metalness={0.0}
          envMapIntensity={0.22}
        />
      </mesh>

      {/* Recessed 3D Community Chest Card Deck (Top-Left Diagonal) */}
      <group position={[-2.75, 0.01, -2.75]} rotation={[0, Math.PI / 4, 0]}>
        <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.92, 0.07, 1.26]} />
          <meshStandardMaterial color="#0b241d" roughness={0.85} envMapIntensity={0.3} />
        </mesh>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.06, 1.1]} />
          <meshStandardMaterial color="#efe5cf" roughness={0.72} envMapIntensity={0.25} />
        </mesh>
        <mesh ref={chestTopCardRef} position={[0, 0.095, 0]} castShadow>
          <boxGeometry args={[1.76, 0.018, 1.1]} />
          <meshStandardMaterial map={textures.chestCardBack} roughness={0.62} envMapIntensity={0.3} />
        </mesh>
      </group>

      {/* Recessed 3D Chance Card Deck (Bottom-Right Diagonal) */}
      <group position={[2.75, 0.01, 2.75]} rotation={[0, Math.PI / 4, 0]}>
        <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.92, 0.07, 1.26]} />
          <meshStandardMaterial color="#2a1608" roughness={0.85} envMapIntensity={0.3} />
        </mesh>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.06, 1.1]} />
          <meshStandardMaterial color="#f5ebd5" roughness={0.72} envMapIntensity={0.25} />
        </mesh>
        <mesh ref={chanceTopCardRef} position={[0, 0.095, 0]} castShadow>
          <boxGeometry args={[1.76, 0.018, 1.1]} />
          <meshStandardMaterial map={textures.chanceCardBack} roughness={0.62} envMapIntensity={0.3} />
        </mesh>
      </group>

      {/* Interactive 40-Tile Click Zones + Ownership Markers + Richup Hover Highlights + Mortgage Veils */}
      {TILE_TRANSFORMS.map((tf) => {
        const prop = properties?.[tf.id];
        const ownerColor = prop?.ownerId ? playerColorMap.get(prop.ownerId) : undefined;
        const isHovered = hoveredTileId === tf.id;
        const isSelected = selectedTileId === tf.id;
        const isOwnerHovered = Boolean(hoveredPlayerId && prop?.ownerId === hoveredPlayerId);

        return (
          <group
            key={tf.id}
            position={[tf.x, 0.008, tf.z]}
            rotation={[0, tf.rotationY, 0]}
          >
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedTileId(tf.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredTileId(tf.id);
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                setHoveredTileId((prev) => (prev === tf.id ? null : prev));
                document.body.style.cursor = 'auto';
              }}
            >
              <planeGeometry args={[tf.width - 0.02, tf.depth - 0.02]} />
              <meshBasicMaterial
                color={
                  isOwnerHovered && ownerColor
                    ? ownerColor
                    : isSelected
                      ? '#f5d061'
                      : '#ffffff'
                }
                transparent
                opacity={isOwnerHovered ? 0.38 : isSelected ? 0.24 : isHovered ? 0.14 : 0}
                depthWrite={false}
              />
            </mesh>

            {ownerColor && (
              <mesh
                position={[0, isOwnerHovered ? 0.035 : 0.016, tf.depth / 2 - 0.07]}
                castShadow
              >
                <boxGeometry
                  args={[tf.width * 0.82, isOwnerHovered ? 0.055 : 0.032, 0.12]}
                />
                <meshStandardMaterial
                  color={ownerColor}
                  emissive={ownerColor}
                  emissiveIntensity={isOwnerHovered ? 1.5 : 0.45}
                  metalness={0.4}
                  roughness={0.28}
                />
              </mesh>
            )}

            {prop?.mortgaged && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
                <planeGeometry args={[tf.width - 0.06, tf.depth - 0.06]} />
                <meshBasicMaterial color="#0f172a" transparent opacity={0.5} depthWrite={false} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Glowing Brass Beacon Ring Under Active Player's Tile */}
      {activeTileTf && (
        <mesh
          ref={activeRingRef}
          position={[activeTileTf.x, 0.022, activeTileTf.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.46, 0.59, 32]} />
          <meshStandardMaterial
            color="#fde047"
            emissive="#f59e0b"
            emissiveIntensity={1.6}
            transparent
            opacity={0.88}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
