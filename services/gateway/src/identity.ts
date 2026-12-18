import {
  BadRequestException, ConflictException, Injectable, ServiceUnavailableException, UnauthorizedException
} from '@nestjs/common';
import { account, tokens, type Login, type Register } from '@muane/contracts';
import { required } from '@muane/nest-common';

@Injectable()
export class IdentityClient {
  private readonly url = 'http://127.0.0.1:' + Number(required('IDENTITY_PORT'));
  private readonly key = required('INTERNAL_KEY');

  async probe() {
    const res = await fetch(this.url + '/ready', { signal: AbortSignal.timeout(3500) });
    if (!res.ok || (await res.json()).status !== 'ready') throw new ServiceUnavailableException();
  }

  register(body: Register, id: string) {
    return this.post('register', body, id).then(data => account.parse(data));
  }

  login(body: Login, id: string) {
    return this.post('login', body, id).then(data => tokens.parse(data));
  }

  rotate(refreshToken: string, id: string) {
    return this.post('refresh', { refreshToken }, id).then(data => tokens.parse(data));
  }

  logout(refreshToken: string, id: string) {
    return this.post('logout', { refreshToken }, id);
  }

  private async post(action: string, input: unknown, id: string): Promise<unknown> {
    const res = await fetch(this.url + '/auth/' + action, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', 'x-internal-key': this.key, 'x-request-id': id },
      body: JSON.stringify(input)
    }).catch(() => { throw new ServiceUnavailableException(); });
    if (res.ok) return res.json();
    await res.body?.cancel();
    switch (res.status) {
      case 400: throw new BadRequestException();
      case 401: throw new UnauthorizedException();
      case 409: throw new ConflictException();
      default: throw new ServiceUnavailableException();
    }
  }
}
