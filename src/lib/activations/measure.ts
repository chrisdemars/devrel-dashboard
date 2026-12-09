// What one activation is, for the words around the numbers: a visit counted
// by Google Analytics, or a sign-up recorded on a HubSpot contact.

import type { ActivationsConfig } from './links';

export interface Measure {
  /** "visit" or "sign-up". */
  one: string;
  /** "visits" or "sign-ups". */
  many: string;
  /** Where the numbers come from, e.g. "Google Analytics". */
  tool: string;
  /** The word before the destination: "visits to example.com", "sign-ups via example.com". */
  preposition: string;
  /** What counts as an activation, as one sentence ending in a period. */
  definition: (destination: string) => string;
}

export type MeasureWords = Omit<Measure, 'definition'>;

const VISITS: Measure = {
  one: 'visit',
  many: 'visits',
  tool: 'Google Analytics',
  preposition: 'to',
  definition: (destination) => `Each activation is a visit to ${destination} through a link DevRel shared.`,
};

const SIGNUPS: Measure = {
  one: 'sign-up',
  many: 'sign-ups',
  tool: 'HubSpot',
  preposition: 'via',
  definition: (destination) => `Each activation is a sign-up that came through a DevRel link to ${destination}.`,
};

export function measureOf(config: ActivationsConfig | undefined): Measure {
  return config?.hubspot ? SIGNUPS : VISITS;
}

/** The plain words, without the function, for data passed around as JSON. */
export function measureWords(config: ActivationsConfig | undefined): MeasureWords {
  const { one, many, tool, preposition } = measureOf(config);
  return { one, many, tool, preposition };
}

/** The share of visits that signed up, or null when there were no visits. */
export function signupRate(signups: number, visits: number): number | null {
  return visits > 0 ? signups / visits : null;
}
