import { describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { IaService } from './ia.service.js';

const config = (valores: Record<string, string | undefined>) => ({ get: (clave: string) => valores[clave] }) as any;
const pdf = Buffer.from('%PDF-1.7 prueba');

function conRespuesta(mensaje: unknown) {
  const servicio = new IaService(config({ ANTHROPIC_API_KEY: 'clave-de-prueba' }));
  const stream = vi.fn().mockReturnValue({ finalMessage: () => Promise.resolve(mensaje) });
  (servicio as any).cliente = { beta: { messages: { stream } } };
  return { servicio, stream };
}

const respuestaValida = {
  departamento: null, niveles: ['basico'], modalidad: null, anio: 2026, monto_diario_q: 4,
  porciones_receta: 40, observaciones: null, menus: [],
};

describe('IaService', () => {
  it('sin clave responde que la IA no está configurada', async () => {
    const servicio = new IaService(config({}));
    expect(servicio.configurada).toBe(false);
    await expect(servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('envía el PDF como documento con esquema y fallbacks, y devuelve la lectura', async () => {
    const { servicio, stream } = conRespuesta({
      stop_reason: 'end_turn', model: 'claude-opus-5-5',
      content: [{ type: 'text', text: JSON.stringify(respuestaValida) }],
      usage: { input_tokens: 1000, output_tokens: 200 },
    });
    const salida = await servicio.extraerMenu(pdf);
    expect(salida).toMatchObject({ modelo: 'claude-opus-5-5', tokensEntrada: 1000, tokensSalida: 200 });
    expect(salida.resultado.niveles).toEqual(['basico']);
    const pedido = stream.mock.calls[0][0];
    expect(pedido.model).toBe('claude-opus-5-5');
    expect(pedido.fallbacks).toBe('default');
    expect(pedido.output_config.format.type).toBe('json_schema');
    expect(pedido.messages[0].content[0]).toMatchObject({ type: 'document', source: { media_type: 'application/pdf' } });
  });

  it('avisa cuando la IA rechaza o no termina', async () => {
    const rechazo = conRespuesta({ stop_reason: 'refusal', content: [], usage: {} });
    await expect(rechazo.servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(UnprocessableEntityException);
    const largo = conRespuesta({ stop_reason: 'max_tokens', content: [], usage: {} });
    await expect(largo.servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rechaza documentos de más de 20 MB sin llamar a la IA', async () => {
    const { servicio, stream } = conRespuesta({});
    await expect(servicio.extraerMenu(Buffer.alloc(21 * 1024 * 1024))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(stream).not.toHaveBeenCalled();
  });
});
