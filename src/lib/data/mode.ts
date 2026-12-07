// The data mode, from the DATA_MODE environment variable. The header shows a
// "Sample data" badge in sample mode.

export type DataMode = 'sample' | 'local' | 'supabase';

const MODES: DataMode[] = ['sample', 'local', 'supabase'];

/** The active data mode. */
export function dataMode(): DataMode {
  const value = process.env.DATA_MODE?.trim().toLowerCase() || 'sample';
  if (!MODES.includes(value as DataMode)) {
    throw new Error(`DATA_MODE is "${process.env.DATA_MODE}". Use one of: ${MODES.join(', ')}.`);
  }
  return value as DataMode;
}
