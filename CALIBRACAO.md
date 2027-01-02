# Como o Aprendiz acompanha a melodia e escolhe o acompanhamento

## Criação livre na versão 2.6

O navegador sorteia valores independentes para a estrutura, a harmonia, a melodia, os acentos rítmicos e a execução quando você toca em **Gerar e ouvir**. O Aprendiz usa as redes da versão 2.5 para avaliar entradas e notas, com novos pesos relativos para as características de estilo no modo Livre. As redes não foram retreinadas nesta atualização.

A cada música, [o gerador](docs/composition.js) monta as seções com comprimentos variáveis. Sorteia o próximo acorde conforme o anterior, a escala e a posição da frase. Distribui acentos entre melodia, acordes, baixo e bateria. O tema e as progressões só são lembrados dentro da própria composição. Os links antigos de exemplo abrem o estilo, sem carregar uma semente de música.

### Teste com configurações fixas

O comando `node tools/evaluate_variety.js` produz 128 partituras em cada uma de 14 configurações, a 112 BPM, Dó maior, com 60 segundos e a mesma formação por grupo. O teste compara a ordem e o início das seções, as fundamentais dos acordes por compasso, a linha do baixo e, nos oito primeiros compassos, o contorno e o ritmo da melodia. Os ataques são arredondados para semicolcheias, evitando contar pequenas variações de tempo como ritmos diferentes.

| 8-bit Suave, 128 criações | Versão 2.5 | Versão 2.6 |
| --- | ---: | ---: |
| Estruturas distintas | 1 | 128 |
| Sequências de acordes distintas | 4 | 128 |
| Contornos melódicos distintos | 128 | 128 |
| Ritmos melódicos distintos | 126 | 128 |
| Linhas de baixo distintas | 128 | 128 |

As colunas usam o mesmo teste com o gerador [da versão anterior](https://github.com/Pedbip/mouth-percution/tree/5a4be6c0ea3ca564ca02418bbd973e7382bf4679) e o atual. A contagem mede diversidade na amostra. Duas músicas ainda podem compartilhar acordes, notas e padrões de acentuação, especialmente dentro de um mesmo estilo.

## Composição e mixagem na versão 2.5

### Da referência ao exercício

As referências conhecidas entraram por meio de entrevistas e análises de arranjo. As notas, os ritmos de treino e as sequências do gerador foram criados para este projeto. Não há gravações dessas obras nem transcrições delas no conjunto de exercícios.

| Referência de estudo | Aplicação no estúdio |
| --- | --- |
| Koji Kondo explica por que o tema de [Super Mario Bros.](https://lcweb2.loc.gov/static/programs/national-recording-preservation-board/documents/koji-kondo-interview.pdf#page=3) consegue se repetir com variedade. | Criar pequenas ideias contrastantes, repetir o começo reconhecível e variar o fim das frases. |
| Manami Matsumae comenta as restrições sonoras de [Mega Man](https://www.siliconera.com/making-mega-man-mighty-9-music/). | Dividir as funções entre poucas linhas, manter um timbre claro para o tema e reservar espaço para a percussão. |
| Laura Intravia analisa as funções da voz do meio em [Castlevania](https://www.lauraintravia.com/blog/vg-arrangements-castlevania). | Alternar o arpejo e a resposta no mesmo canal. Fazer a resposta entrar quando a melodia respira. |
| Yuzo Koshiro fala da influência das pistas de dança em [Streets of Rage](https://www.redbullmusicacademy.com/lectures/yuzo-koshiro/). | Nos exercícios de Eletrônica e Corrida, avaliar como o baixo e o bumbo se encaixam. A referência aqui é de outra geração de consoles. |
| [Le Freak, do Chic](https://www.soundonsound.com/techniques/classic-tracks-chic-le-freak), e [Garota de Ipanema](https://blogs.loc.gov/nls-music-notes/2019/11/the-blog-from-ipanema/) serviram de referências de estilo. | Experimentar acentos curtos fora dos tempos fortes em Funk arcade e alternar um baixo regular com acordes sincopados em Balanço. |

### O que o modelo aprende

O primeiro exercício propõe sete alturas. Uma função de avaliação escrita para o projeto favorece a harmonia nos tempos fortes, a volta de uma ideia reconhecível e o movimento para uma região confortável. O efeito de um salto depende do estilo e da direção da nota anterior. Em uma resposta, dobrar a outra voz ou tocar muito perto dela pesa contra a escolha. Depois de 3 mil passos entram mais trocas de oitava e conflitos entre vozes. A primeira rede aprende a ordenar as opções e sugerir duração e força. Na execução, o gerador oferece apenas notas adequadas à função e ao registro do instrumento.

A segunda rede avalia cada subdivisão de um compasso para bumbo, caixa, chimbal, acordes, baixo e melodia. Usa andamento, posição na frase, intensidade, presença da melodia e indicação de virada. Os [padrões de treino](tools/style_patterns.json) dão preferências rítmicas a seis climas de 8-bit, Pop, Balanço, Ambiente e Eletrônica. Suave usa a base melódica de Aventura. Handpan parte de Ambiente e usa regras próprias de ressonância e distribuição dos toques.

Os exercícios são sorteados durante o treino. O navegador recebe os pesos e executa as duas redes localmente. O sistema usa regras musicais explícitas para a forma da peça, os limites de cada linha e a volta do tema. O modelo de identificação de instrumentos na separação de MP3 continua sendo o da versão 2.4.

### Treino e teste das redes

O [registro de treino](tools/style-metrics.json) cobre 3.600,047 segundos e 1.150.364 passos. A rede de notas avaliou 441.739.776 situações, cada uma com sete opções. A rede de ritmo recebeu 2.355.945.472 exemplos. Esses números contam exercícios sintéticos, que podem compartilhar características e padrões. O navegador não precisa guardar a coleção de exercícios.

O melhor ponto de validação ocorreu no passo 746.000 para notas e no 1.060.000 para ritmo. Depois de arredondar os pesos para o navegador, a rede de notas concordou com a regra de avaliação em 99,30% de 8.192 situações inéditas. A rede de ritmo teve erro absoluto médio de 0,0075 na força de entrada, em uma escala de 0 a 1, sobre 49.152 exemplos inéditos. Essas medidas verificam se as redes aprenderam as regras propostas. Só a escuta pode indicar se a composição agrada.

### O que veio dos dois áudios

Foram analisados 5.836,02 segundos de 8-bit e 3.724,32 segundos de handpan em 798 janelas de até 12 segundos. As medianas estimadas foram de 4,58 e 2,58 ataques por segundo. Um ataque detectado pode reunir várias notas simultâneas. Um pulso estimado pode ficar no dobro ou na metade do andamento percebido.

Por arquivo, quatro grupos descrevem andamento, densidade, proporção de graves e agudos, centro espectral, dinâmica, cauda, estéreo e articulação. Um minuto a cada cinco foi reservado para avaliação. O agrupamento, a normalização e as transições usaram apenas os demais minutos. A aplicação recebe [médias e probabilidades](docs/reference-weights.js), sem o áudio, a ordem dos trechos ou suas notas.

| Referência | Janelas de treino / teste | Erro com uma média → quatro perfis | Pares de treino / teste | Perda ao prever o próximo perfil, independente → com histórico |
| --- | ---: | ---: | ---: | ---: |
| 8-bit | 392 / 95 | 9,49 → 5,92 | 372 / 76 | 1,385 → 1,035 |
| Handpan | 251 / 60 | 8,95 → 4,97 | 238 / 48 | 1,365 → 1,325 |

O erro mede a distância quadrática ponderada até o centro mais próximo. A perda mede o logaritmo negativo da probabilidade do próximo perfil. Quanto menor o valor, melhor o ajuste nos [trechos reservados](tools/reference-metrics.json). O ganho das transições foi pequeno no handpan. Os trechos de teste vêm dos mesmos arquivos e podem incluir as mesmas músicas. O resultado não mede preferência humana ou generalização para outros artistas.

Na criação, a mudança de perfil espera o início de uma frase de quatro compassos, preserva o andamento e respeita o retorno ao tema. No handpan, as notas de campos diferentes podem continuar vibrando juntas. Ao repetir um campo, o som anterior começa a desaparecer antes do novo toque.

### Escuta e avaliação no navegador

O Chromium renderizou trechos de 12 segundos com as amostras do estúdio. A primeira busca comparou 4.128 renderizações. O [refinamento](tools/mix-metrics.json) comparou outras 2.944. Essas buscas rodaram durante o treino, com os pesos disponíveis em cada etapa. A segunda começou depois do ajuste da ressonância do handpan e das transições de perfil. Repetir a busca com os pesos finais pode produzir níveis diferentes.

Os controles ajustam melodia, baixo, voz do meio, bumbo, caixa, chimbal, filtro de agudos e largura estéreo, quando aplicáveis. Para cada configuração, o programa compara oito medidas acústicas com o perfil-alvo. A distância é uma média de diferenças quadráticas normalizadas, atenuadas por logaritmo. O andamento não entra nessa distância.

No [teste final](tools/mix-audit.json) com 160 novas partituras, cada comparação usa as mesmas notas e os mesmos instrumentos nas duas mixagens. A referência de comparação usa níveis unitários e o filtro padrão. Os valores menores indicam maior proximidade acústica com o perfil escolhido.

| Grupo | Distância com controles neutros | Distância após o ajuste | Trechos com redução |
| --- | ---: | ---: | ---: |
| Sete climas de 8-bit | 0,364 | 0,124 | 136 de 140 |
| Handpan | 0,108 | 0,107 | 10 de 20 |

O resultado do ajuste de volumes no handpan foi inconclusivo. As duas versões do teste já incluíam a nova ressonância e as pausas aprendidas, então o teste não isola o efeito delas.

A [verificação das partituras](tools/style-structure.json) gerou 1.000 músicas em cada uma das 12 opções, incluindo casos com 40 e 240 BPM. No 8-bit, as 218.438 notas de resposta estavam fora dos intervalos da melodia principal. Nenhuma se sobrepôs ao arpejo na linha do meio. O teste usa os horários das notas, sem a cauda de efeitos. As demais opções admitem sons simultâneos. A verificação estrutural não avalia a qualidade artística.

### Como repetir

Use Node, Playwright com Chromium, Python 3.11 ou posterior, NumPy, SciPy e SoundFile. No diretório do projeto, instale as dependências com `npm ci` e `npx playwright install chromium`. Os arquivos de áudio ficam locais. Outros arquivos produzem outros perfis.

```sh
python tools/train_styles.py --seconds 3600
python tools/reference_profiles.py caminho-8bit.mp3 caminho-handpan.mp3
```

Copie `style-weights.js` e `reference-weights.js` da pasta `.tmp/chip25` para `docs`. Para repetir uma quantidade de passos em vez de um tempo, use `--steps` no primeiro comando. A escolha do melhor ponto de cada rede usa uma semente de validação separada.

```sh
python tools/fit_mix.py
python tools/fit_mix.py --refine --examples 8
```

O primeiro ajuste roda sobre quatro conjuntos de aparelhos 8-bit e o Handpan solo. A segunda passagem testa novos ajustes e também pode manter o anterior. Para repetir só um clima, acrescente, por exemplo, `--scenes handpan`. Copie `style-mix.js` de `.tmp/chip25` para `docs` antes da avaliação final.

```sh
python tools/fit_mix.py --audit
node tools/evaluate_styles.js 1000
npm test
npm run test:browser
```

## Vozes, famílias instrumentais e composição na versão 2.4

**Separar faixas** refina duas saídas do Spleeter. Na voz, procura uma segunda linha de altura estável com parciais independentes da melodia cantada. Também considera a distribuição de energia estéreo em cada região do espectro. Aplica máscaras suaves em janelas de 2.048 amostras a 22,05 kHz com passo de 512 amostras. Só cria a faixa de apoio com energia suficiente. A soma dos apoios é subtraída da voz para produzir a principal. Um coro inteiro compartilha uma faixa. Uníssonos, oitavas, reverberação e vozes com a mesma posição estéreo podem confundir essa etapa.

Nos outros instrumentos, o detector segue até quatro alturas simultâneas. Uma rede de 36 entradas, duas camadas de 64 e 36 unidades e sete saídas estima a família de cada linha. Mede harmônicos, ataque, sustentação, variação de altura e ruído. A decisão exige probabilidade mínima de 0,55, diferença de pelo menos 0,14 para a segunda opção e presença consistente na gravação. A síntese subtrai da faixa original somente o áudio atribuído às famílias. O restante forma **Outros instrumentos**. O arranjador extrai uma linha por família e compara timbres, duração, ataque e brilho com os aparelhos selecionados. A leitura dos acordes conserva a informação polifônica.

### Treino e avaliação de timbres

Usamos notas isoladas de [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments/tree/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5), de Nick Brosowsky, sob [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). As sete classes são violão, guitarra elétrica, cordas de arco, sopros, metais, teclas e harpa ou lâminas. Baixo elétrico já tem separação própria. Das 381 notas elegíveis, 269 entraram no treino, 63 na validação e 49 no teste. A divisão por arquivo precede a criação dos exemplos com variações de registro, ruído, recorte e sobreposição de notas.

O treino usou 17.106 exemplos. A rede acertou 70,6% dos 1.023 exemplos de validação e 67,8% dos 1.015 exemplos de teste com uma trajetória associada à nota-alvo. Ao aplicar apenas os dois critérios locais de confiança, aceitou 798 exemplos e acertou 588 deles (73,7%). Esses resultados avaliam a classificação em recortes derivados de notas da mesma biblioteca. Não medem a qualidade da separação em músicas completas, a detecção de notas ausentes nem a precisão das vozes. Consulte a [matriz de confusão](tools/timbre-metrics.json) na ordem das classes acima.

Para reproduzir o treino, coloque a pasta `samples` da revisão indicada em `.tmp/source24/samples`. Com Python, NumPy, SciPy, SoundFile e Node instalados, execute na raiz do projeto

```sh
python tools/prepare_timbres.py
node tools/timbre_examples.js
python tools/train_timbres.py
```

### Geração instrumental

O gerador usa regras musicais e uma semente para definir motivos, progressões, inversões, respostas, dinâmica e acompanhamento. O Aprendiz distribui o resultado pelos instrumentos selecionados. Os testes cobrem as cinco opções de estilo, duração, variações, os 11 instrumentos e o retorno à gravação. A exportação renderiza blocos de 24 segundos com até 8 segundos de contexto anterior para preservar notas e efeitos nas emendas. Um WAV de 10 minutos a 44,1 kHz contém 26.460.000 amostras por canal.

## Separação e revisão de frases na versão 2.3

**Separar faixas** executa as cinco redes do [Spleeter 5stems v1.4.0](https://github.com/deezer/spleeter/releases/tag/v1.4.0) da Deezer no navegador. O checkpoint pré-treinado foi convertido para ONNX com pesos FP16. Cada rede roda em um worker temporário. Os blocos de 192 quadros têm contexto de 32 quadros de cada lado. Em dispositivos que informam até 4 GB, os blocos usam 128 quadros. O limite de duração do app continua em cinco minutos.

O processamento usa janelas Hann de 4.096 amostras a 44,1 kHz com passo de 1.024. As saídas dos canais são combinadas em mono antes de calcular as máscaras relativas de potência. As redes estimam voz, piano, bateria, baixo e outros instrumentos. Uma máscara complementar estima a ambiência apenas nos outros instrumentos, considerando ruído entre parciais, energia lateral e decaimento. Esse sexto sinal pode incluir consoantes, pratos e ataques. As seis saídas somam a mistura mono limitada à banda analisada, até cerca de 11 kHz. A exportação em WAV usa um único ganho para preservar as relações de volume e evitar saturação.

O Aprendiz combina a leitura de período com candidatos harmônicos ao longo da frase cantada. A revisão de notas avalia três decisões possíveis, manter, descartar ou corrigir uma oitava. Usa duração, intensidade, intervalos e pausas ao redor de cada nota. Uma correção de registro precisa de apoio nas notas vizinhas. As decisões sobre timbres usam a rede de orquestração da versão 2.2 mais medidas de brilho, graves, sustentação e presença da frequência fundamental nos 1.531 sons. O modo Produção acompanha a energia da gravação em janelas de 100 ms.

### Verificação

O novo classificador de frases recebeu 17.630 exemplos do próprio transcritor em exercícios com referência de partitura. A validação usou 3.427 exemplos. Em 5.170 exemplos de teste de 30 outras partituras, a classificação das três decisões acertou 88,9%. A maioria das decisões era manter a nota. A [matriz de confusão](tools/phrase-metrics.json) separa os erros de cada classe.

Na [avaliação da revisão](tools/phrase-evaluation.json), a altura no ponto médio das notas com referência coincidiu com a partitura em 4.505 casos antes da revisão de frase e em 4.526 depois. A comparação isola essa etapa. Em 39 trechos históricos de 32 segundos, os saltos de pelo menos dez semitons passaram de 793 para 428. Gravações sem notas de referência permitem medir a frequência dos saltos. Alguns saltos são musicais, por isso a contagem sozinha não mede acertos. Não há uma medição de qualidade de separação por instrumento nessas gravações.

### Reprodução dos testes

Com o corpus de calibração local preparado por `tools/lead_examples.py` e os trechos locais de `tools/part_sources.py`, execute na raiz do projeto

```sh
node tools/phrase_examples.js
node tools/phrase_rows.js
python tools/train_phrases.py
node tools/evaluate_phrases.js
```

Para usar quatro processos, execute `node tools/phrase_examples.js N 4` para N de 0 a 3 e passe `4` aos dois outros scripts JavaScript. Para converter o checkpoint oficial já extraído, use `python tools/export_stems.py .tmp/stems23/model` com TensorFlow, NumPy e ONNX. O SHA-256 do arquivo `5stems.tar.gz` é `25a1e87eb5f75cc72a4d2d5467a0a50ac75f05611f877c278793742513cc7218`.

## Orquestração por instrumento na versão 2.2

A nova rede escolhe timbres e ajusta o nível e a quantidade de efeito em cada parte. Ela trabalha depois da transcrição, com as notas que o aplicativo detectou ou organizou a partir do canto. O separador de voz e o reconhecimento de alturas mantêm seus modelos anteriores. O monitor de entrada continua tocando diretamente, sem aguardar a análise de uma música inteira.

### Material usado

O treino usou o trecho central de 32 segundos de cada uma das 216 gravações históricas do [National Jukebox](https://data.labs.loc.gov/jukebox/) listadas em [ensembles.json](tools/ensembles.json). São 115 minutos e 12 segundos de áudio em 17 categorias do catálogo. Há canto solo, conjuntos vocais, canto acompanhado, solos instrumentais e bandas. O material histórico tem menos extensão nos graves e agudos que a maioria das produções atuais.

Para esta rede, agrupamos as gravações com intérpretes, conjuntos ou regentes creditados em comum. Mantivemos cada grupo inteiro em uma divisão. Essa divisão é específica da orquestração. Modelos de análise anteriores já tinham usado esse acervo em outras divisões.

| Conjunto | Gravações | Contextos de parte | Exemplos de escolha |
|---|---:|---:|---:|
| Treino | 147 | 5.282 | 220.000 |
| Validação | 30 | 1.106 | 32.000 |
| Teste | 39 | 1.399 | 42.000 |

O aplicativo transcreveu as gravações pelo caminho de Produção. Cada exemplo usa características da passagem inteira ou de uma janela de oito segundos. Nas gravações vocais, a linha principal é uma aproximação da voz. As gravações não têm pistas separadas nem anotações de qual sintetizador moderno usar. O papel de efeitos vem das pausas reais onde caberia uma resposta musical.

Também medimos as 1.531 amostras das 11 bibliotecas. Isso inclui os seis toques da Kalimba nos quatro registros, o Otamatone Natural, os graves revisados do Chiptune e as articulações auxiliares. O treino equilibra os papéis e famílias e inclui cada amostra. Na execução, o arranjador filtra os sons adequados a cada função. A Kalimba usa um toque e registro representativos para comparar timbres e escolhe a amostra exata ao tocar cada nota.

### Como o modelo aprendeu

As metas vêm de critérios explícitos de orquestração em [train_parts.py](tools/train_parts.py). Frases rápidas favorecem ataques definidos. Notas vocais longas favorecem sustentação. Para o baixo importam o registro, a estabilidade e o espaço para a batida. Bumbo, caixa e chimbal têm alvos de brilho diferentes. A quantidade de eco diminui nos graves e nas passagens densas.

A rede recebe 46 entradas, passa por duas camadas de 48 e 24 unidades ReLU e retorna três valores contínuos. Treinamos com Adam por 28 épocas e selecionamos os pesos pela validação. Nos exemplos de teste, o erro absoluto médio ficou em 0,01231 para adequação, 0,00192 para envio de efeito e 0,00387 para nível, em escalas de zero a um. Veja as [métricas](tools/part-metrics.json).

O [arranjador](docs/conductor.js) usa essas previsões para comparar até 24 formações parciais por etapa. Ele considera a sobreposição de registros e de timbres, reserva instrumentos polifônicos para acordes quando possível e respeita pares fixados no Manual. A rede estima os valores individuais. A busca conjunta e as restrições musicais são programadas.

### Comparação interna

Aplicamos os dois arranjadores às mesmas notas das 39 gravações reservadas e a sete formações, incluindo todas as famílias juntas, Kalimba solo, Kalimba com Otamatone e um trio 8-bit. A média pesa igualmente as gravações. Cada evento divide seu peso entre os instrumentos escalados para ele. A tabela exclui as novas respostas de efeitos, que não existiam na versão anterior.

| Critério de adequação | Gravações com a parte | Versão 2.1 | Versão 2.2 |
|---|---:|---:|---:|
| Conjunto | 39 | 76,77 | 81,11 |
| Voz estimada | 15 | 71,82 | 77,91 |
| Melodia | 24 | 81,93 | 85,41 |
| Segunda melodia | 33 | 81,10 | 83,59 |
| Baixo | 15 | 84,78 | 88,20 |
| Acordes | 39 | 84,65 | 86,99 |
| Bumbo | 22 | 71,91 | 77,56 |
| Caixa | 39 | 71,42 | 74,50 |
| Chimbal | 37 | 66,59 | 74,46 |

Esses pontos em 100 medem concordância com a mesma função que criou as metas de treino. Usamos a comparação também durante o ajuste das regras de distribuição. A avaliação é interna e não mede preferência de ouvintes, fidelidade da separação ou acerto de todas as notas. Os [resultados completos](tools/part-comparison.json) incluem quantas gravações melhoraram em cada parte.

### Reprodução local

Com o banco em `docs/bank`, o acervo histórico e os metadados já presentes em `.tmp/real`, use Python com NumPy, SciPy e SoundFile e Node.js 22 ou superior. Os passos abaixo mantêm o áudio e as transcrições na pasta local ignorada pelo Git.

```sh
python tools/part_sources.py
node tools/part_examples.js
node tools/part_rows.js
python tools/train_parts.py
node tools/evaluate_parts.js
python tools/evaluate_parts.py
npm test
npm run test:browser
```

## Vozes simultâneas e orquestração na versão 2.0

**Produção** pode mostrar uma segunda linha melódica. Ela precisa de notas sustentadas diferentes da melodia e do baixo. O app estima uma única linha de apoio por vez. O som ouvido é uma interpretação das notas pelos instrumentos escolhidos. O botão **Separar voz** ainda usa o Spleeter para extrair voz e acompanhamento. Na reprodução vocal por notas, a busca da segunda linha usa a voz extraída. O áudio dessa voz permanece intacto.

### De onde vieram os dados

| Fonte | Treino | Validação | Teste | Material usado |
|---|---:|---:|---:|---|
| [National Jukebox, Library of Congress](https://data.labs.loc.gov/jukebox/) | 140 | 35 | 41 | Áudio de 216 gravações entre 1900 e 1919 |
| [MedleyDB, Bittner e colaboradores](https://medleydb.weebly.com/description.html) | 83 | 16 | 23 | Atividade numérica dos canais e metadados de 122 músicas |

O primeiro conjunto inclui 48 gravações de múltiplas vozes com acompanhamento, 36 de grupos vocais, 20 de canto solo, 32 de canto com acompanhamento, 32 de instrumentos individuais e 48 de conjuntos instrumentais. A seleção usa o catálogo da coleção histórica em domínio público e verifica o arquivo com o manifesto da biblioteca. Cada título normalizado aparece uma vez. Artistas podem se repetir no conjunto histórico.

No segundo conjunto, os artistas de teste e validação ficaram separados do treino. O treino inclui rock, jazz, pop, rap, música clássica, eletrônica e fusão, música de teatro, folk e canções de autor. Do [repositório MedleyDB](https://github.com/marl/medleydb/tree/537bb7bad0601fc58e4fff8404f71658b86ef60e/medleydb/data) foram usados apenas os arquivos de confiança de atividade e os metadados dos instrumentos. O programa ignora canais sem identificação correspondente. Não baixa áudio nem melodias dessa fonte. O [manifesto](tools/ensembles.json) identifica as fontes e os [resultados completos](tools/ensemble-metrics.json) incluem os tamanhos dos testes.

### Como medir a segunda linha

Para cada gravação histórica, duas janelas de 32 segundos recebem um trecho de outro cantor solo do mesmo conjunto de dados. O nível e o registro do cantor variam. Os dois sinais separados permitem comparar a altura detectada na mistura à do cantor acrescentado. A referência é automática. Só entra na avaliação se a estimativa de período e a análise de harmônicos concordarem na gravação solo e se a altura for distinta da melodia estimada na mistura. Esse método não fornece partituras verificadas de todos os músicos.

A rede compara 30 características, incluindo os harmônicos já explicados pela linha principal. O treino usou 81.001 candidatos de gravações e 7.625 candidatos de exercícios de tons simultâneos. O app exige continuidade, evita dobrar oitavas e reduz conflitos com o baixo. O limiar varia com a evidência de solo e com a duração da nota.

Nas 82 misturas de teste, houve 4.193 instantes com candidatos. A escolha do candidato com maior amplitude direta coincidiu com o cantor em 1.856 deles (44,3%). A primeira escolha da rede coincidiu em 2.189 (52,2%). O limite de erro foi de 0,6 semitom. Essa comparação mede a escolha entre candidatos, antes de formar notas.

O teste temporal é mais exigente. Antes da sincronização e do filtro contra duplicações do baixo, a linha de apoio apareceu em 72 das 82 misturas. Cobriu 356 dos 4.196 instantes elegíveis, incluindo no total três instantes sem candidatos. Em 148 dos 356, ela coincidiu com o cantor acrescentado. As outras notas podem vir de um instrumento, de outro cantor ou de erro na estimativa. Há muitas omissões. As gravações antigas têm ruído e uma faixa limitada de frequências. A precisão em produções modernas pode variar bastante.

### Como medir a orquestração

A outra rede observa cinco janelas de meio segundo de melodia, apoio, baixo, harmonia e percussão. Aprende a reparar falhas artificiais, como ataques falsos ou interrupções, nos dados de atividade. No navegador, ela atenua sinais isolados e considera as entradas próximas ao ajustar os volumes. A decisão de tocar uma nota continua dependendo de evidência sonora. O app distribui os instrumentos principais antes de escolher o de apoio e considera as duas linhas melódicas ao posicionar os acordes.

Em 55.775 decisões de atividade nas 23 músicas de teste, a medida F1 passou de 0,8968 com falhas simuladas para 0,9852 após a revisão. O teste mede a recuperação das anotações sob essas falhas. Ele não mede separação de áudio, reconhecimento de cantores individuais ou preferência dos ouvintes.

### Reproduzir o treino das duas redes

Use Python 3.12 com NumPy, SciPy, SoundFile, PyYAML e requests, além de Node.js. O processo guarda o áudio e os dados de trabalho em `.tmp/real`. A distribuição web usa apenas os pesos. Para repetir a avaliação, mantenha a divisão fornecida e rode o teste depois da validação.

~~~sh
python tools/ensemble_sources.py
python tools/overlaps.py
node tools/overlap_features.js tones
node tools/overlap_features.js train
node tools/overlap_features.js validation
python tools/train_ensemble.py
node tools/overlap_features.js test
python tools/train_ensemble.py --final
npm test
npm run test:browser
~~~

## Produção na versão 1.9

A cada 20 ms, o Aprendiz compara frequências candidatas por meio de 18 características dos harmônicos e das frequências concorrentes. A rede estima se cada uma pertence à melodia e se há acompanhamento. Uma busca pelo melhor caminho na sequência de notas usa o registro local e a continuidade da frase. Durante as pausas, a busca recomeça. Se a voz já tiver sido separada, a conversão usa a linha do canto extraído e preserva a análise da banda.

Foram usadas cinco interpretações de 24 segundos por obra. Três passaram por codificação MP3 com o banco Composer. Outras duas usam síntese harmônica com vibrato, variação de registro e reflexões, uma com solo e outra com acompanhamento e percussão. As cinco versões de cada obra ficaram no mesmo conjunto. A rede aprendeu com 530.738 candidatos de 100 obras. A escolha da época de treino usou 19 obras de validação. Um instrumental original do Sound (AudioGen) serviu para escuta de referência. O treino usa apenas os exercícios gerados das partituras. O app não chama o Sound nem usa seus pesos.

### Teste em 30 obras reservadas

Nos 150 trechos de teste, o avaliador verifica a cada 80 ms se há nota estável escrita para a voz. Uma altura é correta se ficar a menos de meio semitom da referência, na mesma oitava. A segunda linha da tabela verifica se uma nota da melodia do arranjo cobre aquele instante depois da afinação, sincronização a 90% e revisão. A ausência da nota conta como erro.

| Critério em 27.585 instantes | Equilibrado | Produção |
| --- | ---: | ---: |
| Altura detectada antes da revisão | 19.134 (69,4%) | 25.324 (91,8%) |
| Nota da melodia no arranjo | 18.697 (67,8%) | 25.299 (91,7%) |

Entre os instantes classificados como solo, 95,0% tinham uma única altura de referência sem percussão. O classificador encontrou 91,1% dos instantes desse tipo. Os resultados medem alturas em trechos sintetizados e não incluem silêncios, avaliação de timbre nem preferência de ouvintes. Uma gravação densa, com coros ou várias linhas em destaque, pode gerar trocas de oitava e notas de acompanhamento na melodia. Consulte os [resultados por interpretação](tools/lead-metrics.json).

## Acordes nas versões 1.7 e 1.8

O teste compara a versão 1.7.0 à 1.8.0 no modo **Equilibrado**. A entrada de canto usa a linha escrita da voz. A entrada de áudio usa MP3 produzidos localmente a partir das partituras com timbres do banco Composer. Os resultados medem esses dois caminhos separadamente.

## O que mudou

- **Ao importar uma música**, o Aprendiz compara as doze possíveis fundamentais com as evidências de melodia, baixo e notas sustentadas a cada 200 ms. Um acorde curto e isolado precisa de mais evidência. Os modos Mais fiel, Equilibrado e Mais limpo usam limiares de 0,34, 0,40 e 0,60. Sem revisão mantém a estimativa anterior.
- **Ao cantar**, a sequência de alturas influencia qual modelo sugere os acordes. Quanto mais a voz anda por intervalos de até dois semitons, maior o peso do repertório de canções, até 90%. Nas passagens com saltos maiores, o modelo treinado em exercícios de acorde ganha peso. O app compara sequências inteiras e penaliza choques de semitom em notas de entrada sustentadas.
- **Na orquestração**, o app compara inversões. Uma mesma tríade pode mudar de registro para acompanhar a voz sem cobrir o baixo. Ao revisar o MP3, o app considera todas as notas que soam durante o acorde e o movimento entre acordes consecutivos.

## Origem dos exemplos

Usei 149 transcrições CC0 do [OpenScore Lieder](https://github.com/OpenScore/Lieder/tree/38c5db510224d9facdc4b08d741fc788cfb58ea8), organizado por Mark Gotham e Peter Jonas com colaboradores. A [lista de obras](tools/repertoire.json) registra grupo, identificador OpenScore, identificador da partitura no IMSLP e caminho de cada canção. A seleção usa arquivos MuseScore 3 com uma pauta de canto e duas de piano. As edições históricas são de domínio público.

| Compositor e coleção | Edição de referência | Canções selecionadas |
| --- | --- | ---: |
| Corona Schröter, 25 Lieder | [Hoffmann, 1786, reimpressão de 1907](https://imslp.org/wiki/Special:ReverseLookup/109659) | 25 |
| Robert Schumann, Myrthen, op. 25 | [Breitkopf & Härtel, 1879–1912](https://imslp.org/wiki/Special:ReverseLookup/270905) | 25 |
| Franz Schubert, Winterreise | [Breitkopf & Härtel, 1895](https://imslp.org/wiki/Special:ReverseLookup/60822) | 22 |
| Hugo Wolf, Eichendorff-Lieder | [Peters, 1915](https://imslp.org/wiki/Special:ReverseLookup/23172) | 20 |
| Georges Bizet, 20 Mélodies, op. 21 | [Choudens, c. 1873](https://imslp.org/wiki/Special:ReverseLookup/342985) | 19 |
| Franz Schubert, Schwanengesang | [Breitkopf & Härtel, 1895](https://imslp.org/wiki/Special:ReverseLookup/60828) | 14 |
| Lili Boulanger, Clairières dans le ciel | [Ricordi, 1919](https://imslp.org/wiki/Special:ReverseLookup/25057) | 13 |
| Johannes Brahms, op. 32 | [Breitkopf & Härtel, 1926–27](https://imslp.org/wiki/Special:ReverseLookup/97709) | 8 |
| Robert Schumann, Liederkreis, op. 39 | [Breitkopf & Härtel, 1885](https://imslp.org/wiki/Special:ReverseLookup/270920) | 3 |

A divisão foi feita por obra antes de mudar a tonalidade, o trecho ou o timbre. Foram 100 canções para treino, 19 para validação dos parâmetros e 30 para teste. Compositores e coleções podem aparecer em mais de um grupo. Nenhum áudio pessoal entrou no treino. O navegador carrega somente os pesos e executa a inferência localmente.

## Como ler a avaliação

Os rótulos vêm das alturas e durações escritas. Uma janela recebe uma tríade quando as três classes de altura principais formam um acorde maior ou menor, a terceira tem duração ponderada acima de 13,5% da janela e a quarta tem menos de 55% do peso da terceira. Os trechos com silêncio ou apenas uma classe de altura relevante servem para medir falsos positivos. As demais janelas ficam sem rótulo.

A avaliação de áudio usa quatro trechos de 24 segundos por obra, com combinações de timbres e transposições. Inclui uma versão instrumental e outra com início sem acompanhamento. O áudio é codificado em MP3, decodificado e analisado pelo mesmo detector do app. O teste de canto usa blocos de um, dois ou quatro tempos, estima a tonalidade só pela voz e avalia acordes diatônicos identificáveis na partitura. Não mede a precisão do microfone.

| Medida em 30 canções reservadas | 1.7.0 | 1.8.0 |
| --- | ---: | ---: |
| Tríades reconhecidas em 3.994 janelas claras de áudio | 3.500 (87,6%) | 3.785 (94,8%) |
| Acordes atribuídos a silêncio ou nota única em 1.548 janelas | 99 | 63 |
| Harmonia sugerida a partir do canto igual à referência em 1.222 blocos | 678 (55,5%) | 743 (60,8%) |
| Choques de semitom na entrada da voz em 6.442 blocos com canto | 345 | 308 |

Em 8.858 das 14.400 janelas de áudio, o critério deixou a harmonia em aberto. A versão anterior sugeriu acordes em 5.405 delas e a atual em 5.689. Esse grupo inclui acordes incompletos, extensões e mudanças rápidas. A taxa de 94,8% se aplica apenas às tríades claras do teste. Outros estilos, gravações reais e instrumentos simultâneos podem ter resultados diferentes. Uma mesma melodia admite várias harmonizações válidas.

O treino usou 3.915 blocos de melodia e 21.956 janelas de áudio, avaliadas em 12 rotações cada. Os [dados de avaliação](tools/calibration.json) separam as métricas internas das redes do resultado musical. A acurácia interna por fundamental inclui muitas respostas negativas e não representa a taxa de reconhecimento de acordes.

## Reprodução

Use Node.js, Python 3.12, NumPy 2.5.5, SoundFile com suporte a MP3 e requests. Execute na raiz do projeto. O primeiro comando baixa as partituras selecionadas. As partituras e os sinais intermediários ficam em .tmp, fora da publicação.

~~~sh
python tools/repertoire.py
node tools/listen.js
node tools/examples.js
python tools/teach.py
node tools/evaluate.js
node tools/evaluate.js --final
python tools/lead_examples.py
node tools/lead_features.js
python tools/train_lead.py
node tools/evaluate_lead.js
node tools/evaluate_lead.js --final
npm test
npm run test:browser
~~~

O primeiro relatório de avaliação compara limiares na validação. O comando com --final mede o conjunto de teste com os parâmetros já escolhidos. O treino dos seis modelos sintéticos continua separado em tools/train.py. Os arquivos de pesos já fazem parte da distribuição.

## Canto das criações

### Perfil de duração da versão 2.9.1

A versão 2.9.1 usa a pauta vocal da [seleção de 149 canções](tools/repertoire.json) do [OpenScore Lieder](https://github.com/OpenScore/Lieder/tree/38c5db510224d9facdc4b08d741fc788cfb58ea8), já descrita acima. Cada ocorrência com indicação de sílaba fornece uma duração em relação à mediana das sílabas vizinhas. Notas ligadas sem sílaba nova prolongam a anterior. O início, o interior e o fim de uma frase têm distribuições diferentes, assim como as entradas em tempos inteiros e entre eles. Essa é uma aproximação do acento musical.

| Etapa | Partituras | Sílabas |
| --- | ---: | ---: |
| Ajuste das probabilidades | 100 | 12.151 |
| Escolha da suavização | 19 | 2.765 |
| Teste reservado | 30 | 3.949 |

No teste reservado, a perda logarítmica média para seis classes de duração caiu de 1,62281 com uma distribuição única para 1,55326 com o contexto. Uma perda menor indica que o modelo atribuiu em média mais probabilidade às durações observadas. Essa métrica não mede a naturalidade da voz.

Uma gravação fornecida ao projeto serviu para medir a entrada e a saída de 173 trechos de canto estável. Para os 108 mais longos, a análise estimou oscilações de altura na faixa de 4 a 7 Hz. O perfil usa medianas agregadas. Não inclui áudio de referência, notas da gravação, palavras ou uma cópia do timbre do intérprete. Uma única interpretação é uma referência limitada para estilos e idiomas diferentes.

O gerador calcula quantos versos cabem no tempo e BPM pedidos. O canto e o acompanhamento usam os mesmos compassos, acordes e ataques. O planejador distribui as sílabas na grade, preserva as entradas da melodia que couberem na frase e escolhe uma sequência de oitavas cantável. O sintetizador procura trechos periódicos nas vogais, interpola ciclos vizinhos e conserva as transições consonantais. O Kokoro continua sendo o modelo neural de fala original adaptado. O aprendizado novo está na duração musical, separado dos pesos de fala.

Para reproduzir o ajuste, use o cache local das partituras em `.tmp/scores`, Python com NumPy, SciPy, SoundFile e Requests, e execute `python tools/train_vocal.py --voice caminho/voz-isolada.wav` com uma gravação autorizada. Outra gravação muda as medidas de expressão. Consulte [as métricas](tools/vocal-metrics.json). Os testes `node --test tests/lyrics.test.js` conferem o planejamento até 10 minutos e `npm run test:singing` verifica o canto no navegador e a exclusão de arquivos importados.

### Canto neural da versão 2.10.0

A síntese usa o [Chiaki-Vocoder 2026.12.2](docs/singing/NOTICE.md) de Chiaki.C. É um modelo pré-treinado para transformar o espectro e a frequência fundamental em áudio de canto. A pronúncia e o timbre continuam vindo do Kokoro. A cada verso, o estúdio identifica vogais periódicas na referência sintetizada, ajusta o tempo no espectrograma, preserva as transições consonantais e conduz o modelo com a curva da melodia. O espectrograma tem 128 bandas Mel na escala de Slaney, janelas de 2.048 amostras e passos de 512 amostras a 44.100 Hz. A voz volta a 24.000 Hz no mixer. A prévia rápida conserva o método anterior de montagem das vogais. Os pesos do Kokoro e do Chiaki-Vocoder permanecem separados do treinamento do Aprendiz.

**Expressão.** O [ajuste das curvas](tools/learn_expression.py) usou 2.053 trechos periódicos de 13 gravações históricas de canto solo do [National Jukebox](https://data.labs.loc.gov/jukebox/) presentes no acervo local e 258 trechos da voz isolada fornecida ao projeto. As curvas medem variação de afinação, intensidade e brilho em relação à região central da nota. A análise preservou seis componentes que explicam 77,1% da variação em 538 trechos de três gravações de validação e 79,6% em 624 trechos de quatro gravações de teste. Esses números medem a representação das curvas. Não medem a percepção de naturalidade. O site recebe médias e componentes estatísticos, sem gravações ou fragmentos de letras de referência.

**Ritmo.** Das mesmas 149 partituras do OpenScore, a versão nova extrai sílabas com texto em frases de três ou mais ataques. Cada entrada inclui o contexto de cinco sílabas, a posição na frase e o tempo do compasso. A rede estima probabilidades para seis durações relativas ao espaço médio da frase. No navegador, as características escritas são aproximadas a partir dos fonemas. O planejador usa a estimativa junto das restrições de tempo e da melodia. A definição de duração mudou em relação à versão 2.9.1 e as perdas das duas versões não são diretamente comparáveis.

**Escolha dos versos.** O [coletor](tools/verse_sources.py) seleciona textos de domínio público. São 90 canções ou excertos, incluindo páginas da [Wikisource](https://pt.wikisource.org/wiki/Ciranda_cirandinha) e do [Global Folk Songbook](https://globalfolksongbook.com/songbook), e 4.245 capítulos em diferentes edições de Salmos e Cântico dos Cânticos do [eBible](https://ebible.org/Scriptures/). A maior parte dos pares vem dos textos antigos. A amostra não representa todos os estilos musicais atuais. Traduções do mesmo capítulo ficam no mesmo grupo.

O [preparo de exemplos](tools/verse_pairs.js) contrasta duas linhas vizinhas com uma combinação distante ou uma quebra deslocada. A rede usa 20 medidas de estrutura, incluindo semelhança de comprimento, sons finais aproximados e repetição. O gerador compara até nove rascunhos de versos originais para o tema. Não aprende a reproduzir o texto do acervo, a traduzir ou a verificar o sentido de uma letra. A cobertura varia de seis pares positivos de treino em indonésio a 566 em inglês. Parte das línguas com poucos exemplos não tem teste individual.

O acervo contém 37 códigos de idioma, incluindo os 14 de composição automática. São `ar`, `cmn`, `cs`, `cy`, `da`, `de`, `en`, `eo`, `es`, `fa`, `fi`, `fr`, `grc`, `haw`, `he`, `hi`, `hr`, `ht`, `id`, `it`, `ja`, `ko`, `la`, `ms`, `my`, `nl`, `pl`, `pt`, `ro`, `ru`, `sk`, `sr`, `sv`, `th`, `tr`, `uk` e `vi`. Os 131 itens do seletor são opções de pronúncia do eSpeak NG, incluindo dialetos. Não houve treinamento específico em todas essas opções.

| Tarefa | Treino | Validação | Teste |
| --- | ---: | ---: | ---: |
| Duração de sílabas | 11.757 | 2.693 | 3.898 |
| Pares de versos, incluindo exemplos alterados | 19.020 | 5.486 | 3.220 |

Cada tarefa usa oito redes pequenas selecionadas por perda de validação. A reamostragem é feita por peça ou capítulo. O [treinador](tools/learn_verses.py) mede o tempo acumulado dos ciclos de ajuste e validação. O download e a preparação inicial das fontes ficam fora dessa contagem.

### Resultados da versão 2.10.0

Os [registros da execução](tools/verse-training.json) mostram 3.601,13 segundos de ajuste de ritmo e 3.601,28 segundos de ajuste dos pares de versos. São duas tarefas executadas em paralelo. Os contadores de exemplos incluem as repetições de cada época. A tabela acima conta os exemplos do conjunto de dados uma única vez.

No teste com 3.898 sílabas, a estimativa mais provável coincidiu com a classe real em 1.417 casos (36,4%). Uma tabela com os cinco contextos anteriores, recalibrada nos mesmos dados, acertou 1.141 (29,3%). A perda logarítmica caiu de 1,59098 para 1,43805. O planejador considera as probabilidades de todas as durações possíveis ao distribuir o tempo do verso.

No teste de versos, a classificação acertou 1.879 dos 3.220 exemplos (58,4% frente a 50% com uma única resposta). A perda logarítmica passou de 0,69315 para 0,67461. Em 1.610 comparações diretas, a rede atribuiu pontuação maior ao par real em 1.013 (62,9%), com três empates. Foram 52 de 77 comparações em oito textos de canções e excertos, e 961 de 1.533 nos textos antigos. A amostra menor é insuficiente para conclusões por idioma ou gênero musical.

O teste de navegador produziu uma frase em cada uma das 28 combinações de idioma de criação e timbre. Verifica enquadramento e presença de sinal. A precisão da pronúncia e o realismo de cada idioma precisam de avaliação por ouvintes. A demonstração em português com o mesmo arranjo de 15 segundos e 98 BPM teve desvio absoluto mediano de 14 centésimos de semitom na voz feminina e 10 na masculina, medido por autocorrelação em 29 notas de cada WAV sem efeitos. Essa medida inclui desvios de expressão e não equivale a uma nota de qualidade.

### Reproduzir a avaliação

Use Python 3.11 ou mais recente, NumPy, SciPy, SoundFile, Requests, Node e os caches locais das partituras e das gravações autorizadas. O coletor consulta fontes públicas de texto. As edições disponíveis podem mudar. Os arquivos intermediários ficam em `.tmp/verse/`. O ajuste de expressão requer a faixa vocal isolada autorizada. A instalação do site usa os pesos já publicados.

```sh
python tools/verse_sources.py
node tools/verse_pairs.js
python tools/learn_verses.py --seconds 3601
python tools/learn_verses.py --seconds 3601 --pairs .tmp/verse/pair-examples.json
python tools/export_verses.py
python tools/check_verses.py
python tools/learn_expression.py --voice caminho/voz-isolada.wav
npm test
npm run test:singing
npm run test:voices
```

As execuções por tempo podem explorar quantidades diferentes de modelos em máquinas diferentes. A avaliação dos pesos publicados usa os valores arredondados enviados ao navegador.

## Afinação e interpretação da voz gerada na versão 2.11

O [guia do Eleven Music](https://elevenlabs.io/docs/overview/capabilities/music/best-practices) descreve como letra e duração orientam a posição dos vocais. O [Voice Changer v2](https://elevenlabs.io/docs/eleven-creative/playground/voice-changer) recebe uma interpretação já cantada e pode preservar seus contornos. Esses documentos explicam o comportamento público dos produtos. A implementação abaixo é local e independente.

O planejador considera a sílaba tônica antes de escolher as durações. Preserva os ataques da melodia, permite notas de passagem entre eles e penaliza tanto a repetição excessiva quanto a alternância mecânica de duas alturas. Em notas longas, o modelo de timbre recebe até cinco quadros adicionais de articulação para a vogal tônica (125 ms). O mapa de sílabas amplia a janela de áudio aproveitada quando a periodicidade permite. A duração total do verso continua a cargo da partitura.

A afinação usa a nota prevista para cada sílaba. Antes da síntese final, o controle move a frequência fundamental e ajusta os harmônicos a partir do período observado. A correção mantém os intervalos sem voz, como consoantes surdas. Os valores abaixo são parâmetros do modelo local.

| Modo | Transição máxima entre notas | Movimento de altura preservado |
| --- | ---: | ---: |
| Hyperpop | 25 ms | 11% |
| Suave | 94 ms | 47% |
| Desligado | 155 ms | 100% |

A porcentagem se refere à curva de expressão enviada ao sintetizador, incluindo o vibrato. A versão Hyperpop também realça a presença das vogais. Na prévia rápida, o controle reduz as oscilações do sintetizador leve. O vocoder e o tratamento espectral completo entram apenas na versão final.

Para comparar, mantenha a criação, a letra, a voz e os efeitos, escolha outro modo e cante na mesma música. Ouça a articulação, o balanço das sílabas e a passagem entre notas com **Só voz**. Em seguida confira o encaixe com a banda. O teste `npm run test:singing` estima a frequência a partir do WAV exportado. O desvio em cents mede a afinação em relação à partitura. A naturalidade do timbre exige escuta e pode variar entre idiomas e registros.

## Canto direto na versão 2.12

No modo completo, a cantora em português, inglês, espanhol e italiano usa o banco [CHiAKi 1.8.3 (DiffSinger)](https://chiaki.ch/en/character/chiaki) com os [termos da versão instalada](docs/singing/voice-183/terms.txt). O modelo de pronúncia ajuda a estimar a duração das sílabas. Um planejador distribui consoantes, vogais e pausas a 44.100 Hz, com 512 amostras por quadro. A altura, a tensão vocal e a soprosidade são previstas por frase. O modelo acústico produz o espectrograma diretamente a partir desses controles e dos fonemas.

**Natural** é o novo padrão. Ele preserva 82% do movimento de altura previsto dentro dos limites da partitura, com transições mais graduais. **Suave** preserva 46% e **Hyperpop** preserva 11%. Na voz masculina e nas outras línguas, o modo Natural preserva 80% do gesto de altura, acompanha pequenas variações da pronúncia e suaviza os picos de energia das vogais sustentadas. Os números descrevem parâmetros de controle. A percepção do timbre exige escuta.

No navegador, compare o mesmo verso com **Só voz** e com a banda, mantendo estilo, BPM, letra e instrumentos. A prévia rápida usa outro sintetizador. Para verificar o modelo completo, deixe a prévia desmarcada. Os testes conferem a soma das durações, o alinhamento dos fonemas e das notas, os arquivos locais, a afinação do áudio renderizado e o crédito no WAV. A síntese por difusão pode variar entre execuções.
