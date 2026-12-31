import { useState } from 'react';
import { useAutoTranslate } from '../utils/autoTranslate';
import type { LangCode } from '../types/condo';

interface TranslatedTextProps {
  text: string;
  lang: LangCode;
  enabled?: boolean;
  className?: string;
  showOriginalToggle?: boolean;
  renderContent?: (value: string) => React.ReactNode;
}

export function TranslatedText({
  text,
  lang,
  enabled = true,
  className,
  showOriginalToggle = false,
  renderContent,
}: TranslatedTextProps) {
  const [showOriginal, setShowOriginal] = useState(false);
  const { value, isTranslated } = useAutoTranslate(text, lang, enabled && !showOriginal);

  const displayValue = showOriginal ? text : value;
  const rendered = renderContent ? renderContent(displayValue) : displayValue;

  if (!showOriginalToggle || lang !== 'ar' || (!isTranslated && !showOriginal)) {
    return className ? <span className={className}>{rendered}</span> : <>{rendered}</>;
  }

  return (
    <span className={className}>
      {rendered}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShowOriginal((v) => !v);
        }}
        className="block mt-1 text-[10px] font-medium opacity-75 hover:opacity-100 underline cursor-pointer"
      >
        {showOriginal ? 'عرض الترجمة العربية' : 'عرض النص الأصلي'}
      </button>
    </span>
  );
}
