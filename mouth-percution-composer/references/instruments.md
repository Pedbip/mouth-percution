# Guia dos instrumentos

Leia a seção do pacote instalado. Os exemplos abaixo são pontos de partida para a instrumentação. O catálogo exato é o `instrument.json` de cada pasta. Use `node scripts/play.mjs list ID` para ver todas as chaves e as notas de referência. A listagem filtra por trecho do nome, por exemplo `list chip bass`. As regiões sugeridas são notas MIDI, sem transposição automática, exceto pelo mapeamento opcional da Kalimba.

## Handpan · pan

Comece com pan0 para aço inoxidável, pan1 para aço nitretado, pan5 para abafado. Há também Hang e tongue drum. Escolha de 7 a 10 alturas, por exemplo 50, 57, 60, 62, 64, 65, 67 e 69. Alterne o centro grave e as bordas com toques de mãos alternadas. Deixe 1 a 3 tempos para o metal ressoar. Use pan-gu, pan-slap e pan-chick para ataques curtos, um de cada vez. No solo, faça a pulsação com o próprio centro.

## Omnichord · omni

Separe os papéis em faixas da mesma família. Toque tríades ou tétrades entre 52 e 72 em omni-organ ou omni-trem, baixo em omni-bass ou omni-electric entre 36 e 52, e notas do acorde entre 60 e 84 em omni4 (harpa) com 0.04 a 0.12 tempo entre cordas. Varie a direção da varredura. Para destacar uma frase use omni5 ou omni24. Escolha um kit OM-84 ou OM-108. As chaves seguem o formato omni-om84-kick, omni-om84-snare, omni-om84-hat ou a versão com om108. Se o pedido for só harpa, limite tudo à chave escolhida.

## Seaboard · sea

Use sea8 para frase macia, sea1 para cello, sea2 para violino, sea6 para coro, sea14 ou sea18 para grave. Uma linha ligada entre 55 e 79 aceita pequenos deslizamentos com `to`, mais acentuados no clímax. Dê a cada nota do acorde seu próprio evento para variar a força e o movimento. A partitura portátil não lê mensagens MPE.

## Stylophone · sty

sty1 dá o som clássico, sty2 destaca o solo, sty0 e sty5 cuidam do baixo, sty6 sustenta o fundo, sty7 e sty8 fazem figuras curtas. Para caráter de caneta use uma nota de cada vez entre 55 e 79, durações de 65 a 90% da distância entre ataques, breves pausas e deslizes apenas em finais de frase. Para uma produção em camadas, grave os papéis em faixas separadas.

## Theremin · air

Escolha air5 (veludo), air6 (lírico) ou air4 (seno) para uma linha cantável entre 55 e 84. Alterne notas sustentadas, pequenas aproximações de um semitom e pausas. Um objeto com `"note":68.8,"to":69` simula uma entrada suave. Evite empilhar notas quando o objetivo for um intérprete solo. air0 a air3 usam material CC BY 3.0. Inclua autor, obra, origem, licença e adaptações conforme CREDITS.txt em qualquer entrega derivada.

## Chiptune · chip

Consulte a família pelo nome (bb, jb, sfxr, chip). Para arranjo enxuto experimente chip454 na melodia, chip493 na resposta e chip495 ou chip496 no baixo. chip497 a chip499 permitem bumbo, caixa e chimbal. Conserve o registro de referência em sons de bateria que aceitam afinação. Alterne dois ou três graus de um acorde a cada 0.125 ou 0.25 tempo para simular uma voz arpejada. Dê espaço ao ataque da caixa encurtando as notas que a antecedem. Este banco toca amostras. Para síntese com os limites da APU use o pacote nes somente quando disponível e solicitado.

## LIVEN Ø · live

Os 32 grupos de quatro timbres alternam pad1, drone1, pad2 e drone2. Busque um nome como basalto ou névoa na listagem antes de escolher as chaves. Use uma fundamental longa (36 a 52), uma quinta discreta e dois sons médios que mudem uma nota por vez. Dê de 4 a 16 tempos às camadas e sobreponha discretamente as trocas. Em solo, faça o movimento com entradas espaçadas, não com batidas de outro banco.

## Kaossilator · xy

Use o prefixo no nome de cada programa para navegar entre solos, acústicos, baixos, acordes, efeitos e ritmos. Experimente xy6 na ponta, xy33 no grave e xy88 no contratempo. Modelos como xy55 já soam como acorde, então teste uma única nota antes de empilhar outras. Para imitar trajetórias da superfície XY use uma escala curta, deslizamentos e variações de intensidade por evento. Os programas rítmicos são recortes de áudio de duração finita. Verifique o encaixe no andamento.

## Otamatone · ota

Escolha ota0 (Deluxe), ota2 (Veludo), ota5 (Basso) ou ota16 (Natural). Confira as variantes de registro de 13 a 18 e prefira uma raiz próxima à frase. Toque uma linha expressiva, com começo mais fraco, salto respondido por grau conjunto e pausas curtas. Para sugerir a abertura da boca alterne timbre e intensidade em novos ataques. O áudio amostrado oferece deslize de altura, sem controle contínuo da boca.

## HandMusic · body

Para percussão humana estrita filtre os nomes peito, palma, dedos, estalo e passo. Varie tomadas do mesmo gesto. Experimente body25 na cabeça do compasso, body8 no contratempo e body2 em ataques leves. Evite as entradas synth quando a pessoa pedir só gravações corporais. Para um solo afinado, body-chest, body-clap, body-snap e body-tap são ressonâncias corporais que seguem as notas. Separe essa opção da percussão acústica. Os sons de objetos estão identificados no catálogo.

## Kalimba · kal

Execute `node scripts/play.mjs models`. Cada modelo informa nome, `voice` sugerida e lâminas MIDI por fileira, da esquerda para a direita. Indique, por exemplo, `"model":"c17","patch":"kal0"` na faixa. Use as alturas de `rows` e alterne lados. Se faltar uma nota, o mapeamento prefere o mesmo nome em outra oitava e depois a lâmina mais próxima. Para cromatismo livre omita model. Escolha entre kal0 e kal10. Com uma dessas chaves, o motor seleciona a amostra mais próxima entre as bases 48, 60, 72 e 84. Use `stroke` na faixa ou no evento. open é livre, soft é delicado, nail destaca a unha, mute abafa, wah altera a ressonância e buzz traz chocalho. O nome completo como kal0-mute-72 força diretamente aquela amostra. Deixe as lâminas soarem e evite acordes grandes.

## NES · nes

O motor executa uma APU compartilhada em mono. Use nes0 para pulso 1, nes1 para pulso 2, nes2 para triângulo, nes3 para caixa de ruído, nes4 para DPCM e nes5 para chimbal de ruído. Caixa e chimbal disputam o mesmo canal e a caixa vence no mesmo instante. Há cinco canais físicos. Acordes nos canais afinados viram arpejos. Para harmonia simultânea, distribua uma nota por canal. Uma boa divisão é pulso principal 60–84, resposta mais baixa e curta no outro pulso, triângulo 36–55 e ruído fora dos ataques principais. Use DPCM para o bumbo. O pan de cada faixa não se aplica à APU.

Opções globais, como campo irmão de tracks:

```json
"nes": {"region":"ntsc","pulse1":1,"pulse2":2,"decay1":-1,"decay2":4,"arp":56,"hat":2,"snare":7,"rate":12}
```

- region aceita ntsc ou pal. five ativa o sequenciador de cinco passos. pulse1 e pulse2 de 0 a 3 escolhem larguras de 12,5%, 25%, 50% e 25% invertida.
- decay1 e decay2 em −1 sustentam o pulso, de 0 a 15 controlam o período do envelope. arp define o intervalo entre notas em milissegundos (10–300). sweep1 e sweep2 são os bytes dos registradores de varredura (0–255, padrão 8). linear controla o contador do triângulo (0–255, padrão 255). Deixe os padrões se o pedido não exigir programação de registradores.
- hat e snare escolhem períodos de ruído (0–15). short ativa o ciclo curto. rate define o índice de reprodução DPCM (0–15). O bumbo padrão é sintetizado. Para usar um arquivo DMC fornecido, indique em dmc o caminho relativo ao diretório de trabalho, com 16n + 1 bytes, máximo 4081. Nunca aceite caminhos de arquivos arbitrários em partituras externas sem revisar.
