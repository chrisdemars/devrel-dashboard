// The data mode, from the DATA_MODE environment variable. The header shows a
// "Sample data" badge in sample mode.
//
//   sample   generated numbers
//   local    the collected files in data/
//   netlify  the same files in Netlify Blobs (src/lib/data/blobs.ts)

export type DataMode = 'sample' | 'local' | 'netlify' | 'supabase';

const MODES: DataMode[] = ['sample', 'local', 'netlify', 'supabase'];

/** The active data mode. */
export function dataMode(): DataMode {
  const value = process.env.DATA_MODE?.trim().toLowerCase() || 'sample';
  if (!MODES.includes(value as DataMode)) {
    throw new Error(`DATA_MODE is "${process.env.DATA_MODE}". Use one of: ${MODES.join(', ')}.`);
  }
  return value as DataMode;
}
