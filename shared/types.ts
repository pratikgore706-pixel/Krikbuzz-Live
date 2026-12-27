import type { TeamCode } from './teams.ts';

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';
export type Bucket = '0-5' | '6-10' | '11+';
export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
export type Lang = 'en' | 'hinglish' | 'hi' | 'mr';
export const LANGS: Lang[] = ['en', 'hinglish', 'hi', 'mr'];

export interface GameMeta {
  game: number;
  teams: [TeamCode, TeamCode];
  toss: { winner: TeamCode; elected: 'bat' | 'bowl' };
  venue: string;
  overs: number;
}

export interface Wicket { kind: WicketKind; player: string; fielder: string | null }
export interface Shot {
  name: string;
  angle: number;
  distance: number;
  aerial: boolean;
}

export interface Score {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  need: number | null;
  ballsLeft: number;
  requiredRate: number | null;
}

export interface Commentary { text: string; source: 'ai' | 'template'; i18n?: Partial<Record<Lang, string>> }

export interface Delivery {
  runsBat: number;
  extras: number;
  extraType: ExtraType | null;
  wicket: Wicket | null;
  boundary: 4 | 6 | null;
  bowler: string;
  speed: number;
  length: string;
  shot: Shot | null;
}

export interface Ball extends Delivery {
  type: 'ball';
  matchId: string;
  seq: number;
  game: number;
  innings: 1 | 2;
  over: number;
  ball: number;
  legal: boolean;
  freeHit: boolean;
  runs: number;
  striker: string;
  nonStriker: string;
  battingTeam: TeamCode;
  bowlingTeam: TeamCode;
  score: Score;
  winChance: Partial<Record<TeamCode, number>>;
  commentary: Commentary;
  ends: { over: boolean; innings: boolean; game: boolean };
  ts: number;
}

export interface GameResult { winner: TeamCode | null; text: string }
