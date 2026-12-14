// Converte o instante de um evento (performance.now / event.timeStamp) para o tempo do AudioContext
// que estava sendo OUVIDO naquele instante, e aplica a calibração do usuário.
import { getSettings } from '../storage.js';

export function eventToAudioTime(ctx, eventTs) {
  const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) {
    return ts.contextTime + (eventTs - ts.performanceTime) / 1000;
  }
  const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  return ctx.currentTime - lat + (eventTs - performance.now()) / 1000;
}

// Tempo de áudio corrigido pela calibração (latência total medida: equipamento + reação)
export function heardTime(ctx, eventTs) {
  return eventToAudioTime(ctx, eventTs) - (getSettings().calibrationMs || 0) / 1000;
}
