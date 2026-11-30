'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { tabletopAudio } from '../../audio/tabletopAudio';
import type { PlayerState, TokenType } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { getTokenSlotPosition, tokenWorldPositions } from './boardGeometry';
import { getHeroTexturePack } from './heroTextures';
import {
  createEmoteBubbleTexture,
  createPlayerBadgeTexture,
  getBoardTextureBundle,
} from './proceduralTextures';

const TOKEN_FINISH: Record<
  TokenType,
  { color: string; metalness: number; roughness: number }
> = {
  spider_man: { color: '#ef4444', metalness: 0.25, roughness: 0.35 },
  iron_man: { color: '#dc2626', metalness: 0.78, roughness: 0.2 },
  batman: { color: '#334155', metalness: 0.42, roughness: 0.36 },
  captain_america: { color: '#2563eb', metalness: 0.35, roughness: 0.32 },
  thor: { color: '#64748b', metalness: 0.7, roughness: 0.24 },
  hulk: { color: '#22c55e', metalness: 0.14, roughness: 0.45 },
  black_panther: { color: '#27272a', metalness: 0.62, roughness: 0.26 },
  wonder_woman: { color: '#e11d48', metalness: 0.52, roughness: 0.28 },
  top_hat: { color: '#f5cf6b', metalness: 0.78, roughness: 0.2 },
  roadster: { color: '#f1f5f9', metalness: 0.8, roughness: 0.18 },
  battleship: { color: '#9ab2cc', metalness: 0.76, roughness: 0.24 },
  scottie_dog: { color: '#d2dbe6', metalness: 0.76, roughness: 0.22 },
  thimble: { color: '#f3e6cc', metalness: 0.78, roughness: 0.2 },
  wheelbarrow: { color: '#e6a063', metalness: 0.78, roughness: 0.22 },
  golden_crown: { color: '#fde047', metalness: 0.82, roughness: 0.16 },
  vintage_biplane: { color: '#e2e8f0', metalness: 0.82, roughness: 0.18 },
  luxury_yacht: { color: '#f8fafc', metalness: 0.72, roughness: 0.2 },
  cyber_drone: { color: '#38bdf8', metalness: 0.78, roughness: 0.2 },
};

function DieCastSculpture({ token }: { token: TokenType }) {
  const { brushedMetal, isMobile } = useMemo(() => getBoardTextureBundle(), []);
  const heroTex = useMemo(() => getHeroTexturePack(), []);
  const finish = TOKEN_FINISH[token];
  const matProps = isMobile
    ? {
        color: finish.color,
        emissive: finish.color,
        emissiveIntensity: 0.18,
        metalness: 0.3,
        roughness: 0.28,
      }
    : {
        color: finish.color,
        emissive: finish.color,
        emissiveIntensity: 0.12,
        metalness: finish.metalness,
        roughness: finish.roughness,
        envMapIntensity: 1.35,
        roughnessMap: brushedMetal.roughnessMap,
        normalMap: brushedMetal.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
      };

  switch (token) {
    case 'spider_man':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Sculpted Red & Cobalt Blue Heroic Shoulder Bust */}
          <mesh position={[0, 0.085, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.19, 0.14, 24]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.22} roughness={0.34} />
          </mesh>
          {/* Crimson Web-Suit Chest V-Panel */}
          <mesh position={[0, 0.095, 0.042]} castShadow>
            <boxGeometry args={[0.18, 0.13, 0.13]} />
            <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.24} roughness={0.3} />
          </mesh>
          {/* Sculpted Black Spider Emblem on Chest */}
          <mesh position={[0, 0.1, 0.112]}>
            <octahedronGeometry args={[0.032, 0]} />
            <meshStandardMaterial color="#09090b" roughness={0.3} />
          </mesh>
          {/* Bold Collector's Sculpted Spider-Man Masked Head (Webbed Red + Curved Teardrop Lenses!) */}
          <group position={[0, 0.285, 0.01]} rotation={[-0.22, 0, 0]}>
            <mesh rotation={[0, -Math.PI / 2, 0]} scale={[1.02, 1.18, 1.06]} castShadow>
              <sphereGeometry args={[0.155, 28, 22]} />
              <meshStandardMaterial
                map={heroTex.spiderMask}
                emissive="#ef4444"
                emissiveIntensity={0.14}
                roughness={0.28}
                metalness={0.12}
              />
            </mesh>
          </group>
        </group>
      );

    case 'iron_man':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Armored Mark 85 Crimson & Gold Shoulder Bust */}
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.2, 0.15, 20]} />
            <meshStandardMaterial color="#b91c1c" metalness={0.78} roughness={0.2} emissive="#7f1d1d" emissiveIntensity={0.22} />
          </mesh>
          {/* Brushed-Gold Shoulder Pauldrons */}
          {[-0.175, 0.175].map((px, i) => (
            <mesh key={i} position={[px, 0.13, 0]} castShadow>
              <sphereGeometry args={[0.068, 14, 12]} />
              <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.16} emissive="#a16207" emissiveIntensity={0.2} />
            </mesh>
          ))}
          {/* Glowing Electric-Cyan Chest Arc Reactor */}
          <mesh position={[0, 0.1, 0.152]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.052, 0.052, 0.022, 20]} />
            <meshStandardMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={1.9} roughness={0.1} />
          </mesh>
          <mesh position={[0, 0.1, 0.158]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.044, 0.009, 8, 20]} />
            <meshStandardMaterial color="#facc15" metalness={0.9} roughness={0.15} />
          </mesh>
          {/* Collector's Sculpted Iron Man Mark Helmet (Crimson + Brushed Gold Faceplate + Cyan Eyes) */}
          <group position={[0, 0.295, 0.01]} rotation={[-0.22, 0, 0]}>
            <mesh rotation={[0, -Math.PI / 2, 0]} scale={[1.0, 1.18, 1.08]} castShadow>
              <sphereGeometry args={[0.152, 28, 22]} />
              <meshStandardMaterial
                map={heroTex.ironMask}
                metalness={isMobile ? 0.35 : 0.72}
                roughness={0.22}
                emissive="#ffffff"
                emissiveMap={heroTex.ironMask}
                emissiveIntensity={0.18}
              />
            </mesh>
          </group>
        </group>
      );

    case 'batman':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Dramatic Swept Scalloped Dark Knight Bat-Cape Wings */}
          <mesh position={[0, 0.135, -0.09]} rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.25, 0.035]} />
            <meshStandardMaterial color="#0f172a" emissive="#1e293b" emissiveIntensity={0.22} roughness={0.5} />
          </mesh>
          {/* Armored Graphite Chest Bust */}
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.165, 0.195, 0.15, 20]} />
            <meshStandardMaterial color="#1e293b" emissive="#0f172a" emissiveIntensity={0.26} metalness={0.45} roughness={0.35} />
          </mesh>
          {/* Metallic Gold Oval Bat-Crest + Sculpted Bat Emblem */}
          <mesh position={[0, 0.105, 0.152]} rotation={[Math.PI / 2, 0, 0]} scale={[1.35, 1, 0.78]}>
            <cylinderGeometry args={[0.056, 0.056, 0.018, 20]} />
            <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.4} metalness={0.75} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.105, 0.164]}>
            <boxGeometry args={[0.092, 0.026, 0.008]} />
            <meshStandardMaterial color="#09090b" roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.108, 0.164]}>
            <boxGeometry args={[0.028, 0.048, 0.008]} />
            <meshStandardMaterial color="#09090b" roughness={0.25} />
          </mesh>
          {/* Collector's Sculpted Dark Knight Cowl with Tall Swept Bat-Ears & Glowing White Eyes */}
          <group position={[0, 0.285, 0.01]} rotation={[-0.2, 0, 0]}>
            <mesh rotation={[0, -Math.PI / 2, 0]} scale={[1.0, 1.14, 1.04]} castShadow>
              <sphereGeometry args={[0.145, 26, 20]} />
              <meshStandardMaterial
                map={heroTex.batmanCowl}
                metalness={0.38}
                roughness={0.32}
                emissive="#ffffff"
                emissiveMap={heroTex.batmanCowl}
                emissiveIntensity={0.2}
              />
            </mesh>
            {/* Tall Pointed Iconic Bat-Ears */}
            {[-0.088, 0.088].map((ex, i) => (
              <mesh key={i} position={[ex, 0.17, -0.02]} rotation={[-0.14, 0, i === 0 ? 0.14 : -0.14]} castShadow>
                <coneGeometry args={[0.042, 0.185, 5]} />
                <meshStandardMaterial color="#1e293b" emissive="#0f172a" emissiveIntensity={0.24} metalness={0.5} roughness={0.28} />
              </mesh>
            ))}
          </group>
        </group>
      );

    case 'captain_america':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Royal Blue Tactical Pedestal Collar */}
          <mesh position={[0, 0.065, -0.02]} castShadow>
            <cylinderGeometry args={[0.14, 0.18, 0.1, 20]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.24} metalness={0.5} roughness={0.3} />
          </mesh>
          {/* Iconic Oversized Curved 3D Vibranium Shield (Tilted Upward for Razor-Sharp Top & Side View!) */}
          <group position={[0, 0.24, 0.02]} rotation={[-0.42, 0, 0]}>
            {/* Silver Brushed Outer Rim */}
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.238, 0.238, 0.028, 36]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.18} />
            </mesh>
            {/* Front Painted Concentric Red-White-Red-Blue + 5-Pointed Star Face */}
            <mesh position={[0, 0, 0.016]} rotation={[0, 0, 0]} castShadow>
              <circleGeometry args={[0.23, 36]} />
              <meshStandardMaterial
                map={heroTex.capShield}
                metalness={isMobile ? 0.25 : 0.62}
                roughness={0.22}
                emissive="#ffffff"
                emissiveMap={heroTex.capShield}
                emissiveIntensity={0.22}
              />
            </mesh>
            {/* Back Painted Shield Face (so rotating camera around the board looks equally iconic!) */}
            <mesh position={[0, 0, -0.016]} rotation={[0, Math.PI, 0]}>
              <circleGeometry args={[0.23, 36]} />
              <meshStandardMaterial
                map={heroTex.capShield}
                metalness={isMobile ? 0.25 : 0.62}
                roughness={0.22}
                emissive="#ffffff"
                emissiveMap={heroTex.capShield}
                emissiveIntensity={0.18}
              />
            </mesh>
          </group>
        </group>
      );

    case 'thor':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Flowing Crimson Asgardian Cape Pedestal */}
          <mesh position={[0, 0.06, -0.02]} castShadow>
            <cylinderGeometry args={[0.14, 0.19, 0.1, 20]} />
            <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.26} roughness={0.45} />
          </mesh>
          {/* Iconic Sculpted Mjölnir Rising Heroically at an Angle with Norse Rune Glow */}
          <group position={[0, 0.22, 0]} rotation={[0.2, 0, -0.32]}>
            {/* Leather-wrapped grip handle + silver pommel */}
            <mesh position={[0, -0.1, 0]} castShadow>
              <cylinderGeometry args={[0.032, 0.036, 0.26, 14]} />
              <meshStandardMaterial color="#78350f" roughness={0.55} />
            </mesh>
            <mesh position={[0, -0.22, 0]}>
              <sphereGeometry args={[0.046, 12, 12]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.18} />
            </mesh>
            {/* Massive Beveled Uru Metal Mjölnir Hammer Head */}
            <mesh position={[0, 0.09, 0]} castShadow>
              <boxGeometry args={[0.31, 0.175, 0.185]} />
              <meshStandardMaterial
                map={heroTex.thorHammer}
                metalness={isMobile ? 0.35 : 0.78}
                roughness={0.2}
                emissive="#38bdf8"
                emissiveMap={heroTex.thorHammer}
                emissiveIntensity={0.32}
              />
            </mesh>
            {/* Crackling Storm-Blue Lightning Ring */}
            <mesh position={[0, 0.09, 0]} rotation={[Math.PI / 2, 0.3, 0]}>
              <torusGeometry args={[0.21, 0.012, 8, 24]} />
              <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={1.6} />
            </mesh>
          </group>
        </group>
      );

    case 'hulk':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Tattered Purple Collar Base */}
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.21, 0.1, 20]} />
            <meshStandardMaterial color="#7e22ce" emissive="#581c87" emissiveIntensity={0.28} roughness={0.48} />
          </mesh>
          {/* Massive Muscular Gamma-Emerald Shoulders */}
          <mesh position={[0, 0.14, 0]} castShadow>
            <boxGeometry args={[0.32, 0.12, 0.18]} />
            <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.24} roughness={0.4} />
          </mesh>
          {/* Large Collector's Sculpted Roaring Hulk Head (Spiky Black Hair + Furrowed Brow + Gritted Teeth) */}
          <group position={[-0.03, 0.295, 0.01]} rotation={[-0.22, 0, 0]}>
            <mesh rotation={[0, -Math.PI / 2, 0]} scale={[1.08, 1.12, 1.04]} castShadow>
              <sphereGeometry args={[0.15, 26, 20]} />
              <meshStandardMaterial
                map={heroTex.hulkFace}
                emissive="#22c55e"
                emissiveIntensity={0.14}
                roughness={0.42}
              />
            </mesh>
          </group>
          {/* Giant Smashing Gamma Fist Raised Beside Him */}
          <mesh position={[0.17, 0.255, 0.05]} castShadow>
            <dodecahedronGeometry args={[0.092, 0]} />
            <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.24} roughness={0.38} />
          </mesh>
        </group>
      );

    case 'black_panther':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Sleek Obsidian Vibranium Bust */}
          <mesh position={[0, 0.085, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.19, 0.14, 22]} />
            <meshStandardMaterial color="#18181b" emissive="#3b0764" emissiveIntensity={0.32} metalness={0.68} roughness={0.24} />
          </mesh>
          {/* Iconic Ring of 7 Individual Sculpted Silver Panther Fangs around Collar */}
          {[-0.65, -0.43, -0.21, 0, 0.21, 0.43, 0.65].map((ang, idx) => (
            <mesh
              key={idx}
              position={[Math.sin(ang) * 0.155, 0.14, Math.cos(ang) * 0.155]}
              rotation={[Math.PI + 0.3, ang, 0]}
            >
              <coneGeometry args={[0.022, 0.072, 4]} />
              <meshStandardMaterial color="#f1f5f9" metalness={0.92} roughness={0.14} emissive="#cbd5e1" emissiveIntensity={0.35} />
            </mesh>
          ))}
          {/* Collector's Wakandan Vibranium Panther Mask with Glowing Purple Tribal Lines */}
          <group position={[0, 0.285, 0.01]} rotation={[-0.22, 0, 0]}>
            <mesh rotation={[0, -Math.PI / 2, 0]} scale={[1.0, 1.12, 1.05]} castShadow>
              <sphereGeometry args={[0.145, 26, 20]} />
              <meshStandardMaterial
                map={heroTex.pantherMask}
                metalness={0.55}
                roughness={0.24}
                emissive="#c084fc"
                emissiveMap={heroTex.pantherMask}
                emissiveIntensity={0.38}
              />
            </mesh>
            {/* Sharp Sculpted Panther Ears */}
            {[-0.088, 0.088].map((ex, i) => (
              <mesh key={i} position={[ex, 0.145, -0.015]} rotation={[-0.1, 0, i === 0 ? 0.22 : -0.22]} castShadow>
                <coneGeometry args={[0.044, 0.115, 4]} />
                <meshStandardMaterial color="#27272a" metalness={0.72} roughness={0.22} />
              </mesh>
            ))}
          </group>
        </group>
      );

    case 'wonder_woman':
      return (
        <group position={[0, 0.04, 0]}>
          {/* Glowing Golden Lasso of Truth Coiled Around Pedestal */}
          <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.185, 0.024, 10, 28]} />
            <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.95} metalness={0.7} roughness={0.2} />
          </mesh>
          {/* Iconic Amazonian Eagle Shield (Crimson & Royal Blue + Golden Tiara Star + Winged WW Emblem!) */}
          <group position={[0, 0.245, 0.02]} rotation={[-0.4, 0, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.235, 0.235, 0.028, 36]} />
              <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.18} />
            </mesh>
            <mesh position={[0, 0, 0.016]} castShadow>
              <circleGeometry args={[0.228, 36]} />
              <meshStandardMaterial
                map={heroTex.wonderShield}
                metalness={isMobile ? 0.25 : 0.6}
                roughness={0.24}
                emissive="#ffffff"
                emissiveMap={heroTex.wonderShield}
                emissiveIntensity={0.22}
              />
            </mesh>
            <mesh position={[0, 0, -0.016]} rotation={[0, Math.PI, 0]}>
              <circleGeometry args={[0.228, 36]} />
              <meshStandardMaterial
                map={heroTex.wonderShield}
                metalness={isMobile ? 0.25 : 0.6}
                roughness={0.24}
                emissive="#ffffff"
                emissiveMap={heroTex.wonderShield}
                emissiveIntensity={0.18}
              />
            </mesh>
          </group>
        </group>
      );

    case 'top_hat':
      return (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.24, 0.036, 24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.155, 0.13, 0.28, 24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.072, 0]} castShadow>
            <cylinderGeometry args={[0.141, 0.137, 0.045, 24]} />
            <meshStandardMaterial color="#1f242c" metalness={0.75} roughness={0.35} />
          </mesh>
        </group>
      );

    case 'roadster':
      return (
        <group position={[0, 0.06, 0]}>
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.21, 0.09, 0.42]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.11, 0.11]} castShadow>
            <boxGeometry args={[0.15, 0.075, 0.18]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.145, -0.06]} castShadow>
            <boxGeometry args={[0.16, 0.09, 0.15]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {[
            [-0.115, 0.055, 0.13],
            [0.115, 0.055, 0.13],
            [-0.115, 0.055, -0.13],
            [0.115, 0.055, -0.13],
          ].map(([wx, wy, wz], idx) => (
            <mesh key={idx} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.036, 16]} />
              <meshStandardMaterial color="#272c35" metalness={0.8} roughness={0.3} />
            </mesh>
          ))}
        </group>
      );

    case 'battleship':
      return (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.17, 0.1, 0.44]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.065, 0.25]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <boxGeometry args={[0.115, 0.1, 0.115]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.16, -0.02]} castShadow>
            <boxGeometry args={[0.11, 0.11, 0.16]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.24, -0.04]} castShadow>
            <cylinderGeometry args={[0.028, 0.035, 0.11, 12]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.13, 0.13]} castShadow>
            <cylinderGeometry args={[0.042, 0.048, 0.045, 12]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.135, 0.19]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.011, 0.011, 0.1, 8]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
        </group>
      );

    case 'scottie_dog':
      return (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 0.13, 0.25]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.23, 0.1]} castShadow>
            <boxGeometry args={[0.11, 0.11, 0.13]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.22, 0.18]} castShadow>
            <boxGeometry args={[0.085, 0.075, 0.09]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {[-0.038, 0.038].map((ex, i) => (
            <mesh key={i} position={[ex, 0.31, 0.085]} castShadow>
              <coneGeometry args={[0.026, 0.07, 4]} />
              <meshStandardMaterial {...matProps} />
            </mesh>
          ))}
          <mesh position={[0, 0.24, -0.11]} rotation={[-0.2, 0, 0]} castShadow>
            <boxGeometry args={[0.038, 0.11, 0.038]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {[
            [-0.042, 0.05, 0.08],
            [0.042, 0.05, 0.08],
            [-0.042, 0.05, -0.08],
            [0.042, 0.05, -0.08],
          ].map(([lx, ly, lz], i) => (
            <mesh key={i} position={[lx, ly, lz]} castShadow>
              <boxGeometry args={[0.04, 0.1, 0.045]} />
              <meshStandardMaterial {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'thimble':
      return (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.145, 0.024, 12, 24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.165, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.105, 0.145, 0.25, 24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.29, 0]} castShadow>
            <sphereGeometry args={[0.105, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.132, 0.012, 10, 24]} />
            <meshStandardMaterial color="#c89e47" metalness={0.95} roughness={0.18} />
          </mesh>
        </group>
      );

    case 'wheelbarrow':
      return (
        <group position={[0, 0.06, 0]}>
          <mesh position={[0, 0.155, 0.02]} rotation={[0.18, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.2, 0.11, 0.24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.075, 0.19]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.072, 0.072, 0.032, 18]} />
            <meshStandardMaterial color="#3b2f26" metalness={0.85} roughness={0.28} />
          </mesh>
          {[-0.075, 0.075].map((hx, i) => (
            <mesh key={i} position={[hx, 0.13, -0.15]} rotation={[0.22, 0, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.24, 10]} />
              <meshStandardMaterial {...matProps} />
            </mesh>
          ))}
          {[-0.065, 0.065].map((lx, i) => (
            <mesh key={i} position={[lx, 0.055, -0.07]} castShadow>
              <boxGeometry args={[0.02, 0.11, 0.02]} />
              <meshStandardMaterial {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'golden_crown':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Sovereign crown base band */}
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.175, 0.15, 0.11, 24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Velvet inner dome */}
          <mesh position={[0, 0.13, 0]}>
            <sphereGeometry args={[0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.65} metalness={0.1} />
          </mesh>
          {/* 5 Golden Crown Spires + Jewel Orb Tips */}
          {[0, 1, 2, 3, 4].map((idx) => {
            const a = (idx / 5) * Math.PI * 2;
            const x = Math.cos(a) * 0.145;
            const z = Math.sin(a) * 0.145;
            return (
              <group key={idx} position={[x, 0.19, z]}>
                <mesh castShadow>
                  <coneGeometry args={[0.042, 0.14, 4]} />
                  <meshStandardMaterial {...matProps} />
                </mesh>
                <mesh position={[0, 0.078, 0]}>
                  <sphereGeometry args={[0.024, 10, 10]} />
                  <meshStandardMaterial
                    color={idx % 2 === 0 ? '#ef4444' : '#38bdf8'}
                    emissive={idx % 2 === 0 ? '#ef4444' : '#38bdf8'}
                    emissiveIntensity={0.6}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      );

    case 'vintage_biplane':
      return (
        <group position={[0, 0.08, 0]}>
          {/* Fuselage */}
          <mesh position={[0, 0.11, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.03, 0.42, 16]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Lower & Upper Wings */}
          <mesh position={[0, 0.08, 0.04]} castShadow>
            <boxGeometry args={[0.42, 0.02, 0.11]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.19, 0.05]} castShadow>
            <boxGeometry args={[0.44, 0.02, 0.11]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Wing struts */}
          {[-0.14, 0.14].map((sx, idx) => (
            <mesh key={idx} position={[sx, 0.135, 0.045]}>
              <cylinderGeometry args={[0.008, 0.008, 0.11, 6]} />
              <meshStandardMaterial color="#d4aa52" metalness={0.6} roughness={0.25} />
            </mesh>
          ))}
          {/* Tailfin */}
          <mesh position={[0, 0.16, -0.18]} castShadow>
            <boxGeometry args={[0.02, 0.1, 0.08]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Gold Propeller */}
          <mesh position={[0, 0.11, 0.22]}>
            <boxGeometry args={[0.16, 0.022, 0.015]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.7} roughness={0.22} />
          </mesh>
        </group>
      );

    case 'luxury_yacht':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Sleek stepped yacht hull */}
          <mesh position={[0, 0.06, -0.02]} castShadow>
            <boxGeometry args={[0.19, 0.09, 0.38]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0, 0.06, 0.22]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <boxGeometry args={[0.135, 0.09, 0.135]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Smoked glass cabin & upper sun deck */}
          <mesh position={[0, 0.135, -0.04]} castShadow>
            <boxGeometry args={[0.15, 0.075, 0.24]} />
            <meshStandardMaterial color="#0284c7" roughness={0.18} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.195, -0.06]} castShadow>
            <boxGeometry args={[0.13, 0.055, 0.16]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* Gold Radar Mast */}
          <mesh position={[0, 0.27, -0.08]}>
            <cylinderGeometry args={[0.01, 0.016, 0.11, 8]} />
            <meshStandardMaterial color="#f5cb5c" metalness={0.7} roughness={0.22} />
          </mesh>
        </group>
      );

    case 'cyber_drone':
      return (
        <group position={[0, 0.12, 0]}>
          {/* Central obsidian core */}
          <mesh position={[0, 0.08, 0]} castShadow>
            <octahedronGeometry args={[0.11, 0]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.25} />
          </mesh>
          {/* Neon Hover Ring */}
          <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.16, 0.018, 10, 24]} />
            <meshBasicMaterial color="#22d3ee" toneMapped={false} />
          </mesh>
          {/* 4 Rotor Pods */}
          {[
            [-0.14, 0.11, -0.14],
            [0.14, 0.11, -0.14],
            [-0.14, 0.11, 0.14],
            [0.14, 0.11, 0.14],
          ].map(([rx, ry, rz], idx) => (
            <mesh key={idx} position={[rx, ry, rz]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.052, 0.012, 8, 16]} />
              <meshStandardMaterial
                color="#c084fc"
                emissive="#a855f7"
                emissiveIntensity={0.8}
              />
            </mesh>
          ))}
        </group>
      );
  }
}

interface SingleTokenProps {
  player: PlayerState;
  slotIndex: number;
  totalOnTile: number;
  isActive: boolean;
}

function FloatingEmoteBubble({ emote, y }: { emote: string; y: number }) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const texture = useMemo(() => createEmoteBubbleTexture(emote), [emote]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  useFrame(({ clock }) => {
    const sp = spriteRef.current;
    if (!sp) return;
    const t = clock.getElapsedTime();
    sp.position.y = y + Math.sin(t * 7) * 0.08;
    const s = 0.78 + Math.sin(t * 9) * 0.05;
    sp.scale.set(s, s, 1);
  });

  return (
    <sprite ref={spriteRef} position={[0, y, 0]} scale={[0.78, 0.78, 1]} renderOrder={15}>
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

export function PlayerToken({ player, slotIndex, totalOnTile, isActive }: SingleTokenProps) {
  const groupRef = useRef<THREE.Group>(null);
  const lastRoll = useGameStore((s) => s.gameState?.lastRoll);
  const diceSettledRollId = useGameStore((s) => s.diceSettledRollId);
  const activeEmote = useGameStore((s) => s.activeEmotes[player.id]);
  const isSpeaking = useGameStore((s) =>
    s.voicePeers.some((vp) => vp.participantId === player.id && vp.speaking && !vp.muted)
  );

  const [targetX, targetZ] = getTokenSlotPosition(
    player.position,
    slotIndex,
    totalOnTile,
    player.inJail
  );

  const animRef = useRef({
    initialized: false,
    displayedTile: player.position,
    handledRollId: lastRoll?.rollId ?? '',
    queue: [] as number[],
    hopActive: false,
    hopFrom: new THREE.Vector3(targetX, 0, targetZ),
    hopTo: new THREE.Vector3(targetX, 0, targetZ),
    hopProgress: 0,
    hopDuration: 0.145,
    hopHeight: 0.42,
    stepCount: 0,
    currentPos: new THREE.Vector3(targetX, 0, targetZ),
  });

  useEffect(() => {
    const a = animRef.current;
    if (!a.initialized) {
      a.initialized = true;
      a.displayedTile = player.position;
      a.currentPos.set(targetX, 0, targetZ);
      tokenWorldPositions.set(player.id, a.currentPos.clone());
      return;
    }

    if (
      lastRoll &&
      lastRoll.playerId === player.id &&
      lastRoll.rollId !== a.handledRollId
    ) {
      if (diceSettledRollId !== lastRoll.rollId) {
        return;
      }
      a.handledRollId = lastRoll.rollId;
      if (lastRoll.teleported) {
        a.queue = [player.position];
        a.hopHeight = 1.45;
        a.hopDuration = 0.44;
      } else if (lastRoll.path.length > 0 && lastRoll.fromPos !== lastRoll.toPos) {
        const steps = [...lastRoll.path];
        if (steps[steps.length - 1] !== player.position) {
          steps.push(player.position);
        }
        a.queue = steps;
        a.hopHeight = 0.42;
        a.hopDuration = 0.14;
      } else {
        a.displayedTile = player.position;
      }
      return;
    }

    if (player.position !== a.displayedTile && a.queue.length === 0) {
      a.queue = [player.position];
      a.hopHeight = 1.3;
      a.hopDuration = 0.4;
    }
  }, [player.id, player.position, lastRoll, diceSettledRollId, targetX, targetZ]);

  useFrame((_, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;
    const delta = Math.min(rawDelta, 0.05);
    const a = animRef.current;

    if (!a.hopActive && a.queue.length > 0) {
      const nextTile = a.queue.shift()!;
      const isFinalStep = a.queue.length === 0;
      const [nx, nz] = isFinalStep
        ? [targetX, targetZ]
        : getTokenSlotPosition(nextTile, 0, 1, false);

      a.hopActive = true;
      a.hopFrom.copy(a.currentPos);
      a.hopTo.set(nx, 0, nz);
      a.hopProgress = 0;
      a.displayedTile = nextTile;
    }

    if (a.hopActive) {
      a.hopProgress += delta / a.hopDuration;
      const u = Math.min(1, a.hopProgress);
      const ease = u * u * (3 - 2 * u);

      const px = THREE.MathUtils.lerp(a.hopFrom.x, a.hopTo.x, ease);
      const pz = THREE.MathUtils.lerp(a.hopFrom.z, a.hopTo.z, ease);
      const py = Math.sin(u * Math.PI) * a.hopHeight;

      a.currentPos.set(px, py, pz);
      g.position.copy(a.currentPos);

      const dx = a.hopTo.x - a.hopFrom.x;
      const dz = a.hopTo.z - a.hopFrom.z;
      if (dx * dx + dz * dz > 0.0004) {
        g.rotation.y = Math.atan2(dx, dz);
      }
      g.rotation.x = Math.sin(u * Math.PI) * 0.22;

      if (u >= 1) {
        a.hopActive = false;
        a.currentPos.set(a.hopTo.x, 0, a.hopTo.z);
        g.position.copy(a.currentPos);
        g.rotation.x = 0;
        tabletopAudio.playTokenTap(a.stepCount++);
      }
    } else {
      const damp = 1 - Math.exp(-10 * delta);
      a.currentPos.x = THREE.MathUtils.lerp(a.currentPos.x, targetX, damp);
      a.currentPos.z = THREE.MathUtils.lerp(a.currentPos.z, targetZ, damp);
      a.currentPos.y = THREE.MathUtils.lerp(a.currentPos.y, 0, damp);
      g.position.copy(a.currentPos);
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, damp);
    }

    tokenWorldPositions.set(player.id, a.currentPos.clone());
  });

  const badgeTexture = useMemo(
    () => createPlayerBadgeTexture(player.name, player.color, isActive),
    [player.name, player.color, isActive]
  );

  useEffect(() => {
    return () => {
      badgeTexture.dispose();
    };
  }, [badgeTexture]);

  // Stagger badge height slightly when multiple players share one tile (e.g. start on GO)
  const badgeY = totalOnTile > 1 ? 1.02 + (slotIndex % 2) * 0.42 : 1.02;

  return (
    <group ref={groupRef} position={[targetX, 0.025, targetZ]} name={`token-${player.id}`}>
      {/* Scaled-up die-cast figurine + high-visibility player-colored plinth */}
      <group position={[0, 0.025, 0]} scale={1.45}>
        {/* Solid weighted plinth base in player's signature color */}
        <mesh position={[0, 0.032, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.23, 0.26, 0.064, 24]} />
          <meshStandardMaterial
            color={player.color}
            emissive={player.color}
            emissiveIntensity={isActive ? 0.55 : 0.22}
            metalness={0.3}
            roughness={0.32}
          />
        </mesh>

        {/* Crisp white/gold collar ring separating base from sculpture */}
        <mesh position={[0, 0.068, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.215, 0.019, 10, 24]} />
          <meshStandardMaterial
            color={isActive ? '#fde047' : '#ffffff'}
            emissive={isActive ? '#facc15' : '#ffffff'}
            emissiveIntensity={isActive ? 1.1 : 0.35}
            metalness={0.4}
            roughness={0.22}
          />
        </mesh>

        {/* Ground halo glow when this character is the active turn or speaking in voice chat */}
        {(isActive || isSpeaking) && (
          <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.28, isSpeaking ? 0.39 : 0.35, 28]} />
            <meshBasicMaterial
              color={isSpeaking ? '#34d399' : '#fde047'}
              transparent
              opacity={0.92}
            />
          </mesh>
        )}

        <group position={[0, 0.02, 0]}>
          <DieCastSculpture token={player.token} />
        </group>
      </group>

      {/* Crisp always-facing floating player nameplate */}
      <sprite position={[0, badgeY, 0]} scale={[1.65, 0.48, 1]} renderOrder={12}>
        <spriteMaterial
          map={badgeTexture}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      {/* Bouncing 3D speech-bubble emote above nameplate */}
      {activeEmote && <FloatingEmoteBubble emote={activeEmote.emote} y={badgeY + 0.62} />}
    </group>
  );
}

export function PlayerTokensGroup() {
  const players = useGameStore((s) => s.gameState?.players);
  const activePlayerId = useGameStore((s) => s.gameState?.activePlayerId);

  if (!players || players.length === 0) return null;

  const activePlayers = players.filter((p) => !p.isBankrupt);
  const groups = new Map<string, PlayerState[]>();
  for (const p of activePlayers) {
    const key = `${p.position}_${p.inJail ? 'J' : 'F'}`;
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  return (
    <group name="player-tokens-layer">
      {activePlayers.map((p) => {
        const key = `${p.position}_${p.inJail ? 'J' : 'F'}`;
        const bucket = groups.get(key) ?? [p];
        const slotIndex = bucket.findIndex((b) => b.id === p.id);
        return (
          <PlayerToken
            key={p.id}
            player={p}
            slotIndex={slotIndex}
            totalOnTile={bucket.length}
            isActive={p.id === activePlayerId}
          />
        );
      })}
    </group>
  );
}
