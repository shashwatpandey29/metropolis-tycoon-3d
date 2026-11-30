'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { tabletopAudio } from '../../audio/tabletopAudio';
import type { PlayerState, TokenType } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { getTokenSlotPosition, tokenWorldPositions } from './boardGeometry';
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
        <group position={[0, 0.05, 0]}>
          {/* Crimson boots & cobalt blue legs */}
          {[-0.052, 0.052].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, 0.04, 0.01]} castShadow>
                <boxGeometry args={[0.068, 0.08, 0.088]} />
                <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.22} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.115, 0]} castShadow>
                <cylinderGeometry args={[0.036, 0.033, 0.09, 12]} />
                <meshStandardMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.2} roughness={0.38} />
              </mesh>
            </group>
          ))}
          {/* Red-and-blue heroic torso */}
          <mesh position={[0, 0.22, 0]} castShadow>
            <boxGeometry args={[0.175, 0.145, 0.105]} />
            <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.24} roughness={0.32} />
          </mesh>
          {/* Blue side ribs */}
          {[-0.072, 0.072].map((sx, i) => (
            <mesh key={i} position={[sx, 0.21, 0]}>
              <boxGeometry args={[0.042, 0.115, 0.108]} />
              <meshStandardMaterial color="#1d4ed8" emissive="#1e40af" emissiveIntensity={0.2} roughness={0.36} />
            </mesh>
          ))}
          {/* Jet-black spider emblem on chest */}
          <mesh position={[0, 0.23, 0.056]}>
            <octahedronGeometry args={[0.028, 0]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} />
          </mesh>
          {/* Action arms (blue upper, crimson gloves) */}
          {[-0.118, 0.118].map((ax, i) => (
            <group key={i} position={[ax, 0.225, 0.02]} rotation={[i === 0 ? -0.55 : 0.35, 0, i === 0 ? 0.25 : -0.25]}>
              <mesh position={[0, 0.02, 0]} castShadow>
                <cylinderGeometry args={[0.028, 0.026, 0.08, 10]} />
                <meshStandardMaterial color="#1d4ed8" roughness={0.38} />
              </mesh>
              <mesh position={[0, -0.04, 0.015]} castShadow>
                <cylinderGeometry args={[0.028, 0.026, 0.08, 10]} />
                <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.2} roughness={0.32} />
              </mesh>
            </group>
          ))}
          {/* Masked crimson head */}
          <mesh position={[0, 0.355, 0]} castShadow>
            <sphereGeometry args={[0.088, 20, 16]} />
            <meshStandardMaterial color="#ef4444" emissive="#b91c1c" emissiveIntensity={0.24} roughness={0.3} />
          </mesh>
          {/* Iconic large angled white Spider-Man lenses with crisp black rims */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.036, 0.362, 0.072]} rotation={[0, side * 0.28, side * 0.26]}>
              <mesh>
                <boxGeometry args={[0.044, 0.032, 0.014]} />
                <meshStandardMaterial color="#09090b" roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0.004]}>
                <boxGeometry args={[0.032, 0.02, 0.012]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.65} roughness={0.1} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'iron_man':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Crimson & gold armored boots/legs */}
          {[-0.055, 0.055].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, 0.045, 0.008]} castShadow>
                <boxGeometry args={[0.072, 0.09, 0.09]} />
                <meshStandardMaterial color="#b91c1c" metalness={0.72} roughness={0.22} emissive="#7f1d1d" emissiveIntensity={0.2} />
              </mesh>
              <mesh position={[0, 0.125, 0]} castShadow>
                <cylinderGeometry args={[0.038, 0.034, 0.085, 12]} />
                <meshStandardMaterial color="#facc15" metalness={0.82} roughness={0.18} emissive="#a16207" emissiveIntensity={0.18} />
              </mesh>
            </group>
          ))}
          {/* Crimson Mark armor torso */}
          <mesh position={[0, 0.23, 0]} castShadow>
            <boxGeometry args={[0.19, 0.15, 0.115]} />
            <meshStandardMaterial color="#dc2626" metalness={0.76} roughness={0.2} emissive="#991b1b" emissiveIntensity={0.24} />
          </mesh>
          {/* Glowing Cyan Arc Reactor core */}
          <mesh position={[0, 0.245, 0.061]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.034, 0.034, 0.014, 18]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={1.6} roughness={0.1} />
          </mesh>
          {/* Gold shoulder pauldrons & armored arms */}
          {[-0.125, 0.125].map((ax, i) => (
            <group key={i} position={[ax, 0.24, 0]}>
              <mesh position={[0, 0.04, 0]} castShadow>
                <sphereGeometry args={[0.044, 12, 12]} />
                <meshStandardMaterial color="#dc2626" metalness={0.78} roughness={0.2} />
              </mesh>
              <mesh position={[0, -0.025, 0.01]} castShadow>
                <cylinderGeometry args={[0.03, 0.028, 0.11, 10]} />
                <meshStandardMaterial color="#facc15" metalness={0.82} roughness={0.18} />
              </mesh>
              {/* Repulsor gauntlet */}
              <mesh position={[0, -0.082, 0.02]}>
                <sphereGeometry args={[0.028, 10, 10]} />
                <meshStandardMaterial color="#dc2626" metalness={0.75} roughness={0.2} />
              </mesh>
            </group>
          ))}
          {/* Crimson Helmet */}
          <mesh position={[0, 0.365, 0]} castShadow>
            <boxGeometry args={[0.145, 0.148, 0.148]} />
            <meshStandardMaterial color="#dc2626" metalness={0.78} roughness={0.18} emissive="#991b1b" emissiveIntensity={0.22} />
          </mesh>
          {/* Iconic Brushed-Gold Faceplate */}
          <mesh position={[0, 0.36, 0.068]}>
            <boxGeometry args={[0.112, 0.12, 0.028]} />
            <meshStandardMaterial color="#fde047" metalness={0.85} roughness={0.16} emissive="#ca8a04" emissiveIntensity={0.2} />
          </mesh>
          {/* Glowing Cyan Visor Eye Slits */}
          {[-0.03, 0.03].map((ex, i) => (
            <mesh key={i} position={[ex, 0.376, 0.084]}>
              <boxGeometry args={[0.034, 0.014, 0.008]} />
              <meshStandardMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={1.8} />
            </mesh>
          ))}
        </group>
      );

    case 'batman':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Dark armored boots & legs */}
          {[-0.052, 0.052].map((lx, i) => (
            <mesh key={i} position={[lx, 0.08, 0]} castShadow>
              <boxGeometry args={[0.068, 0.16, 0.084]} />
              <meshStandardMaterial color="#1e293b" emissive="#0f172a" emissiveIntensity={0.25} metalness={0.45} roughness={0.38} />
            </mesh>
          ))}
          {/* Metallic Gold Utility Belt */}
          <mesh position={[0, 0.165, 0]} castShadow>
            <boxGeometry args={[0.184, 0.036, 0.118]} />
            <meshStandardMaterial color="#facc15" metalness={0.8} roughness={0.2} emissive="#a16207" emissiveIntensity={0.22} />
          </mesh>
          {/* Tactical Armored Chest */}
          <mesh position={[0, 0.245, 0]} castShadow>
            <boxGeometry args={[0.19, 0.135, 0.112]} />
            <meshStandardMaterial color="#334155" emissive="#1e293b" emissiveIntensity={0.25} metalness={0.45} roughness={0.35} />
          </mesh>
          {/* Iconic Gold Bat-Crest Oval on Chest */}
          <mesh position={[0, 0.255, 0.059]}>
            <boxGeometry args={[0.088, 0.044, 0.01]} />
            <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.32} metalness={0.7} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.255, 0.065]}>
            <boxGeometry args={[0.064, 0.022, 0.008]} />
            <meshStandardMaterial color="#09090b" roughness={0.3} />
          </mesh>
          {/* Swept Dark Knight Cape flaring behind */}
          <mesh position={[0, 0.19, -0.095]} rotation={[0.28, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.29, 0.024]} />
            <meshStandardMaterial color="#0f172a" emissive="#1e293b" emissiveIntensity={0.16} roughness={0.62} />
          </mesh>
          {/* Arms */}
          {[-0.122, 0.122].map((ax, i) => (
            <mesh key={i} position={[ax, 0.225, 0]} castShadow>
              <boxGeometry args={[0.052, 0.145, 0.064]} />
              <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.38} />
            </mesh>
          ))}
          {/* Armored Cowl Head + Jaw */}
          <mesh position={[0, 0.365, 0]} castShadow>
            <boxGeometry args={[0.14, 0.135, 0.14]} />
            <meshStandardMaterial color="#1e293b" emissive="#0f172a" emissiveIntensity={0.28} metalness={0.45} roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.328, 0.064]}>
            <boxGeometry args={[0.082, 0.042, 0.024]} />
            <meshStandardMaterial color="#f3cba5" roughness={0.55} />
          </mesh>
          {/* Tall Pointed Twin Bat-Ears */}
          {[-0.052, 0.052].map((ex, i) => (
            <mesh key={i} position={[ex, 0.47, -0.005]} castShadow>
              <coneGeometry args={[0.026, 0.105, 4]} />
              <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.3} />
            </mesh>
          ))}
          {/* Piercing Glowing White Eye Slits */}
          {[-0.032, 0.032].map((ex, i) => (
            <mesh key={i} position={[ex, 0.376, 0.074]}>
              <boxGeometry args={[0.032, 0.014, 0.008]} />
              <meshStandardMaterial color="#ffffff" emissive="#f8fafc" emissiveIntensity={1.6} />
            </mesh>
          ))}
        </group>
      );

    case 'captain_america':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Crimson boots & navy tactical legs */}
          {[-0.052, 0.052].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, 0.045, 0.008]} castShadow>
                <boxGeometry args={[0.068, 0.09, 0.088]} />
                <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.2} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.125, 0]} castShadow>
                <cylinderGeometry args={[0.036, 0.034, 0.085, 12]} />
                <meshStandardMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.22} roughness={0.36} />
              </mesh>
            </group>
          ))}
          {/* Red-and-white belly stripes + Royal Blue Star Chest */}
          <mesh position={[0, 0.185, 0]} castShadow>
            <boxGeometry args={[0.175, 0.06, 0.108]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          {[-0.052, 0, 0.052].map((sx, i) => (
            <mesh key={i} position={[sx, 0.185, 0.056]}>
              <boxGeometry args={[0.024, 0.058, 0.008]} />
              <meshStandardMaterial color="#dc2626" roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0, 0.255, 0]} castShadow>
            <boxGeometry args={[0.185, 0.092, 0.112]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e40af" emissiveIntensity={0.24} roughness={0.34} />
          </mesh>
          {/* Silver Chest Star */}
          <mesh position={[0, 0.258, 0.06]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.042, 0.042, 0.01]} />
            <meshStandardMaterial color="#f8fafc" emissive="#ffffff" emissiveIntensity={0.45} metalness={0.6} roughness={0.2} />
          </mesh>
          {/* Right Arm + Crimson Glove */}
          <mesh position={[-0.12, 0.22, 0]} castShadow>
            <boxGeometry args={[0.05, 0.14, 0.058]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.36} />
          </mesh>
          {/* Left Arm holding the Iconic Concentric Vibranium Shield! */}
          <group position={[0.145, 0.22, 0.05]} rotation={[0, -0.45, 0]}>
            {/* Outer Red Ring */}
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.138, 0.138, 0.02, 24]} />
              <meshStandardMaterial color="#dc2626" metalness={0.65} roughness={0.22} emissive="#991b1b" emissiveIntensity={0.2} />
            </mesh>
            {/* White Ring */}
            <mesh position={[0, 0, 0.006]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.106, 0.106, 0.018, 24]} />
              <meshStandardMaterial color="#f8fafc" metalness={0.5} roughness={0.2} />
            </mesh>
            {/* Inner Red Ring */}
            <mesh position={[0, 0, 0.011]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.076, 0.076, 0.016, 24]} />
              <meshStandardMaterial color="#dc2626" metalness={0.65} roughness={0.22} />
            </mesh>
            {/* Blue Star Core */}
            <mesh position={[0, 0, 0.016]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.048, 0.014, 20]} />
              <meshStandardMaterial color="#1d4ed8" metalness={0.6} roughness={0.22} />
            </mesh>
            {/* Silver Star Center */}
            <mesh position={[0, 0, 0.025]} rotation={[0, 0, Math.PI / 4]}>
              <boxGeometry args={[0.034, 0.034, 0.008]} />
              <meshStandardMaterial color="#ffffff" emissive="#e2e8f0" emissiveIntensity={0.7} metalness={0.8} roughness={0.15} />
            </mesh>
          </group>
          {/* Helmeted Head with Silver Forehead Badge */}
          <mesh position={[0, 0.365, 0]} castShadow>
            <sphereGeometry args={[0.086, 18, 16]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e40af" emissiveIntensity={0.22} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.335, 0.068]}>
            <boxGeometry args={[0.08, 0.042, 0.026]} />
            <meshStandardMaterial color="#f3cba5" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.395, 0.078]}>
            <boxGeometry args={[0.032, 0.034, 0.01]} />
            <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.5} />
          </mesh>
          {/* Mini helmet wings */}
          {[-0.09, 0.09].map((wx, i) => (
            <mesh key={i} position={[wx, 0.382, -0.01]} rotation={[0, 0, i === 0 ? 0.35 : -0.35]}>
              <boxGeometry args={[0.028, 0.048, 0.014]} />
              <meshStandardMaterial color="#f8fafc" metalness={0.6} roughness={0.2} />
            </mesh>
          ))}
        </group>
      );

    case 'thor':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Armored Asgardian legs */}
          {[-0.052, 0.052].map((lx, i) => (
            <mesh key={i} position={[lx, 0.085, 0]} castShadow>
              <boxGeometry args={[0.068, 0.17, 0.082]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.28} />
            </mesh>
          ))}
          {/* Breastplate + 4 Silver Asgardian Discs */}
          <mesh position={[0, 0.23, 0]} castShadow>
            <boxGeometry args={[0.19, 0.145, 0.114]} />
            <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.26} />
          </mesh>
          {[
            [-0.048, 0.265],
            [0.048, 0.265],
            [-0.048, 0.205],
            [0.048, 0.205],
          ].map(([dx, dy], i) => (
            <mesh key={i} position={[dx, dy, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.022, 0.022, 0.01, 14]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.88} roughness={0.16} emissive="#94a3b8" emissiveIntensity={0.2} />
            </mesh>
          ))}
          {/* Flowing Crimson Cape */}
          <mesh position={[0, 0.19, -0.092]} rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.25, 0.285, 0.026]} />
            <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.26} roughness={0.5} />
          </mesh>
          {/* Left Arm */}
          <mesh position={[-0.122, 0.225, 0]} castShadow>
            <boxGeometry args={[0.05, 0.135, 0.058]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.24} />
          </mesh>
          {/* Right Arm + Raised Mjölnir Storm Hammer */}
          <group position={[0.135, 0.25, 0.04]} rotation={[-0.4, 0, -0.22]}>
            <mesh position={[0, -0.02, 0]} castShadow>
              <boxGeometry args={[0.05, 0.11, 0.055]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.24} />
            </mesh>
            {/* Hammer Handle */}
            <mesh position={[0.01, 0.07, 0.02]}>
              <cylinderGeometry args={[0.014, 0.014, 0.11, 8]} />
              <meshStandardMaterial color="#78350f" roughness={0.5} />
            </mesh>
            {/* Glowing Storm-Charged Mjölnir Head */}
            <mesh position={[0.01, 0.145, 0.02]} castShadow>
              <boxGeometry args={[0.088, 0.066, 0.115]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.16} emissive="#38bdf8" emissiveIntensity={0.55} />
            </mesh>
          </group>
          {/* Head + Golden Hair + Winged Silver Helmet */}
          <mesh position={[0, 0.355, 0]} castShadow>
            <sphereGeometry args={[0.082, 16, 14]} />
            <meshStandardMaterial color="#f3cba5" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.335, -0.025]}>
            <boxGeometry args={[0.13, 0.09, 0.095]} />
            <meshStandardMaterial color="#eab308" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.39, 0]} castShadow>
            <sphereGeometry args={[0.088, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.88} roughness={0.16} />
          </mesh>
          {/* Twin Valkyrie Helmet Wings */}
          {[-0.105, 0.105].map((wx, i) => (
            <mesh key={i} position={[wx, 0.43, -0.01]} rotation={[0, 0, i === 0 ? 0.45 : -0.45]} castShadow>
              <boxGeometry args={[0.055, 0.115, 0.018]} />
              <meshStandardMaterial color="#f8fafc" metalness={0.85} roughness={0.15} emissive="#bae6fd" emissiveIntensity={0.22} />
            </mesh>
          ))}
        </group>
      );

    case 'hulk':
      return (
        <group position={[0, 0.05, 0]} scale={[1.08, 1.08, 1.08]}>
          {/* Massive Emerald Legs & Feet */}
          {[-0.064, 0.064].map((lx, i) => (
            <mesh key={i} position={[lx, 0.065, 0.008]} castShadow>
              <boxGeometry args={[0.088, 0.13, 0.105]} />
              <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.24} roughness={0.42} />
            </mesh>
          ))}
          {/* Iconic Purple Tattered Battle Shorts */}
          <mesh position={[0, 0.145, 0]} castShadow>
            <boxGeometry args={[0.225, 0.082, 0.135]} />
            <meshStandardMaterial color="#7e22ce" emissive="#581c87" emissiveIntensity={0.26} roughness={0.5} />
          </mesh>
          {/* Towering Broad Muscular Emerald Chest */}
          <mesh position={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.255, 0.155, 0.145]} />
            <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.24} roughness={0.4} />
          </mesh>
          {/* Oversized Smashing Arms & Fists */}
          {[-0.168, 0.168].map((ax, i) => (
            <group key={i} position={[ax, 0.23, 0.025]} rotation={[-0.25, 0, i === 0 ? 0.16 : -0.16]}>
              <mesh position={[0, 0.02, 0]} castShadow>
                <boxGeometry args={[0.082, 0.14, 0.088]} />
                <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.22} roughness={0.42} />
              </mesh>
              <mesh position={[0, -0.075, 0.015]} castShadow>
                <boxGeometry args={[0.095, 0.085, 0.095]} />
                <meshStandardMaterial color="#16a34a" emissive="#15803d" emissiveIntensity={0.22} roughness={0.4} />
              </mesh>
            </group>
          ))}
          {/* Square Fierce Head & Wild Black Hair */}
          <mesh position={[0, 0.375, 0.008]} castShadow>
            <boxGeometry args={[0.132, 0.125, 0.128]} />
            <meshStandardMaterial color="#22c55e" emissive="#15803d" emissiveIntensity={0.24} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.44, 0]} castShadow>
            <boxGeometry args={[0.144, 0.048, 0.138]} />
            <meshStandardMaterial color="#09090b" roughness={0.65} />
          </mesh>
          {/* Fierce Dark Brow & White Eyes */}
          {[-0.03, 0.03].map((ex, i) => (
            <mesh key={i} position={[ex, 0.388, 0.074]}>
              <boxGeometry args={[0.026, 0.014, 0.008]} />
              <meshStandardMaterial color="#ffffff" emissive="#dcfce7" emissiveIntensity={0.9} />
            </mesh>
          ))}
        </group>
      );

    case 'black_panther':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Sleek Vibranium Legs */}
          {[-0.048, 0.048].map((lx, i) => (
            <mesh key={i} position={[lx, 0.085, 0]} castShadow>
              <cylinderGeometry args={[0.036, 0.032, 0.17, 12]} />
              <meshStandardMaterial color="#18181b" emissive="#27272a" emissiveIntensity={0.25} metalness={0.65} roughness={0.24} />
            </mesh>
          ))}
          {/* Kinetic-Charged Vibranium Torso */}
          <mesh position={[0, 0.23, 0]} castShadow>
            <boxGeometry args={[0.175, 0.145, 0.104]} />
            <meshStandardMaterial color="#18181b" emissive="#3b0764" emissiveIntensity={0.28} metalness={0.68} roughness={0.22} />
          </mesh>
          {/* Glowing Purple Kinetic Energy Trim */}
          <mesh position={[0, 0.23, 0.055]}>
            <boxGeometry args={[0.125, 0.018, 0.01]} />
            <meshStandardMaterial color="#d8b4fe" emissive="#a855f7" emissiveIntensity={1.6} />
          </mesh>
          {/* Iconic Silver Fang Necklace Collar */}
          <mesh position={[0, 0.298, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.072, 0.014, 10, 20]} />
            <meshStandardMaterial color="#f1f5f9" metalness={0.9} roughness={0.15} emissive="#cbd5e1" emissiveIntensity={0.35} />
          </mesh>
          {/* Claws & Arms */}
          {[-0.115, 0.115].map((ax, i) => (
            <group key={i} position={[ax, 0.225, 0.015]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.027, 0.025, 0.14, 10]} />
                <meshStandardMaterial color="#18181b" metalness={0.65} roughness={0.24} />
              </mesh>
              <mesh position={[0, -0.078, 0.015]}>
                <boxGeometry args={[0.032, 0.028, 0.02]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.14} />
              </mesh>
            </group>
          ))}
          {/* Sleek Panther Mask Head + Cat Ears + Silver Slits */}
          <mesh position={[0, 0.365, 0]} castShadow>
            <sphereGeometry args={[0.084, 18, 16]} />
            <meshStandardMaterial color="#18181b" emissive="#27272a" emissiveIntensity={0.25} metalness={0.68} roughness={0.2} />
          </mesh>
          {[-0.05, 0.05].map((ex, i) => (
            <mesh key={i} position={[ex, 0.44, -0.005]} castShadow>
              <coneGeometry args={[0.026, 0.068, 4]} />
              <meshStandardMaterial color="#27272a" metalness={0.7} roughness={0.22} />
            </mesh>
          ))}
          {[-0.032, 0.032].map((ex, i) => (
            <mesh key={i} position={[ex, 0.372, 0.076]} rotation={[0, 0, i === 0 ? -0.18 : 0.18]}>
              <boxGeometry args={[0.032, 0.014, 0.008]} />
              <meshStandardMaterial color="#f8fafc" emissive="#c084fc" emissiveIntensity={1.5} />
            </mesh>
          ))}
        </group>
      );

    case 'wonder_woman':
      return (
        <group position={[0, 0.05, 0]}>
          {/* Crimson & Gold Boots */}
          {[-0.048, 0.048].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, 0.05, 0.006]} castShadow>
                <cylinderGeometry args={[0.034, 0.032, 0.1, 12]} />
                <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.22} roughness={0.32} />
              </mesh>
              <mesh position={[0, 0.105, 0]}>
                <cylinderGeometry args={[0.033, 0.033, 0.04, 12]} />
                <meshStandardMaterial color="#f3cba5" roughness={0.5} />
              </mesh>
            </group>
          ))}
          {/* Royal Blue Amazon Battle Skirt */}
          <mesh position={[0, 0.155, 0]} castShadow>
            <cylinderGeometry args={[0.084, 0.115, 0.088, 16]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.24} roughness={0.38} />
          </mesh>
          {/* Golden Belt & Lasso Coil at Hip */}
          <mesh position={[0, 0.198, 0]}>
            <cylinderGeometry args={[0.086, 0.088, 0.022, 16]} />
            <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.18} />
          </mesh>
          <mesh position={[0.095, 0.185, 0.025]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.038, 0.01, 8, 16]} />
            <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.9} metalness={0.7} roughness={0.2} />
          </mesh>
          {/* Crimson & Gold Armored Breastplate */}
          <mesh position={[0, 0.255, 0]} castShadow>
            <boxGeometry args={[0.165, 0.105, 0.1]} />
            <meshStandardMaterial color="#e11d48" emissive="#9f1239" emissiveIntensity={0.24} metalness={0.45} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.282, 0.054]}>
            <boxGeometry args={[0.135, 0.028, 0.01]} />
            <meshStandardMaterial color="#facc15" metalness={0.88} roughness={0.16} emissive="#ca8a04" emissiveIntensity={0.25} />
          </mesh>
          {/* Arms with Silver Bracelets of Submission */}
          {[-0.108, 0.108].map((ax, i) => (
            <group key={i} position={[ax, 0.235, 0.01]}>
              <mesh position={[0, 0.015, 0]}>
                <cylinderGeometry args={[0.024, 0.022, 0.08, 10]} />
                <meshStandardMaterial color="#f3cba5" roughness={0.5} />
              </mesh>
              <mesh position={[0, -0.04, 0]}>
                <cylinderGeometry args={[0.027, 0.025, 0.05, 10]} />
                <meshStandardMaterial color="#f1f5f9" metalness={0.9} roughness={0.14} />
              </mesh>
            </group>
          ))}
          {/* Head, Flowing Dark Hair & Golden Star Tiara */}
          <mesh position={[0, 0.36, 0]} castShadow>
            <sphereGeometry args={[0.08, 16, 14]} />
            <meshStandardMaterial color="#f3cba5" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.34, -0.045]} castShadow>
            <boxGeometry args={[0.148, 0.16, 0.075]} />
            <meshStandardMaterial color="#18181b" roughness={0.6} />
          </mesh>
          {/* Golden Tiara Band + Red Star */}
          <mesh position={[0, 0.402, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.078, 0.014, 8, 20]} />
            <meshStandardMaterial color="#fde047" metalness={0.88} roughness={0.15} emissive="#eab308" emissiveIntensity={0.35} />
          </mesh>
          <mesh position={[0, 0.415, 0.084]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.026, 0.026, 0.01]} />
            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.8} />
          </mesh>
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
