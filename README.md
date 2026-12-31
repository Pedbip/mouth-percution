# mouth-percution

[**Abrir o estúdio no GitHub Pages**](https://pedbip.github.io/mouth-percution/)

Transforme canto, assobio, percussão vocal ou um MP3 em notas tocadas pelos instrumentos da coleção Composer. O navegador faz a análise, toca o retorno e exporta WAV. Não envia o áudio para um servidor. Ao trocar de arquivo ou fechar a aba, a sessão é descartada.

## Para começar

1. Use fones com fio. Selecione **Calibrar mic** e fique em silêncio por dois segundos.
2. Selecione um timbre por biblioteca. Use **Solo** e clique no instrumento desejado ou escolha **Todos**. Teste **Chiptune** com o efeito **8-bit**.
3. Use **Testar ao vivo** para ouvir o retorno instrumental ou **Gravar** para guardar a voz na sessão. Cante uma nota por vez. Em **Percussão vocal**, os ataques disparam os sons.
4. Para uma música pronta, importe ou arraste MP3, WAV ou outro formato aceito pelo navegador. O limite é de 5 minutos e 120 MB. Se importar voz isolada, mude Entrada para **Canto ou assobio**.
5. Experimente **Detectar tom** e ajuste a escala. Para canto instável, escolha pentatônica e 100% de correção. **Harmonizar** adiciona intervalos quando há dois ou mais timbres melódicos. Use o ajuste de ritmo com o BPM da música para alinhar ataques à grade de semicolcheias.
6. Compare **Original** e **Arranjo**. **Baixar WAV** exporta a opção selecionada. Salve antes de importar ou gravar outro áudio.

## Implementação e limites

- O microfone entrega blocos de 10 ms via AudioWorklet. O detector YIN usa janelas de 44 ms, mediana temporal, histerese e limiar de ruído ajustável pela calibração. O tempo de resposta também depende do microfone, do navegador e da saída de áudio. O ajuste de ritmo só ocorre depois da gravação.
- Para músicas, um Worker combina periodicidade com picos espectrais e harmônicos. Estima uma linha predominante e pode confundir baixo e voz. Não separa pistas nem transcreve todos os acordes. A harmonia é gerada a partir da escala escolhida. A estimativa de tom é aproximada, especialmente entre escalas relativas.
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

Os testes usam um sinal vocal sintético, um baixo, cliques e um microfone virtual do Chromium. Para verificar a publicação defina a variável de ambiente TEST_URL com a URL completa, incluindo a barra final.

Os MP3 do banco já estão incluídos. A reconstrução opcional com `python tools/bank.py` utiliza as instalações locais dos nove Composer em diretórios irmãos, com seus ambientes Python preparados, além do Node.js. Confira os nomes das pastas em `tools/bank.py` e `tools/chips.cjs`. Nenhuma gravação pessoal é necessária.
