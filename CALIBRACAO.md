# Como o Aprendiz acompanha a melodia e escolhe o acompanhamento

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
