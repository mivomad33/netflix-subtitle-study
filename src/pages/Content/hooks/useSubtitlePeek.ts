import { useEffect, useState } from 'react';
import { isEditableTarget } from './useStudyHotkeys';

export const PEEK_KEY_CODE = 'KeyV';

// V를 누르고 있는 동안 true. 가린 자막을 잠깐 보는 데 쓴다.
// 입력칸에서 누르거나 Ctrl·Alt·Meta와 함께 누르면 반응하지 않고,
// 키를 떼거나 창이 포커스를 잃으면 false로 돌아간다(keyup을 놓쳐도 계속 보이지 않게).
export function useSubtitlePeek(): boolean {
  const [isPeeking, setIsPeeking] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== PEEK_KEY_CODE) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (isEditableTarget(event.target)) return;
      setIsPeeking(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === PEEK_KEY_CODE) setIsPeeking(false);
    };
    const stop = () => setIsPeeking(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return isPeeking;
}
