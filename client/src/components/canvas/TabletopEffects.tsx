'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { getClientTheme } from '../../network/mapThemes';
import type { FxEvent } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { getTileTransform, tokenWorldPositions } from './boardGeometry';
import { createCashPopupTexture, getBoardTextureBundle } from './proceduralTextures';

interface PopupItem {
  id: string;
  text: string;
  positive: boolean;
  subtitle?: string;
  x: number;
  z: number;
  startedAt: number;
}

interface CoinParticle {
  active: boolean;
  startedAt: number;
  duration: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arcHeight: number;
  spinOffset: number;
}

interface ConfettiParticle {
  active: boolean;
  startedAt: number;
  duration: number;
  origin: THREE.Vector3;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
}

const CONFETTI_COLORS = ['#facc15', '#34d399', '#fb7185', '#38bdf8', '#c084fc', '#fb923c'];

function FloatingCashSprite({ popup }: { popup: PopupItem }) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const matRef = useRef<THREE.SpriteMaterial>(null);

  const texture = useMemo(
    () => createCashPopupTexture(popup.text, popup.positive, popup.subtitle),
    [popup.text, popup.positive, popup.subtitle]
  );

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  useFrame(() => {
    const sp = spriteRef.current;
    const mat = matRef.current;
    if (!sp || !mat) return;
    const elapsed = (performance.now() - popup.startedAt) / 1000;
    const u = Math.min(1, elapsed / 1.9);
    const ease = 1 - Math.pow(1 - u, 3);
    sp.position.y = 1.45 + ease * 1.45;
    const popScale = u < 0.14 ? 0.65 + (u / 0.14) * 0.45 : 1.1 - Math.max(0, u - 0.14) * 0.12;
    sp.scale.set(1.8 * popScale, 0.6 * popScale, 1);
    mat.opacity = u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1;
  });

  return (
    <sprite
      ref={spriteRef}
      position={[popup.x, 1.45, popup.z]}
      scale={[1.8, 0.6, 1]}
      renderOrder={16}
    >
      <spriteMaterial
        ref={matRef}
        map={texture}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

function resolveEntityWorldPos(
  entityId: string | 'BANK',
  fallbackTileId: number
): THREE.Vector3 {
  if (entityId !== 'BANK') {
    const live = tokenWorldPositions.get(entityId);
    if (live) return new THREE.Vector3(live.x, 0.55, live.z);
  }
  if (entityId === 'BANK') {
    return new THREE.Vector3(0, 0.45, 0);
  }
  const tf = getTileTransform(fallbackTileId);
  return new THREE.Vector3(tf.x, 0.55, tf.z);
}

export function TabletopEffects() {
  const mapThemeId = useGameStore((s) => s.gameState?.settings.mapThemeId ?? 'metropolis');
  const cur = getClientTheme(mapThemeId).currencySymbol;
  const { isMobile } = useMemo(() => getBoardTextureBundle(mapThemeId), [mapThemeId]);
  const fxEvents = useGameStore((s) => s.gameState?.fxEvents);
  const phase = useGameStore((s) => s.gameState?.phase);
  const winnerId = useGameStore((s) => s.gameState?.winnerId);

  const maxCoins = isMobile ? 16 : 32;
  const maxConfetti = isMobile ? 42 : 90;

  const [popups, setPopups] = useState<PopupItem[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const victoryBurstDoneRef = useRef(false);

  const coinsMeshRef = useRef<THREE.InstancedMesh>(null);
  const confettiMeshRef = useRef<THREE.InstancedMesh>(null);
  const jailCageRef = useRef<THREE.Group>(null);
  const sirenRedRef = useRef<THREE.MeshBasicMaterial>(null);
  const sirenBlueRef = useRef<THREE.MeshBasicMaterial>(null);
  const jailSlamStartRef = useRef<number>(0);
  const coinCursorRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const coinsPool = useRef<CoinParticle[]>(
    Array.from({ length: maxCoins }, () => ({
      active: false,
      startedAt: 0,
      duration: 0.9,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      arcHeight: 2.2,
      spinOffset: 0,
    }))
  );

  const confettiPool = useRef<ConfettiParticle[]>(
    Array.from({ length: maxConfetti }, () => ({
      active: false,
      startedAt: 0,
      duration: 2.2,
      origin: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rotSpeed: new THREE.Vector3(),
    }))
  );

  // Initialize confetti instance colors once
  useEffect(() => {
    const mesh = confettiMeshRef.current;
    if (!mesh) return;
    const col = new THREE.Color();
    for (let i = 0; i < maxConfetti; i++) {
      col.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [maxConfetti]);

  const spawnCoinArc = (from: THREE.Vector3, to: THREE.Vector3, amount: number) => {
    const count = Math.min(isMobile ? 6 : 10, Math.max(3, Math.ceil(amount / 100) + 2));
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const idx = coinCursorRef.current % maxCoins;
      coinCursorRef.current += 1;
      const p = coinsPool.current[idx];
      p.active = true;
      p.startedAt = now + i * 55;
      p.duration = 0.72 + (i % 3) * 0.08;
      p.from.copy(from);
      p.to.copy(to);
      p.arcHeight = 1.9 + (i % 4) * 0.35;
      p.spinOffset = i * 0.9;
    }
  };

  const spawnConfettiBurst = (origin: THREE.Vector3) => {
    const now = performance.now();
    for (let i = 0; i < maxConfetti; i++) {
      const p = confettiPool.current[i];
      const angle = (i / maxConfetti) * Math.PI * 2 + (i % 5) * 0.27;
      const speed = 1.8 + ((i * 37) % 100) / 28;
      p.active = true;
      p.startedAt = now + (i % 6) * 28;
      p.duration = 2.1 + ((i * 19) % 10) * 0.08;
      p.origin.copy(origin);
      p.vel.set(Math.cos(angle) * speed, 4.6 + ((i * 23) % 10) * 0.35, Math.sin(angle) * speed);
      p.rotSpeed.set((i % 7) + 2, ((i * 3) % 7) + 2, ((i * 5) % 7) + 2);
    }
  };

  const triggerFx = (fx: FxEvent) => {
    const now = performance.now();
    if (fx.kind === 'CASH_TRANSFER') {
      const fromPos = resolveEntityWorldPos(fx.fromId, fx.tileId);
      const toPos = resolveEntityWorldPos(fx.toId, fx.tileId);
      spawnCoinArc(fromPos, toPos, fx.amount);

      const additions: PopupItem[] = [];
      if (fx.fromId !== 'BANK') {
        additions.push({
          id: `${fx.id}_out`,
          text: `-${cur}${fx.amount.toLocaleString()}`,
          positive: false,
          subtitle: fx.label,
          x: fromPos.x,
          z: fromPos.z,
          startedAt: now,
        });
      }
      if (fx.toId !== 'BANK') {
        additions.push({
          id: `${fx.id}_in`,
          text: `+${cur}${fx.amount.toLocaleString()}`,
          positive: true,
          subtitle: fx.label,
          x: toPos.x,
          z: toPos.z,
          startedAt: now + (fx.fromId !== 'BANK' ? 180 : 0),
        });
      }
      if (additions.length > 0) {
        setPopups((prev) => [...prev.slice(-6), ...additions]);
      }
    } else if (fx.kind === 'JACKPOT_BURST') {
      const targetPos = resolveEntityWorldPos(fx.playerId, fx.tileId);
      spawnCoinArc(new THREE.Vector3(0, 0.5, 0), targetPos, fx.amount);
      spawnConfettiBurst(targetPos);
      setPopups((prev) => [
        ...prev.slice(-6),
        {
          id: `${fx.id}_jp`,
          text: `+${cur}${fx.amount.toLocaleString()}`,
          positive: true,
          subtitle: fx.label ?? 'JACKPOT!',
          x: targetPos.x,
          z: targetPos.z,
          startedAt: now,
        },
      ]);
    } else if (fx.kind === 'JAIL_SLAM') {
      jailSlamStartRef.current = now;
    } else if (fx.kind === 'STRUCTURE_SLAM' && fx.level >= 5) {
      const tf = getTileTransform(fx.tileId);
      spawnConfettiBurst(new THREE.Vector3(tf.x, 0.5, tf.z));
    }
  };

  // Watch server fxEvents ring buffer
  useEffect(() => {
    if (!fxEvents) return;
    if (!initializedRef.current) {
      initializedRef.current = true;
      for (const fx of fxEvents) seenIdsRef.current.add(fx.id);
      return;
    }
    for (const fx of fxEvents) {
      if (!seenIdsRef.current.has(fx.id)) {
        seenIdsRef.current.add(fx.id);
        if (seenIdsRef.current.size > 60) {
          const first = seenIdsRef.current.values().next().value;
          if (first) seenIdsRef.current.delete(first);
        }
        triggerFx(fx);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fxEvents]);

  // Victory confetti fountain
  useEffect(() => {
    if (phase === 'GAME_OVER' && winnerId && !victoryBurstDoneRef.current) {
      victoryBurstDoneRef.current = true;
      const winPos = resolveEntityWorldPos(winnerId, 0);
      spawnConfettiBurst(winPos);
    } else if (phase !== 'GAME_OVER') {
      victoryBurstDoneRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, winnerId]);

  // Garbage-collect expired floating popups
  useEffect(() => {
    if (popups.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = performance.now() - 2100;
      setPopups((prev) => prev.filter((p) => p.startedAt > cutoff));
    }, 300);
    return () => window.clearInterval(timer);
  }, [popups.length]);

  const jailTf = useMemo(() => getTileTransform(10), []);

  useFrame(() => {
    const now = performance.now();

    // 1. Animate pooled gold coins along Bezier arcs
    const cMesh = coinsMeshRef.current;
    if (cMesh) {
      for (let i = 0; i < maxCoins; i++) {
        const p = coinsPool.current[i];
        if (!p.active || now < p.startedAt) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          cMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const u = (now - p.startedAt) / (p.duration * 1000);
        if (u >= 1) {
          p.active = false;
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          cMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const x = THREE.MathUtils.lerp(p.from.x, p.to.x, u);
        const z = THREE.MathUtils.lerp(p.from.z, p.to.z, u);
        const baseY = THREE.MathUtils.lerp(p.from.y, p.to.y, u);
        const y = baseY + Math.sin(u * Math.PI) * p.arcHeight;
        dummy.position.set(x, y, z);
        dummy.rotation.set(u * Math.PI * 5 + p.spinOffset, u * Math.PI * 4, Math.PI / 2);
        const s = Math.sin(Math.min(1, u * 4) * (Math.PI / 2)) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        dummy.scale.setScalar(0.95 * s);
        dummy.updateMatrix();
        cMesh.setMatrixAt(i, dummy.matrix);
      }
      cMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Animate pooled celebration confetti
    const fMesh = confettiMeshRef.current;
    if (fMesh) {
      for (let i = 0; i < maxConfetti; i++) {
        const p = confettiPool.current[i];
        if (!p.active || now < p.startedAt) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          fMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const t = (now - p.startedAt) / 1000;
        if (t >= p.duration) {
          p.active = false;
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          fMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const drag = Math.exp(-0.85 * t);
        const x = p.origin.x + p.vel.x * t * drag;
        const z = p.origin.z + p.vel.z * t * drag;
        const y = Math.max(0.06, p.origin.y + p.vel.y * t - 3.6 * t * t);
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * p.rotSpeed.x, t * p.rotSpeed.y, t * p.rotSpeed.z);
        const fade = t > p.duration * 0.72 ? Math.max(0, 1 - (t - p.duration * 0.72) / (p.duration * 0.28)) : 1;
        dummy.scale.set(0.14 * fade, 0.02 * fade, 0.09 * fade);
        dummy.updateMatrix();
        fMesh.setMatrixAt(i, dummy.matrix);
      }
      fMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Animate Jail Iron Cage slam + siren strobe
    const cage = jailCageRef.current;
    if (cage) {
      const elapsed = (now - jailSlamStartRef.current) / 1000;
      if (jailSlamStartRef.current > 0 && elapsed < 2.2) {
        cage.visible = true;
        if (elapsed < 0.24) {
          const u = elapsed / 0.24;
          cage.position.y = (1 - u * u) * 3.8;
        } else if (elapsed > 1.75) {
          const u = (elapsed - 1.75) / 0.45;
          cage.position.y = u * u * 3.4;
        } else {
          const bt = elapsed - 0.24;
          cage.position.y = Math.abs(Math.sin(bt * 18)) * Math.exp(-9 * bt) * 0.32;
        }
        const pulse = Math.sin(elapsed * 22);
        if (sirenRedRef.current) sirenRedRef.current.opacity = pulse > 0 ? 0.92 : 0.15;
        if (sirenBlueRef.current) sirenBlueRef.current.opacity = pulse <= 0 ? 0.92 : 0.15;
      } else {
        cage.visible = false;
      }
    }
  });

  return (
    <group name="tabletop-fx-layer">
      {/* Floating 3D +/-$ Cash Popups */}
      {popups.map((p) => (
        <FloatingCashSprite key={p.id} popup={p} />
      ))}

      {/* Pooled Arcing Gold Coins */}
      <instancedMesh
        ref={coinsMeshRef}
        args={[undefined, undefined, maxCoins]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.14, 0.14, 0.04, 14]} />
        <meshStandardMaterial
          color="#facc15"
          emissive="#ca8a04"
          emissiveIntensity={0.45}
          metalness={isMobile ? 0.35 : 0.88}
          roughness={0.22}
        />
      </instancedMesh>

      {/* Pooled Celebration Confetti */}
      <instancedMesh
        ref={confettiMeshRef}
        args={[undefined, undefined, maxConfetti]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Miniature 3D Iron Jail Cage Slam & Siren Beacons */}
      <group
        ref={jailCageRef}
        position={[jailTf.x + 0.24, 0, jailTf.z - 0.12]}
        visible={false}
      >
        {/* Top iron roof frame */}
        <mesh position={[0, 0.96, 0]}>
          <boxGeometry args={[1.08, 0.08, 1.08]} />
          <meshStandardMaterial color="#272c34" metalness={0.5} roughness={0.35} />
        </mesh>
        {/* 4 perimeter rows of vertical iron bars */}
        {[-0.46, -0.23, 0, 0.23, 0.46].map((offset, idx) => (
          <group key={idx}>
            <mesh position={[offset, 0.48, 0.48]}>
              <cylinderGeometry args={[0.024, 0.024, 0.96, 8]} />
              <meshStandardMaterial color="#333b47" metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh position={[offset, 0.48, -0.48]}>
              <cylinderGeometry args={[0.024, 0.024, 0.96, 8]} />
              <meshStandardMaterial color="#333b47" metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh position={[0.48, 0.48, offset]}>
              <cylinderGeometry args={[0.024, 0.024, 0.96, 8]} />
              <meshStandardMaterial color="#333b47" metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh position={[-0.48, 0.48, offset]}>
              <cylinderGeometry args={[0.024, 0.024, 0.96, 8]} />
              <meshStandardMaterial color="#333b47" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        ))}
        {/* Alternating Red & Blue Police Siren Lights */}
        <mesh position={[-0.22, 1.08, 0]}>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshBasicMaterial ref={sirenRedRef} color="#ef4444" transparent opacity={0.9} toneMapped={false} />
        </mesh>
        <mesh position={[0.22, 1.08, 0]}>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshBasicMaterial ref={sirenBlueRef} color="#3b82f6" transparent opacity={0.2} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
