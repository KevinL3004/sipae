import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { IaService } from './ia.service.js';
import { FORMULARIOS_IA } from './formularios-ia.js';

const config = (valores: Record<string, string | undefined>) => ({ get: (clave: string) => valores[clave] }) as any;
const pdf = Buffer.from('%PDF-1.7 prueba');

const respuestaValida = {
  departamento: null, niveles: ['basico'], modalidad: null, anio: 2026, monto_diario_q: 4,
  porciones_receta: 40, observaciones: null, menus: [],
};

function conRespuesta(cuerpo: unknown, status = 200) {
  const fetchFalso = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fetchFalso);
  return { servicio: new IaService(config({ GEMINI_API_KEY: 'clave-de-prueba' })), fetchFalso };
}

const candidato = (finishReason: string, texto = '') => ({
  candidates: [{ finishReason, content: { parts: [{ text: texto }] } }],
});

afterEach(() => vi.unstubAllGlobals());

describe('IaService', () => {
  it('sin clave responde que la IA no está configurada', async () => {
    const servicio = new IaService(config({}));
    expect(servicio.configurada).toBe(false);
    await expect(servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('envía el PDF con esquema JSON y la clave en el encabezado, y devuelve la lectura', async () => {
    const { servicio, fetchFalso } = conRespuesta({
      ...candidato('STOP', JSON.stringify(respuestaValida)),
      usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 },
      modelVersion: 'gemini-3.8-flash',
    });
    const salida = await servicio.extraerMenu(pdf);
    expect(salida).toMatchObject({ modelo: 'gemini-3.8-flash', tokensEntrada: 1000, tokensSalida: 200 });
    expect(salida.resultado.niveles).toEqual(['basico']);

    const [url, opciones] = fetchFalso.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(url).not.toContain('clave-de-prueba');
    expect(opciones.headers['x-goog-api-key']).toBe('clave-de-prueba');
    const cuerpo = JSON.parse(opciones.body);
    expect(cuerpo.generationConfig.responseMimeType).toBe('application/json');
    expect(cuerpo.generationConfig.responseJsonSchema.type).toBe('object');
    expect(cuerpo.contents[0].parts[0].inlineData).toMatchObject({ mimeType: 'application/pdf' });
  });

  it('usa el modelo por defecto si IA_MODELO trae caracteres raros', () => {
    const servicio = new IaService(config({ GEMINI_API_KEY: 'x', IA_MODELO: '../otra/ruta' }));
    expect(servicio.modelo).toBe('gemini-3.8-flash');
  });

  it('avisa cuando se acaba la cuota gratuita o la clave no sirve', async () => {
    const cuota = conRespuesta({ error: {} }, 429);
    await expect(cuota.servicio.extraerMenu(pdf)).rejects.toThrow(/cuota gratuita/);
    const clave = conRespuesta({ error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }, 400);
    await expect(clave.servicio.extraerMenu(pdf)).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it('avisa cuando la IA bloquea o no termina', async () => {
    const bloqueo = conRespuesta({ promptFeedback: { blockReason: 'SAFETY' } });
    await expect(bloqueo.servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(UnprocessableEntityException);
    const largo = conRespuesta(candidato('MAX_TOKENS'));
    await expect(largo.servicio.extraerMenu(pdf)).rejects.toThrow(/demasiado largo/);
    const noJson = conRespuesta(candidato('STOP', 'no es json'));
    await expect(noJson.servicio.extraerMenu(pdf)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rechaza documentos de más de 20 MB sin llamar a la IA', async () => {
    const { servicio, fetchFalso } = conRespuesta({});
    await expect(servicio.extraerMenu(Buffer.alloc(21 * 1024 * 1024))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('llena un formulario desde una foto y devuelve lo que falta', async () => {
    const { servicio, fetchFalso } = conRespuesta(candidato('STOP', JSON.stringify({
      nombre: 'Frijol negro', grupo: 'leguminosas', kcalPor100g: 341, proteinaG: 21.6,
      carbohidratosG: 62.4, grasasG: 1.4, diasVidaUtil: null,
    })));
    const salida = await servicio.llenarFormulario(FORMULARIOS_IA.alimento, Buffer.from('foto'), 'image/jpeg');
    const cuerpo = JSON.parse(fetchFalso.mock.calls[0][1].body);
    expect(cuerpo.contents[0].parts[0].inlineData.mimeType).toBe('image/jpeg');
    expect(cuerpo.generationConfig.responseJsonSchema.required).toContain('kcalPor100g');
    expect(salida.resultado.campos.kcalPor100g).toBe(341);
    expect(salida.resultado.faltan).toEqual(['Días de vida útil']);
  });
});
