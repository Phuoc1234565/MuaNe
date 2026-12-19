import { useEffect, useState } from 'react';
import type { Api } from '@/lib/api';

// Draft and hidden media require the seller session. Never put a token in an image URL.
export function SellerImage({ api, path, alt, className }: {
  api: Api; path: string; alt: string; className?: string;
}) {
  const [photo, setPhoto] = useState<{ path: string; src?: string }>();
  const local = path.startsWith('blob:');
  useEffect(() => {
    if (local) return;
    const controller = new AbortController();
    let src: string | undefined;
    api.media(path, controller.signal).then(bytes => {
      if (controller.signal.aborted) return;
      src = URL.createObjectURL(bytes);
      setPhoto({ path, src });
    }).catch(() => { if (!controller.signal.aborted) setPhoto({ path }); });
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [api, path, local]);
  if (!local && photo?.path === path && !photo.src) {
    return <span role="img" aria-label="Không tải được ảnh" className={className}>Ảnh lỗi</span>;
  }
  return <img className={className} alt={alt} src={local ? path : photo?.path === path ? photo.src : undefined} />;
}
