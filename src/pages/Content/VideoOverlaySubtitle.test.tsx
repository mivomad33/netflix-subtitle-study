import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { VideoOverlaySubtitle } from './VideoOverlaySubtitle';
import { SubtitleMode } from '../../shared/bridge/netflixRecords';

describe('VideoOverlaySubtitle', () => {
  const mockSentences = [
    {
      startTime_ms: 1000,
      endTime_ms: 2000,
      text: 'Hello World',
      hTranslation: '안녕 세상',
    },
  ];

  const renderOverlay = (englishMode: SubtitleMode, koreanMode: SubtitleMode, isPeeking = false) =>
    render(
      <VideoOverlaySubtitle
        sentences={mockSentences}
        activeIndex={0}
        englishMode={englishMode}
        koreanMode={koreanMode}
        isPeeking={isPeeking}
      />
    );

  it('renders both lines uncovered when both are on', () => {
    renderOverlay('on', 'on');
    expect(screen.getByText('Hello World')).not.toHaveClass('nf-study-overlay-covered');
    expect(screen.getByText('안녕 세상')).not.toHaveClass('nf-study-overlay-covered');
  });

  it('renders a covered line as a bar that alone takes the mouse', () => {
    renderOverlay('cover', 'on');
    const english = screen.getByText('Hello World');
    expect(english).toHaveClass('nf-study-overlay-covered');
    expect(english).toHaveAttribute('data-covered', 'true');
    expect(screen.getByText('안녕 세상')).not.toHaveClass('nf-study-overlay-covered');
  });

  it('uncovers covered lines while peeking', () => {
    renderOverlay('cover', 'cover', true);
    expect(screen.getByText('Hello World')).not.toHaveClass('nf-study-overlay-covered');
    expect(screen.getByText('안녕 세상')).not.toHaveClass('nf-study-overlay-covered');
  });

  it('does not render a turned-off line, even while peeking', () => {
    renderOverlay('off', 'cover', true);
    expect(screen.queryByText('Hello World')).toBeNull();
    expect(screen.getByText('안녕 세상')).toBeInTheDocument();
  });

  it('renders nothing when both are off', () => {
    const { container } = renderOverlay('off', 'off');
    expect(container.firstChild).toBeNull();
  });
});
