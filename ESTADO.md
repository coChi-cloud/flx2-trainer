# Estado do projeto

Última atualização: 15/12/2026 (trabalho da madrugada: 11 pushes, ver "Registro das decisões"). Testes: 97 automáticos, smoke test em 39 telas e "DJ perfeito" com nota 100 em todos os 16 treinos e no modo livre, tudo no Chrome headless. **Ainda nada foi testado com a FLX2 real.** A Fase 1 foi construída numa sessão do Claude (chat), sem acesso à FLX2 real. Os 47 testes automáticos passam, e o app foi verificado num Chrome headless com uma FLX2 simulada por software (Web MIDI falso). **Nada foi testado ainda com o hardware.**

## Fase 1: situação por item do SPEC

| # | Item | Situação |
|---|---|---|
| 1 | Estrutura, roteamento, layout escuro | Pronto |
| 2 | Conexão MIDI (permissão, porta, reconexão, erros em PT) | Pronto. Testado só com MIDI simulado |
| 3 | FLX2 virtual completa, espelhamento, troca automática de modo | Pronto. Layout do desenho oficial do manual |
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
| 2 | Faixas próprias (arquivos do usuário) nos treinos e no modo livre | Pronto (Biblioteca, modo livre e Beatmatch) |
| 3 | Modo livre completo (frase, harmonia, relatório, desafios, ranking com/sem SYNC) | Pronto |
| 4 | Práticas dos módulos 2, 3, 7, 8 e 9 (Grade certa, Ache a seção, Hot cue/Loop no tempo, Combina ou briga?, Camelot rápido, Monte a ordem), planejador de set, aulas 7 a 11 e quizzes | Pronto (módulos 2, 3, 7, 8 e 9, planejador de set e quizzes 1–9) |

Decisões do bloco 1:

- **Posição inicial dos controles** (`src/drills/common.js`, `preparePositions`): no simulado o app posiciona a FLX2 virtual sozinho; com a FLX2 real, mostra a lista do que posicionar e só libera "Começar" quando estiver tudo certo (ou se o usuário escolher "Começar mesmo assim").
- **Deriva no deck** (`Deck.setDrift`): desvio de velocidade imposto pelo treino, somado ao tempo slider. Zera ao carregar outra faixa.
- **Volume igual**: o fader do canal 1 fica fixo em 60% e o deck 2 nunca vem mais de 7 dB mais baixo; assim sempre dá para igualar com o fader do canal 2 (que não passa de 100%). A diferença é calculada pelos ganhos (trim e faders), não medida no áudio, porque os dois decks tocam a mesma faixa.
- **Transição guiada**: a faixa que entra é gerada com 32 tempos de silêncio no começo, então os dois decks começam juntos e já em fase. O treino controla o transporte; só faders e EQ respondem.
- Nos treinos que precisam de "Terminei", o botão só é liberado depois que as faixas estão tocando.

## Continuação (15/12/2026, noite): itens que tinham ficado de fora

### Push 12: Sampler com som

- `src/audio/sampler.js`: 16 sons gerados pelo app (deck 1 = slots 1–8, deck 2 = slots 9–16, como no manual). Apertar de novo recomeça; SHIFT + pad para. O sampler sai direto no master (não passa pelo fader do canal), como um sampler de software. Os sons são gerados meio segundo depois de o áudio ligar, sem travar a tela.
- LEDs: no modo Sampler, o pad fica aceso enquanto o som toca.
- ⚠ No rekordbox cada slot toca o que você carregou nele.

### Push 13: scratch no jog

- `src/audio/scratch.js`: tocar no topo do jog (modo Vinyl ligado) segura o prato, e a música para. Girar move a música para a frente ou para trás com som; soltar volta a tocar de onde o prato ficou (se estava tocando). Com a música parada, o scratch só move o ponto, com som, e não dá play.
- Como o Web Audio não toca de trás para a frente, o som sai em grãos de 25 ms: para a frente, do próprio arquivo; para trás, de uma janela de 3 s invertida, refeita quando o prato sai dela. Velocidade máxima 4x. Testado em `tests/scratch.test.js` com um contexto de áudio de mentira.
- **Modo Vinyl** em Ajustes → Jog e scratch (ligado por padrão, como no rekordbox). A lista MIDI diz que a FLX2 não troca o modo sozinha: o app manda a nota 23 (canal 1/2, 0x7F liga, 0x00 desliga) ao conectar e ao mudar a opção. Desligado, o topo funciona como a borda (empurra/segura). Se a FLX2 mandar o giro pelo CC 35 (Vinyl desligado nela), o app trata como empurrão mesmo com a opção ligada.
- SHIFT + topo continua sendo search, sem scratch. A borda nunca faz scratch.
- Saiu a dica "na FLX2 real, girar por cima faz scratch" (agora o app faz).
- Decisão: sensibilidade padrão 12 ms de música por passo do jog. Na FLX2 virtual, uma volta inteira anda 1,8 s, como um disco a 33 rpm. ⚠ Na FLX2 real, quantos passos o jog manda por volta não está na lista MIDI: ajustar em Ajustes (4 a 30 ms) e anotar o valor bom.

### Push 14: palpite de tom das faixas próprias

- `src/audio/key.js` (sem DOM, com teste em `tests/key.test.js`): reduz para ~11 kHz, faz FFT (radix-2 própria) em até 240 janelas de 8192 pontos (sem os 10% iniciais e finais), pega só os picos de nota entre 65 Hz e 2 kHz (pico acima de 2x a média de ±20 bins, posição por interpolação parabólica), soma por classe de nota com peso pela "tonalidade" da janela e compara com os perfis de Krumhansl-Kessler dos 24 tons. Uma faixa de 1,5 min leva ~0,5 s no Chrome.
- Decisões: piso de 65 Hz (Dó 2) para o bumbo não entrar (o bumbo das faixas geradas para em 48 Hz e puxava o tom para a dominante); picos em vez do espectro inteiro (o ruído de bateria achatava o croma); janelas pesadas pela parte que é nota (trechos só de bateria quase não contam).
- Limitação conhecida: confunde o relativo maior/menor. As faixas geradas pelo app (i–VI–III–VII, ex.: Lá m, Fá, Dó, Sol) saem com a letra trocada (8A vira 8B): pelas notas, essa progressão tem mais Dó do que Lá. Como o número da roda é o mesmo, a compatibilidade Camelot não muda. Testes: tom certo em progressões i–iv–i–v e I–IV–I–V em 7 tons; número certo na i–VI–III–VII.
- Biblioteca: o tom vem preenchido com o palpite e a etiqueta "palpite do app (confiança ...)"; "Está certo" marca como conferido; trocar no seletor também. Faixas importadas antes ganham o botão "Detectar o tom" (e um "Detectar o tom das N faixas" quando há duas ou mais). Um tom escolhido antes (copiado do rekordbox) continua valendo e conta como conferido.
- Modo livre mostra "(palpite)" depois do tom do deck. O planejador e a nota de harmonia usam o palpite como se fosse o tom (decisão: melhor que nada; a tela da Biblioteca avisa).
- ⚠ Não testado com música de verdade (aqui só há faixas geradas): ver TESTES-MANUAIS §21.

### Push 15: suas faixas em Segura a deriva e Volume igual

- **Segura a deriva**: seletor "Minhas faixas (grade conferida)". Duas faixas suas com BPM até 5% de diferença (ou a mesma nos dois decks, se só houver uma), começando num "1" uns 32 tempos depois do primeiro (antes, se a faixa for curta para o nível) e no BPM do deck 1. A deriva é medida a partir desse ponto: o deck 2 recebe a razão de BPM como deriva de base, e cada "escorregão" multiplica por cima dela. O resto (medidor, nota) é igual.
- **Volume igual**: seletor "Minhas faixas" (não precisa de grade). Duas músicas suas; o app mede o volume de cada uma no trecho que vai tocar (LUFS da ITU-R BS.1770 em `src/audio/loudness.js`, com teste: o filtro K bate com a tabela da norma em 48 kHz e o seno de 1 kHz dá −3,01 LUFS) e ajusta o ganho extra do deck 2 para que a diferença ouvida no começo seja a do nível. A nota usa a diferença real (ganho extra + diferença das músicas). O resultado mostra os LUFS de cada uma.
- Decisão: no Volume igual, "igual" é igual em LUFS. ⚠ Entre músicas muito diferentes (uma cheia de grave, outra só de agudo), o ouvido pode discordar um pouco do LUFS.
- Utilitários novos em `src/drills/common.js`: `sourceSelect`, `pickOwnPair`, `ownStart`.
- "DJ perfeito": cenários novos `segura-a-deriva-minhas` (faixas de 124 e 125,5 BPM) e `volume-igual-minhas` (a mesma faixa com metade da amplitude: o app tem de medir os 6,02 dB sozinho), com `seedOwnTracks` para pôr faixas geradas na Biblioteca.

## Noite de 15 para 16/12/2026: a pasta "Treino FLX2" do Francisco

O Francisco deu acesso à pasta `C:\Users\franc\Music\rekordbox\Treino FLX2` (224 músicas Creative Commons do Internet Archive, em 5 níveis com duplas A/B, mais um acervo; `HotCues.xml` com 5 hot cues por música: ENTRADA, CHEIA, PAUSA, VOLTA, SAIDA; `COMECE AQUI.txt` com o roteiro de cada nível). As músicas **não** vão para o repositório nem para o site: o app lê a pasta direto do computador dele.

### Push 16: análise da pasta (ferramenta)

- `src/audio/grid.js` (sem DOM, com teste): `fitGrid` acha o BPM (passo de 0,001) e a fase pelo "pente" sobre o envelope do grave e depois **refina com uma reta ajustada nos ataques do bumbo** (mínimos quadrados com corte de resíduos). Testado em 7 músicas reais: BPM redondo (125, 124, 126, 132) e grade presa no ataque do bumbo (conferido amostra a amostra). `structure` acha o "1" e o começo da frase pelas entradas/saídas do bumbo (votos fortes) e pelas mudanças de som (votos fracos), o primeiro bumbo, quando a batida entra e as pausas.
- `src/library/analise-faixa.js`: análise completa de uma música (grade, "1", frase, bumbo, pausas, tom, LUFS, forma de onda resumida em base64, hot cues encaixados na batida mais próxima até 120 ms).
- `tools/analisar-pasta.mjs`: roda a análise numa pasta inteira com ffmpeg (workers em paralelo, retoma de onde parou) e grava `flx2-trainer-analise.json` na pasta. Com `--xml-corrigido`, grava uma cópia do XML do rekordbox com os hot cues encaixados na batida (`<nome> - grade conferida.xml`); o original não é tocado.
- Achado: os hot cues do `HotCues.xml` caem até ~55 ms fora do ataque do bumbo (o deslocamento é fixo em cada música: 0, ±24, ±52 ms; parece um analisador com quadros de 23 ms). No app, os cues são encaixados na grade. ⚠ O rekordbox pode ler MP3 com uns 26 ms de diferença do ffmpeg/Chrome em alguns arquivos: conferir o XML corrigido numa dupla antes de importar tudo (TESTES-MANUAIS).
- Conferido: o Chrome (`decodeAudioData`) e o ffmpeg decodificam estes MP3 sem diferença de atraso (0 amostras em 3 músicas), então a análise feita com ffmpeg vale no navegador.
- `parseRekordboxXml` agora lê também álbum, gênero, comentário, caminho do arquivo, TEMPO e POSITION_MARK (cues com nome, número e cor).
- Deck: a posição inicial não fica negativa quando a primeira batida cai um pouquinho antes do zero.

### Push 17: pasta de músicas no app e tela "Níveis"

- **Biblioteca → Pasta de músicas** (`src/library/pasta.js`, `src/views/biblioteca-pasta.js`): "Conectar a pasta" usa o File System Access do Chrome/Edge (`showDirectoryPicker`); o acesso fica guardado no IndexedDB (store `handles`, banco na versão 2) e, a cada visita, o navegador pode pedir um clique ("Liberar a pasta"). Sem essa API, "Escolher a pasta" (`<input webkitdirectory>`) vale só para a visita. **Nada é copiado**: cada música é lida da pasta quando vai para um deck.
- Ao ler a pasta: lista os áudios, lê o XML do rekordbox mais recente da raiz (hot cues, playlists, comentários), o pacote `flx2-trainer-analise.json` e o `COMECE AQUI.txt`. Cada música vira um registro `pasta:<caminho>` com grade, "1", frase, tom, LUFS, forma de onda colorida, bumbo, pausas e os **hot cues encaixados na batida** (`snapCues`). Música sem análise: botão "Analisar as N que faltam" (roda `analisarFaixa` no navegador). Grade conferida pelo usuário (editor) vale mais que a análise (`gridUser`).
- Nível, dupla e papel: pelas playlists do XML ("Nivel N": 1ª e 2ª = dupla 01 A e B…; no "Set", a ordem), e, sem XML, pela subpasta e pelo prefixo do arquivo ("09A - ", "03 - ").
- Decks: `loadIntoDeck` põe os hot cues nos pads (1 a 8) e `deckMeta` leva `phraseBeat`, cues com nome/cor, pausas e bumbo. `deck.phrasePosition()` conta as frases a partir do começo real da frase (a nota de frase do modo livre usa isso). FLX2 virtual: nome do hot cue no pad (ENTRA, CHEIA, PAUSA, VOLTA, SAÍDA) com a cor dele (`src/ui/pad-cues.js`).
- **Modo livre**: "Minhas músicas…" abre um seletor com busca, filtro por grupo (Nível 1…5, Acervo…) e "combina com o outro deck" (BPM até 4% e tom vizinho). A forma de onda da sua música é colorida pelo grave, com pausas, hot cues com nome e marcas de frase.
- **Níveis** (`#/niveis`, `src/views/niveis.js`, nota em `src/scoring/niveis.js`, medição em `src/views/niveis-medida.js`): o roteiro do COMECE AQUI com as duplas da pasta. Em cada dupla: A no deck 1 (no PAD 1), B no deck 2 (no PAD 1; no nível 4, no começo), passo a passo ao vivo, "A uma frase antes da SAÍDA" para repetir rápido e nota ao fim (quando a A sai da pista):
  - Nível 1: entrada na SAÍDA (ou no "1" de uma frase) 30, bumbos juntos 30, subida do fader em ~32 tempos 15, volume 10 (o grave somado não conta: o roteiro sobe a B com grave).
  - Nível 2: BPM igual na entrada 25, tempo para igualar 15, entrada 15, bumbos 30, volume 15.
  - Nível 3: LOW da B fechado 15, troca seca 25, troca no "1" da frase 20, bumbos 25, volume 15.
  - Nível 4: jeito 1 (PAD 1 na frase) ou jeito 2 (bumbo da B cai no começo da frase da A, detectado sozinho) 35, bumbos 35, volume 30.
  - Nível 5 (`#/niveis/5/set`): o set em ordem, carregando a próxima no deck que saiu, gravação opcional, nota de cada virada e as piores (abaixo de 90) no fim.
  - Passar de nível segue o COMECE AQUI (`levelPassed`): 5 seguidas sem SYNC (1); 3 duplas igualando em <30 s (2); 3 duplas com troca no "1" (3); os dois jeitos na mesma dupla (4); set completo sem silêncio (5).
- Testes: `tests/pasta.test.js`, `tests/niveis.test.js`, `tests/grid.test.js`; `tools/fake-folder.mjs` monta uma pasta de mentira (faixas geradas, XML com cues deslocados, pacote) para o Chrome headless; "DJ perfeito" com `nivel-1` a `nivel-5` (todos 100). O gerador ganhou `introSemBumbo` (para o nível 4).
- Observação: o cenário `livre` do DJ perfeito às vezes dá 85 quando roda logo depois de cenários pesados (CPU do headless); sozinho dá 100.

### Push 18: as músicas da pasta no resto do app

- **Prática do dia**: com a pasta conectada, um cartão "Com as suas músicas" com o primeiro nível não passado e 3 duplas (as menos treinadas ou de pior nota), com o contador "x de 3 hoje" (o COMECE AQUI pede 3 duplas por treino, cada uma 3 vezes). Lógica pura em `suggestToday` (`src/scoring/niveis.js`, testada).
- **Set (planejador)**: "Trazer da Biblioteca" com mais de 30 músicas abre o seletor para escolher uma a uma (antes trazia tudo); botão novo "Trazer o set do Nível 5".
- **Início** e **Treinos**: cartões para os Níveis. Aulas 2 e 7 explicam a pasta e os hot cues dela.
- Conferido com músicas de verdade (10 MP3 da pasta copiados só para o teste, fora do repositório, com o XML e o pacote reais): a pasta abre, os níveis montam as duplas, e a dupla 09 do Nível 1 (Ronan Portela → Spielmusik) dá 100 com o DJ perfeito; as grades dessas duas músicas caem no ataque do bumbo (4 a 8 ms na maioria dos blocos).

### Push 19: qualidade da grade, ondas de perto nos níveis, tom-palpite fora da nota

- `gridQuality` (`src/audio/grid.js`): para cada batida com bumbo forte, onde **começa** o ataque (primeiro quadro com metade do maior fluxo, numa janela de −15 a +45 ms) em relação à linha da grade. Mediana (`conf.ms`), consistência (`conf.fit`, fração a até 15 ms da mediana) e escorregão do começo ao fim (`conf.drift`). Medir o pico do fluxo enganava em bumbos com "clique" e "corpo" (dois picos, o segundo ~30 ms depois). Pacote na versão 3, refeito no computador do Francisco: só 3 das 224 ficaram com "grade duvidosa" (`fit` < 0,7, ou |ms| > 20, ou |drift| > 20): Bzo - Which way (butane remix), Blastculture - Let's Try To Sleep Now e MaXX - Out Of The Blue (esta parece acelerar de leve).
- Níveis: cartão "De perto" com as duas ondas rolando (agulha no meio, grade, "1" do compasso em laranja, começo da frase em branco, hot cues com nome), no treino da dupla e no set.
- Modo livre: tom que ainda é palpite do app não entra na nota de harmonia (pode estar errado); só tons conferidos ou das faixas geradas contam.

### Push 20: hot cues conferidos e acesso à pasta nas telas de nível

- `cueChecks` (`src/library/pasta.js`, testado): ENTRADA no 1º bumbo, PAUSA onde o bumbo some, VOLTA onde ele volta (até 2 compassos) e se o cue cai no começo da frase, no "1" do compasso ou em outro tempo. Aparece nos detalhes de cada música da Biblioteca (✓ ou ⚠).
- Pausas (sem bumbo) agora a partir de 4 compassos (antes 8): pacote na versão 4.
- Níveis: se a pasta precisa de um clique para liberar a leitura (nova visita), a tela da dupla e a do set mostram "Liberar a pasta" antes de abrir as músicas.

### Push 21: ouvir a partir do hot cue e a volta do TEMPO no nível 2

- Biblioteca → detalhes de uma música da pasta: clicar num hot cue toca 8 s a partir dele no deck 1 ("confira de ouvido"); botões "Ouvir o começo" e "Parar".
- Nível 2: depois da nota, a tela acompanha o passo 4 do roteiro (voltar o TEMPO da B devagar até o BPM original) e diz em quantos tempos você voltou (16 ou mais = devagar). Só informa; não entra na nota.

## 17/12/2026: app em branco no navegador do Francisco (Opera)

Relato: todas as abas vazias, rodapé "versão dev", pílula de modo sem texto. Isso é o `app.js` nem começando: algum módulo do app não carregou e o navegador descarta o app inteiro.

- **Causa mais provável**: o service worker antigo servia os módulos do cache primeiro (`caches.match` em todos os caches). Depois de vários deploys seguidos, o navegador podia juntar arquivos de duas versões (um módulo novo pedindo uma função que a cópia velha guardada de outro módulo não tinha). Reproduzido no Chrome headless com um `tracks.js` de versão anterior: exatamente a tela do print ("versão dev", vista vazia).
- **Conserto**:
  - `sw.js`: rede primeiro para tudo, sempre conferindo no servidor (`cache: 'no-cache'`); o cache da versão só serve offline. Instala já (`skipWaiting`), apaga os caches de outras versões e guarda a casca com `cache: 'reload'` (nunca a cópia do navegador).
  - `index.html`: um "vigia" (script comum, antes do módulo). Se o app não marcar `__flx2Booted` (primeira linha do `main()`), por erro de carregamento ou depois de 12 s com a tela vazia, ele desregistra o SW, apaga os caches, registra o SW novo e recarrega **uma vez** por sessão. Se ainda assim não subir, mostra "O app não carregou" com o botão "Consertar e recarregar" e o erro (para mandar print). Um app antigo que desenhou a tela sem erro não é recarregado.
  - `app.js`: falha dentro do `main()` mostra o erro com o mesmo botão; "Versão nova instalada" só aparece quando já havia um SW antes (não na primeira visita).
  - Por precaução, `src/views/niveis-tracker.js` virou `niveis-medida.js` (nome com "tracker" é o tipo que bloqueador de rastreadores costuma barrar). Os nomes de todos os arquivos foram conferidos contra EasyPrivacy, EasyList e EasyList Portuguese: nenhum bate.
- Decisão: não versionar as URLs dos módulos (exigiria etapa de build); o SW em "rede primeiro" + o vigia cobrem o caso.

## Registro das decisões da noite de 14 para 15/12/2026

Trabalho feito sem perguntas, um push por item. Cada decisão tomada sozinho está anotada aqui.

### Push 11: extras

- **Prática do dia** (`#/pratica`, menu "Hoje", e um cartão na tela inicial): rotina de 15 a 20 minutos montada por `src/lessons/pratica.js` a partir das aulas concluídas e do histórico: aquecimento (tour da aula 1 para quem começa; senão Onde fica? se estiver fraco ou esquecido, ou Camelot rápido), foco (treino principal do primeiro módulo não concluído), ponto fraco (pior média recente; senão o treino mais esquecido), fechamento (modo livre depois da aula 6; antes, o quiz com a menor nota) e, se faltar tempo, mais uma rodada do foco um nível acima ou o treino da próxima aula. O nível sugerido sobe quando a melhor nota no nível atual passa de 85. Treinos feitos hoje são marcados sozinhos.
- **Glossário** (`#/glossario`, link no rodapé): 48 termos (49 desde o push 13) em `content/glossario.json`, com busca sem acento.
- **Novidades** (`#/novidades`, link no rodapé com uma bolinha laranja quando há novidade não vista): `content/novidades.md`, uma seção por atualização.
- **Backup**: o de Progresso já existia (localStorage: progresso, ajustes, mapa, layout, planejador). Agora inclui, se você marcar, a análise das faixas da Biblioteca (sem o áudio); ao restaurar, as faixas voltam como "só a análise" se o arquivo não estiver no navegador.
- A tabela de aulas em Progresso usa a mesma regra de módulo concluído da tela de aulas.

### Push 10: Fase 3

- **Aulas 10 e 11** com quiz. A aula 10 marca com ⚠ a gravação do rekordbox (o manual da FLX2 não fala dela).
- **Gravação do modo livre** (MediaRecorder no master, depois do limitador): liga junto com a sessão (opção "gravar a sessão"). No relatório, clicar numa transição ou num erro toca o trecho (o deslocamento entre o começo da sessão e o da gravação é compensado). Dá para baixar em .webm. Fica só na memória do navegador.
- **Pista virtual** (`src/scoring/pista.js`): medidor de 0 a 100 com as regras mostradas na tela (transição soma (nota − 60) ÷ 4; BPM subindo até 3% +2; caindo > 3% ou pulando > 6% −3; silêncio −8 e −2/s; limitador −0,5/s; faixa sozinha sobe até 65 e cansa depois de 4 min). A tela diz que é uma mecânica de jogo. O relatório mostra a curva.
- **Modo Coach** (`#/coach`): só escuta a FLX2 (não toca som, não mexe nos LEDs). Avisos quando a situação dura 1,5 s (graves somados; fader e EQ no máximo no mesmo canal) ou na hora (crossfader todo para um lado enquanto o fader do outro canal sobe); o mesmo aviso não repete antes de 10 s. Conta os BEAT SYNC. Relatório no fim, com download em texto. ⚠ Os avisos são palpites pela posição dos controles: o app não sabe o que o rekordbox está tocando.
- **LEDs via MIDI-OUT**: as mensagens estão na lista oficial (coluna MIDI-OUT: a mesma nota da entrada, 0x7F acende, 0x00 apaga; "track load" no canal 16). Implementado em `src/midi/leds.js` + `led-sync.js`: PLAY aceso tocando, CUE aceso parado, BEAT SYNC com o SYNC ligado, pads conforme o modo (hot cues marcados, loop ativo, Pad FX segurado) e os destaques dos treinos. Só manda o que mudou. Opção em Controladora (ligada por padrão). ⚠ O jeito de acender é do app, não é cópia do rekordbox.

### Push 9: módulo 9 (montagem de set)

- **Aula 9** com quiz.
- **Planejador de set** (`#/planejador`, menu "Set"): faixas à mão, por **CSV** (separador detectado; colunas em português ou inglês; tom em nome clássico ou Camelot), pelo **XML do rekordbox** (coleção e playlists, inclusive dentro de pastas) ou da **Biblioteca**. Nota de cada passagem (`src/scoring/set.js`: BPM até 40 pontos, tom até 35, energia até 25), nota da ordem (menos 10 se o pico de energia vier no primeiro terço), curva de energia e BPM, **sugestão de ordem** (busca em feixe) e exportação em CSV. A lista fica salva no navegador.
- ⚠ **XML do rekordbox**: implementado pelo formato conhecido (`DJ_PLAYLISTS` > `COLLECTION` > `TRACK` com `TrackID`, `Name`, `Artist`, `AverageBpm`, `Tonality`, `Location`; `PLAYLISTS` > `NODE` Type 1 com `TRACK Key`). Não tive um export real para conferir. A **exportação de volta** (uma playlist nova com as faixas na ordem, reaproveitando a linha `TRACK` da coleção com o caminho do arquivo) é experimental: os cues e a grade (TEMPO, POSITION_MARK) não vão junto; o rekordbox deve achar as faixas pelo caminho.
- **Monte a ordem**: lista embaralhada gerada com uma boa ordem escondida (tons vizinhos, BPM subindo devagar, energia crescendo). A nota compara a sua ordem com a melhor que o app acha. Dá para reordenar com o jog do deck 1 e o pad 1 (pega e solta).
- A energia não vem do rekordbox: o aluno preenche (1 a 5).

### Push 8: módulo 8 (mixagem harmônica)

- **Aula 8** com quiz e uma **roda Camelot interativa** (diretiva `[[roda]]` no Markdown; `src/ui/camelot-wheel.js`). Fatos de rekordbox que não consegui confirmar ficaram com ⚠ (formato de exibição do tom; onde liga o master tempo).
- **Combina ou briga?**: o gerador ganhou `planHarmony` (acordes e baixo num tom Camelot; menor i–VI–III–VII, maior I–V–vi–IV) e `mergePlans`. Cada rodada toca A, B e os dois juntos; resposta pelos botões, pads 1/2 ou teclas 1/2. Nível 3 traz casos difíceis (±2, semitom, letra trocada). A explicação de cada resposta vem de `relation()`.
- **Camelot rápido**: 12 perguntas cronometradas (maior/menor, relativo, um passo, o que combina e, no nível 3, o tom depois de acelerar 6%). Certa = 70 + até 30 pela rapidez.
- `CAMELOT_PC` (nota de cada código) foi conferido por teste contra a tabela do gerador e contra a regra das quintas.

### Push 7: módulo 7 (performance pads)

- **Aula 7** com quiz. Fatos dos pads tirados do manual (seção rekordbox para Mac/Windows): modos pelos pads 1–4 depois de SHIFT + BEAT SYNC; SHIFT + pad apaga hot cue; Beat Loop 1/4, 1/2, 1, 2, 4, 8, 16, 32 tempos; Pad FX segurando (o manual chama os efeitos de "Effect A–P", então a aula marca ⚠ para conferir no rekordbox).
- **Hot cue no tempo**: hot cues prontos nos pads 1–4 (groove, breakdown, drop, outro). 8 pedidos; o alvo é o "1" do próximo compasso (nível 3: próximo bloco de 4 compassos). O erro é medido no relógio de áudio (instante ouvido do toque, já com a calibração) contra o instante do "1", então o pulo do hot cue não atrapalha a medida.
- **Loop no tempo**: 5 rodadas com entrada e saída (10 medidas); a saída certa é o "1" depois das voltas pedidas.
- Nota pela precisão (`precisionScore`): 100 até 15 ms, 0 a partir de 120 ms; toque perdido ou pad errado = 0.
- **Mudança no motor**: o Beat Loop agora encaixa no tempo seguinte se você apertar até 1/4 de tempo antes dele (como um quantize). Antes ele voltava para o tempo anterior.
- O treino acende (fraco) os pads com hot cue na FLX2 virtual.

### Push 6: Transição por técnica + Pad FX no motor de áudio

- **Pad FX do app** (`src/audio/padfx.js`): segurar o pad liga o efeito, soltar desliga. Pads 1–3 Echo (1/2, 1 e 2 tempos), 4 Roll 1/4 com "slip" (ao soltar, volta para onde a música estaria), 5 filtro passa-baixa, 6 passa-alta, 7–8 Trans (corta o som em 1/4 e 1/8 de tempo, alinhado à grade). O echo é pós-fader e volta direto na saída do canal: abaixar o fader ou pausar deixa o eco sumir sozinho (é o "echo out"). ⚠ No rekordbox os efeitos de cada pad dependem da versão; a aula avisa.
- O modo Sampler continua sem som no app (aviso na tela).
- **Transição por técnica** (`src/drills/transicao-tecnica.js`, nota em `src/scoring/tecnicas.js`): as faixas já vêm sincronizadas e alinhadas na frase; o "1" da mixagem é o começo do outro da faixa que sai.
  - Blend longo (32 tempos): entrada perto do "1", pelo menos 16 tempos juntos, graves nunca somados, troca no começo de um bloco de 8, saída até o fim, fader da nova em cima.
  - Filtro (16 tempos): CFX do canal 1 girado pelo menos 0,3 do centro e aos poucos (≥ 4 tempos), graves, saída e CFX do canal 2 neutro no fim.
  - Echo out: echo ligado nos 4 tempos antes do "1", corte no "1" (±0,5 tempo), nova no "1" (±1) e no máximo 2 tempos das duas juntas.
  - Loop e corte: loop no deck 1 antes do corte, começando no "1" de um compasso, corte e entrada no "1" (±0,5) e corte seco (≤ 1 tempo entre as duas).
- No simulado, o treino coloca os pads do deck 1 no modo certo; com a FLX2, avisa se os pads estiverem em outro modo.
- **Decisão**: a audibilidade usa fader × crossfader (curva do app), então dá para cortar pelo crossfader também.

### Push 5: modo livre completo (Fase 2, bloco 3)

- **Frase** (por transição): (1) alinhamento das frases das duas faixas durante a mixagem (mediana da diferença de posição, módulo 32 tempos; tolerância 1,5 tempo) e (2) a nova entrou no começo de um bloco de 8 tempos da faixa que já tocava. Nas faixas próprias, as frases contam a partir do "1" marcado na grade (⚠ isso supõe que o primeiro "1" é começo de frase).
- **Harmonia**: com os dois tons conhecidos (faixas geradas sempre; faixas próprias se você preencher o tom), compara pela roda Camelot. Como o app não tem master tempo, o tom efetivo muda com a velocidade: cada semitom anda 7 casas na roda; abaixo de 3/4 de semitom (uns 4,5%) o tom é mantido. Faixas geradas novas saem num tom compatível com o outro deck (opção na tela).
- **Pesos em JSON**: `src/scoring/livre-pesos.json` (o teste garante que é igual ao padrão do código) e editor em Ajustes → Pesos do modo livre (salvo só no navegador).
- **Relatório da sessão** (`src/ui/session-report.js`): linha do tempo com as transições (cor pela nota) e os erros (sincronia, graves, volume, silêncio, frase, harmonia) marcados no começo de cada ocorrência; clicar mostra o detalhe. O gancho `onSeek` fica pronto para a gravação da Fase 3.
- **Desafios** (`src/scoring/challenges.js`): 5 transições em 10 min; só filtro e fader (nenhum movimento de EQ); sem SYNC (3 transições ≥ 70); de 120 para 128 BPM sem salto (nenhuma mudança > 1,5% em 2 s numa faixa tocando sozinha). O progresso aparece durante a sessão.
- **Ranking**: duas colunas, "de ouvido" e "com SYNC", com o modo (controladora/simulado) marcado em cada sessão.
- **Bug corrigido** durante o teste: a escolha do tom compatível sorteava de novo a cada comparação e às vezes não achava nada.

### Push 4: faixas próprias (Fase 2, bloco 2)

- **Biblioteca** (`#/biblioteca`): arrastar e soltar (ou escolher) arquivos de áudio. O navegador decodifica, o app calcula BPM e um palpite do "1" (`detectBpm` em `src/audio/analysis.js`: envelope de ataques no grave, autocorrelação e busca fina "em pente"; o "1" é o tempo do compasso com mais ataques fora do grave, onde caem pratos e trocas de acorde). Em faixas geradas pelo app, o erro ficou abaixo de 0,02 BPM e 10 ms, com o "1" certo mesmo com anacruse.
- **Tudo local**: análise e (opcional, ligado por padrão) o próprio arquivo ficam no IndexedDB do navegador (`src/library/db.js`). Não existe envio para lugar nenhum. A tela mostra o espaço usado.
- **Editor de grade** (`src/ui/grid-editor.js`): forma de onda com a grade, BPM com ±0,01/0,1/1, ÷2, ×2, tap tempo (pad 1/espaço), "Marcar o 1" (pad 2), ±5 ms, ±1 tempo, atalhos para o meio e o fim da faixa e clique na grade. "Salvar grade conferida" marca a faixa como pronta.
- **Tom e energia**: o app não detecta tom (⚠ precisaria de um analisador de tom; decisão: o aluno copia o tom do rekordbox, em notação Camelot). Energia de 1 a 5 é manual e vai servir ao planejador de set.
- **Onde as faixas próprias entram**: no **modo livre** (seletor "Minhas faixas" em cada deck; marcas de frase a cada 32 tempos a partir do "1") e no **Beatmatch de ouvido** ("Minhas faixas (grade conferida)": o deck 2 recebe um desvio fixo para chegar ao desafio do nível). Os outros treinos dependem de saber a estrutura da faixa (frases, seções), então continuam com faixas geradas. (Desde o push 15, Segura a deriva e Volume igual também aceitam as suas.)
- **Correção**: o SYNC do app agora considera a deriva do deck ao igualar o BPM.

### Push 3: quizzes das aulas 1–6, módulo concluído, Grade certa e Ache a seção

- **Quiz**: um JSON por aula em `content/quizzes/` (6 a 7 perguntas, com explicação). As opções são embaralhadas a cada tentativa; a melhor nota fica salva na aula. O quiz **não** entra na regra de módulo concluído (o SPEC pede só checklist + meta), mas aparece na lista de aulas.
- **Módulo concluído** (`src/lessons/progress.js`): checklist todo marcado + meta do treino principal. Agora é recalculado a partir do histórico (antes só atualizava ao abrir a aula). A página da aula diz o que falta; nada fica bloqueado.
- **Grade certa** (módulo 2, treino principal da aula 2, meta 70): BPM no tap tempo (ajuste linear dos toques, `src/audio/analysis.js`), ajuste fino (±0,1, ±1, ÷2, ×2, campo numérico), "Marcar o 1" e ajuste de ±5 ms e ±1 tempo, forma de onda com a grade (`src/ui/waveform.js`) e clique opcional na grade do aluno. Nota: BPM 50, fase 35, compasso certo 15. Níveis: BPM inteiro e começando no "1"; BPM quebrado (x,5) com anacruse de 1 a 3 tempos; sem forma de onda.
- **Ache a seção** (módulo 3): arranjo novo no gerador (`structure: 'arranjo'`: intro, groove, breakdown, build-up, drop, outro). Nível 3 pede o pad de cada parte (1 groove, 2 breakdown, 3 build-up, 4 drop, 5 outro). A aula 3 continua com Conte a frase como treino principal.
- **Gerador**: opções `pickupBeats` (anacruse), `leadSec` (silêncio no começo) e `sectionCrash`.
- Decisão: na Grade certa o deck é carregado com uma grade falsa (120 BPM, começo em 0) para não entregar a resposta; a verdadeira só existe dentro do treino (e em `window.__flx2.debug`, para o DJ perfeito).

### Push 2: FLX2 virtual com a cara da real + mapa MIDI oficial

- **Fontes**: consegui baixar o manual (DRI1917A) e a lista oficial de MIDI. As posições vêm do desenho "Top panel" do manual, medido sobre uma grade; a proporção do desenho bate com as medidas oficiais (383,2 × 208 mm). Ficaram em `referencias/` (fora do git).
- **O que mudou de lugar** em relação ao layout antigo: o TEMPO fica à **direita** de cada deck (não na beirada esquerda); SHIFT fica acima do CUE, à esquerda; BEAT SYNC fica acima dos pads, à direita; os pads ficam embaixo do jog, ao lado de CUE e PLAY; no mixer, os CUE de fone ficam no centro (botões "1" e "2"), não embaixo de cada coluna.
- **Novos controles**: MASTER LEVEL e HEADPHONES LEVEL (lateral esquerda). O MASTER LEVEL controla o volume do app (⚠ se o hardware também atenuar a saída, o efeito soma; conferir).
- **Jog com topo e borda**: na virtual, arrastar no meio = topo (com toque), arrastar na borda ou usar a roda do mouse = borda. SHIFT + topo = search.
- **Modo dos pads**: aparece no rótulo impresso acima do pad que escolhe o modo (HOT CUE, PAD FX, LOOP, SAMPLER) e os pads 1–4 piscam durante a escolha. ⚠ Na real, conferir como a FLX2 mostra o modo.
- **Decisão**: corrigi o mapa MIDI neste mesmo push (não estava na lista da noite), porque a lista oficial apareceu junto com o manual e corrigia valores marcados como "convenção".
- **Bug achado**: a tela inicial mostrava "null" embaixo dos cartões. As telas agora ignoram itens vazios, e o smoke test procura "null/undefined/NaN" na tela.

### Push 1: correção da Transição guiada + smoke test

- **Bug**: abrindo a Transição guiada direto (sem outro treino antes), o mount chamava `values()`, que lia `engine.deck(1).faderValue` antes de os decks existirem. Agora `values()` usa a posição dos controles (`valueOf`) enquanto o motor de áudio não começou.
- **Smoke test** (`tools/smoke.mjs`): abre cada tela, aula e treino numa página nova e falha com erro de JS, tela vazia ou treino sem botão para começar. Telas que ainda não existem aparecem como "ainda não existe" sem falhar.
- **DJ perfeito** (`tools/perfect-dj.mjs` + `tools/perfect-dj-scenarios.mjs`): um roteiro por treino; exige nota ≥ 90 (Conte a frase ≥ 80, porque o toque sai pelo relógio do navegador e tem ~20 ms de jitter no headless).
- Decisão: o Playwright **não** entra no `package.json` nem no CI (o projeto continua com zero dependências). Os scripts tentam `import('playwright')` e aceitam `PLAYWRIGHT_MODULE`/`CHROME_PATH`.
- `window.__flx2.controlValue(id)` foi adicionado para os scripts lerem a posição de um controle.

## Mapa MIDI: conferido na lista oficial

A lista oficial (`DDJ-FLX2 List of MIDI Messages`, E1) foi lida inteira em 15/12/2026 (cópia local em `referencias/`, fora do git). **Todas as entradas de `src/midi/flx2-map.json` agora são `oficial`.** O que a lista trouxe de novo:

- **Jog**: por cima manda CC 34 (modo Vinyl ligado, o padrão) ou CC 35 (Vinyl desligado); SHIFT + por cima manda CC 41 (search); pela borda, CC 33. O topo é sensível ao toque: nota 54 (SHIFT: nota 103).
- **TEMPO**: CC 0/32; 0 = lado "−" (em cima), 127 = lado "+" (embaixo).
- **SHIFT + BEAT SYNC**: nota 92 (liga a escolha do modo). Durante a escolha, os pads 1–4 mandam notas 0, 5, 1 e 3 no canal do deck. BEAT SYNC segurado 1 s manda a nota 42 (ignorada).
- **SHIFT + CUE de fone** (nota 8), **SHIFT + MASTER CUE** (canal 7, nota 0), **SHIFT + SMART FADER** (canal 7, nota 9).
- **MASTER LEVEL** (canal 7, CC 8/40) e **HEADPHONES LEVEL** (canal 7, CC 13/45), na lateral esquerda: agora são controles do app.
- **LEDs (MIDI-OUT)**: os botões e pads acendem com a mesma nota que mandam (0x7F acende, 0x00 apaga); "track load" no canal 16, notas 0 e 1; modo Vinyl pela nota 23 no canal do deck. Usado no push da Fase 3.

O **Assistente de mapeamento** continua lá para corrigir qualquer diferença da sua unidade.

## Desvios do SPEC (decisões tomadas)

- **Layout da FLX2 virtual segue o desenho "Top panel" do manual** (página 12), medido sobre uma grade. Cores e acabamento não estão no manual (⚠). "Controladora → Ajustar layout" continua disponível; ajustes salvos com o layout antigo são ignorados (campo `_v`).
- **Seleção do modo dos pads**: na FLX2 virtual, SHIFT + BEAT SYNC e depois os pads 1–4 trocam o modo, como no hardware. Na FLX2 real, o modo é deduzido pela faixa de notas que os pads mandam.
- **Pads no app**: os quatro modos (Hot Cue, Pad FX, Beat Loop e Sampler) funcionam no motor de áudio.
- **Calibração de latência** foi incluída na Fase 1 (Ajustes), porque os treinos de tempo dependem dela.
- **Treino Beatmatch** exige o TEMPO do deck 2 no centro antes de começar (no simulado, o app centraliza sozinho).
- **No treino Beatmatch**, o mixer fica fixo (os dois decks audíveis) e só tempo, jog e transporte do deck 2 respondem.

## Limitações conhecidas

- **Sem master tempo (keylock)**: mudar o tempo muda também o tom, como no vinil.
- **Sem pré-escuta separada no fone**: tudo sai na mesma saída estéreo. A saída pode ser escolhida em Ajustes (`setSinkId`), mas o roteamento de 4 canais (master + fone) ainda não foi feito.
- **Política de autoplay**: o áudio só começa depois de um clique ou tecla na página. Mexer na FLX2 não conta como gesto; o app avisa com um toast.
- **Scratch**: o app faz scratch pelo topo do jog, mas em grãos de 25 ms; não tem o som "contínuo" do rekordbox e não tem o modo "Slip". A sensibilidade com a FLX2 real precisa ser ajustada (⚠).
- **Tom das faixas próprias**: o app dá um palpite ao importar (método de croma clássico). Confunde o relativo maior/menor e às vezes tons vizinhos; o do rekordbox é mais confiável.
- **Modo livre**: a nota de frase supõe frases de 32 tempos a partir do começo de frase da faixa (nas músicas da pasta, o que a análise achou; nas soltas, o primeiro "1").
- **Pasta de músicas**: precisa do Chrome ou Edge para ficar guardada (File System Access); em outros navegadores, escolher a pasta a cada visita. A análise da grade supõe BPM constante (música que acelera escorrega; o app marca "grade duvidosa"). O começo da frase e o "1" vêm de entradas/saídas do bumbo e mudanças de som: confira de ouvido quando a nota de frase parecer injusta.
- **Atualização**: o app sempre busca a versão do servidor (rede primeiro); offline, usa a última versão guardada. Se um deploy acontecer com o app aberto, aparece "Versão nova instalada" e é só recarregar quando quiser.
- **Níveis**: a nota mede o que dá para medir (hora da entrada, fase, fader, LOW). A subida do volume conta pelo fader do canal (com a FLX2, o fader físico).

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

## Fase 3: situação

| Item | Situação |
|---|---|
| Modo Coach | Pronto (testado com a FLX2 virtual; falta testar com o rekordbox aberto) |
| LEDs via MIDI-OUT | Pronto (mensagens da lista oficial; testado com uma saída MIDI falsa) |
| Gravação do modo livre com erros marcados | Pronto |
| Pista virtual | Pronto |
| Aulas 10 e 11 e quizzes | Pronto |

## Próximos passos sugeridos

1. Rodar o roteiro de `TESTES-MANUAIS.md` com a FLX2 (principalmente §20 a §23: scratch, tom, pasta e Níveis) e corrigir o que aparecer.
1. Conferir no rekordbox se o `HotCues - grade conferida.xml` deixa os hot cues em cima da batida (diferença de leitura de MP3 entre rekordbox e navegador).
2. Fase 2: blocos 2, 3 e 4 da tabela acima.
3. Testar o Modo Coach com o rekordbox aberto (macOS e Windows com o Windows MIDI Services).
