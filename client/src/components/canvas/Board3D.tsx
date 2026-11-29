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
const FRAME_HEIGHT = 0.42;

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
      const pulse = 1 + Math.sin(t * 3.4) * 0.035;
      activeRingRef.current.scale.set(pulse, pulse, 1);
    }

    // Subtle lift-and-settle animation when Chance or Community Chest card is drawn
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

  return (
    <group name="metropolis-board-root">
      {/* Dark Felt Tabletop Pedestal Under Board */}
      <mesh position={[0, -0.52, 0]} receiveShadow>
        <boxGeometry args={[28, 0.36, 28]} />
        <meshStandardMaterial color="#0b1513" roughness={0.92} metalness={0.04} />
      </mesh>

      {/* Solid Sub-Board Core Slab */}
      <mesh position={[0, -0.18, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_SIZE + 0.1, 0.34, BOARD_SIZE + 0.1]} />
        <meshStandardMaterial
          map={textures.mahogany.map}
          roughnessMap={textures.mahogany.roughnessMap}
          normalMap={textures.mahogany.normalMap}
          roughness={0.42}
          metalness={0.05}
        />
      </mesh>

      {/* 4 Beveled Dark Mahogany Outer Frame Rails */}
      {[
        { pos: [0, -0.05, frameCenterDist] as [number, number, number], size: [FRAME_OUTER, FRAME_HEIGHT, FRAME_THICKNESS] as [number, number, number] },
        { pos: [0, -0.05, -frameCenterDist] as [number, number, number], size: [FRAME_OUTER, FRAME_HEIGHT, FRAME_THICKNESS] as [number, number, number] },
        { pos: [frameCenterDist, -0.05, 0] as [number, number, number], size: [FRAME_THICKNESS, FRAME_HEIGHT, BOARD_SIZE] as [number, number, number] },
        { pos: [-frameCenterDist, -0.05, 0] as [number, number, number], size: [FRAME_THICKNESS, FRAME_HEIGHT, BOARD_SIZE] as [number, number, number] },
      ].map((rail, i) => (
        <mesh key={i} position={rail.pos} castShadow receiveShadow>
          <boxGeometry args={rail.size} />
          <meshStandardMaterial
            map={textures.mahogany.map}
            roughnessMap={textures.mahogany.roughnessMap}
            normalMap={textures.mahogany.normalMap}
            normalScale={new THREE.Vector2(0.7, 0.7)}
            roughness={0.34}
            metalness={0.08}
          />
        </mesh>
      ))}

      {/* Inner Continuous Brushed Brass Bezel Trim */}
      {[
        { pos: [0, 0.05, BOARD_HALF + 0.04] as [number, number, number], size: [BOARD_SIZE + 0.16, 0.11, 0.08] as [number, number, number] },
        { pos: [0, 0.05, -(BOARD_HALF + 0.04)] as [number, number, number], size: [BOARD_SIZE + 0.16, 0.11, 0.08] as [number, number, number] },
        { pos: [BOARD_HALF + 0.04, 0.05, 0] as [number, number, number], size: [0.08, 0.11, BOARD_SIZE] as [number, number, number] },
        { pos: [-(BOARD_HALF + 0.04), 0.05, 0] as [number, number, number], size: [0.08, 0.11, BOARD_SIZE] as [number, number, number] },
      ].map((trim, i) => (
        <mesh key={i} position={trim.pos} castShadow receiveShadow>
          <boxGeometry args={trim.size} />
          <meshStandardMaterial
            color="#d4aa52"
            roughnessMap={textures.brushedMetal.roughnessMap}
            normalMap={textures.brushedMetal.normalMap}
            metalness={0.92}
            roughness={0.22}
          />
        </mesh>
      ))}

      {/* 4 Polished Brass Corner Inlay Brackets + Rivets */}
      {[
        [-brassInlayOffset, -brassInlayOffset],
        [brassInlayOffset, -brassInlayOffset],
        [-brassInlayOffset, brassInlayOffset],
        [brassInlayOffset, brassInlayOffset],
      ].map(([cx, cz], i) => (
        <group key={i} position={[cx, 0.17, cz]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.035, 0.72]} />
            <meshStandardMaterial
              color="#dfb762"
              roughnessMap={textures.brushedMetal.roughnessMap}
              normalMap={textures.brushedMetal.normalMap}
              metalness={0.95}
              roughness={0.18}
            />
          </mesh>
          <mesh position={[0, 0.025, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.03, 16]} />
            <meshStandardMaterial color="#f2cf7e" metalness={0.96} roughness={0.14} />
          </mesh>
        </group>
      ))}

      {/* Master 40-Tile Emerald Linen & Parchment Printed Board Surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[BOARD_SIZE, BOARD_SIZE]} />
        <meshStandardMaterial
          map={textures.board.map}
          roughnessMap={textures.board.roughnessMap}
          normalMap={textures.board.normalMap}
          normalScale={new THREE.Vector2(0.35, 0.35)}
          roughness={0.86}
          metalness={0.02}
        />
      </mesh>

      {/* Recessed 3D Community Chest Card Deck (Top-Left Diagonal) */}
      <group position={[-2.75, 0.01, -2.75]} rotation={[0, Math.PI / 4, 0]}>
        <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.9, 0.07, 1.24]} />
          <meshStandardMaterial color="#0b241d" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.06, 1.1]} />
          <meshStandardMaterial color="#e8dec7" roughness={0.65} />
        </mesh>
        <mesh ref={chestTopCardRef} position={[0, 0.095, 0]} castShadow>
          <boxGeometry args={[1.76, 0.016, 1.1]} />
          <meshStandardMaterial map={textures.chestCardBack} roughness={0.48} metalness={0.06} />
        </mesh>
      </group>

      {/* Recessed 3D Chance Card Deck (Bottom-Right Diagonal) */}
      <group position={[2.75, 0.01, 2.75]} rotation={[0, Math.PI / 4, 0]}>
        <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.9, 0.07, 1.24]} />
          <meshStandardMaterial color="#2a1608" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.06, 1.1]} />
          <meshStandardMaterial color="#f2e6ce" roughness={0.65} />
        </mesh>
        <mesh ref={chanceTopCardRef} position={[0, 0.095, 0]} castShadow>
          <boxGeometry args={[1.76, 0.016, 1.1]} />
          <meshStandardMaterial map={textures.chanceCardBack} roughness={0.48} metalness={0.06} />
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
            {/* Invisible Click/Hover Hit Plane */}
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
                color={isOwnerHovered && ownerColor ? ownerColor : isSelected ? '#f5d061' : '#ffffff'}
                transparent
                opacity={isOwnerHovered ? 0.36 : isSelected ? 0.24 : isHovered ? 0.14 : 0}
                depthWrite={false}
              />
            </mesh>

            {/* Ownership Brass/Color Plate on Outer Edge */}
            {ownerColor && (
              <mesh position={[0, isOwnerHovered ? 0.028 : 0.012, tf.depth / 2 - 0.065]} castShadow>
                <boxGeometry args={[tf.width * 0.78, isOwnerHovered ? 0.048 : 0.026, 0.1]} />
                <meshStandardMaterial
                  color={ownerColor}
                  emissive={ownerColor}
                  emissiveIntensity={isOwnerHovered ? 1.45 : 0.28}
                  metalness={0.45}
                  roughness={0.3}
                />
              </mesh>
            )}

            {/* Mortgaged Dark Translucent Veil */}
            {prop?.mortgaged && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
                <planeGeometry args={[tf.width - 0.06, tf.depth - 0.06]} />
                <meshBasicMaterial color="#0f172a" transparent opacity={0.48} depthWrite={false} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Glowing Brass Beacon Ring Under Active Player's Tile */}
      {activeTileTf && (
        <mesh
          ref={activeRingRef}
          position={[activeTileTf.x, 0.018, activeTileTf.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.42, 0.52, 32]} />
          <meshStandardMaterial
            color="#f5c962"
            emissive="#f5b83d"
            emissiveIntensity={1.4}
            transparent
            opacity={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
