# Estado do projeto

Última atualização: 15/12/2026 (trabalho da madrugada, ver "Registro das decisões"). A Fase 1 foi construída numa sessão do Claude (chat), sem acesso à FLX2 real. Os 47 testes automáticos passam, e o app foi verificado num Chrome headless com uma FLX2 simulada por software (Web MIDI falso). **Nada foi testado ainda com o hardware.**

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

## Fase 2: situação por bloco

| Bloco | Conteúdo | Situação |
|---|---|---|
| 1 | Aulas 4, 5 e 6; treinos Segura a deriva (módulo 4), Troca de graves e Volume igual (módulo 5), Transição guiada (módulo 6) | Pronto. Os quatro treinos foram verificados no Chrome headless com um "DJ perfeito" simulado (nota 100 em todos) |
| 2 | Faixas próprias (arquivos do usuário) nos treinos e no modo livre | A fazer |
| 3 | Modo livre completo (frase, harmonia, relatório, desafios, ranking com/sem SYNC) | A fazer |
| 4 | Práticas dos módulos 2, 3, 7, 8 e 9 (Grade certa, Ache a seção, Hot cue/Loop no tempo, Combina ou briga?, Camelot rápido, Monte a ordem), planejador de set, aulas 7 a 11 e quizzes | A fazer |

Decisões do bloco 1:

- **Posição inicial dos controles** (`src/drills/common.js`, `preparePositions`): no simulado o app posiciona a FLX2 virtual sozinho; com a FLX2 real, mostra a lista do que posicionar e só libera "Começar" quando estiver tudo certo (ou se o usuário escolher "Começar mesmo assim").
- **Deriva no deck** (`Deck.setDrift`): desvio de velocidade imposto pelo treino, somado ao tempo slider. Zera ao carregar outra faixa.
- **Volume igual**: o fader do canal 1 fica fixo em 60% e o deck 2 nunca vem mais de 7 dB mais baixo; assim sempre dá para igualar com o fader do canal 2 (que não passa de 100%). A diferença é calculada pelos ganhos (trim e faders), não medida no áudio, porque os dois decks tocam a mesma faixa.
- **Transição guiada**: a faixa que entra é gerada com 32 tempos de silêncio no começo, então os dois decks começam juntos e já em fase. O treino controla o transporte; só faders e EQ respondem.
- Nos treinos que precisam de "Terminei", o botão só é liberado depois que as faixas estão tocando.

## Registro das decisões da noite de 14 para 15/12/2026

Trabalho feito sem perguntas, um push por item. Cada decisão tomada sozinho está anotada aqui.

### Push 1: correção da Transição guiada + smoke test

- **Bug**: abrindo a Transição guiada direto (sem outro treino antes), o mount chamava `values()`, que lia `engine.deck(1).faderValue` antes de os decks existirem. Agora `values()` usa a posição dos controles (`valueOf`) enquanto o motor de áudio não começou.
- **Smoke test** (`tools/smoke.mjs`): abre cada tela, aula e treino numa página nova e falha com erro de JS, tela vazia ou treino sem botão para começar. Telas que ainda não existem aparecem como "ainda não existe" sem falhar.
- **DJ perfeito** (`tools/perfect-dj.mjs` + `tools/perfect-dj-scenarios.mjs`): um roteiro por treino; exige nota ≥ 90 (Conte a frase ≥ 80, porque o toque sai pelo relógio do navegador e tem ~20 ms de jitter no headless).
- Decisão: o Playwright **não** entra no `package.json` nem no CI (o projeto continua com zero dependências). Os scripts tentam `import('playwright')` e aceitam `PLAYWRIGHT_MODULE`/`CHROME_PATH`.
- `window.__flx2.controlValue(id)` foi adicionado para os scripts lerem a posição de um controle.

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
2. Fase 2: blocos 2, 3 e 4 da tabela acima.
3. Fase 3: Modo Coach, LEDs, gravação com erros marcados, pista virtual.
