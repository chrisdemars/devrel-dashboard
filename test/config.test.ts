import { describe, expect, test } from 'vitest';
import exampleConfig from '../devrel.config.example';
import activeConfig from '../src/lib/config';
import { ConfigError, parseConfig } from '../src/lib/config/schema';

const problems = (input: unknown): string[] => {
  try {
    parseConfig(input);
  } catch (err) {
    if (err instanceof ConfigError) return err.problems;
    throw err;
  }
  return [];
};

describe('parseConfig', () => {
  test('the example config is valid', () => {
    expect(parseConfig(exampleConfig).org.name).toBe('Acme');
  });

  test('the active config (your own, or the example) is valid', () => {
    expect(activeConfig.org.name).not.toBe('');
  });

  test('only org.name is required; the theme gets defaults', () => {
    expect(parseConfig({ org: { name: 'Acme' } })).toEqual({
      org: { name: 'Acme' },
      theme: { preset: 'default', fonts: { stylesheets: [] } },
    });
  });

  test('a partial theme keeps the other defaults', () => {
    const config = parseConfig({ org: { name: 'Acme' }, theme: { fonts: { heading: 'Lora' } } });
    expect(config.theme).toEqual({ preset: 'default', fonts: { heading: 'Lora', stylesheets: [] } });
  });

  test('a missing org name is reported by its path', () => {
    expect(problems({})).toEqual(['org: is required']);
    expect(problems({ org: {} })).toEqual(['org.name: is required']);
    expect(problems({ org: { name: '  ' } })).toEqual(['org.name: must not be empty']);
  });

  test('every problem is listed, each with its path', () => {
    expect(
      problems({
        org: { name: 'Acme', url: 'example.com' },
        theme: { fonts: { stylesheets: ['/a.css', '/a.css'] } },
      }),
    ).toEqual(['org.url: must be a full URL, e.g. https://example.com', 'theme.fonts.stylesheets: must not contain duplicates']);
  });

  test('a misspelled setting is called out', () => {
    expect(problems({ org: { name: 'Acme' }, them: {} })).toEqual(['them: unknown setting (check the spelling)']);
  });

  test('the error message names the file to fix', () => {
    expect(() => parseConfig({})).toThrow(/Invalid DevRel config\. Fix config\/devrel\.config\.ts[^\n]*\n {2}- org: is required/);
  });
});
