---
name: mouth-percution-composer
description: Compose, arrange, render and verify music with one or more standalone Mouth Percution instrument packs. Use for downloaded Handpan, Omnichord, Seaboard, Stylophone, Theremin, Chiptune, LIVEN Ø, Kaossilator, Otamatone, HandMusic, Kalimba or NES packs, offline scores and WAV output. For the original full Composer synth projects use their native skill when requested.
---

# Mouth Percution Composer

Trabalhe no idioma da pessoa. Resolva os caminhos dos scripts a partir da pasta deste SKILL.md. Mantenha partituras, exportações e versões no diretório de trabalho da pessoa, fora da instalação. O motor funciona sem o site, sem conta, sem rede e sem o Aprendiz.

## Começar com o que existe

1. Verifique `node --version` (18 ou superior) e execute `node scripts/play.mjs list`. Cada linha traz identificador, nome, quantidade de sons e timbre inicial. Use o caminho absoluto do script se estiver em outra pasta. Para os bancos de MP3, verifique também `ffmpeg -version`. O NES só precisa de Node.
2. Com apenas um instrumento instalado, use esse instrumento em todas as partes compatíveis. Se a pessoa indicar um instrumento específico ausente, informe qual ZIP falta. Não acrescente outra família sem pedido. Se a pasta parecer vazia, confira se a extração criou uma pasta duplicada. Também pode definir `MOUTH_INSTRUMENTS` como o caminho absoluto da pasta que contém os identificadores.
3. Consulte `node scripts/play.mjs list ID` ou `node scripts/play.mjs list ID termo` para escolher as amostras pelo nome e pelo registro. Abra [como tocar cada instrumento](references/instruments.md) na família usada. As entradas marcadas `hit` mantêm a altura do ataque. Um MP3 de uma nota é uma amostra de referência.
4. Para descobrir a sintaxe, use `node scripts/play.mjs example ID teste.json`. Isso gera um exercício curto. Componha a peça solicitada em outro arquivo. Consulte [partitura, mistura, problemas e entrega](references/score.md) para acordes, slides, dinâmica, kits, lâminas e canais do NES.
5. Valide com `node scripts/play.mjs check musica.json` e renderize com `node scripts/play.mjs render musica.json musica.wav`. Se o arquivo existir, use outro nome. Confira o pico, RMS e duração retornados. Ouça o começo, a transição mais cheia e a nota final quando tiver saída de áudio. Se não houver como escutar, informe quais medições fez.

## Construir o arranjo

Respeite andamento, duração, instrumentação, material fornecido e intenção expressiva. Se faltarem detalhes, escolha uma métrica e uma tonalidade tocáveis. Planeje a duração em tempos incluindo a cauda. Escreva um motivo curto, responda com outro contorno, varie o ritmo de uma reprise e faça uma resolução. Preserve pausas entre frases. Não preencha automaticamente cada tempo.

- Com um banco melódico, use articulações da própria família e deixe o baixo respirar. Em uma linha monofônica, intercale baixo e frase ou faça arpejos. Para solos de um timbre específico, mantenha exatamente essa chave.
- Para percussão corporal, use o pulso grave, uma resposta média e detalhes mais agudos. Preserve a limitação de tocar só sons corporais quando pedida.
- Em grupo, evite dobrar a melodia o tempo inteiro. Separe tessituras e ataques. Reserve o centro para baixo e voz principal, use panoramas pequenos nas respostas. Para revisar, renderize faixas isoladas mantendo os mesmos tempos.
- Entregue o áudio e o JSON editável, com BPM, instrumentação, escolhas importantes, limitações e créditos aplicáveis. Siga as instruções no arquivo de avisos do pacote. Mantenha a origem de amostras e permissões de terceiros.

O formato portátil oferece as amostras e o motor de cinco canais do NES. Quando a pessoa pedir a síntese física, os parâmetros de hardware ou a importação MIDI de uma biblioteca Composer completa instalada, siga o SKILL.md e a referência de partitura dela. Os formatos JSON desses motores variam. Confira a documentação da instalação local antes de usar parâmetros nativos.
