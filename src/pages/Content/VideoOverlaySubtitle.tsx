import React from 'react';
import { SubtitleMode } from '../../shared/bridge/netflixRecords';

interface Sentence {
  startTime_ms: number;
  endTime_ms: number;
  text: string;
  hTranslation: string;
}

interface VideoOverlaySubtitleProps {
  sentences: Sentence[];
  activeIndex: number | null;
  englishMode: SubtitleMode;
  koreanMode: SubtitleMode;
  // V를 누르고 있는 동안 true. 가린 줄을 모두 보여 준다(끈 줄은 그대로 없다).
  isPeeking?: boolean;
}

// 가린 줄은 글자 길이만큼의 막대로 보이고, 마우스를 올리면 보인다(CSS).
const Line: React.FC<{ className: string; mode: SubtitleMode; isPeeking: boolean; text: string }> = ({
  className,
  mode,
  isPeeking,
  text,
}) => {
  const covered = mode === 'cover' && !isPeeking;
  return (
    <div
      className={`${className}${covered ? ' nf-study-overlay-covered' : ''}`}
      data-covered={covered ? 'true' : undefined}
      title={covered ? '마우스를 올리거나 V를 누르고 있으면 보입니다' : undefined}
    >
      {text}
    </div>
  );
};

export const VideoOverlaySubtitle: React.FC<VideoOverlaySubtitleProps> = ({
  sentences,
  activeIndex,
  englishMode,
  koreanMode,
  isPeeking = false,
}) => {
  if (activeIndex === null || activeIndex === -1 || !sentences[activeIndex]) {
    return null;
  }

  const currentSentence = sentences[activeIndex];
  const hasEnglish = englishMode !== 'off' && !!currentSentence.text;
  const hasKorean = koreanMode !== 'off' && !!currentSentence.hTranslation;

  // 둘 다 끄기(또는 글이 없음)이면 아무것도 그리지 않는다.
  if (!hasEnglish && !hasKorean) {
    return null;
  }

  return (
    <div className="nf-study-overlay-subtitle-container">
      <div className="nf-study-overlay-subtitle-wrapper">
        {hasEnglish && (
          <Line
            className="nf-study-overlay-sub-en"
            mode={englishMode}
            isPeeking={isPeeking}
            text={currentSentence.text}
          />
        )}
        {hasKorean && (
          <Line
            className="nf-study-overlay-sub-ko"
            mode={koreanMode}
            isPeeking={isPeeking}
            text={currentSentence.hTranslation}
          />
        )}
      </div>
    </div>
  );
};
