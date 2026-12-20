import { z } from 'zod';
export * from './commerce';
export * from './search';
export * from './cart';
export * from './inventory';
export * from './orders';

export const role = z.enum(['buyer', 'seller', 'admin']);
export type Role = z.infer<typeof role>;
export const login = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72)
});
export const register = login.extend({ fullName: z.string().trim().min(1).max(150) });
export type Login = z.infer<typeof login>;
export type Register = z.infer<typeof register>;

export const principal = z.object({ sub: z.uuid(), role });
export type Principal = z.infer<typeof principal>;
export const accessClaims = principal.extend({ exp: z.number().int().positive() });
export const refresh = z.strictObject({ refreshToken: z.string().regex(/^[\w-]{43}$/) });
export const tokens = refresh.extend({ accessToken: z.string().min(1) });
export const account = z.object({ id: z.uuid(), role, email: z.email(), fullName: z.string() });
export const issuer = 'muane-identity';
export const audience = 'muane-gateway';
export const refreshLifetimeSeconds = 7 * 24 * 3600;
