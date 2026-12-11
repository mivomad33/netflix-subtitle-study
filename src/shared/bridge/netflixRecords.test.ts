import { describe, expect, it } from 'vitest';
import { DEFAULT_NETFLIX_SETTINGS, isValidNetflixSettings, normalizeNetflixSettings } from './netflixRecords';

const { englishMode, koreanMode, ...oldShape } = DEFAULT_NETFLIX_SETTINGS;

describe('subtitle modes in Netflix settings', () => {
  it('defaults both languages to cover', () => {
    expect(englishMode).toBe('cover');
    expect(koreanMode).toBe('cover');
    expect(normalizeNetflixSettings(undefined)).toMatchObject({ englishMode: 'cover', koreanMode: 'cover' });
  });

  it('reads old on/off values as on and cover', () => {
    const s = normalizeNetflixSettings({ ...oldShape, isEnglishVisible: true, isKoreanVisible: false });
    expect(s.englishMode).toBe('on');
    expect(s.koreanMode).toBe('cover');
  });

  it('keeps a stored mode that matches the on/off value', () => {
    const s = normalizeNetflixSettings({ ...oldShape, englishMode: 'off', koreanMode: 'on', isKoreanVisible: true });
    expect(s.englishMode).toBe('off');
    expect(s.koreanMode).toBe('on');
  });

  it('follows the on/off value when an old version changed only that', () => {
    // 새 버전이 끄기로 저장한 뒤 옛 버전이 영어를 켬
    const turnedOn = normalizeNetflixSettings({ ...oldShape, englishMode: 'off', isEnglishVisible: true });
    expect(turnedOn.englishMode).toBe('on');
    // 새 버전이 켜기로 저장한 뒤 옛 버전이 영어를 끔
    const turnedOff = normalizeNetflixSettings({ ...oldShape, englishMode: 'on', isEnglishVisible: false });
    expect(turnedOff.englishMode).toBe('cover');
  });

  it('ignores an unknown mode value', () => {
    expect(normalizeNetflixSettings({ ...oldShape, englishMode: 'hidden' }).englishMode).toBe('cover');
  });

  it('accepts settings with or without the modes, and rejects a bad mode', () => {
    expect(isValidNetflixSettings(DEFAULT_NETFLIX_SETTINGS)).toBe(true);
    // 옛 버전이 저장한 값과 옛 백업
    expect(isValidNetflixSettings(oldShape)).toBe(true);
    expect(isValidNetflixSettings({ ...DEFAULT_NETFLIX_SETTINGS, englishMode: 'hidden' })).toBe(false);
    expect(isValidNetflixSettings({ ...DEFAULT_NETFLIX_SETTINGS, extra: true })).toBe(false);
    const { fontSize: _fontSize, ...missingFontSize } = DEFAULT_NETFLIX_SETTINGS;
    expect(isValidNetflixSettings(missingFontSize)).toBe(false);
  });
});
