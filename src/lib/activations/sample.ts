// Generated activations for the sample data mode: a fictional year of DevRel
// links. The same day always gets the same numbers, so the charts hold still
// between reloads.

import { addDays, eachDay } from '../dates';
import type { ActivationRow } from './types';

interface Channel {
  source: string;
  medium: string;
  /** Typical activations on a weekday, before growth. */
  base: number;
  /** Chance of a day with a popular post. */
  spikeChance: number;
}

const CHANNELS: Channel[] = [
  { source: 'linkedin', medium: 'social', base: 6, spikeChance: 0.05 },
  { source: 'x', medium: 'social', base: 3, spikeChance: 0.04 },
  { source: 'reddit', medium: 'community', base: 2, spikeChance: 0.05 },
  { source: 'youtube', medium: 'video', base: 2.5, spikeChance: 0.03 },
  { source: 'newsletter', medium: 'email', base: 1.5, spikeChance: 0.04 },
  { source: 'devto', medium: 'blog', base: 1.5, spikeChance: 0.03 },
  { source: 'github', medium: 'referral', base: 1, spikeChance: 0.02 },
  { source: 'hackernews', medium: 'community', base: 0.2, spikeChance: 0.015 },
  { source: 'discord', medium: 'community', base: 0.6, spikeChance: 0.02 },
];

const DAYS = 365;

/** A number from 0 to 1 that depends only on the text (FNV-1a, then mixed). */
export function unit(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2c1b3c6d);
  hash ^= hash >>> 12;
  return (hash >>> 0) / 0x1_0000_0000;
}

/** A year of sample activations, ending on `lastDay`. */
export function sampleActivations(lastDay: string): ActivationRow[] {
  const firstDay = addDays(lastDay, -(DAYS - 1));
  const rows: ActivationRow[] = [];

  eachDay(firstDay, lastDay).forEach((date, i) => {
    const growth = 0.5 + (i / DAYS) * 0.9;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const weekend = weekday === 0 || weekday === 6 ? 0.45 : 1;

    for (const { source, medium, base, spikeChance } of CHANNELS) {
      const noise = unit(`${date}|${source}|noise`);
      const spike = unit(`${date}|${source}|spike`) < spikeChance ? 4 + unit(`${date}|${source}|size`) * 8 : 1;
      const count = Math.floor(base * growth * weekend * spike * (0.3 + noise * 1.4));
      if (count > 0) rows.push({ date, source, medium, count });
    }
  });

  return rows;
}

/** How HubSpot would group each sample source's visits, by medium. */
const SAMPLE_CHANNELS: Record<string, string> = {
  social: 'social',
  community: 'referrals',
  video: 'social',
  email: 'email',
  blog: 'referrals',
  referral: 'referrals',
};

/**
 * Generated visits for the sample data mode: roughly 20 to 40 visits for each
 * sample activation, so the share that signs up lands at a few percent.
 */
export function sampleVisits(lastDay: string): ActivationRow[] {
  return sampleActivations(lastDay).map((row) => ({
    date: row.date,
    source: row.source,
    medium: SAMPLE_CHANNELS[row.medium] ?? 'other',
    count: Math.round(row.count * (20 + 20 * unit(`visits|${row.date}|${row.source}`))) + Math.round(4 * unit(`extra|${row.date}|${row.source}`)),
  }));
}
