'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { RotateCw, Search, X } from 'lucide-react';
import type { ProductCard } from '@muane/contracts';
import { detailUrl, vnd } from '@/lib/format';

export function SearchBox({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ProductCard[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [active, setActive] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = text.trim();
  const visible = open && q.length > 0;

  function reset() {
    setItems([]);
    setActive(-1);
    setStatus('loading');
  }

  function close() {
    reset();
    setOpen(false);
  }

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/goi-y?' + new URLSearchParams({ q }),
          { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const data: { items: ProductCard[] } = await response.json();
        if (controller.signal.aborted) return;
        setItems(data.items);
        setStatus('ready');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q, visible, attempt]);

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!items.length) return;
      const next = event.key === 'ArrowDown' ? (active + 1) % items.length :
        (active <= 0 ? items.length - 1 : active - 1);
      setActive(next);
      document.getElementById('suggestion-' + next)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && visible && items[active]) {
      event.preventDefault();
      location.assign(detailUrl(items[active].id));
    }
  }

  return <form role="search" className="search" action="/tim-kiem" method="get"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <input ref={input} role="combobox" name="q" value={text} maxLength={150} autoComplete="off"
      aria-label="Tìm sản phẩm" placeholder="Bạn muốn tìm gì hôm nay?" enterKeyHint="search"
      aria-expanded={visible} aria-controls={visible ? 'suggestions' : undefined} aria-autocomplete="list"
      aria-activedescendant={visible && active >= 0 ? 'suggestion-' + active : undefined}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={keyboard}
      onChange={event => {
        if (event.target.value.trim() !== q) reset();
        setText(event.target.value);
        setOpen(true);
      }}/>
    {text && <button type="button" className="clear" aria-label="Xóa từ khóa"
      onClick={() => { setText(''); close(); input.current?.focus(); }}><X size={19}/></button>}
    <button className="search-submit" aria-label="Tìm kiếm"><Search size={22}/></button>
    {visible && <div className="suggestions" onMouseDown={e => e.preventDefault()}>
      <div id="suggestions" role="listbox" aria-label="Sản phẩm gợi ý">
        {items.map((item, index) => <a key={item.id} href={detailUrl(item.id)} role="option"
          id={'suggestion-' + index} aria-selected={index === active} tabIndex={-1}>
          {item.image && <img alt="" src={item.image} width={44} height={44}/>}
          <span>{item.name}</span><strong>{vnd(item.price)}</strong>
        </a>)}
      </div>
      <div role="status">
        {status === 'loading' && 'Đang tìm gợi ý…'}
        {status === 'ready' && !items.length && 'Chưa có gợi ý phù hợp.'}
        {status === 'error' && <>Không tải được gợi ý.
          <button type="button" onClick={() => {
            input.current?.focus();
            reset();
            setAttempt(value => value + 1);
          }}><RotateCw size={15}/>Thử lại</button>
        </>}
      </div>
    </div>}
  </form>;
}
