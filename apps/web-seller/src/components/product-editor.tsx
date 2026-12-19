import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Camera, Plus, Star, Trash2 } from 'lucide-react';
import type { Category, Product, ProductInput } from '@muane/contracts';
import type { Api } from '@/lib/api';
import { slugify, statuses } from '@/lib/utils';
import { Button } from './ui/button';
import { SellerImage } from './seller-image';

type Photo = { url: string; file?: File; id?: string };
type Variant = ProductInput['variants'][number];
const blank = (): Variant => ({ name: '', sku: '', price: '', salePrice: null, attributes: {} });

function Photos({ api, photos, change }: { api: Api; photos: Photo[]; change: (photos: Photo[]) => void }) {
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const urls = useRef<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { urls.current.forEach(url => URL.revokeObjectURL(url)); }, []);

  function add(files: File[]) {
    setError('');
    if (photos.length + files.length > 8) return setError('Chọn tối đa 8 ảnh.');
    if (files.some(f => f.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))) {
      return setError('Chọn ảnh JPEG, PNG hoặc WebP tối đa 5 MB.');
    }
    const added = files.map(file => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { file, url };
    });
    change([...photos, ...added]);
  }

  function move(to: number) {
    const copy = [...photos];
    const [photo] = copy.splice(selected, 1);
    copy.splice(to, 0, photo);
    setSelected(to);
    change(copy);
  }

  return <section className="panel photos">
    <h2>Ảnh sản phẩm</h2>
    <input className="hidden" type="file" multiple accept="image/jpeg,image/png,image/webp" ref={file}
      onChange={e => { add(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    {photos.length ? <SellerImage api={api} className="preview" alt={'Xem trước ảnh ' + (selected + 1)}
      path={photos[selected].url} /> :
      <button type="button" className="preview picker" onClick={() => file.current?.click()}>
        <Camera size={44} />Chọn ảnh sản phẩm<span>JPEG, PNG, WebP · Tối đa 5 MB mỗi ảnh</span>
      </button>}
    <div className="thumbs">
      {photos.map((photo, index) => <button type="button" key={photo.url} onClick={() => setSelected(index)}
        aria-pressed={index === selected} aria-label={'Xem ảnh ' + (index + 1)}>
        <SellerImage api={api} path={photo.url} alt="" />
        {index === 0 && <Star fill="currentColor" size={20} />}
      </button>)}
      {photos.length > 0 && photos.length < 8 && <button className="picker" type="button"
        aria-label="Thêm ảnh" onClick={() => file.current?.click()}><Camera size={33} /></button>}
    </div>
    {photos.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" disabled={!selected} onClick={() => move(0)}>
        {selected === 0 ? 'Ảnh đại diện' : 'Đặt làm đại diện'}</Button>
      <Button size="icon" variant="ghost" aria-label="Dời sang trái" disabled={selected === 0}
        onClick={() => move(selected - 1)}><ArrowLeft /></Button>
      <Button size="icon" variant="ghost" aria-label="Dời sang phải" disabled={selected === photos.length - 1}
        onClick={() => move(selected + 1)}><ArrowRight /></Button>
      <Button size="icon" variant="ghost" className="ml-auto text-red-700" aria-label="Xóa ảnh"
        onClick={() => { change(photos.filter((_, i) => i !== selected)); setSelected(0); }}><Trash2 /></Button>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

export function ProductEditor({ api, product, back, saved }: {
  api: Api; product?: Product; back: () => void; saved: () => void;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [photos, setPhotos] = useState<Photo[]>(() =>
    product?.images.map(i => ({ id: i.id, url: i.url })) ?? []);
  const [variants, setVariants] = useState<Variant[]>(product?.variants ?? [blank()]);
  const [slug, setSlug] = useState(product?.slug ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.request<Category[]>('/categories').then(setCategories).catch(e => setError(e.message));
  }, [api]);

  function update(index: number, field: keyof Variant, value: string) {
    setVariants(variants.map((v, i) => i === index ? { ...v, [field]: value || (field === 'salePrice' ? null : '') } : v));
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setError('');
    if (variants.some(v => v.salePrice && BigInt(v.salePrice) > BigInt(v.price))) {
      setError('Giá ưu đãi không được cao hơn giá bán.');
      return;
    }
    const body = new FormData();
    let fileIndex = 0;
    const images = photos.map(photo => {
      if (!photo.file) return { id: photo.id };
      body.append('files', photo.file);
      return { fileIndex: fileIndex++ };
    });
    body.set('data', JSON.stringify({ ...fields, variants, images, brand: product?.brand ?? null }));
    setBusy(true);
    try {
      await api.request(product ? '/products/' + product.id : '/products',
        { method: product ? 'PUT' : 'POST', body });
      saved();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save}>
    <fieldset className="editor" disabled={busy}>
      <section className="panel details">
        <h2>Thông tin cơ bản</h2>
        <label>Tên sản phẩm<input required name="name" maxLength={150} defaultValue={product?.name}
          onChange={e => { if (!product) setSlug(slugify(e.target.value)); }} /></label>
        <label>Danh mục<select key={categories.length} name="categoryId" required defaultValue={product?.categoryId ?? ''}>
          <option value="" disabled>{categories.length ? 'Chọn danh mục' : 'Đang tải danh mục…'}</option>
          {categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
        </select></label>
        <label>Mô tả<textarea rows={3} name="description" maxLength={5000} defaultValue={product?.description} /></label>
        <div className="pair">
          <label>Đường dẫn<input required name="slug" value={slug} maxLength={160} onChange={e => setSlug(e.target.value)}
            pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
          <label>Trạng thái<select name="status" defaultValue={product?.status ?? 'active'}>
            {(['active', 'draft', 'hidden'] as const).map(key =>
              <option value={key} key={key}>{statuses[key]}</option>)}
          </select></label>
        </div>
        {variants.map((v, index) => <div key={index} className="variant">
          <div className="flex items-center justify-between">
            <h3>Phân loại {index + 1}</h3>
            {variants.length > 1 && <Button variant="ghost" size="icon" aria-label={'Xóa phân loại ' + (index + 1)}
              onClick={() => setVariants(variants.filter((_, i) => i !== index))}><Trash2 size={20} /></Button>}
          </div>
          <div className="pair">
            <label>Tên phân loại<input required maxLength={150} placeholder="Ví dụ: Đen / M" value={v.name}
              onChange={e => update(index, 'name', e.target.value)} /></label>
            <label>Mã SKU<input required value={v.sku} maxLength={64} onChange={e => update(index, 'sku', e.target.value)} /></label>
            <label>Giá bán (đ)<input required inputMode="numeric" pattern="[1-9][0-9]{0,18}" value={v.price}
              onChange={e => update(index, 'price', e.target.value)} /></label>
            <label>Giá ưu đãi (đ)<input inputMode="numeric" pattern="[1-9][0-9]{0,18}" value={v.salePrice ?? ''}
              onChange={e => update(index, 'salePrice', e.target.value)} /></label>
          </div>
        </div>)}
        <Button variant="outline" size="sm" disabled={variants.length === 50}
          onClick={() => setVariants([...variants, blank()])}><Plus size={19} />Thêm phân loại</Button>
      </section>
      <Photos api={api} photos={photos} change={setPhotos} />
    </fieldset>
    <div className="actions">
      {error && <p className="error" role="alert">{error}</p>}
      <Button variant="outline" disabled={busy} onClick={back}>Hủy</Button>
      <Button type="submit" disabled={busy || !categories.length}>{busy ? 'Đang lưu…' : 'Lưu sản phẩm'}</Button>
    </div>
  </form>;
}
