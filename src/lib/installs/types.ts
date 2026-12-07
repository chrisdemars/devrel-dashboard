import type { DevrelConfig } from '../config/schema';

export type InstallsConfig = NonNullable<DevrelConfig['installs']>;
export type Platform = InstallsConfig['platforms'][number];
export type InstallSource = Platform['source'];
export type SourceType = InstallSource['type'];
/** A source with public numbers. */
export type CountedSource = Exclude<InstallSource, { type: 'none' }>;

/** Platforms whose statistics give a count per day. */
export const DAILY_SOURCES = ['npm', 'pypi'] as const;
/** Platforms whose statistics give a running total; daily numbers come from comparing daily snapshots. */
export const TOTAL_SOURCES = ['docker-hub', 'github-releases'] as const;

export function isDailySource(type: SourceType): type is (typeof DAILY_SOURCES)[number] {
  return (DAILY_SOURCES as readonly string[]).includes(type);
}

/** Downloads of one package on one day, as the platform reports them. */
export interface DailyCount {
  /** 'YYYY-MM-DD', UTC. */
  date: string;
  /** Platform id from the config. */
  platform: string;
  package: string;
  count: number;
}

/** A platform's running total for one package, as read on one day. */
export interface Snapshot {
  /** 'YYYY-MM-DD', UTC: the day it was read. */
  date: string;
  platform: string;
  package: string;
  total: number;
}

/** Everything collected: data/installs.json. */
export interface InstallsData {
  /** When the collector last ran, if known. */
  updated?: string;
  daily: DailyCount[];
  snapshots: Snapshot[];
}

export type InstallsResult =
  | { status: 'ok'; data: InstallsData }
  /** Nothing collected yet. */
  | { status: 'empty' }
  /** The data mode has no installs source. */
  | { status: 'unsupported'; mode: string };
