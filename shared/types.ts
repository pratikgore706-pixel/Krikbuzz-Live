import type { TeamCode } from './teams.ts';

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';
export type Bucket = '0-5' | '6-10' | '11+';
export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
export type Lang = 'en' | 'hinglish' | 'hi' | 'mr';
export const LANGS: Lang[] = ['en', 'hinglish', 'hi', 'mr'];

export interface GameMeta {
  game: number;
  /** [batting first, batting second] */
  teams: [TeamCode, TeamCode];
  toss: { winner: TeamCode; elected: 'bat' | 'bowl' };
  venue: string;
  overs: number;
}

export interface Wicket { kind: WicketKind; player: string; fielder: string | null }
export interface Shot {
  name: string;
  /** Degrees around the batter. 0 is straight back past the bowler, positive is
   *  the camera-left side of a broadcast view. Already mirrored for left-handers. */
  angle: number;
  distance: number;
  aerial: boolean;
}

export interface Score {
  runs: number;
  wickets: number;
  /** Legal balls only. Wides and no-balls never move this. */
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  need: number | null;
  ballsLeft: number;
  requiredRate: number | null;
}

export interface Commentary { text: string; source: 'ai' | 'template'; i18n?: Partial<Record<Lang, string>> }

/** What the bowler, batter and umpire produced. Everything else is derived. */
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
  /** Strictly increasing by 1 within a match, across innings and games. */
  seq: number;
  game: number;
  innings: 1 | 2;
  /** 1-based over number, the same number the predictions API takes. */
  over: number;
  /** Position in the over, 1-6. A wide or no-ball repeats the number of the ball it delays. */
  ball: number;
  legal: boolean;
  freeHit: boolean;
  runs: number;
  striker: string;
  nonStriker: string;
  battingTeam: TeamCode;
  bowlingTeam: TeamCode;
  /** Score straight after this ball. */
  score: Score;
  /** Chance of winning, in percent, for each side after this ball. */
  winChance: Partial<Record<TeamCode, number>>;
  commentary: Commentary;
  /** Set on the last ball of an over, innings or game. */
  ends: { over: boolean; innings: boolean; game: boolean };
  ts: number;
}

export interface GameResult { winner: TeamCode | null; text: string }
