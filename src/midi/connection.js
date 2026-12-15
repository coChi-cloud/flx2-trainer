// Conexão Web MIDI com a FLX2: permissão, escolha da porta, reconexão e erros em português.
import { bus } from '../events.js';

const listeners = new Set(); // assinantes das mensagens cruas
let access = null;
let input = null;
let status = { state: 'idle', message: '' };

export const MIDI_STATES = {
  idle: 'Não conectado',
  unsupported: 'Navegador sem Web MIDI',
  denied: 'Permissão de MIDI negada',
  searching: 'Procurando a FLX2…',
  connected: 'FLX2 conectada',
  busy: 'Porta MIDI ocupada',
  error: 'Erro de MIDI',
};

function setStatus(state, message = '', extra = {}) {
  status = { state, message, ...extra };
  bus.emit('midi-status', status);
}

export function getStatus() {
  return status;
}

export function isSupported() {
  return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
}

export function onRawMessage(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function looksLikeFlx2(port) {
  const name = `${port.name || ''} ${port.manufacturer || ''}`.toUpperCase();
  return name.includes('FLX2') || name.includes('FLX-2');
}

function pickInput(preferredId) {
  const inputs = [...access.inputs.values()].filter((p) => p.state === 'connected');
  if (preferredId) {
    const p = inputs.find((i) => i.id === preferredId);
    if (p) return p;
  }
  return inputs.find(looksLikeFlx2) || inputs.find((p) => /DDJ/i.test(p.name || '')) || null;
}

export function listInputs() {
  if (!access) return [];
  return [...access.inputs.values()].map((p) => ({ id: p.id, name: p.name, state: p.state, connection: p.connection }));
}

async function attach(port) {
  if (input && input !== port) {
    input.onmidimessage = null;
  }
  input = port;
  input.onmidimessage = (ev) => {
    for (const fn of [...listeners]) {
      try {
        fn(ev.data, ev.timeStamp);
      } catch (err) {
        console.error('[midi] erro ao tratar mensagem', err);
      }
    }
  };
  try {
    await input.open();
    setStatus('connected', `Conectado a "${input.name}".`, { portName: input.name, portId: input.id });
  } catch (err) {
    console.warn('[midi] falha ao abrir a porta', err);
    setStatus(
      'busy',
      'A porta MIDI da FLX2 está ocupada. No Windows, feche o rekordbox (ou outro programa de DJ) e reconecte a FLX2.',
      { portName: port.name },
    );
  }
}

let preferredPortId = null;

function rescan() {
  if (!access) return;
  const port = pickInput(preferredPortId);
  if (port) {
    if (port !== input || status.state !== 'connected') attach(port);
  } else {
    if (input) input.onmidimessage = null;
    input = null;
    setStatus('searching', 'Conecte a FLX2 na USB. O app detecta sozinho quando ela aparecer.');
  }
}

export async function connect({ portId } = {}) {
  if (portId) preferredPortId = portId;
  if (!isSupported()) {
    setStatus(
      'unsupported',
      'Este navegador não tem Web MIDI. Use o Chrome ou o Edge no computador. No Safari, só o modo simulado funciona.',
    );
    return status;
  }
  try {
    if (!access) {
      setStatus('searching', 'Pedindo permissão para acessar dispositivos MIDI…');
      access = await navigator.requestMIDIAccess({ sysex: false });
      access.onstatechange = () => rescan();
    }
    rescan();
  } catch (err) {
    console.warn('[midi] acesso negado', err);
    setStatus(
      'denied',
      'O navegador não deu acesso ao MIDI. Clique no cadeado ao lado do endereço, permita "Dispositivos MIDI" e recarregue a página.',
    );
  }
  return status;
}

export function selectPort(portId) {
  preferredPortId = portId;
  rescan();
}

// ---------- saída (LEDs) ----------
function pickOutput() {
  if (!access) return null;
  const outs = [...access.outputs.values()].filter((p) => p.state === 'connected');
  return outs.find(looksLikeFlx2) || outs.find((p) => /DDJ/i.test(p.name || '')) || null;
}

/** Manda bytes para a FLX2 (LEDs). Devolve false se não houver porta de saída. */
export function send(bytes) {
  if (status.state !== 'connected') return false;
  const out = pickOutput();
  if (!out) return false;
  try {
    out.send(bytes);
    return true;
  } catch (err) {
    console.warn('[midi] falha ao enviar', err);
    return false;
  }
}

export function hasOutput() {
  return !!pickOutput();
}
