'use client';

import { useId } from 'react';
import type { TokenType } from '../../network/types';

interface TokenIconProps {
  token: TokenType;
  size?: number;
  className?: string;
}

/**
 * Crisp bespoke vector SVG artwork for every 3D collectible token (8 Iconic Superheroes +
 * 6 Classic Monopoly pieces + 4 Luxury pieces). Zero external images — razor-sharp at any DPR.
 */
export function TokenIcon({ token, size = 32, className = '' }: TokenIconProps) {
  const uid = useId().replace(/:/g, '');
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 64 64',
    fill: 'none',
    className: `inline-block shrink-0 ${className}`,
    'aria-hidden': true as const,
  };

  switch (token) {
    case 'spider_man':
      return (
        <svg {...common}>
          {/* Classic sculpted red webbed Spider-Man mask */}
          <defs>
            <radialGradient id={`${uid}-spideyRed`} cx="50%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#ff3b3b" />
              <stop offset="70%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#991b1b" />
            </radialGradient>
          </defs>
          <path
            d="M32 5C18 5 11 16 11 31C11 45 20 58 32 59C44 58 53 45 53 31C53 16 46 5 32 5Z"
            fill={`url(#${uid}-spideyRed)`}
            stroke="#450a0a"
            strokeWidth="2.4"
          />
          {/* Crisp radial spider-web lines */}
          <g stroke="#18181b" strokeWidth="1.35" strokeLinecap="round" opacity="0.82">
            <line x1="32" y1="5" x2="32" y2="59" />
            <line x1="12" y1="33" x2="52" y2="33" />
            <line x1="16" y1="14" x2="48" y2="50" />
            <line x1="48" y1="14" x2="16" y2="50" />
            <path d="M21 12 Q32 17 43 12" />
            <path d="M14 23 Q32 28 50 23" />
            <path d="M14 43 Q32 39 50 43" />
            <path d="M20 52 Q32 48 44 52" />
          </g>
          {/* Iconic large curved black-rimmed expressive white Spider-Man lenses */}
          <path
            d="M15 24 C19 21 26 25 29 33 C25 38 17 37 14 31 Z"
            fill="#ffffff"
            stroke="#09090b"
            strokeWidth="3.4"
            strokeLinejoin="round"
          />
          <path
            d="M49 24 C45 21 38 25 35 33 C39 38 47 37 50 31 Z"
            fill="#ffffff"
            stroke="#09090b"
            strokeWidth="3.4"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'iron_man':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-imRed`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>
            <linearGradient id={`${uid}-imGold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          {/* Iconic angular Crimson Helmet */}
          <path
            d="M17 11 L32 6 L47 11 L52 25 L49 46 L40 58 L24 58 L15 46 L12 25 Z"
            fill={`url(#${uid}-imRed)`}
            stroke="#450a0a"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Classic Sculpted Gold Faceplate */}
          <path
            d="M20 14 L27 14 L29 21 L35 21 L37 14 L44 14 L47 28 L43 44 L38 54 L26 54 L21 44 L17 28 Z"
            fill={`url(#${uid}-imGold)`}
            stroke="#78350f"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Crimson Cheek Panels & Jaw Vent */}
          <path d="M18 33 L24 38 L23 48 L17 43 Z" fill="#b91c1c" />
          <path d="M46 33 L40 38 L41 48 L47 43 Z" fill="#b91c1c" />
          <path d="M25 46 L39 46 L37 50 L27 50 Z" fill="#78350f" />
          <line x1="25" y1="44" x2="39" y2="44" stroke="#451a03" strokeWidth="1.8" />
          {/* Glowing Electric-Cyan Visor Eyes */}
          <path
            d="M19 28 L29 30 L28 33 L20 32 Z"
            fill="#e0f2fe"
            stroke="#38bdf8"
            strokeWidth="1.5"
          />
          <path
            d="M45 28 L35 30 L36 33 L44 32 Z"
            fill="#e0f2fe"
            stroke="#38bdf8"
            strokeWidth="1.5"
          />
        </svg>
      );

    case 'batman':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-batCowl`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="55%" stopColor="#111827" />
              <stop offset="100%" stopColor="#030712" />
            </linearGradient>
          </defs>
          {/* Subtle golden Bat-Signal backing ring */}
          <circle cx="32" cy="34" r="25" fill="#facc15" fillOpacity="0.16" stroke="#eab308" strokeOpacity="0.45" strokeWidth="1.5" />
          {/* Sleek Batman Cowl with tall pointed bat-ears */}
          <path
            d="M16 5 L23 20 Q32 16 41 20 L48 5 L50 28 L48 47 L39 58 L25 58 L16 47 L14 28 Z"
            fill={`url(#${uid}-batCowl)`}
            stroke="#475569"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Brow ridge highlight */}
          <path d="M18 27 L32 32 L46 27" stroke="#64748b" strokeWidth="1.6" fill="none" />
          {/* Sculpted Jaw Cutout */}
          <path
            d="M22 42 L26 40 L32 42 L38 40 L42 42 L39 55 Q32 58 25 55 Z"
            fill="#f1c7a0"
            stroke="#1e293b"
            strokeWidth="1.4"
          />
          {/* Grim resolute mouth */}
          <path d="M27 49 L37 49" stroke="#7c4a2d" strokeWidth="2" strokeLinecap="round" />
          {/* Piercing angled white Batman eyes */}
          <polygon points="19,31 29,34 27,37 20,35" fill="#ffffff" />
          <polygon points="45,31 35,34 37,37 44,35" fill="#ffffff" />
        </svg>
      );

    case 'captain_america':
      return (
        <svg {...common}>
          <defs>
            <radialGradient id={`${uid}-capSheen`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.15" />
            </radialGradient>
          </defs>
          {/* Iconic Concentric Vibranium Shield */}
          <circle cx="32" cy="32" r="27" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2" />
          <circle cx="32" cy="32" r="21" fill="#f8fafc" />
          <circle cx="32" cy="32" r="15.5" fill="#dc2626" />
          <circle cx="32" cy="32" r="10.2" fill="#1d4ed8" />
          {/* Crisp 5-Pointed Silver Star */}
          <polygon
            points="32,22.5 34.6,29 41.5,29.3 36.1,33.7 37.9,40.4 32,36.5 26.1,40.4 27.9,33.7 22.5,29.3 29.4,29"
            fill="#ffffff"
            stroke="#cbd5e1"
            strokeWidth="0.8"
          />
          <circle cx="32" cy="32" r="27" fill={`url(#${uid}-capSheen)`} />
        </svg>
      );

    case 'thor':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-uruSteel`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="50%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          {/* Storm-blue lightning aura */}
          <path
            d="M14 14 L8 25 L14 25 L9 37 M50 12 L56 23 L50 23 L55 35"
            stroke="#38bdf8"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Leather-wrapped handle & pommel */}
          <rect x="28.5" y="33" width="7" height="23" rx="2" fill="#78350f" stroke="#451a03" strokeWidth="1.6" />
          <line x1="28.5" y1="39" x2="35.5" y2="39" stroke="#d97706" strokeWidth="1.5" />
          <line x1="28.5" y1="45" x2="35.5" y2="45" stroke="#d97706" strokeWidth="1.5" />
          <line x1="28.5" y1="51" x2="35.5" y2="51" stroke="#d97706" strokeWidth="1.5" />
          <circle cx="32" cy="57.5" r="4" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
          {/* Iconic Beveled Mjölnir Hammer Head */}
          <polygon
            points="17,12 47,12 52,17 52,30 47,35 17,35 12,30 12,17"
            fill={`url(#${uid}-uruSteel)`}
            stroke="#1e293b"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Inner beveled facet + Glowing Norse Rune */}
          <rect x="18" y="16" width="28" height="15" rx="1.5" stroke="#e2e8f0" strokeWidth="1.2" fill="#cbd5e1" fillOpacity="0.3" />
          <path d="M32 18 L28 24 L33 24 L30 30 L37 22 L32 22 Z" fill="#38bdf8" stroke="#0284c7" strokeWidth="0.7" />
        </svg>
      );

    case 'hulk':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-hulkGreen`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="60%" stopColor="#22c55e" />
              <stop offset="100%" stopColor="#15803d" />
            </linearGradient>
          </defs>
          {/* Broad gamma-emerald Hulk head & heavy jaw */}
          <path
            d="M14 20 Q13 10 32 10 Q51 10 50 20 L52 39 L45 55 Q32 59 19 55 L12 39 Z"
            fill={`url(#${uid}-hulkGreen)`}
            stroke="#14532d"
            strokeWidth="2.2"
          />
          {/* Wild spiky jet-black Hulk hair */}
          <path
            d="M12 24 L15 11 L21 16 L26 7 L33 14 L40 7 L45 15 L51 11 L52 24 L47 21 L42 25 L36 20 L31 24 L25 20 L19 25 Z"
            fill="#09090b"
          />
          {/* Heavy angry furrowed brow */}
          <path d="M18 29 L29 33 M46 29 L35 33" stroke="#14532d" strokeWidth="3.2" strokeLinecap="round" />
          {/* Intense eyes */}
          <polygon points="19,32 28,34 27,37 20,36" fill="#ffffff" stroke="#14532d" strokeWidth="1" />
          <polygon points="45,32 36,34 37,37 44,36" fill="#ffffff" stroke="#14532d" strokeWidth="1" />
          <circle cx="24" cy="34.8" r="1.5" fill="#15803d" />
          <circle cx="40" cy="34.8" r="1.5" fill="#15803d" />
          {/* Roaring gritted white teeth */}
          <path
            d="M21 44 Q32 41 43 44 L42 51 Q32 53 22 51 Z"
            fill="#ffffff"
            stroke="#14532d"
            strokeWidth="2"
          />
          <line x1="21" y1="47.5" x2="43" y2="47.5" stroke="#14532d" strokeWidth="1.4" />
          <line x1="27" y1="43" x2="27" y2="51.5" stroke="#14532d" strokeWidth="1.2" />
          <line x1="32" y1="42.5" x2="32" y2="52" stroke="#14532d" strokeWidth="1.2" />
          <line x1="37" y1="43" x2="37" y2="51.5" stroke="#14532d" strokeWidth="1.2" />
        </svg>
      );

    case 'black_panther':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-bpMask`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="100%" stopColor="#09090b" />
            </linearGradient>
          </defs>
          {/* Sleek Panther Helmet with pointed cat ears */}
          <path
            d="M15 9 L24 17 Q32 14 40 17 L49 9 L51 28 L47 45 L32 54 L17 45 L13 28 Z"
            fill={`url(#${uid}-bpMask)`}
            stroke="#52525b"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Glowing Purple Vibranium Kinetic Tribal Lines */}
          <path
            d="M32 16 L32 25 M24 22 L29 27 M40 22 L35 27 M17 37 L24 41 M47 37 L40 41"
            stroke="#c084fc"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Fierce Glowing Silver Cat Eyes */}
          <polygon points="18,28 29,31 27,34 19,32" fill="#f8fafc" stroke="#a855f7" strokeWidth="1" />
          <polygon points="46,28 35,31 37,34 45,32" fill="#f8fafc" stroke="#a855f7" strokeWidth="1" />
          {/* Iconic Silver Panther Fang Necklace */}
          <g fill="#e2e8f0" stroke="#475569" strokeWidth="0.8">
            <polygon points="17,51 20,58 22,52" />
            <polygon points="24,54 26,60 28,55" />
            <polygon points="30,55 32,61 34,55" />
            <polygon points="36,55 38,60 40,54" />
            <polygon points="42,52 44,58 47,51" />
          </g>
        </svg>
      );

    case 'wonder_woman':
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${uid}-wwGold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          {/* Crimson & Royal Blue Shield Crest */}
          <circle cx="32" cy="32" r="27" fill="#be123c" stroke="#facc15" strokeWidth="2.4" />
          <path d="M9 36 A25 25 0 0 0 55 36 Z" fill="#1d4ed8" />
          {/* Golden V-Shaped Royal Tiara + Red Star */}
          <path
            d="M12 24 L32 12 L52 24 L48 29 L32 20 L16 29 Z"
            fill={`url(#${uid}-wwGold)`}
            stroke="#78350f"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <polygon
            points="32,14 33.4,17.6 37.2,17.8 34.2,20.1 35.2,23.8 32,21.7 28.8,23.8 29.8,20.1 26.8,17.8 30.6,17.6"
            fill="#ef4444"
          />
          {/* Iconic Stacked Golden Winged WW Emblem */}
          <path
            d="M12 33 L21 44 L27 37 L32 44 L37 37 L43 44 L52 33 L46 33 L42 38 L37 32 L32 38 L27 32 L22 38 L18 33 Z"
            fill={`url(#${uid}-wwGold)`}
            stroke="#78350f"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 44 L23 52 L28 46 L32 52 L36 46 L41 52 L48 44 L43 44 L40 47.5 L36 43 L32 47.5 L28 43 L24 47.5 L21 44 Z"
            fill={`url(#${uid}-wwGold)`}
            stroke="#78350f"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'top_hat':
      return (
        <svg {...common}>
          <ellipse cx="32" cy="48" rx="24" ry="7" fill="#eab308" stroke="#713f12" strokeWidth="2" />
          <path d="M18 46 L21 14 L43 14 L46 46 Z" fill="#facc15" stroke="#713f12" strokeWidth="2" />
          <rect x="19" y="37" width="26" height="6" fill="#1e293b" />
          <ellipse cx="32" cy="14" rx="11" ry="3.5" fill="#fef08a" stroke="#713f12" strokeWidth="1.6" />
        </svg>
      );

    case 'roadster':
      return (
        <svg {...common}>
          <path d="M8 38 L15 24 L42 24 L54 34 L56 44 L8 44 Z" fill="#e2e8f0" stroke="#334155" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M19 26 L23 19 L38 19 L42 26 Z" fill="#38bdf8" stroke="#1e293b" strokeWidth="1.6" />
          <circle cx="19" cy="45" r="7" fill="#1e293b" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="45" cy="45" r="7" fill="#1e293b" stroke="#cbd5e1" strokeWidth="2" />
        </svg>
      );

    case 'battleship':
      return (
        <svg {...common}>
          <path d="M6 40 L58 40 L51 50 L13 50 Z" fill="#94a3b8" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="20" y="28" width="20" height="12" fill="#cbd5e1" stroke="#1e293b" strokeWidth="1.8" />
          <rect x="26" y="18" width="7" height="10" fill="#64748b" stroke="#1e293b" strokeWidth="1.6" />
          <line x1="40" y1="34" x2="54" y2="30" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'scottie_dog':
      return (
        <svg {...common}>
          <path
            d="M14 48 L14 32 L38 30 L42 18 L47 10 L49 20 L56 24 L54 32 L46 34 L46 48 L39 48 L39 40 L22 40 L22 48 Z"
            fill="#cbd5e1"
            stroke="#334155"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M14 32 L9 22 L15 24 Z" fill="#cbd5e1" stroke="#334155" strokeWidth="1.8" />
          <circle cx="47" cy="24" r="2" fill="#0f172a" />
        </svg>
      );

    case 'thimble':
      return (
        <svg {...common}>
          <path d="M20 50 L24 18 Q32 10 40 18 L44 50 Z" fill="#f3e6cc" stroke="#78350f" strokeWidth="2.2" />
          <ellipse cx="32" cy="50" rx="14" ry="4.5" fill="#d97706" stroke="#78350f" strokeWidth="1.8" />
          <circle cx="29" cy="26" r="1.6" fill="#92400e" />
          <circle cx="35" cy="26" r="1.6" fill="#92400e" />
          <circle cx="32" cy="33" r="1.6" fill="#92400e" />
          <circle cx="27" cy="39" r="1.6" fill="#92400e" />
          <circle cx="37" cy="39" r="1.6" fill="#92400e" />
        </svg>
      );

    case 'wheelbarrow':
      return (
        <svg {...common}>
          <path d="M16 22 L48 24 L42 40 L20 38 Z" fill="#ea8c49" stroke="#7c2d12" strokeWidth="2.2" strokeLinejoin="round" />
          <line x1="8" y1="28" x2="48" y2="44" stroke="#7c2d12" strokeWidth="3" strokeLinecap="round" />
          <line x1="22" y1="38" x2="18" y2="50" stroke="#7c2d12" strokeWidth="3" strokeLinecap="round" />
          <circle cx="49" cy="45" r="7" fill="#334155" stroke="#cbd5e1" strokeWidth="2" />
        </svg>
      );

    case 'golden_crown':
      return (
        <svg {...common}>
          <path
            d="M10 46 L14 20 L25 32 L32 14 L39 32 L50 20 L54 46 Z"
            fill="#facc15"
            stroke="#854d0e"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="10" y="45" width="44" height="7" rx="2" fill="#eab308" stroke="#854d0e" strokeWidth="2" />
          <circle cx="32" cy="12" r="3.2" fill="#ef4444" />
          <circle cx="14" cy="18" r="2.8" fill="#38bdf8" />
          <circle cx="50" cy="18" r="2.8" fill="#38bdf8" />
        </svg>
      );

    case 'vintage_biplane':
      return (
        <svg {...common}>
          <rect x="8" y="20" width="48" height="7" rx="3" fill="#e2e8f0" stroke="#334155" strokeWidth="2" />
          <rect x="12" y="34" width="40" height="6" rx="3" fill="#cbd5e1" stroke="#334155" strokeWidth="2" />
          <ellipse cx="32" cy="31" rx="8" ry="12" fill="#94a3b8" stroke="#1e293b" strokeWidth="2" />
          <line x1="20" y1="27" x2="20" y2="34" stroke="#f59e0b" strokeWidth="2.2" />
          <line x1="44" y1="27" x2="44" y2="34" stroke="#f59e0b" strokeWidth="2.2" />
          <line x1="22" y1="31" x2="42" y2="31" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'luxury_yacht':
      return (
        <svg {...common}>
          <path d="M8 42 L56 42 L48 52 L14 52 Z" fill="#f8fafc" stroke="#1e293b" strokeWidth="2.2" />
          <path d="M18 32 L44 32 L48 42 L14 42 Z" fill="#0284c7" stroke="#1e293b" strokeWidth="1.8" />
          <path d="M24 23 L40 23 L42 32 L22 32 Z" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.8" />
          <line x1="30" y1="12" x2="30" y2="23" stroke="#eab308" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'cyber_drone':
      return (
        <svg {...common}>
          <circle cx="16" cy="18" r="8" stroke="#c084fc" strokeWidth="2.8" fill="#1e1b4b" />
          <circle cx="48" cy="18" r="8" stroke="#c084fc" strokeWidth="2.8" fill="#1e1b4b" />
          <circle cx="16" cy="46" r="8" stroke="#c084fc" strokeWidth="2.8" fill="#1e1b4b" />
          <circle cx="48" cy="46" r="8" stroke="#c084fc" strokeWidth="2.8" fill="#1e1b4b" />
          <line x1="22" y1="24" x2="42" y2="40" stroke="#38bdf8" strokeWidth="3" />
          <line x1="42" y1="24" x2="22" y2="40" stroke="#38bdf8" strokeWidth="3" />
          <polygon points="32,20 42,32 32,44 22,32" fill="#0f172a" stroke="#22d3ee" strokeWidth="2.5" />
          <circle cx="32" cy="32" r="3.5" fill="#22d3ee" />
        </svg>
      );
  }
}
