/** Activations on one day from one source and medium. */
export interface ActivationRow {
  /** 'YYYY-MM-DD', UTC. */
  date: string;
  /** utm_source, lowercase. "(not set)" when the link had none. */
  source: string;
  /** utm_medium, lowercase. "(not set)" when the link had none. */
  medium: string;
  count: number;
}

export type ActivationsResult =
  | { status: 'ok'; rows: ActivationRow[]; /** When the data was last collected, if known. */ updated?: string }
  /** Nothing collected yet. */
  | { status: 'empty' }
  /** Collected, but no activations yet: the tracking works and nothing has matched. */
  | { status: 'none'; updated?: string }
  /** The data mode has no activations source. */
  | { status: 'unsupported'; mode: string };
