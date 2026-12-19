'use client';

import { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Expand, Store, X } from 'lucide-react';
import type { PublicProduct } from '@muane/contracts';
import { searchUrl, vnd } from '@/lib/format';
import { AddToCart } from './basket';
import { Photo } from './photo';

function Gallery({ images, name }: Pick<PublicProduct, 'images' | 'name'>) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const change = (by: number) => setIndex(i => (i + images.length + by) % images.length);
  const image = images[index];
  if (!image) return <div className="stage"><Photo src={null} alt={name}/></div>;
  return <div className="gallery">
    <button className="stage" aria-label="Phóng to ảnh" onClick={() => dialog.current?.showModal()}>
      <Photo src={image.url} alt={name + ' – ảnh ' + (index + 1)} eager/>
      <span className="expand"><Expand size={21}/></span>
    </button>
    {images.length > 1 && <div className="thumbs" role="group" aria-label="Ảnh sản phẩm">
      {images.map((image, pos) => <button key={image.id} aria-label={'Xem ảnh ' + (pos + 1)}
        aria-pressed={pos === index} onClick={() => setIndex(pos)}>
        <Photo src={image.url} alt="" eager/>
      </button>)}
    </div>}
    <dialog ref={dialog} aria-label="Ảnh phóng to" onKeyDown={event => {
      if (event.key === 'ArrowLeft') change(-1);
      if (event.key === 'ArrowRight') change(1);
    }}>
      <Photo src={image.url} alt={name}/>
      <button className="close" aria-label="Đóng" onClick={() => dialog.current?.close()}><X/></button>
      {images.length > 1 && <div className="photo-controls">
        <button aria-label="Ảnh trước" onClick={() => change(-1)}><ChevronLeft/></button>
        <span aria-live="polite">{index + 1} / {images.length}</span>
        <button aria-label="Ảnh sau" onClick={() => change(1)}><ChevronRight/></button>
      </div>}
    </dialog>
  </div>;
}

export function Detail({ item }: { item: PublicProduct }) {
  // Open on the same effective price used by the results, even for a discount.
  const [selected, select] = useState(() =>
    item.variants.find(variant => (variant.salePrice ?? variant.price) === item.price) ?? item.variants[0]);
  return <article className="detail">
    <Gallery name={item.name} images={item.images}/>
    <section className="info">
      <div className="shop"><span><Store size={21}/></span>{item.shop.name}</div>
      <h1>{item.name}</h1>
      <div className="meta">
        <a href={searchUrl({ categoryId: item.category.id })}>{item.category.name}</a>
        {item.brand && <span>{item.brand}</span>}
      </div>
      <div className="sale" aria-live="polite" aria-atomic="true">
        <strong className="price">{vnd(selected.salePrice ?? selected.price)}</strong>
        {selected.salePrice && selected.salePrice !== selected.price && <del>{vnd(selected.price)}</del>}
      </div>
      <h2>Phân loại</h2>
      <div className="variants" role="group" aria-label="Phân loại">
        {item.variants.map(variant => <button key={variant.id} aria-pressed={variant.id === selected.id}
          onClick={() => select(variant)}>
          {variant.name}{variant.id === selected.id && <Check size={17}/>}
        </button>)}
      </div>
      {Object.keys(selected.attributes).length > 0 && <dl>
        {Object.entries(selected.attributes).map(([field, value]) =>
          <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}
      </dl>}
      <AddToCart key={selected.id} variantId={selected.id}/>
      <div className="description">
        <h2>Mô tả sản phẩm</h2>
        <p>{item.description || 'Cửa hàng chưa bổ sung mô tả.'}</p>
      </div>
    </section>
  </article>;
}
