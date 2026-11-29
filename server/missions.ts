import { COLOR_GROUP_TILES } from './boardData.js';
import { hasColorMonopoly } from './rulesEngine.js';
import type { ColorGroup, GameState, SecretMission } from './types.js';

const BUILDABLE_GROUPS: ColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

type MissionTemplate = Omit<SecretMission, 'id' | 'progress' | 'completed'>;

export const SECRET_MISSION_TEMPLATES: readonly MissionTemplate[] = [
  {
    kind: 'RAIL_BARON',
    title: 'Transit Tycoon',
    description: 'Own at least 3 Railroads / Transit Hubs simultaneously.',
    reward: 300,
    target: 3,
  },
  {
    kind: 'LANDLORD_MOGUL',
    title: 'Rent Mogul',
    description: 'Collect 750+ total rent from other players.',
    reward: 350,
    target: 750,
  },
  {
    kind: 'ARCHITECT',
    title: 'Master Architect',
    description: 'Have at least 5 structures built across your properties.',
    reward: 300,
    target: 5,
  },
  {
    kind: 'HIGH_ROLLER',
    title: 'Liquid Reserve',
    description: 'Hold at least 2,400 in liquid cash on hand.',
    reward: 300,
    target: 2400,
  },
  {
    kind: 'DEAL_BROKER',
    title: 'Master Negotiator',
    description: 'Complete 2 accepted player-to-player trades.',
    reward: 300,
    target: 2,
  },
  {
    kind: 'MONOPOLIST',
    title: 'District Empire',
    description: 'Control 2 complete street color monopolies at once.',
    reward: 400,
    target: 2,
  },
];

export function createMissionForPlayer(template: MissionTemplate, index: number): SecretMission {
  return {
    ...template,
    id: `mis_${index}_${template.kind}`,
    progress: 0,
    completed: false,
  };
}

export function evaluateSecretMission(
  mission: SecretMission,
  state: GameState,
  playerId: string,
  extras: { rentCollected: number; tradesCompleted: number }
): { progress: number; justCompleted: boolean } {
  if (mission.completed) {
    return { progress: mission.target, justCompleted: false };
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.isBankrupt) {
    return { progress: mission.progress, justCompleted: false };
  }

  let progress = 0;
  switch (mission.kind) {
    case 'RAIL_BARON':
      progress = COLOR_GROUP_TILES.railroad.filter(
        (id) => state.properties[id]?.ownerId === playerId
      ).length;
      break;
    case 'LANDLORD_MOGUL':
      progress = Math.floor(extras.rentCollected);
      break;
    case 'ARCHITECT':
      progress = Object.values(state.properties)
        .filter((p) => p.ownerId === playerId)
        .reduce((acc, p) => acc + p.houses, 0);
      break;
    case 'HIGH_ROLLER':
      progress = Math.floor(player.cash);
      break;
    case 'DEAL_BROKER':
      progress = extras.tradesCompleted;
      break;
    case 'MONOPOLIST':
      progress = BUILDABLE_GROUPS.filter((g) => hasColorMonopoly(state, playerId, g)).length;
      break;
  }

  const clamped = Math.min(mission.target, Math.max(0, progress));
  const justCompleted = clamped >= mission.target;
  mission.progress = clamped;
  if (justCompleted) mission.completed = true;
  return { progress: clamped, justCompleted };
}
