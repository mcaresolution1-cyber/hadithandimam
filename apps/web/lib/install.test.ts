import { describe, expect, it } from 'vitest';
import { installPlatform } from './install';

describe('installPlatform', () => {
  const ua = {
    iphone:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    iphoneChrome:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
    ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    android:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
    macChrome:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    windows:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
  };
  it('tells phones and browsers apart', () => {
    expect(installPlatform(ua.iphone, 5)).toBe('ios-safari');
    expect(installPlatform(ua.iphoneChrome, 5)).toBe('ios-other');
    expect(installPlatform(ua.ipad, 5)).toBe('ios-safari'); // iPadOS says "Macintosh"
    expect(installPlatform(ua.ipad, 0)).toBe('mac-safari');
    expect(installPlatform(ua.android, 5)).toBe('android');
    expect(installPlatform(ua.macChrome, 0)).toBe('desktop');
    expect(installPlatform(ua.windows, 0)).toBe('desktop');
  });
});
