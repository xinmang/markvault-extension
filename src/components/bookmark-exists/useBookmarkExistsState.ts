/**
 * BookmarkExistsDialog 状态管理 Hook
 */

import { useState, useEffect } from 'react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { useScrollLock } from '@/lib/hooks/useScrollLock';
import type { ExistingBookmarkData } from '@/lib/services/bookmark-api';

export type BookmarkExistsAction = 'snapshot' | 'screenshot' | 'update-tags' | 'update-description';

export function useBookmarkExistsState(bookmark: ExistingBookmarkData) {
  const [selectedAction, setSelectedAction] = useState<BookmarkExistsAction | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState('');
  const [descriptionInput, setDescriptionInput] = useState(bookmark.description || '');
  const [isVisible, setIsVisible] = useState(false);

  // 焦点陷阱和滚动锁定
  const dialogRef = useFocusTrap(true);
  useScrollLock(true);

  useEffect(() => {
    // 淡入动画
    requestAnimationFrame(() => setIsVisible(true));
  }, []);

  return {
    selectedAction,
    setSelectedAction,
    isProcessing,
    setIsProcessing,
    processingMessage,
    setProcessingMessage,
    descriptionInput,
    setDescriptionInput,
    isVisible,
    setIsVisible,
    dialogRef,
  };
}
