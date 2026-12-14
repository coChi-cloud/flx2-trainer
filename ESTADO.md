# Estado do projeto

Última atualização: 14/12/2026. A Fase 1 foi construída numa sessão do Claude (chat), sem acesso à FLX2 real. Os 47 testes automáticos passam, e o app foi verificado num Chrome headless com uma FLX2 simulada por software (Web MIDI falso). **Nada foi testado ainda com o hardware.**

## Fase 1: situação por item do SPEC

| # | Item | Situação |
|---|---|---|
| 1 | Estrutura, roteamento, layout escuro | Pronto |
| 2 | Conexão MIDI (permissão, porta, reconexão, erros em PT) | Pronto. Testado só com MIDI simulado |
| 3 | FLX2 virtual completa, espelhamento, troca automática de modo | Pronto. Posições aproximadas (ver abaixo) |
| 4 | Monitor MIDI + MIDI Learn | Pronto, como "Assistente de mapeamento" (passa por todos os controles) |
| 5 | Motor de áudio (2 decks) + gerador de faixas | Pronto |
| 6 | Treino Onde fica? (3 níveis) | Pronto. Verificado ponta a ponta no modo simulado |
| 7 | Treino Conte a frase (3 níveis, frases de 8/16/32) | Pronto. Pipeline de timing verificado (toque no tempo = erro de ~18 ms no headless) |
| 8 | Treino Beatmatch de ouvido (3 níveis) | Pronto. Encaixe perfeito simulado = nota 100 |
| 9 | Aulas 1 a 3 com checklist, tour guiado e link para o treino | Pronto |
| 10 | Histórico separado por modo, com gráfico | Pronto |
| 11 | Modo livre básico (sincronia, graves, nível, silêncio) | Pronto. Transições detectadas e pontuadas com motivo |
| 12 | Deploy e atualização automáticos | Pronto. Workflow ainda não rodou no GitHub |

## Mapa MIDI: o que é confirmado e o que não é

A lista oficial (`DDJ-FLX2_MIDI_Message_List_E1.pdf`) só pôde ser lida em partes. Cada entrada de `src/midi/flx2-map.json` tem o campo `conf`:

- **oficial**: PLAY (note 11, SHIFT 71) e CUE (note 12, SHIFT 72) nos canais 1/2.
- **provavel**: pads (canais 8–11; bases 0/16/96/48 para Hot Cue/Pad FX/Beat Loop/Sampler), BEAT SYNC (88), EQ HI/MID/LOW (CC 7/11/15 + LSB), fader de canal (CC 19/51), CUE de fone (84), crossfader (canal 7, CC 31/63), MASTER CUE (canal 7, note 99), jog pela borda (CC 33).
- **convencao** (padrão de outras Pioneer, precisa confirmar): SHIFT (63), TEMPO (CC 0/32), jog por cima (CC 34), CFX (canal 7, CC 23/55 e 24/56), SMART FADER (canal 7, note 1).

O **Assistente de mapeamento** (Controladora) confere tudo com a FLX2 real e salva as correções no navegador. Para deixar permanente: exporte o mapa e atualize `flx2-map.json`. Com o PDF em `referencias/`, confira também direto na lista.

A direção do TEMPO (qual ponta manda 0) também é detectada pelo assistente (campo `invert`).

## Desvios do SPEC (decisões tomadas)

- **Layout da FLX2 virtual é aproximado.** O manual lista as partes, mas não as posições. Por isso existe "Controladora → Ajustar layout" (arrastar e exportar JSON). Com a FLX2 na mão, ajuste e traga o JSON para `src/controls.js`.
- **Seleção do modo dos pads**: na FLX2 virtual, SHIFT + BEAT SYNC e depois os pads 1–4 trocam o modo, como no hardware. Na FLX2 real, o modo é deduzido pela faixa de notas que os pads mandam.
- **Pads no app**: Hot Cue e Beat Loop funcionam no motor de áudio. Pad FX e Sampler mostram um aviso ("chega na Fase 2").
- **Calibração de latência** foi incluída na Fase 1 (Ajustes), porque os treinos de tempo dependem dela.
- **Treino Beatmatch** exige o TEMPO do deck 2 no centro antes de começar (no simulado, o app centraliza sozinho).
- **No treino Beatmatch**, o mixer fica fixo (os dois decks audíveis) e só tempo, jog e transporte do deck 2 respondem.

## Limitações conhecidas

- **Sem master tempo (keylock)**: mudar o tempo muda também o tom, como no vinil.
- **Sem pré-escuta separada no fone**: tudo sai na mesma saída estéreo. A saída pode ser escolhida em Ajustes (`setSinkId`), mas o roteamento de 4 canais (master + fone) ainda não foi feito.
- **Política de autoplay**: o áudio só começa depois de um clique ou tecla na página. Mexer na FLX2 não conta como gesto; o app avisa com um toast.
- **LEDs da FLX2 real**: a lista oficial só mostra LEDs de "track load" (canal 16). O feedback de LEDs ficou para a Fase 3.
- **Faixas próprias** (arquivos do usuário) ficam para a Fase 2. Hoje, só faixas geradas.
- **Modo livre**: nota por transição sem os critérios de frase e harmonia (Fase 2).

## Como testar sem a FLX2

- Modo simulado: Controladora → Modo → "Forçar: simulado".
- MIDI falso (para testar o caminho MIDI): rode antes de o app carregar (ex.: `addInitScript` do Playwright):

```js
const input = { id: 'x', name: 'DDJ-FLX2', state: 'connected', onmidimessage: null, open: async () => {} };
const access = { inputs: new Map([['x', input]]), outputs: new Map(), onstatechange: null };
navigator.requestMIDIAccess = async () => access;
window.__send = (b) => input.onmidimessage?.({ data: new Uint8Array(b), timeStamp: performance.now() });
// ex.: __send([0x90, 11, 127]) = PLAY do deck 1
```

## Próximos passos sugeridos

1. Rodar o roteiro de `TESTES-MANUAIS.md` com a FLX2 e corrigir o mapa e o layout.
2. Fase 2, na ordem do SPEC: práticas da tabela "Práticas por módulo", modo livre completo, faixas próprias, planejador de set, aulas 4 a 11 e quizzes.
3. Fase 3: Modo Coach, LEDs, gravação com erros marcados, pista virtual.
