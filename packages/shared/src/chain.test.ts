import { describe, expect, it } from 'vitest';
import { chainNameKey, isChainName } from './chain.js';

describe('chain names', () => {
  it('folds spelling only', () => {
    expect(chainNameKey('أَبِي عَبْدِ اللهِ (عَلَيْهِ السَّلام)')).toBe('ابي عبد الله');
    expect(chainNameKey('أبي عبد الله (عليه السلام)')).toBe('ابي عبد الله');
    expect(chainNameKey('زُرَارَةَ')).toBe('زراره');
    expect(chainNameKey('عَلِيُّ بْنُ إِبْرَاهِيمَ')).toBe('علي بن ابراهيم');
  });

  it('tells names from chain words and split leftovers', () => {
    expect(isChainName('علي بن ابراهيم')).toBe(true);
    expect(isChainName('زراره')).toBe(true);
    expect(isChainName('ابيه')).toBe(false);
    expect(isChainName('عنه')).toBe(false);
    expect(isChainName('عده من اصحابنا')).toBe(false);
    expect(isChainName('زراره قال سالت ابا جعفر')).toBe(false);
  });
});
