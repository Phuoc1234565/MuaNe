export type Api = ReturnType<typeof createApi>;

export function createApi(base: string) {
  let token = '';
  let renewing: Promise<void> | undefined;

  async function send(path: string, options: RequestInit, retry = true): Promise<Response> {
    const headers = new Headers(options.headers);
    if (token) headers.set('authorization', 'Bearer ' + token);
    if (typeof options.body === 'string') headers.set('content-type', 'application/json');
    const res = await fetch(base + path, { ...options, credentials: 'include', headers, cache: 'no-store' })
      .catch(() => { throw new Error('Không kết nối được với máy chủ. Hãy thử lại.'); });
    if (res.status === 401 && retry && !path.startsWith('/auth/')) {
      await refresh();
      return send(path, options, false);
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const fallback: Record<number, string> = {
        400: 'Vui lòng kiểm tra lại thông tin đã nhập.', 401: 'Email hoặc mật khẩu chưa đúng.',
        403: 'Bạn chưa có quyền thực hiện thao tác này.', 409: 'Thông tin đã được sử dụng.',
        413: 'Ảnh vượt quá giới hạn 5 MB.', 429: 'Hãy đợi một phút trước khi đăng nhập lại.',
        503: 'Dịch vụ tạm thời gián đoạn. Hãy thử lại.'
      };
      throw new Error(typeof data.message === 'string' && /[^\p{ASCII}]/u.test(data.message) ?
        data.message : fallback[res.status] ?? 'Không thể hoàn tất thao tác.');
    }
    return res;
  }

  async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    return (await send(path, options)).json().catch(() => ({}));
  }

  async function session(path: string, body: object) {
    const result = await request<{ accessToken: string }>(path, { method: 'POST', body: JSON.stringify(body) });
    token = result.accessToken;
  }

  function refresh() {
    renewing ??= session('/auth/refresh', {}).finally(() => { renewing = undefined; });
    return renewing;
  }
  return {
    base, request, refresh, login: (body: object) => session('/auth/login', body),
    async media(path: string, signal: AbortSignal) {
      return (await send(path, { signal })).blob();
    },
    async logout() {
      await request('/auth/refresh/logout', { method: 'POST' });
      token = '';
    }
  };
}
