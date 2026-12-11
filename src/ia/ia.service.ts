import { Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import {
  ESQUEMA_EXTRACCION, ExtraccionMenu, INSTRUCCIONES_SISTEMA, PEDIDO_USUARIO, validarExtraccion,
} from './extraccion-menu.js';

export interface ResultadoIa<T> {
  resultado: T;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

// Límite del documento que se envía a la IA. En base64 crece un tercio y la API acepta hasta 32 MB.
export const MAX_BYTES_PDF_IA = 20 * 1024 * 1024;

@Injectable()
export class IaService {
  private readonly logger = new Logger(IaService.name);
  private readonly cliente: Anthropic | null;
  readonly modelo: string;

  constructor(config: ConfigService) {
    const clave = config.get<string>('ANTHROPIC_API_KEY');
    this.modelo = config.get<string>('IA_MODELO') || 'claude-opus-5-5';
    // Sin clave el sistema funciona igual; sólo la lectura con IA queda desactivada.
    this.cliente = clave ? new Anthropic({ apiKey: clave }) : null;
  }

  get configurada(): boolean {
    return this.cliente !== null;
  }

  async extraerMenu(pdf: Buffer): Promise<ResultadoIa<ExtraccionMenu>> {
    if (!this.cliente) {
      throw new ServiceUnavailableException('La lectura con IA no está configurada en el servidor');
    }
    if (pdf.length > MAX_BYTES_PDF_IA) {
      throw new UnprocessableEntityException('El documento pesa más de 20 MB; divídelo para leerlo con IA');
    }

    // Se usa streaming porque un documento largo puede tardar varios minutos.
    // Si el modelo principal rechaza la solicitud, la API la reintenta con otro modelo (fallbacks).
    const stream = this.cliente.beta.messages.stream({
      model: this.modelo,
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: INSTRUCCIONES_SISTEMA,
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: ESQUEMA_EXTRACCION as unknown as Record<string, unknown> },
      },
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.toString('base64') } },
          { type: 'text', text: PEDIDO_USUARIO },
        ],
      }],
    });
    const mensaje = await stream.finalMessage();

    if (mensaje.stop_reason === 'refusal') {
      throw new UnprocessableEntityException('La IA no pudo leer este documento; captura los renglones a mano');
    }
    if (mensaje.stop_reason === 'max_tokens') {
      throw new UnprocessableEntityException('El documento es demasiado largo para leerlo de una vez; divídelo en partes');
    }
    const texto = mensaje.content
      .map(bloque => (bloque.type === 'text' ? bloque.text : ''))
      .join('');
    let dato: unknown;
    try {
      dato = JSON.parse(texto);
    } catch {
      this.logger.warn('La IA devolvió una respuesta que no es JSON');
      throw new UnprocessableEntityException('La respuesta de la IA no se pudo leer; intenta de nuevo');
    }
    return {
      resultado: validarExtraccion(dato),
      modelo: mensaje.model,
      tokensEntrada: mensaje.usage.input_tokens,
      tokensSalida: mensaje.usage.output_tokens,
    };
  }
}
