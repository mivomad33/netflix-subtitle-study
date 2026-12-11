import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useSubtitlePeek } from './useSubtitlePeek';

const press = (type: 'keydown' | 'keyup', init: KeyboardEventInit, target: EventTarget = window) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent(type, { code: 'KeyV', bubbles: true, ...init }));
  });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('useSubtitlePeek', () => {
  it('is true only while V is held', () => {
    const { result } = renderHook(() => useSubtitlePeek());
    expect(result.current).toBe(false);
    press('keydown', {});
    expect(result.current).toBe(true);
    press('keyup', {});
    expect(result.current).toBe(false);
  });

  it('ignores other keys and V with Ctrl, Alt or Meta', () => {
    const { result } = renderHook(() => useSubtitlePeek());
    press('keydown', { code: 'KeyB' });
    press('keydown', { ctrlKey: true });
    press('keydown', { altKey: true });
    press('keydown', { metaKey: true });
    expect(result.current).toBe(false);
  });

  it('ignores V typed in an input', () => {
    const { result } = renderHook(() => useSubtitlePeek());
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    press('keydown', {}, textarea);
    expect(result.current).toBe(false);
  });

  it('stops peeking when the window loses focus', () => {
    const { result } = renderHook(() => useSubtitlePeek());
    press('keydown', {});
    expect(result.current).toBe(true);
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(result.current).toBe(false);
  });
});
