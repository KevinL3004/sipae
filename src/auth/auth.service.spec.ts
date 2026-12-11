import { describe, expect, it, vi } from 'vitest';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service.js';

const secreto = 'x'.repeat(40);
const usuario = { id: 'u1', username: 'tec', rol: 'tecnico_mineduc', passwordHash: '$2b$10$abc', activo: true, nombreCompleto: 'Técnico', correo: null };

function servicio(u: any = usuario) {
  const users = { findConSecretos: vi.fn(async () => u), actualizarUltimoAcceso: vi.fn() };
  const jwt = new JwtService({});
  const config = { get: (k: string) => (k === 'JWT_SECRET' ? secreto : undefined) };
  return { s: new AuthService(users as any, jwt, config as any, {} as any), jwt };
}

describe('sesión de 15 minutos', () => {
  it('el token dura 15 minutos y no hay refresh token', async () => {
    const { s, jwt } = servicio();
    const r: any = await s.renovar('u1', undefined).catch(() => null);
    expect(r).toBeNull();
    const huella = (s as any)._huella(usuario.passwordHash);
    const { data } = await s.renovar('u1', huella);
    expect(data).not.toHaveProperty('refresh_token');
    const p: any = jwt.decode(data.access_token);
    expect(p.exp - p.iat).toBe(15 * 60);
    expect(p.pv).toBe(huella);
  });

  it('no renueva si cambió la contraseña o si el usuario está inactivo', async () => {
    const { s } = servicio();
    const vieja = (s as any)._huella('$2b$10$otro');
    await expect(s.renovar('u1', vieja)).rejects.toBeInstanceOf(UnauthorizedException);
    const { s: s2 } = servicio({ ...usuario, activo: false });
    await expect(s2.renovar('u1', (s2 as any)._huella(usuario.passwordHash))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
