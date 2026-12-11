import { Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ESQUEMA_EXTRACCION, ExtraccionMenu, INSTRUCCIONES_SISTEMA, PEDIDO_USUARIO, validarExtraccion,
} from './extraccion-menu.js';

export interface ResultadoIa<T> {
  resultado: T;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

// Límite del documento que se envía a la IA. Gemini acepta PDF de hasta 50 MB enviados en la solicitud.
export const MAX_BYTES_PDF_IA = 20 * 1024 * 1024;

// Gemini (Google) en su nivel gratuito: sin costo para las escuelas.
// Se llama a la API REST directamente para no agregar dependencias.
const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODELO_POR_DEFECTO = 'gemini-3.8-flash';
const ESPERA_MAXIMA_MS = 5 * 60 * 1000;

interface RespuestaGemini {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  modelVersion?: string;
}

@Injectable()
export class IaService {
  private readonly logger = new Logger(IaService.name);
  private readonly clave: string | null;
  readonly modelo: string;

  constructor(config: ConfigService) {
    // Sin clave el sistema funciona igual; sólo la lectura con IA queda desactivada.
    this.clave = config.get<string>('GEMINI_API_KEY') || null;
    const modelo = config.get<string>('IA_MODELO') || MODELO_POR_DEFECTO;
    // El nombre del modelo va en la dirección: sólo letras, números, puntos y guiones.
    this.modelo = /^[a-z0-9.-]+$/.test(modelo) ? modelo : MODELO_POR_DEFECTO;
  }

  get configurada(): boolean {
    return this.clave !== null;
  }

  async extraerMenu(pdf: Buffer): Promise<ResultadoIa<ExtraccionMenu>> {
    if (!this.clave) {
      throw new ServiceUnavailableException('La lectura con IA no está configurada en el servidor');
    }
    if (pdf.length > MAX_BYTES_PDF_IA) {
      throw new UnprocessableEntityException('El documento pesa más de 20 MB; divídelo para leerlo con IA');
    }

    let respuesta: Response;
    try {
      respuesta = await fetch(`${URL_GEMINI}/${this.modelo}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.clave },
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: INSTRUCCIONES_SISTEMA }] },
          contents: [{
            role: 'user',
            parts: [
              { inlineData: { mimeType: 'application/pdf', data: pdf.toString('base64') } },
              { text: PEDIDO_USUARIO },
            ],
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: ESQUEMA_EXTRACCION,
            maxOutputTokens: 32768,
          },
        }),
      });
    } catch (error) {
      this.logger.warn(`No se pudo llamar a la IA: ${(error as Error).name}`);
      throw new ServiceUnavailableException('La IA no respondió a tiempo; intenta de nuevo en un rato');
    }

    if (!respuesta.ok) {
      const error = ((await respuesta.json().catch(() => ({}))) as { error?: { status?: string; message?: string } }).error;
      // Sólo se registra el código y el inicio del mensaje de Google, nunca el documento.
      this.logger.warn(`La IA respondió ${respuesta.status} ${error?.status ?? ''}: ${(error?.message ?? '').slice(0, 200)}`);
      if (respuesta.status === 429) {
        throw new ServiceUnavailableException('Se acabó la cuota gratuita de la IA por ahora; intenta en un rato o mañana');
      }
      if (respuesta.status === 401 || respuesta.status === 403 || /api key/i.test(error?.message ?? '')) {
        throw new ServiceUnavailableException('La IA rechazó la clave; revisa GEMINI_API_KEY en el servidor');
      }
      throw new ServiceUnavailableException('La IA no pudo procesar la solicitud; intenta de nuevo o captura a mano');
    }

    const datos = (await respuesta.json()) as RespuestaGemini;
    const candidato = datos.candidates?.[0];
    if (datos.promptFeedback?.blockReason || !candidato) {
      throw new UnprocessableEntityException('La IA no pudo leer este documento; captura los renglones a mano');
    }
    if (candidato.finishReason === 'MAX_TOKENS') {
      throw new UnprocessableEntityException('El documento es demasiado largo para leerlo de una vez; divídelo en partes');
    }
    if (candidato.finishReason && candidato.finishReason !== 'STOP') {
      throw new UnprocessableEntityException('La IA no pudo leer este documento; captura los renglones a mano');
    }

    const texto = (candidato.content?.parts ?? [])
      .filter(parte => !parte.thought)
      .map(parte => parte.text ?? '')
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
      modelo: datos.modelVersion || this.modelo,
      tokensEntrada: datos.usageMetadata?.promptTokenCount ?? 0,
      tokensSalida: datos.usageMetadata?.candidatesTokenCount ?? 0,
    };
  }
}
