# Como o Aprendiz acompanha a melodia e escolhe o acompanhamento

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
