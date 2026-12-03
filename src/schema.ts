import { schema } from '@colyseus/schema';

export const PlayerState = schema({
  id: 'string',
  name: 'string',
  online: 'boolean',
  score: 'number',
  avatar: 'number',
});

export const ChatLineState = schema({
  id: 'string',
  name: 'string',
  text: 'string',
  avatar: 'number',
});

export const SettingsState = schema({
  mode: 'string',
  limit: 'number',
  rounds: 'number',
  writeSeconds: 'number',
  family: 'boolean',
  listed: 'boolean',
  chat: 'boolean',
  buddy: 'boolean',
});

export const MemeState = schema({
  id: 'string',
  setup: 'string',
  punch: 'string',
  template: 'number',
});

export const RevealState = schema({
  id: 'string',
  setup: 'string',
  punch: 'string',
  template: 'number',
  setupAuthor: 'string',
  punchAuthor: 'string',
  votes: 'number',
  ratings: 'number',
  score: 'number',
});

export const RoundHistoryState = schema({
  entries: [RevealState],
});

export const RelayState = schema({
  roomId: 'string',
  host: 'string',
  phase: 'string',
  round: 'number',
  match: 'number',
  template: 'number',
  deadline: 'number',
  code: 'string',
  topic: 'string',
  stageSeconds: 'number',
  skipped: 'boolean',
  submittedCount: 'number',
  rosterSize: 'number',
  settings: SettingsState,
  players: [PlayerState],
  chat: [ChatLineState],
  cards: [MemeState],
  reveal: [RevealState],
  history: [RoundHistoryState],
  historyTemplates: ['number'],
});

export type RelayStateInstance = InstanceType<typeof RelayState>;
