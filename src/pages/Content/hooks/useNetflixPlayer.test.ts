import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  AUTO_PAUSE_LEAD_MS,
  AUTO_PAUSE_TAIL_MS,
  findSubtitleIndex,
  getAutoPauseTime,
  useNetflixPlayer,
} from './useNetflixPlayer';

describe('useNetflixPlayer Hook Utilities', () => {
  describe('findSubtitleIndex (Binary Search Algorithm)', () => {
    const mockSentences = [
      { startTime_ms: 1000 }, // index 0
      { startTime_ms: 3000 }, // index 1
      { startTime_ms: 5000 }, // index 2
      { startTime_ms: 8000 }, // index 3
    ];

    it('returns -1 if the currentTime is earlier than the first sentence', () => {
      const index = findSubtitleIndex(mockSentences, 500);
      expect(index).toBe(-1);
    });

    it('returns the exact index if the currentTime matches the startTime_ms exactly', () => {
      const index = findSubtitleIndex(mockSentences, 3000);
      expect(index).toBe(1);
    });

    it('returns the closest past index if the currentTime falls between two sentences', () => {
      const index = findSubtitleIndex(mockSentences, 4500);
      expect(index).toBe(1); // 3000ms 자막이 재생 중이어야 함 (5000ms 이전이므로)
    });

    it('returns the last index if the currentTime is past the last sentence startTime_ms', () => {
      const index = findSubtitleIndex(mockSentences, 10000);
      expect(index).toBe(3);
    });

    it('handles empty sentences list gracefully by returning -1', () => {
      const index = findSubtitleIndex([], 2000);
      expect(index).toBe(-1);
    });
  });
});

describe('getAutoPauseTime', () => {
  it('waits a little after the line ends when the next line is far away', () => {
    expect(getAutoPauseTime({ startTime_ms: 1000, endTime_ms: 2000 }, { startTime_ms: 6000 })).toBe(
      2000 + AUTO_PAUSE_TAIL_MS
    );
  });

  it('stops ahead of the next line when it starts right after', () => {
    expect(getAutoPauseTime({ startTime_ms: 1000, endTime_ms: 2000 }, { startTime_ms: 2100 })).toBe(
      2100 - AUTO_PAUSE_LEAD_MS
    );
  });

  it('pauses after the last line', () => {
    expect(getAutoPauseTime({ startTime_ms: 1000, endTime_ms: 2000 })).toBe(2000 + AUTO_PAUSE_TAIL_MS);
  });

  it('never pauses before the line starts', () => {
    expect(getAutoPauseTime({ startTime_ms: 1000, endTime_ms: 1500 }, { startTime_ms: 1100 })).toBe(1000);
  });
});

describe('auto-pause in the playback loop', () => {
  const sentences = [
    { startTime_ms: 1000, endTime_ms: 2000, text: 'One', hTranslation: '하나' },
    { startTime_ms: 2100, endTime_ms: 3000, text: 'Two', hTranslation: '둘' },
    { startTime_ms: 8000, endTime_ms: 9000, text: 'Three', hTranslation: '셋' },
  ];
  let frames: FrameRequestCallback[] = [];
  const fake = { time: 0, playing: false };
  const player = {
    isPlaying: () => fake.playing,
    getCurrentTime: () => fake.time,
    seek: vi.fn((t: number) => {
      fake.time = t;
    }),
    pause: vi.fn(() => {
      fake.playing = false;
    }),
    play: vi.fn(() => {
      fake.playing = true;
    }),
  };

  // 화면 프레임 하나를 돌린다.
  const frame = () =>
    act(() => {
      const queued = frames;
      frames = [];
      queued.forEach((cb) => cb(0));
    });
  // 재생 중이면 시간을 step만큼 흘리며 프레임을 돌린다.
  const playUntil = (endMs: number, step = 20) => {
    while (fake.time < endMs && fake.playing) {
      fake.time += step;
      frame();
    }
  };

  beforeEach(() => {
    frames = [];
    fake.time = 0;
    fake.playing = false;
    player.pause.mockClear();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    (window as any).netflix = {
      appContext: {
        state: {
          playerApp: {
            getAPI: () => ({
              videoPlayer: {
                getAllPlayerSessionIds: () => ['watch-1'],
                getVideoPlayerBySessionId: () => player,
              },
            }),
          },
        },
      },
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as any).netflix;
  });

  const renderPlayer = (options: { isAutoPause?: boolean; isPageEndPause?: boolean; itemsPerPage?: number } = {}) =>
    renderHook(() =>
      useNetflixPlayer({
        sentences,
        videoId: 1,
        currentTab: 0,
        setCurrentTab: () => {},
        itemsPerPage: options.itemsPerPage ?? 50,
        isAutoSkip: false,
        isAutoPause: options.isAutoPause ?? true,
        isPageEndPause: options.isPageEndPause ?? false,
        sentenceRefs: { current: [] },
      })
    );

  it('pauses before the next line starts, once per line', () => {
    renderPlayer();
    fake.time = 1000;
    fake.playing = true;
    playUntil(2100);
    expect(player.pause).toHaveBeenCalledTimes(1);
    // 다음 문장(2100ms) 시작 전에 멈췄다.
    expect(fake.time).toBeLessThan(2100);
    expect(fake.time).toBeGreaterThanOrEqual(2100 - AUTO_PAUSE_LEAD_MS);

    // 다시 재생하면 곧바로 또 멈추지 않고 다음 문장으로 넘어간다.
    fake.playing = true;
    playUntil(2500);
    expect(player.pause).toHaveBeenCalledTimes(1);

    // 다음 문장은 끝난 뒤 조금 기다렸다가 멈춘다(다음 문장이 멀다).
    playUntil(8000);
    expect(player.pause).toHaveBeenCalledTimes(2);
    expect(fake.time).toBeGreaterThanOrEqual(3000 + AUTO_PAUSE_TAIL_MS);
    expect(fake.time).toBeLessThan(3000 + AUTO_PAUSE_TAIL_MS + 40);
  });

  it('pauses again at the end when the same line is played again', () => {
    renderPlayer();
    fake.time = 1000;
    fake.playing = true;
    playUntil(2100);
    expect(player.pause).toHaveBeenCalledTimes(1);

    fake.time = 1000;
    fake.playing = true;
    playUntil(2100);
    expect(player.pause).toHaveBeenCalledTimes(2);
  });

  it('pauses before the first line of the next page when only page-end pause is on', () => {
    renderPlayer({ isAutoPause: false, isPageEndPause: true, itemsPerPage: 2 });
    fake.time = 1000;
    fake.playing = true;
    playUntil(8000);
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(fake.time).toBeLessThan(8000);
    expect(fake.time).toBeGreaterThanOrEqual(3000 + AUTO_PAUSE_TAIL_MS);
  });
});
