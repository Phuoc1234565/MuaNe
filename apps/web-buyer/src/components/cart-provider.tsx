'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Package, ShoppingCart, UserRound, X } from 'lucide-react';
import { maxLines, maxQuantity, merge, type CartLine, type CartView } from '@muane/contracts';

class CartConflict extends Error {}

const guestKey = 'muane:guest';
const sessionKey = 'muane:buyer';
const changedKey = 'muane:cart-change';
const empty: CartView = { items: [], subtotal: '0', limited: [], replayed: false };
type Action = 'read' | 'add' | 'set' | 'remove' | 'login' | 'logout';
type Context = {
  base: string; view: CartView; busy: boolean; ready: boolean; account: boolean; error: string; notice: string;
  run: (action: Action, line?: CartLine, credentials?: FormData) => Promise<boolean>;
  signIn: () => void;
  sessionId: string;
  request: <T>(path:string, data?:object, key?:string) => Promise<T>;
};
const CartContext = createContext<Context | null>(null);
export const useCart = () => useContext(CartContext)!;

export async function quote(base: string, items: CartLine[]): Promise<CartView> {
  if (!items.length) return empty;
  const res = await fetch(base + '/cart/quote', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items }), signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('Chưa tải được giá và tồn kho. Hãy thử lại.');
  return res.json();
}

function guest() {
  const raw = localStorage.getItem(guestKey);
  if (!raw) return { mergeId: crypto.randomUUID(), items: [] };
  return merge.parse(JSON.parse(raw));
}

function updateGuest(action: Action, line: CartLine) {
  const { items } = guest();
  const old = items.find(i => i.variantId === line.variantId);
  const qty = line.qty + (action === 'add' ? old?.qty ?? 0 : 0);
  if (action === 'remove') {
    if (old) items.splice(items.indexOf(old), 1);
  } else if (old) old.qty = Math.min(qty, maxQuantity);
  else if (action === 'add') {
    if (items.length >= maxLines) throw new Error('Giỏ đã đủ ' + maxLines + ' phân loại.');
    items.push(line);
  }
  localStorage.setItem(guestKey, JSON.stringify({ items, mergeId: crypto.randomUUID() }));
  return qty > maxQuantity ? [line.variantId] : [];
}

export function CartProvider({ children, base }: { children: ReactNode; base: string }) {
  const [view, setView] = useState<CartView>(empty);
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const account = Boolean(sessionId);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const session = useRef({ token: '', id: '' });

  async function api<T=CartView>(path: string, method = 'GET', data?: object, retry = true, key?:string): Promise<T> {
    const auth = path.startsWith('/auth/');
    const res = await fetch(base + path, {
      method, credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', ...(key && {'Idempotency-Key':key}), ...(!auth && { authorization: 'Bearer ' + session.current.token }) },
      body: JSON.stringify(data)
    });
    if (res.status === 401 && !auth && retry) {
      await api('/auth/refresh', 'POST');
      return api<T>(path, method, data, false,key);
    }
    const body = await res.json().catch(() => null);
    if (res.status === 401 && path === '/auth/refresh') {
      localStorage.removeItem(sessionKey);
      session.current = { token: '', id: '' };
      setSessionId('');
      setView(empty);
      throw new Error('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    if (res.status === 401) throw new Error('Email hoặc mật khẩu chưa đúng.');
    if (res.status === 429) throw new Error('Đăng nhập quá nhiều lần. Hãy thử lại sau một phút.');
    if (res.status === 409) throw new CartConflict(body?.message ?? 'Giỏ hàng đã thay đổi. Hãy tải lại.');
    if (!res.ok && !auth && !path.startsWith('/cart')) throw new Error(res.status===400 ?
      'Vui lòng kiểm tra thông tin đã nhập.' : 'Chưa tải được đơn hàng. Vui lòng thử lại.');
    if (!res.ok || !body) throw new Error('Chưa kết nối được với giỏ hàng. Hãy thử lại.');
    if (auth) session.current.token = body.accessToken ?? '';
    return body;
  }

  async function sync(action: Action, line?: CartLine, credentials?: FormData) {
    if (action === 'login' && credentials) {
      await api('/auth/login', 'POST', Object.fromEntries(credentials));
      session.current.id = crypto.randomUUID();
      localStorage.setItem(sessionKey, session.current.id);
      dialog.current?.querySelector('form')?.reset();
      dialog.current?.close();
    }
    if (action === 'logout') {
      await api('/auth/refresh/logout', 'POST');
      localStorage.removeItem(sessionKey);
      session.current = { token: '', id: '' };
    }
    const id = localStorage.getItem(sessionKey);
    setSessionId(id ?? '');
    let result: CartView;
    let message = '';
    if (id) {
      if (!session.current.token || session.current.id !== id) {
        await api('/auth/refresh', 'POST');
        session.current.id = id;
      }
      const snapshot = guest();
      if (snapshot.items.length && action !== 'remove') {
        try {
          result = await api('/cart/merge', 'POST', snapshot);
        } catch (error) {
          // A full account cart must remain editable while the guest snapshot is pending.
          if (error instanceof CartConflict) {
            setView(await api('/cart'));
            setReady(true);
            throw new Error(error.message + ' Giỏ khách vẫn còn trên thiết bị. Hãy xoá bớt dòng rồi tải lại.');
          }
          throw error;
        }
        // A different revision belongs to a later guest action. Never clear it here.
        if (guest().mergeId === snapshot.mergeId) localStorage.removeItem(guestKey);
        message = result.replayed ? 'Giỏ đã đồng bộ trước đó. Số lượng được giữ nguyên.'
          : 'Đã gộp ' + snapshot.items.length + ' phân loại vào giỏ tài khoản.';
      } else result = line ? empty : await api('/cart');
      if (line) result = action === 'remove' ? await api('/cart/items/' + line.variantId, 'DELETE')
        : await api('/cart/items', action === 'add' ? 'POST' : 'PUT', line);
    } else {
      const limited = line ? updateGuest(action, line) : [];
      const { items } = guest();
      result = { ...await quote(base, items).catch(() => ({
        ...empty, items: items.map(i => ({ ...i, product: null, available: null, status: 'unavailable' as const }))
      })), limited };
    }
    if (action === 'add') message = 'Đã thêm vào giỏ.';
    if (result.limited.length) message += ' Giới hạn ' + maxQuantity + ' sản phẩm mỗi phân loại.';
    if (result.items.some(item => item.status === 'hidden')) message += ' Có sản phẩm không còn bán.';
    setView(result);
    setNotice(message);
    setReady(true);
    if (action !== 'read') localStorage.setItem(changedKey, crypto.randomUUID());
  }

  async function run(action: Action, line?: CartLine, credentials?: FormData) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Serialize guest revisions, refresh-token rotation and acknowledgement across tabs.
      await navigator.locks.request('muane-cart', () => sync(action, line, credentials));
      return true;
    } catch (e) {
      setError(e instanceof Error && /[À-ỹ]/.test(e.message) ? e.message : 'Không thể đồng bộ giỏ hàng. Hãy tải lại.');
      return false;
    } finally { setBusy(false); }
  }

  useEffect(() => {
    void run('read');
    function changed(e: StorageEvent) {
      if (e.key === changedKey || e.key === sessionKey) void run('read');
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  return <CartContext.Provider value={{ base, view, busy, ready, account, sessionId, error, notice, run,
    request: async <T,>(path:string,data?:object,key?:string):Promise<T> => await navigator.locks.request('muane-cart',
      () => {
        if (!sessionId || sessionId !== localStorage.getItem(sessionKey) || sessionId !== session.current.id) {
          throw new Error('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
        }
        return api<T>(path,data?'POST':'GET',data,true,key);
      }),
    signIn: () => { setError(''); dialog.current?.showModal(); } }}>
    {children}
    <dialog className="buyer-login" ref={dialog} aria-labelledby="login-title">
      <form onSubmit={e => { e.preventDefault(); void run('login', undefined, new FormData(e.currentTarget)); }}>
        <button type="button" className="close" aria-label="Đóng" onClick={() => dialog.current?.close()}><X/></button>
        <h2 id="login-title">Đăng nhập</h2>
        <p>Giỏ trên thiết bị này sẽ được gộp vào tài khoản của bạn.</p>
        <label>Email<input name="email" type="email" required autoComplete="email"/></label>
        <label>Mật khẩu<input name="password" type="password" minLength={8} required autoComplete="current-password"/></label>
        {error && <p className="cart-error" role="alert">{error}</p>}
        <button className="button" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </dialog>
  </CartContext.Provider>;
}

export function CartNav() {
  const { account, view, busy, signIn, run } = useCart();
  const count = view.items.reduce((sum, item) => sum + item.qty, 0);
  return <div className="cart-nav">
    {account && <a className="my-orders" href="/don-mua" aria-label="Đơn của tôi"><Package size={24}/><span>Đơn mua</span></a>}
    <a href="/gio-hang" aria-label={'Giỏ hàng, ' + count + ' sản phẩm'}><ShoppingCart size={30}/><b>{count}</b></a>
    <button disabled={busy} onClick={account ? () => void run('logout') : signIn}>
      <UserRound size={21}/>{account ? 'Đăng xuất' : 'Đăng nhập'}
    </button>
  </div>;
}
