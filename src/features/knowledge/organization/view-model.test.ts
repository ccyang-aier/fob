import { describe, expect, test } from 'bun:test';
import { defaultAccessOptions } from './view-model';

describe('root default access presentation', () => {
  test('three resource permissions plus null, with the persisted comment alias normalized', () => {
    expect(defaultAccessOptions().map((option) => option.value)).toEqual([
      null,
      'view',
      'edit',
      'full',
    ]);
    for (const option of defaultAccessOptions()) {
      expect(option.label.length).toBeGreaterThan(0);
      expect(option.description.length).toBeGreaterThan(0);
    }
  });
});
