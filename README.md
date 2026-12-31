# mouth-percution

[**Abrir o estúdio no GitHub Pages**](https://pedbip.github.io/mouth-percution/)

Transforme canto, assobio, percussão vocal ou um MP3 em notas tocadas pelos instrumentos da coleção Composer. O navegador faz a análise, toca o retorno e exporta WAV. Não envia o áudio para um servidor. Ao trocar de arquivo ou fechar a aba, a sessão é descartada.

## Cante para criar música

1. Na entrada **Canto → música**, escolha o estilo e toque em **Cantar e gerar**. Use fones e cante ou assobie uma frase no seu ritmo. O retorno toca a melodia durante a gravação.
2. Toque em **Gerar música**. O app estima tom e andamento, ajusta a linha cantada e toca uma versão com acompanhamento. **Outra versão** alterna entre três variações sem regravar.
3. Para manter o canto, marque **Incluir voz original**. A gravação permanece com a afinação e o tempo originais. A linha instrumental fica mais baixa para dar espaço à voz. Para exportar a mixagem, selecione **Arranjo** e **Baixar WAV**.

Para usar um áudio que você já gravou, importe o arquivo e troque a entrada para **Canto → música**. Para transformar só as notas da voz, use **Canto ou assobio**.

O arranjo é criado localmente. O app avalia intervalos entre ataques e alinhamento das notas para estimar a pulsação. Escolhe uma sequência de tríades pela duração, força e posição das notas e procura inversões que suavizem as trocas. O baixo e a bateria seguem essa sequência, com acentos da voz, pausas e uma resolução final. O ritmo usa uma grade regular. Em frases muito curtas, com mudanças de andamento ou pouca definição de altura, a estimativa pode precisar de ajustes no Manual.

## Automático e Manual

O modo **Automático** abre com seis conjuntos de timbres. Selecione um estilo e importe um MP3, teste a voz ao vivo ou grave uma ideia. No celular, use fones com fio. Clique em **Calibrar mic** e fique em silêncio por dois segundos.

| Estilo | Instrumentos |
|---|---|
| Estúdio | Handpan, Omnichord, Seaboard e HandMusic |
| 8-bit · Trio | Stylophone, Omnichord e Chiptune |
| 8-bit · Arcade | Stylophone e Chiptune |
| 8-bit · Cristal | Omnichord e Chiptune |
| Atmosfera | LIVEN Ø, Theremin e Seaboard |
| Pulso eletrônico | Kaossilator, Stylophone, Seaboard e HandMusic |

Em **Manual**, ajuste os timbres, o tom, a escala, a correção, a grade rítmica e o efeito. O botão **Solo** da biblioteca mantém um instrumento por vez. O som das partes segue os instrumentos ativos. Quando faltam instrumentos, um mesmo timbre pode tocar várias partes. Para trocar de estilo volte ao Automático, que reaplica as escolhas do conjunto.

## Entradas

- **Canto ou assobio** segue a frequência da voz. Use a pentatônica com correção total para simplificar uma melodia instável. Escolha a escala cromática para preservar semitons.
- **Voz por volume** destaca sucessivamente os timbres melódicos selecionados do suave ao forte. Usa uma transição contínua entre instrumentos vizinhos, inclusive durante uma nota sustentada. A faixa de transição vai de −38 a −12 dBFS. A ordem aparece na tela.
- **Grito → agudo** usa a intensidade para elevar também sons sem altura definida. Não é necessário forçar a voz. Este é um efeito expressivo, independente da afinação real.
- **Percussão vocal** detecta ataques da boca e os converte em batidas.
- **Música com banda** é selecionada ao importar MP3, WAV ou outra gravação aceita pelo navegador. Limite de 5 minutos e 120 MB. Para uma gravação de voz isolada, mude a entrada após importar.

No Manual, use o seletor de cada parte para trocar o instrumento, o controle deslizante para regular o volume, **M** para silenciar e **S** para ouvir isoladamente. **Baixar WAV** exporta o que estiver selecionado em Original ou Arranjo, inclusive as configurações de solo e volume. Salve antes de trocar de áudio ou sair da página.

## Como funciona e limites

- O microfone entrega blocos de 10 ms via AudioWorklet. O detector combina YIN, janelas de 44 e 84 ms, análise espectral dos agudos, mediana temporal e histerese. A faixa de teste cobre tons puros de Ré1 a Dó8. A resposta depende do microfone, navegador e saída de áudio. A correção rítmica se aplica após a gravação.
- Para uma banda, um Worker usa janelas longas para o baixo, médias para a melodia e curtas para transientes, com estimativa de andamento. A harmonia procura tríades maiores e menores a partir das classes de altura e do baixo. As partes são estimativas para ressíntese. Não são os canais de áudio originais. Instrumentos sobrepostos, acordes complexos, ruído e síncopes podem produzir erros. Partes sem evidência suficiente ficam vazias.
- Para bateria, HandMusic, Chiptune e Kaossilator usam kits dos próprios bancos. Com outros instrumentos, envelopes curtos, filtragem e ruído criam ataques percussivos a partir do timbre escolhido. Os timbres de altura fixa não reproduzem uma melodia afinada.
- O sampler transpõe uma nota de referência por timbre. Há mudanças de duração e cor nas extremidades da faixa. Efeitos e percussões podem ter altura fixa. A interface oferece um timbre por família simultaneamente. O WAV do arranjo é estéreo PCM de 16 bits a 44,1 kHz com normalização de pico. O efeito 8-bit quantiza a amplitude antes da mixagem final.
- Os 1.230 sons incluem variações, tomadas e efeitos. Veja os [créditos](https://pedbip.github.io/mouth-percution/credits.html).

| Biblioteca | Sons |
| --- | ---: |
| Chiptune | 500 |
| HandMusic | 398 |
| LIVEN Ambient Ø | 128 |
| Kaossilator | 100 |
| Theremin | 32 |
| Omnichord | 29 |
| Seaboard | 20 |
| Handpan | 13 |
| Stylophone | 10 |

## Desenvolvimento

O site estático está em `docs/` e usa caminhos relativos. Para executar localmente com Node.js 22 ou superior, use `npm start` e abra http://127.0.0.1:4173. Para usar o microfone fora da máquina local, sirva em HTTPS.

```sh
npm ci
npm test
npx playwright install chromium --only-shell
npm run test:browser
```

Os testes usam sinais de calibração sintéticos, uma mistura conhecida codificada em MP3 e o microfone virtual do Chromium. O teste do navegador exporta as quatro partes e verifica energia em 1.760 Hz no WAV do assobio. Para verificar a publicação defina a variável de ambiente TEST_URL com a URL completa, incluindo a barra final.

Os MP3 do banco já estão incluídos. A reconstrução opcional com `python tools/bank.py` utiliza as instalações locais dos nove Composer em diretórios irmãos, com seus ambientes Python preparados, além do Node.js. Confira os nomes das pastas em `tools/bank.py` e `tools/chips.cjs`. Nenhuma gravação pessoal é necessária.
