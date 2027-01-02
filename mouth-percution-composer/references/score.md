# Partitura portátil

JSON UTF-8. O programa usa nomes de arquivo relativos à pasta de trabalho para entradas e saídas. Vírgula separa campos e o ponto marca frações. As posições começam no tempo 0. Exemplo completo para testar uma Kalimba instalada:

```json
{
  "bpm": 96,
  "tail": 0.7,
  "tracks": [
    {
      "instrument": "kal",
      "patch": "kal0",
      "model": "c17",
      "stroke": "open",
      "gain": 0.68,
      "pan": -0.12,
      "notes": [
        [0, 0.75, "C4", 0.72],
        [1, 0.9, ["E4","G4"], 0.51],
        {"at": 2, "length": 1.6, "note": 72, "v": 0.79, "stroke": "nail"}
      ]
    }
  ]
}
```

## Campos

- `bpm` vai de 30 a 300. Uma posição de 1 equivale a uma semínima, 0.5 a uma colcheia e 0.25 a uma semicolcheia. O tempo em segundos é a posição multiplicada por 60/BPM. Compasso 4/4 começa em 0, 4, 8. Compasso 3/4 começa em 0, 3, 6.
- `tail` acrescenta de 0 a 8 segundos de silêncio final, padrão 0.75. A duração total é o maior valor de `at + length` convertido em segundos mais a cauda. Limite de 610 s. Para uma duração exata, ajuste a última nota ou use uma nota final com `v: 0` até o tempo desejado e `tail: 0`.
- Cada faixa de `tracks` usa `instrument` com o ID do pacote, `patch` opcional, `gain` de 0 a 2 (padrão 0.72), `pan` de −1 a 1 (esquerda a direita, padrão 0) e `notes`. Somente quando há um único instrumento instalado pode omitir `instrument`. Um mesmo instrumento pode aparecer em várias faixas.
- Evento curto: `[at, length, note, v, patch]`. Os dois últimos campos são opcionais. Em objeto use as mesmas chaves. `at` vai de 0 a 3000 e `length` de 0.005 a 100 tempos. `note` aceita MIDI 0–127, também fracionário, ou nome como C4, F#4, Bb3. Dó central é C4 = 60. Até 12 notas em uma lista formam um acorde. Um ataque de percussão usa a primeira nota como marcador e ignora a altura. A intensidade `v` vai de 0 a 1, padrão 0.75. Exemplo de toque sem afinação: `[0,0.48,60,0.8,"body25"]`.
- O `patch` do evento tem prioridade sobre o da faixa. Use chaves da listagem. Números são índices a partir de zero. Em amostra melódica, `to` indica um deslize contínuo até a nota final ao longo da duração. Exemplo: `{"at":1,"length":0.65,"note":64,"to":"G4","v":0.55}`. Não há deslize nas batidas ou no motor NES.
- Timbres longos usam sustentação em laço com transição suave. Handpan e Kalimba deixam a amostra decair. Dê tempo às ressonâncias e encurte o evento se precisar abafá-las. O mixer aplica a mesma normalização a toda a música.

## Conferência e recuperação

A saída é estéreo PCM de 16 bits, 44,1 kHz. Não sobrescreve arquivos. O comando check verifica a grade, bancos, notas e arquivos de amostras. Confirme também com render para testar dependências e opções do NES. O pico deve ser positivo até 0.926. Investigue RMS muito baixo, lacunas ou finais interrompidos. Um banco inválido ou ausente deve ser extraído novamente. Para localizar um modelo use `node scripts/play.mjs models`. Se o FFmpeg não estiver no PATH, instale-o pelo gerenciador do sistema com a autorização apropriada, ou use uma instalação disponível.

MP3 opcional após a revisão do WAV: `ffmpeg -n -i musica.wav -codec:a libmp3lame -q:a 2 musica.mp3`. Para separar faixas, filtre cópias do JSON por faixa e conserve uma nota silenciosa no mesmo tempo final em todas. Cada arquivo é normalizado individualmente. Se for remixar, use os volumes da partitura como referência. Para saber quanto o renderer amplia, confira o campo de ganho na saída quando disponível. O programa não contém o editor de canto, o separador ou os modelos do site.
