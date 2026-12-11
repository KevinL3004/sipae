import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CorreoService, textoAHtml } from './correo.service.js';

const servicio = (valores: Record<string, string>) =>
  new CorreoService(new ConfigService(valores));

describe('CorreoService', () => {
  it('no envía nada si Brevo no está configurado', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const ok = await servicio({}).enviar({ para: 'a@b.com', asunto: 'x', texto: 'y' });
    expect(ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('manda remitente, destinatario y asunto a Brevo', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const ok = await servicio({ BREVO_API_KEY: 'k', MAIL_FROM: 'no-reply@sipaescolar.com' })
      .enviar({ para: 'a@b.com', asunto: 'Hola', texto: 'Texto' });
    expect(ok).toBe(true);
    const [, init] = fetchSpy.mock.calls[0];
    const cuerpo = JSON.parse(init?.body as string);
    expect(cuerpo.sender.email).toBe('no-reply@sipaescolar.com');
    expect(cuerpo.to).toEqual([{ email: 'a@b.com' }]);
    expect(cuerpo.subject).toBe('Hola');
    fetchSpy.mockRestore();
  });

  it('devuelve false si Brevo responde con error', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    const ok = await servicio({ BREVO_API_KEY: 'k', MAIL_FROM: 'x@y.com' })
      .enviar({ para: 'a@b.com', asunto: 'Hola', texto: 'Texto' });
    expect(ok).toBe(false);
    fetchSpy.mockRestore();
  });
});

describe('textoAHtml', () => {
  it('escapa HTML y convierte saltos de línea', () => {
    expect(textoAHtml('<b>\nx')).toContain('&lt;b&gt;<br>x');
  });
});
