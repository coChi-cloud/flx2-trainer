# Testes manuais com a FLX2

Roteiro curto para rodar com o hardware. Anote o que falhar. Para cada falha, copie o log do **Monitor MIDI** (Controladora → Copiar log) e cole no Claude Code junto com a descrição.

## 1. Conexão (5 min)

- [ ] Abrir o app no Chrome ou no Edge com a FLX2 plugada. Clicar em "Conectar a FLX2" e permitir o MIDI.
- [ ] O selo no topo mostra **"Com controladora"**.
- [ ] Desplugar o cabo: o selo volta para **"Simulado"** e aparece um aviso. Plugar de novo: volta sozinho.
- [ ] No Windows, com o rekordbox aberto: o app mostra "porta ocupada" (sistemas sem Windows MIDI Services) ou funciona junto. Anotar qual dos dois aconteceu.

## 2. Mapa MIDI (5–10 min)

- [ ] Controladora → **Assistente de mapeamento** → Começar. Seguir todos os passos.
- [ ] Anotar quantos controles foram "corrigidos" e exportar o mapa (botão "Exportar mapa").
- [ ] Mexer em cada controle e conferir no Monitor MIDI que nenhum aparece como **SEM MAPA**.
- [ ] TEMPO: empurrar para cima deve deixar a música **mais lenta** (padrão Pioneer). Se for o contrário, desmarcar a opção em Ajustes.
- [ ] Pads: trocar o modo na FLX2 (SHIFT + BEAT SYNC e depois os pads 1–4) e conferir se o selo "Pads: …" da FLX2 virtual acompanha.

## 3. Layout da FLX2 virtual (5 min)

- [ ] Comparar a FLX2 virtual com a real. Em "Ajustar layout", arrastar o que estiver fora do lugar.
- [ ] Copiar o layout (JSON) e guardar para o Claude Code atualizar `src/controls.js`.

## 4. Áudio e latência (3 min)

- [ ] Clicar uma vez na página (libera o áudio) e entrar no Modo livre: ouvir as duas faixas.
- [ ] Ajustes → Saída de áudio: escolher a saída da FLX2 e conferir se o som sai pela saída MASTER dela.
- [ ] Ajustes → Calibração: fazer com os pads da FLX2. Anotar o valor em ms.

## 5. Treinos (10 min)

- [ ] **Onde fica?** nível 1 e nível 3 (no 3, a FLX2 virtual some e você olha só para a real).
- [ ] **Conte a frase** nível 1, frases de 16: os toques nos pads da FLX2 devem dar erro médio abaixo de ~60 ms depois da calibração.
- [ ] **Beatmatch** nível 1: o TEMPO e o JOG do deck 2 da FLX2 devem responder suavemente (sem degraus audíveis no tempo).

## 6. Modo livre (5 min)

- [ ] Iniciar sessão, fazer duas transições usando fader, LOW e crossfader da FLX2.
- [ ] Conferir se cada transição aparece com nota e motivo, e se a sessão encerrada aparece em Progresso.
- [ ] Testar CUE (marcar e prévia segurando), PLAY durante a prévia, hot cues e beat loop nos pads.

## 7. Treinos da Fase 2, bloco 1 (10 min)

- [ ] **Segura a deriva** nível 1: com a FLX2, os bumbos se separam aos poucos e o JOG do deck 2 traz de volta; o TEMPO do deck 2 para a deriva.
- [ ] **Troca de graves** nível 1: antes de começar, o app pede o LOW do canal 1 no meio e o do canal 2 cortado; a lista some quando estiver certo. Girar os dois LOW no "AGORA!" dá nota alta.
- [ ] **Volume igual**: com o crossfader dá para ouvir só um deck de cada vez; o fader do canal 2 muda o volume.
- [ ] **Transição guiada**: abrir o treino direto pelo link (sem rodar outro antes): o nível, o botão Começar e os 4 passos aparecem. O app pede fader 1 em cima, fader 2 embaixo, LOW 1 no meio e LOW 2 cortado; seguindo o roteiro, a nota passa de 80.
- [ ] Aulas 4, 5 e 6 abrem com o checklist e os cartões dos treinos.

## 8. Deploy e atualização (depois do primeiro push)

- [ ] A aba Actions mostra o workflow verde.
- [ ] O app abre em `https://SEU_USUARIO.github.io/flx2-trainer/` e a versão aparece no rodapé.
- [ ] Fazer qualquer commit pequeno, esperar o deploy e reabrir o app: deve aparecer **"Nova versão disponível — atualizar"**.

## 9. FLX2 virtual x FLX2 real (5 min)

Coloque a FLX2 ao lado da tela, em Controladora, e compare. Anote o que estiver diferente (ou ajuste em "Ajustar layout" e exporte o JSON).

- [ ] **Proporção e posições**: jog em cima; SHIFT, CUE e PLAY à esquerda; pads embaixo do jog; BEAT SYNC acima dos pads, à direita; TEMPO na ponta direita de cada deck (também no deck 2).
- [ ] **Mixer**: HI, MID, LOW e CFX de cima para baixo; MASTER CUE e os CUE de fone 1 e 2 no centro; SMART FADER entre os faders; crossfader embaixo.
- [ ] **Cores e acabamento** (⚠ não estão no manual): corpo preto, jog com borda texturizada, pads quadrados escuros, LEDs laranja. Anote a cor real dos LEDs dos pads e dos botões.
- [ ] **Lateral esquerda**: saída MASTER com o knob MASTER LEVEL e saída de fone com o HEADPHONES LEVEL, nessa ordem de cima para baixo.
- [ ] **Jog**: girar por cima e pela borda acende o jog na virtual; com a música parada, por cima procura um ponto; SHIFT + por cima avança rápido.
- [ ] **MASTER LEVEL**: girar muda o volume no app. Se o volume cair "demais" (o hardware também atenua), anote: o app deixa de aplicar.
- [ ] **Modo dos pads**: SHIFT + BEAT SYNC faz os pads 1–4 piscarem na virtual; apertar o pad 2 deixa "PAD FX" laranja. Na real, anote como a FLX2 mostra o modo.
- [ ] **Testador** (`teste-flx2.html`): agora com MASTER LEVEL e HEADPHONES LEVEL; todos os itens devem bater com "oficial".

## 10. Grade certa, Ache a seção e quizzes (10 min)

- [ ] **Grade certa** nível 1: com a FLX2, o pad 1 é o tap tempo e o pad 2 marca o "1". O BPM aparece depois de 4 toques e fica estável com 8 ou mais.
- [ ] **Grade certa**: o PLAY e o CUE do deck 1 da FLX2 tocam e voltam a faixa; o TEMPO e os outros pads não mexem no som.
- [ ] **Grade certa** nível 3: ligar "Clique na minha grade" e conferir se o clique soa junto com o bumbo quando a grade está certa.
- [ ] **Ache a seção** nível 3: pads 1 a 5 da FLX2 = groove, breakdown, build-up, drop, outro.
- [ ] **Quiz** de uma aula: responder, corrigir e ver a nota na lista de aulas.
- [ ] Uma aula com checklist marcado e meta atingida aparece como "concluída" na lista sem precisar reabrir a aula.

## 11. Faixas próprias (10 min)

- [ ] **Biblioteca**: arrastar 3 músicas suas (MP3 ou WAV). O BPM calculado deve bater com o do rekordbox (ou dar o dobro/metade; corrija com ×2/÷2).
- [ ] **Conferir a grade** de uma faixa: as linhas laranja caem no bumbo do "1" no começo, no meio e perto do fim. Se o "1" estiver em outro tempo, use "1 tempo ►". Salve.
- [ ] Com a FLX2: no editor, o PLAY do deck 1 toca, o pad 1 é o tap tempo e o pad 2 marca o "1".
- [ ] Fechar e abrir o navegador: as faixas continuam na Biblioteca e abrem sem arrastar de novo.
- [ ] **Modo livre**: escolher uma faixa sua em cada deck e fazer uma transição. O medidor de fase deve ficar no centro quando os bumbos estão juntos.
- [ ] **Beatmatch** com "Minhas faixas": o deck 2 começa fora de BPM e fora de fase; dá para acertar com o TEMPO e o JOG.
- [ ] Anotar quanto tempo leva para analisar uma música de 6 minutos.

## 12. Modo livre completo (10 min)

- [ ] Iniciar uma sessão com o desafio "Sem SYNC" e fazer 3 transições com a FLX2: a linha do desafio mostra o progresso.
- [ ] Fazer uma transição de propósito com os dois LOW abertos: no fim, a linha do tempo mostra o marcador laranja de "Graves" e o clique mostra o detalhe.
- [ ] Soltar a faixa nova no meio de uma frase: a transição perde pontos de "frase".
- [ ] Mexer no EQ durante o desafio "Só filtro e fader": o desafio falha.
- [ ] Encerrar a sessão: o ranking separa "de ouvido" e "com SYNC".
- [ ] Ajustes → Pesos do modo livre: mudar "graves.porTempo" para 5, salvar, e conferir que a nota de graves somados cai mais.

## 13. Pad FX e Transição por técnica (10 min)

- [ ] Na FLX2: SHIFT + BEAT SYNC e pad 2 (modo Pad FX). Segurar os pads 1 a 8 do deck 1 com a música tocando: echo, roll, filtros e trans funcionam e param ao soltar.
- [ ] Echo out: segurar o pad 2 e abaixar o fader do canal 1: o eco continua sumindo sozinho.
- [ ] **Transição por técnica**, as quatro técnicas no nível 1, com a FLX2. No echo out e no loop e corte, conferir que o aviso aparece se os pads estiverem no modo errado.
- [ ] Anotar se o Roll (pad 4) volta para o lugar certo da música ao soltar.

## 14. Módulo 7 — pads (10 min)

- [ ] Aula 7: conferir na FLX2 os nomes impressos acima dos pads 1–4 e a troca de modo.
- [ ] **Hot cue no tempo** com a FLX2 (modo Hot Cue): os pads 1–4 pulam para o ponto certo. Erro médio abaixo de ~40 ms depois da calibração.
- [ ] **Loop no tempo** com a FLX2 (modo Beat Loop): pad 5 = loop de 4 tempos, apertar de novo solta.
- [ ] Se todos os toques vierem atrasados ou adiantados por um valor parecido, refazer a calibração em Ajustes e repetir.

## 15. Módulo 8 — harmonia (5 min)

- [ ] **Combina ou briga?** nível 2: com fone ou caixa, os pares que "brigam" soam desafinados quando tocam juntos. Responder com os pads 1 e 2 da FLX2.
- [ ] **Camelot rápido**: responder com os pads 1 a 4 da FLX2.
- [ ] Aula 8: conferir no rekordbox como ele mostra o tom (nome ou número e letra) e anotar onde liga o master tempo.

## 16. Módulo 9 — set (10 min)

- [ ] **XML do rekordbox (importante)**: no rekordbox, exportar a coleção em xml e importar no Planejador de set. Conferir: nomes, BPM, tons e as playlists (inclusive dentro de pastas). Se algo vier errado, guarde o XML (sem músicas, só o arquivo) para corrigir o leitor.
- [ ] **Exportar XML** de volta e importar no rekordbox (pela árvore "rekordbox xml" nas preferências/visualização da sua versão ⚠). A playlist nova aparece com as faixas na ordem?
- [ ] **CSV**: exportar uma planilha simples (Título, Artista, BPM, Tom, Energia) e importar.
- [ ] **Monte a ordem** com o jog e o pad 1 do deck 1 da FLX2.

## 17. Fase 3 (15 min)

- [ ] **LEDs**: com a FLX2 conectada, abrir o treino Hot cue no tempo: os pads 1 a 4 do deck 1 acendem; PLAY acende tocando; CUE acende parado. Em Controladora dá para desligar os LEDs.
- [ ] Anotar se a mensagem "track load" (canal 16) acende alguma coisa na FLX2 quando uma faixa carrega.
- [ ] **Gravação**: sessão no modo livre com "gravar a sessão" ligado; no fim, a gravação toca e clicar num erro da linha do tempo pula para o trecho certo.
- [ ] **Pista virtual**: o medidor sobe com uma transição limpa e cai com silêncio.
- [ ] **Modo Coach** com o rekordbox aberto: o app consegue abrir a FLX2 ao mesmo tempo? (macOS; no Windows só com o Windows MIDI Services). Somar os graves de propósito e ver o aviso.
- [ ] No Modo Coach, os LEDs não devem piscar diferente do que o rekordbox manda.

## 18. Extras (5 min)

- [ ] **Hoje** (Prática do dia): a rotina faz sentido para o ponto em que você está? Depois de fazer um treino, ele aparece marcado ao voltar.
- [ ] **Glossário**: procurar "jog" e "fase".
- [ ] **Novidades**: a bolinha laranja some depois de abrir a tela.
- [ ] **Backup** com a Biblioteca: exportar, abrir o app em outro navegador (ou janela anônima), importar e conferir o progresso e as faixas ("só a análise").

## 19. Sampler (2 min)

- [ ] SHIFT + BEAT SYNC e pad 4 (modo Sampler). Os 8 pads do deck 1 e os 8 do deck 2 tocam sons diferentes; apertar de novo recomeça; SHIFT + pad para. O pad fica aceso enquanto o som toca.

## 20. Scratch no jog (5 min)

1. Ajustes → Jog e scratch: deixe o **Modo Vinyl** ligado. Conecte a FLX2.
2. Modo livre, deck 1 tocando. Encoste a mão no topo do jog: a música deve parar na hora.
3. Gire o topo para a frente e para trás: deve sair som de scratch, nos dois sentidos. Solte: a música volta a tocar de onde o prato ficou.
4. Anote se o scratch está rápido ou lento demais para o giro da mão e ajuste a **Sensibilidade do scratch** até soar natural. Anote o valor que ficou bom (para virar o padrão).
5. SHIFT + girar o topo: deve avançar/voltar rápido (search), sem parar a música.
6. Girar pela borda: continua empurrando/segurando, sem scratch.
7. Desligue o Modo Vinyl em Ajustes e repita o passo 2: a música não para e o topo só empurra/segura. Confira na tela "Controladora" (ou no teste-flx2.html) se o giro por cima passou a chegar pelo CC 35.
8. Ligue de novo e confira que volta a chegar pelo CC 34.

## 21. Palpite de tom das suas músicas (10 min)

1. Escolha umas 10 músicas suas que já tenham o tom analisado no rekordbox (de preferência house e techno).
2. Arraste para a Biblioteca. Cada faixa deve aparecer com um tom e a etiqueta "palpite do app".
3. Para cada uma, compare com o rekordbox e anote: igual, relativo (mesmo número, outra letra), vizinho (±1 na roda) ou errado.
4. Para as erradas, anote a confiança que o app mostrou (boa, média, baixa). Se as erradas forem quase todas "baixa", a etiqueta está ajudando.
5. Mande a contagem (ex.: 6 iguais, 2 relativos, 1 vizinho, 1 errado) junto com os nomes das erradas.
6. Se você tinha faixas na Biblioteca antes desta versão: deve aparecer o botão "Detectar o tom" nelas (ou "Detectar o tom das N faixas"). O tom que você tinha copiado do rekordbox não pode mudar.

## 22. Suas músicas em Segura a deriva e Volume igual (10 min)

1. Tenha pelo menos duas músicas na Biblioteca com a grade conferida e BPM parecido (até 5% de diferença).
2. Treinos → Segura a deriva → "Minhas faixas (grade conferida)" → Começar. As duas devem começar encaixadas (bumbos juntos), no mesmo BPM. Depois de uns 5 s, o deck 2 escorrega; corrija com o TEMPO e o JOG (pela borda) do deck 2 até o fim. A nota deve fazer sentido com o que você ouviu.
3. Treinos → Volume igual → "Minhas faixas" → Começar. Iguale com o fader do canal 2 comparando pelo crossfader e clique em Terminei. Anote se a nota bate com o que o seu ouvido achou "igual" e os LUFS que aparecem no resultado (principalmente se uma das músicas tiver muito mais grave que a outra).

## 23. Pasta de músicas e Níveis (20 min)

1. Abra o app no Chrome ou no Edge do notebook. Biblioteca → **Conectar a pasta** → escolha `Música › rekordbox › Treino FLX2` → permita a leitura.
2. Deve aparecer "Treino FLX2 · 224 músicas · hot cues de … · análise pronta". Abra o grupo Nível 1 e uma música: forma de onda colorida, hot cues com nome e "encaixado, estava X ms…". Anote se alguma música aparece com "grade duvidosa" ou "sem análise".
3. Feche e abra o navegador. Na Biblioteca deve aparecer "Liberar a pasta": um clique e volta tudo, sem escolher a pasta de novo.
4. Níveis → Nível 1 → Dupla 01 → Treinar. Com a FLX2: os pads do deck 1 e do deck 2 (modo Hot Cue) devem estar acesos nos 5 cues. Siga o passo a passo; anote a nota e se ela bate com o que você ouviu.
5. "A uma frase antes da SAÍDA": a A deve pular para 32 tempos antes da SAÍDA, pronta para repetir.
6. Faça uma dupla do Nível 3 trocando o grave no "1" da frase, e uma do Nível 4 pelos dois jeitos.
7. Nível 5 → Começar o set: toque pelo menos 3 viradas. O app deve carregar a próxima no deck que saiu. Termine e baixe a gravação.
8. Modo livre → "Minhas músicas…": busque uma do Acervo, marque "combina com o outro deck" e veja se as sugestões fazem sentido.
9. **No rekordbox (opcional)**: importe o `HotCues - grade conferida.xml` (mesmo caminho do COMECE AQUI, trocando o arquivo) numa playlist de teste e confira, com zoom, se os hot cues caem em cima da linha da batida. Se ficarem uns 26 ms fora em todas, me avise (diferença de leitura de MP3 entre o rekordbox e o navegador).

## 24. Atualização do app e tela em branco (3 min)

1. Abra o site no navegador em que ele ficou em branco (Opera). Se aparecer a tela vazia, espere até 12 s: o app deve recarregar sozinho uma vez e abrir normal. O rodapé deve mostrar a versão (não "dev").
2. Se aparecer "O app não carregou": clique em "Consertar e recarregar". Se continuar, tire um print do quadro (ele mostra o erro e o navegador) e me mande.
3. Confira que as notas e a Biblioteca (pasta conectada) continuam lá.
4. Com o bloqueador do Opera ligado (escudo na barra de endereço), abra Níveis e Biblioteca: tudo deve carregar.

