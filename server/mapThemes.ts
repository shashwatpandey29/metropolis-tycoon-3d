import type { MapThemeId } from './types.js';

export interface ThemedTileOverride {
  name: string;
  shortName: string;
}

export interface WorldMapTheme {
  id: MapThemeId;
  name: string;
  tagline: string;
  currencySymbol: string;
  centerTitle: string;
  centerSubtitle: string;
  tileOverrides: Record<number, ThemedTileOverride>;
}

export const WORLD_MAP_THEMES: Record<MapThemeId, WorldMapTheme> = {
  metropolis: {
    id: 'metropolis',
    name: 'Classic Metropolis',
    tagline: 'Art Deco mahogany, emerald baize & gold',
    currencySymbol: '$',
    centerTitle: 'METROPOLIS',
    centerSubtitle: 'T Y C O O N   3 D',
    tileOverrides: {},
  },
  neon_tokyo: {
    id: 'neon_tokyo',
    name: 'Cyber Neon Tokyo',
    tagline: 'Obsidian carbon, cyan/magenta neon & megatowers',
    currencySymbol: '¥',
    centerTitle: 'NEO TOKYO',
    centerSubtitle: '2 0 9 9   T Y C O O N',
    tileOverrides: {
      1: { name: 'Yanaka Alley', shortName: 'Yanaka' },
      3: { name: 'Koenji Arcade', shortName: 'Koenji' },
      4: { name: 'Cyber Grid Tax', shortName: 'Grid Tax' },
      5: { name: 'Yamanote Line', shortName: 'Yamanote' },
      6: { name: 'Asakusa Gate', shortName: 'Asakusa' },
      8: { name: 'Ueno Tech Hub', shortName: 'Ueno Hub' },
      9: { name: 'Akihabara Strip', shortName: 'Akihabara' },
      11: { name: 'Shimokitazawa', shortName: 'Shimokita' },
      12: { name: 'Fusion Reactor', shortName: 'Fusion Co' },
      13: { name: 'Nakano Plaza', shortName: 'Nakano' },
      14: { name: 'Ikebukuro Cross', shortName: 'Ikebukuro' },
      15: { name: 'Shinkansen East', shortName: 'Shinkansen' },
      16: { name: 'Harajuku Neon', shortName: 'Harajuku' },
      18: { name: 'Daikanyama Loft', shortName: 'Daikanyama' },
      19: { name: 'Shibuya Crossing', shortName: 'Shibuya' },
      20: { name: 'Sky Garden', shortName: 'Sky Garden' },
      21: { name: 'Odaiba Baywalk', shortName: 'Odaiba' },
      23: { name: 'Ebisu Terrace', shortName: 'Ebisu' },
      24: { name: 'Shinjuku Kabuki', shortName: 'Shinjuku' },
      25: { name: 'Maglev Central', shortName: 'Maglev Hub' },
      26: { name: 'Omotesando Mile', shortName: 'Omotesando' },
      27: { name: 'Aoyama Spire', shortName: 'Aoyama' },
      28: { name: 'Quantum Fiber', shortName: 'Q-Fiber' },
      29: { name: 'Roppongi Hills', shortName: 'Roppongi' },
      31: { name: 'Marunouchi Core', shortName: 'Marunouchi' },
      32: { name: 'Azabu Citadel', shortName: 'Azabu' },
      34: { name: 'Ginza Diamond', shortName: 'Ginza' },
      35: { name: 'Haneda Skyport', shortName: 'Skyport' },
      37: { name: 'Tokyo Tower Row', shortName: 'Tower Row' },
      38: { name: 'Orbital Levy', shortName: 'Orbital Tax' },
      39: { name: 'Imperial Nexus', shortName: 'Imperial' },
    },
  },
  royal_india: {
    id: 'royal_india',
    name: 'Royal India',
    tagline: 'Sandstone teak, marigold gold & heritage palaces',
    currencySymbol: '₹',
    centerTitle: 'ROYAL INDIA',
    centerSubtitle: 'M A H A R A J A   3 D',
    tileOverrides: {
      1: { name: 'Chandni Chowk', shortName: 'Chandni' },
      3: { name: 'Johari Bazaar', shortName: 'Johari' },
      4: { name: 'Imperial GST', shortName: 'GST Tax' },
      5: { name: 'Rajdhani Express', shortName: 'Rajdhani' },
      6: { name: 'MG Road Kochi', shortName: 'MG Road' },
      8: { name: 'Charminar Lane', shortName: 'Charminar' },
      9: { name: 'Park Street', shortName: 'Park St' },
      11: { name: 'Indiranagar', shortName: 'Indira Ngr' },
      12: { name: 'Solar Grid India', shortName: 'Solar Grid' },
      13: { name: 'Koramangala', shortName: 'Koramangala' },
      14: { name: 'Hitech City', shortName: 'Hitech City' },
      15: { name: 'Vande Bharat', shortName: 'Vande Rail' },
      16: { name: 'Koregaon Park', shortName: 'Koregaon' },
      18: { name: 'Jubilee Hills', shortName: 'Jubilee' },
      19: { name: 'Banjara Hills', shortName: 'Banjara' },
      20: { name: 'Goa Beach Club', shortName: 'Goa Club' },
      21: { name: 'Hawa Mahal Rd', shortName: 'Hawa Mahal' },
      23: { name: 'Lake Pichola', shortName: 'Pichola' },
      24: { name: 'Connaught Place', shortName: 'Connaught' },
      25: { name: 'Mumbai CST Hub', shortName: 'CST Rail' },
      26: { name: 'Colaba Causeway', shortName: 'Colaba' },
      27: { name: 'Juhu Promenade', shortName: 'Juhu Beach' },
      28: { name: 'Ganga Hydro', shortName: 'Hydro Co' },
      29: { name: 'Bandra Pali Hill', shortName: 'Pali Hill' },
      31: { name: 'Worli Sea Face', shortName: 'Worli Sea' },
      32: { name: 'Malabar Hill', shortName: 'Malabar' },
      34: { name: 'Marine Drive', shortName: 'Marine Dr' },
      35: { name: 'Deccan Odyssey', shortName: 'Deccan Rail' },
      37: { name: 'Lutyens Bungalow', shortName: 'Lutyens' },
      38: { name: 'Royal Luxury Tax', shortName: 'Luxury Tax' },
      39: { name: 'Taj Promenade', shortName: 'Taj Palace' },
    },
  },
  monte_carlo: {
    id: 'monte_carlo',
    name: 'Monte Carlo Riviera',
    tagline: 'White marble, Mediterranean sapphire & yacht clubs',
    currencySymbol: '€',
    centerTitle: 'MONTE CARLO',
    centerSubtitle: 'R I V I E R A   3 D',
    tileOverrides: {
      1: { name: 'Old Harbor Steps', shortName: 'Old Harbor' },
      3: { name: 'Fontvieille Quay', shortName: 'Fontvieille' },
      4: { name: 'Harbor Duty', shortName: 'Harbor Tax' },
      5: { name: 'Riviera Express', shortName: 'Riviera Rail' },
      6: { name: 'Menton Lemon Way', shortName: 'Menton' },
      8: { name: 'Eze Cliffside', shortName: 'Eze Cliff' },
      9: { name: 'Cap-Ferrat Cove', shortName: 'Cap-Ferrat' },
      11: { name: 'Antibes Marina', shortName: 'Antibes' },
      12: { name: 'Solar Riviera', shortName: 'Solar Co' },
      13: { name: 'Juan-les-Pins', shortName: 'Juan Pins' },
      14: { name: 'Cannes Croisette', shortName: 'Croisette' },
      15: { name: 'Monaco Heliport', shortName: 'Heliport' },
      16: { name: 'Saint-Tropez Bay', shortName: 'St-Tropez' },
      18: { name: 'Nice Promenade', shortName: 'Nice Prom' },
      19: { name: 'Port Hercule', shortName: 'Hercule' },
      20: { name: 'Superyacht Dock', shortName: 'Yacht Dock' },
      21: { name: 'Mirabeau Curve', shortName: 'Mirabeau' },
      23: { name: 'Fairmont Hairpin', shortName: 'Hairpin' },
      24: { name: 'Larvotto Beach', shortName: 'Larvotto' },
      25: { name: 'Azure Yacht Line', shortName: 'Yacht Line' },
      26: { name: 'Avenue Ostende', shortName: 'Ostende' },
      27: { name: 'Moulins Gallery', shortName: 'Moulins' },
      28: { name: 'Alpine Aqua Co', shortName: 'Alpine Aqua' },
      29: { name: 'Villa Grimaldi', shortName: 'Grimaldi' },
      31: { name: 'One Monte-Carlo', shortName: 'One MC' },
      32: { name: 'Avenue Princesse', shortName: 'Princesse' },
      34: { name: 'Golden Square', shortName: 'Golden Sq' },
      35: { name: 'Orient Express', shortName: 'Orient Rail' },
      37: { name: 'Grand Prix Grid', shortName: 'GP Grid' },
      38: { name: 'Superyacht Levy', shortName: 'Yacht Tax' },
      39: { name: 'Casino Square', shortName: 'Casino Sq' },
    },
  },
};

export const ALL_MAP_THEME_IDS: MapThemeId[] = [
  'metropolis',
  'neon_tokyo',
  'royal_india',
  'monte_carlo',
];

export function getWorldMapTheme(id?: MapThemeId): WorldMapTheme {
  return (id && WORLD_MAP_THEMES[id]) || WORLD_MAP_THEMES.metropolis;
}

export function getThemedTileName(
  tileId: number,
  fallbackName: string,
  themeId?: MapThemeId
): string {
  const theme = getWorldMapTheme(themeId);
  return theme.tileOverrides[tileId]?.name ?? fallbackName;
}

export function formatThemedMoney(amount: number, themeId?: MapThemeId): string {
  const sym = getWorldMapTheme(themeId).currencySymbol;
  return `${sym}${amount.toLocaleString()}`;
}
