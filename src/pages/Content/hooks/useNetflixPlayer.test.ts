import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  AUTO_PAUSE_LEAD_MS,
  AUTO_PAUSE_TAIL_MS,
  MAX_EXTRAPOLATE_MS,
  createPlaybackClock,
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
  // ignorePauses: 무시할 pause() 호출 수. stopAfterFrames: pause()가 먹힌 뒤 실제로 멈추기까지의 프레임 수.
  // coarseMs: 넷플릭스처럼 알려 주는 재생 시간이 이 간격으로만 바뀐다(0이면 매번 정확). wall: 실제 시간.
  const fake = { time: 0, playing: false, ignorePauses: 0, stopAfterFrames: 0, stopping: -1, coarseMs: 0, coarseOffset: 0, wall: 0 };
  const player = {
    isPlaying: () => fake.playing,
    getCurrentTime: () =>
      fake.coarseMs
        ? Math.floor((fake.time - fake.coarseOffset) / fake.coarseMs) * fake.coarseMs + fake.coarseOffset
        : fake.time,
    seek: vi.fn((t: number) => {
      fake.time = t;
    }),
    pause: vi.fn(() => {
      if (fake.ignorePauses > 0) {
        fake.ignorePauses -= 1;
        return;
      }
      if (fake.stopAfterFrames === 0) fake.playing = false;
      else if (fake.stopping < 0) fake.stopping = fake.stopAfterFrames;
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
      fake.wall += step;
      if (fake.stopping > 0 && --fake.stopping === 0) {
        fake.playing = false;
        fake.stopping = -1;
      }
      frame();
    }
  };

  beforeEach(() => {
    frames = [];
    fake.time = 0;
    fake.playing = false;
    fake.ignorePauses = 0;
    fake.stopAfterFrames = 0;
    fake.stopping = -1;
    fake.coarseMs = 0;
    fake.coarseOffset = 0;
    fake.wall = 0;
    player.pause.mockClear();
    vi.spyOn(performance, 'now').mockImplementation(() => fake.wall);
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
    vi.restoreAllMocks();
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

  it('keeps pausing when the player ignores the first pause calls', () => {
    renderPlayer();
    fake.ignorePauses = 3;
    fake.time = 1000;
    fake.playing = true;
    playUntil(2100);
    expect(fake.playing).toBe(false);
    expect(player.pause).toHaveBeenCalledTimes(4);
    // 다시 걸어도 다음 문장 시작 전에는 멈췄다.
    expect(fake.time).toBeLessThan(2100);
  });

  it('keeps the line on screen while the player takes a while to stop', () => {
    const { result } = renderPlayer();
    // pause() 뒤 12프레임(240ms) 더 재생되어 다음 문장(2100ms)까지 넘어간다.
    fake.stopAfterFrames = 12;
    fake.time = 1000;
    fake.playing = true;
    playUntil(3000);
    expect(fake.playing).toBe(false);
    expect(fake.time).toBeGreaterThanOrEqual(2100);
    // 멈추는 사이 다음 문장으로 넘어가거나 자막이 사라지지 않는다.
    expect(result.current.activeIndex).toBe(0);
    expect(result.current.isSubtitleActive).toBe(true);

    // 다시 재생하면 다음 문장으로 넘어간다.
    fake.playing = true;
    playUntil(2500);
    expect(result.current.activeIndex).toBe(1);
  });

  it('gives up if the player never stops, instead of holding playback', () => {
    renderPlayer();
    fake.ignorePauses = Infinity;
    fake.time = 1000;
    fake.playing = true;
    // 문장마다 1.5초 동안 다시 멈추다가 포기하고, 재생은 계속된다.
    playUntil(7900);
    expect(fake.playing).toBe(true);
    const calls = player.pause.mock.calls.length;
    playUntil(7990);
    expect(player.pause.mock.calls.length).toBe(calls);
  });

  // 디버그 로그(2026-12-11)에서 본 경우: 넷플릭스 시간이 약 250ms마다만 바뀌어 200ms 멈춤 구간을 건너뛰었다.
  it('pauses inside the window even when the reported time only changes every 250 ms', () => {
    const { result } = renderPlayer();
    // 알려 주는 값이 …1630, 1880, 2130…: 멈춤 구간(1900~2100)에 걸리는 값이 하나도 없다.
    fake.coarseMs = 250;
    fake.coarseOffset = 130;
    fake.time = 1000;
    fake.playing = true;
    playUntil(3000, 16);
    expect(fake.playing).toBe(false);
    // 실제 재생 위치가 멈출 시점(1900) 근처, 다음 문장(2100) 전에 멈췄다(속도 추정 오차로 몇 ms 이를 수 있다).
    expect(fake.time).toBeGreaterThanOrEqual(1900 - 20);
    expect(fake.time).toBeLessThan(2100);
    expect(result.current.activeIndex).toBe(0);
    expect(result.current.isSubtitleActive).toBe(true);
  });

  it('still pauses right away if a slow frame carried playback into the next line', () => {
    renderPlayer();
    fake.time = 1000;
    fake.playing = true;
    playUntil(1850);
    // 멈출 시점(1900)을 건너뛰어 다음 문장(2100) 안으로 들어간 프레임
    fake.time = 2150;
    fake.wall += 300;
    frame();
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(fake.playing).toBe(false);
  });

  it('does not pause when the user jumps from the middle of a line to the next one', () => {
    const { result } = renderPlayer();
    fake.time = 1000;
    fake.playing = true;
    playUntil(1300);
    act(() => result.current.handlePlaySentence(2100));
    playUntil(2200);
    expect(player.pause).not.toHaveBeenCalled();
  });
});

describe('createPlaybackClock', () => {
  it('fills in between coarse updates at the measured rate, up to a limit', () => {
    let wall = 0;
    const clock = createPlaybackClock(() => wall);
    expect(clock.estimate(1000)).toBe(1000);
    wall = 100;
    expect(clock.estimate(1000)).toBe(1100);
    wall = 250;
    expect(clock.estimate(1250)).toBe(1250);
    wall = 2000;
    expect(clock.estimate(1250)).toBe(1250 + MAX_EXTRAPOLATE_MS);
  });

  it('measures a slower playback speed', () => {
    let wall = 0;
    const clock = createPlaybackClock(() => wall);
    clock.estimate(1000);
    wall = 250;
    clock.estimate(1125); // 0.5배속
    wall = 350;
    expect(clock.estimate(1125)).toBe(1175);
  });
});
