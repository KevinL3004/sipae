import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface Correo {
  para: string;
  asunto: string;
  texto: string;
  html?: string;
  adjuntos?: { nombre: string; contenido: Buffer }[];
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

// Envío de correos transaccionales con la API de Brevo. Sin SDK: un solo POST.
@Injectable()
export class CorreoService {
  private readonly logger = new Logger(CorreoService.name);

  constructor(private readonly config: ConfigService) {}

  get habilitado(): boolean {
    return Boolean(this.config.get('BREVO_API_KEY') && this.config.get('MAIL_FROM'));
  }

  async enviar(correo: Correo): Promise<boolean> {
    if (!this.habilitado) {
      // Nunca se escribe el contenido en el log: puede llevar enlaces de un solo uso.
      this.logger.warn(`Correo no enviado (Brevo sin configurar): "${correo.asunto}"`);
      return false;
    }

    const respuesta = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': this.config.get<string>('BREVO_API_KEY')!,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          email: this.config.get<string>('MAIL_FROM'),
          name: this.config.get<string>('MAIL_FROM_NAME') ?? 'SIPAE',
        },
        to: [{ email: correo.para }],
        subject: correo.asunto,
        textContent: correo.texto,
        htmlContent: correo.html ?? textoAHtml(correo.texto),
        ...(correo.adjuntos?.length
          ? { attachment: correo.adjuntos.map(a => ({ name: a.nombre, content: a.contenido.toString('base64') })) }
          : {}),
      }),
      signal: AbortSignal.timeout(correo.adjuntos?.length ? 30_000 : 10_000),
    }).catch((error: unknown) => {
      this.logger.error(`Brevo no respondió: ${String(error)}`);
      return null;
    });

    if (!respuesta?.ok) {
      if (respuesta) this.logger.error(`Brevo rechazó el correo: HTTP ${respuesta.status}`);
      return false;
    }
    return true;
  }
}

export function textoAHtml(texto: string): string {
  const escapado = texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${escapado.replace(/\n/g, '<br>')}</div>`;
}
