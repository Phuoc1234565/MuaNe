'use client';

import { ImageOff } from 'lucide-react';
import { useState } from 'react';

export function Photo({ src, alt, eager }: { src: string | null; alt: string; eager?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <span className="no-photo" role="img"
    aria-label={src ? 'Không tải được ảnh' : 'Chưa có ảnh'}><ImageOff size={24}/></span>;
  return <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} onError={() => setFailed(src)}/>;
}
