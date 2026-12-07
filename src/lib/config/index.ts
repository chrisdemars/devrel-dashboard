// The active org config, validated once when the app or the collector starts.
//
// `@devrel/config` resolves to config/devrel.config.ts when that file exists,
// and to devrel.config.example.ts otherwise (the "@devrel/*" paths entry in
// tsconfig.json lists both, in that order).

import userConfig from '@devrel/config';
import { parseConfig, type DevrelConfig } from './schema';

const config: DevrelConfig = parseConfig(userConfig);
export default config;

export * from './schema';
