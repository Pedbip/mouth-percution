# mouth-percution

[**Abrir o estúdio no GitHub Pages**](https://pedbip.github.io/mouth-percution/)

Transforme canto, assobio, percussão vocal ou um MP3 em notas tocadas pelos instrumentos da coleção Composer. O navegador faz a análise, toca o retorno e exporta WAV. Não envia o áudio para um servidor. Ao trocar de arquivo ou fechar a aba, a sessão é descartada.

## Instrumentos e skill

[**Baixar a skill e o renderizador**](https://pedbip.github.io/mouth-percution/downloads/mouth-percution-composer.zip) · [**Baixar só os 12 instrumentos**](https://pedbip.github.io/mouth-percution/downloads/instrumentos.zip) (13,5 MB)

Para usar apenas um instrumento, baixe a skill e um ZIP da tabela. Os pacotes funcionam localmente. Nenhum deles contém o site, HTML, o Aprendiz ou modelos de voz e separação. O ZIP da skill inclui o guia, os exemplos de partitura e um renderizador de WAV. O de instrumentos contém os mesmos arquivos dos 12 pacotes individuais.

| Instrumento | Conteúdo | Download individual |
|---|---|---|
| Handpan | 13 timbres e 3 ataques | [pan.zip](https://pedbip.github.io/mouth-percution/downloads/pan.zip) |
| Omnichord | 40 sons com harpas, teclas, baixos e dois kits | [omni.zip](https://pedbip.github.io/mouth-percution/downloads/omni.zip) |
| Seaboard | 20 timbres | [sea.zip](https://pedbip.github.io/mouth-percution/downloads/sea.zip) |
| Stylophone | 10 timbres | [sty.zip](https://pedbip.github.io/mouth-percution/downloads/sty.zip) |
| Theremin | 32 timbres, 4 com atribuição CC BY | [air.zip](https://pedbip.github.io/mouth-percution/downloads/air.zip) |
| Chiptune | 500 sons | [chip.zip](https://pedbip.github.io/mouth-percution/downloads/chip.zip) |
| LIVEN Ø | 128 sons ambientes | [live.zip](https://pedbip.github.io/mouth-percution/downloads/live.zip) |
| Kaossilator | 100 programas amostrados | [xy.zip](https://pedbip.github.io/mouth-percution/downloads/xy.zip) |
| Otamatone | 19 timbres e registros | [ota.zip](https://pedbip.github.io/mouth-percution/downloads/ota.zip) |
| HandMusic | 402 sons corporais, de objetos e sintetizados | [body.zip](https://pedbip.github.io/mouth-percution/downloads/body.zip) |
| Kalimba | 57 mapas, 11 timbres, 6 articulações e 264 amostras | [kal.zip](https://pedbip.github.io/mouth-percution/downloads/kal.zip) |
| NES | Síntese de cinco canais com dois pulsos, triângulo, ruído e DPCM | [nes.zip](https://pedbip.github.io/mouth-percution/downloads/nes.zip) |

### Instalar a skill no agente

1. Instale o Node.js 18 ou mais recente. Para os bancos MP3, tenha o FFmpeg no PATH. O NES funciona só com Node. Não é necessário instalar dependências npm para tocar.
2. Extraia a skill e os instrumentos **na mesma pasta de skills do agente**, permitindo mesclar diretórios. Cada ZIP já começa com `mouth-percution-composer/`. No Codex, use a pasta de skills pessoais, como `~/.agents/skills/` ou `~/.codex/skills/` se já mantiver os Composer ali. Outros agentes com suporte a SKILL.md podem usar seu próprio diretório de skills.
3. Confira se `SKILL.md`, `scripts/`, `references/` e `instruments/` ficaram lado a lado dentro de `mouth-percution-composer/`. Para guardar os sons à parte, a variável `MOUTH_INSTRUMENTS` deve apontar para a pasta que contém `kal/`, `nes/` ou as outras famílias.
4. Abra uma nova sessão do agente. Experimente pedir “Use $mouth-percution-composer para criar uma peça original de 30 segundos só na Kalimba, com dinâmica suave. Entregue o WAV e o JSON editável.” Troque a Kalimba pelo instrumento instalado.

Exemplo no PowerShell do Windows, com os dois ZIPs na pasta Downloads. Para ter a coleção inteira, troque `kal.zip` por `instrumentos.zip`.

```powershell
$destino = Join-Path $HOME ".agents/skills"
New-Item -ItemType Directory -Path $destino -Force | Out-Null
Expand-Archive -LiteralPath "$HOME/Downloads/mouth-percution-composer.zip" -DestinationPath $destino -Force
Expand-Archive -LiteralPath "$HOME/Downloads/kal.zip" -DestinationPath $destino -Force
Set-Location "$destino/mouth-percution-composer"
```

No macOS ou Linux, com os mesmos downloads, use o terminal.

```sh
mkdir -p "$HOME/.agents/skills"
unzip -o "$HOME/Downloads/mouth-percution-composer.zip" -d "$HOME/.agents/skills"
unzip -o "$HOME/Downloads/kal.zip" -d "$HOME/.agents/skills"
cd "$HOME/.agents/skills/mouth-percution-composer"
```

Teste a instalação na pasta da skill. O comando `list` mostra apenas os pacotes presentes. Escolha arquivos novos para o resultado.

```sh
node scripts/play.mjs list
node scripts/play.mjs example kal teste.json
node scripts/play.mjs check teste.json
node scripts/play.mjs render teste.json teste.wav
```

Veja [a partitura portátil](mouth-percution-composer/references/score.md) e [as técnicas de cada instrumento](mouth-percution-composer/references/instruments.md). Os 1.531 MP3 são amostras de notas e ataques. O NES é sintetizado pelo programa. Os pacotes portáteis não incluem os editores e sintetizadores completos das bibliotecas Composer individuais. Para reconstruir os arquivos a partir do repositório execute `python tools/pack_instruments.py`. Para testar os ZIPs isoladamente execute `npm run test:packs`.

### Licenças

**O site e o Aprendiz são proprietários, com todos os direitos reservados a Pedbip.** É permitido usar o estúdio para criar e exportar. Consulte os [termos completos](LICENSE.md) para o escopo e as exceções. O material original da skill, dos instrumentos e das ferramentas portáteis é distribuído sob [MIT](mouth-percution-composer/LICENSE). Preserve os avisos de terceiros em cada pacote. Os timbres air0 a air3 do Theremin exigem o [crédito de Kirkoid](https://pedbip.github.io/mouth-percution/credits.html).

## Letra e voz experimental

**O canto sintético fica apenas em Criar música.** Gravações de microfone e MP3 importados mantêm seus próprios controles. A voz do Aprendiz não faz parte da skill nem dos pacotes de instrumentos.

1. Em **Criar música**, defina a duração, os instrumentos e o andamento. Em **Letra e voz**, escolha voz feminina ou masculina.
2. Escolha um tema e um idioma. Use **Outra letra** ou escreva um verso por linha. Após editar ou traduzir, revise o sentido e confirme a leitura.
3. Clique em **Gerar e cantar**. A voz e o acompanhamento compartilham o andamento e a harmonia da criação. A tela mostra o verso e a nota planejada enquanto toca. Uma mudança de BPM ou uma nova versão recalcula o canto.
4. Para trocar a interpretação mantendo a criação, edite os versos ou a voz e escolha **Cantar nesta música**. Use **Só voz** para ouvi-la ou baixá-la separadamente. Há controle de volume, som seco, sala, eco, voz dupla e rádio. A letra pode ser baixada em TXT.

O número de versos acompanha a duração e o andamento. A 100 BPM, por exemplo, são 4 versos para 15 segundos, 12 para um minuto e 120 para dez minutos. O editor mostra a contagem, o tempo e o BPM. Ao alterar a duração de uma criação, clique em **Gerar e cantar** para ouvir a nova música. As letras editadas ou traduzidas ficam como você as escreveu. O app pode pedir versos mais curtos se faltar tempo.

Em **Letra e voz → Autotune**, o padrão **Natural** segue as notas da música e preserva as variações de cada frase. **Suave** corrige um pouco mais a afinação. **Hyperpop** troca de nota rapidamente e reduz o vibrato. **Desligado** mantém a interpretação do modelo. Para comparar, troque o modo e clique em **Cantar nesta música**. Alterar só o volume ou o efeito extra reutiliza a voz pronta.

**Voz feminina completa.** Em português, inglês, espanhol e italiano, a [CHiAKi 1.8.3](https://chiaki.ch/en/character/chiaki) canta diretamente a partir de fonemas, durações e notas. Os modelos DiffSinger preveem o movimento da voz, a respiração e a tensão vocal ao longo do verso. O canto ainda pode ter sotaque e variar um pouco entre gerações. Se publicar o resultado, mantenha o crédito **Vocal: CHiAKi (DiffSinger)** na obra ou na descrição. O app já grava esse crédito nos metadados do WAV. Consulte os [termos do banco](docs/singing/voice-183/terms.txt).

**Voz masculina e demais idiomas.** O timbre vem do [Kokoro](docs/singing/NOTICE.md). O modo Natural aproveita o movimento da pronúncia dentro das vogais e suaviza os harmônicos das notas sustentadas. As duas vozes completas usam o [Chiaki-Vocoder](https://huggingface.co/chiakic/chiaki-vocoder) na síntese final.

**Prévia rápida** permite conferir letra e ritmo com uma voz mais leve. Desmarque a opção e peça para cantar de novo para ouvir o resultado completo. O primeiro uso baixa cerca de 130 MB para a prévia, 320 MB para a CHiAKi ou 190 MB para os demais casos. O navegador busca os dicionários eSpeak NG via jsDelivr ou unpkg. Letras e áudio ficam no aparelho. O modo instrumental dispensa esses modelos. A geração pode levar vários minutos e permite cancelamento.

O Aprendiz compara combinações de versos originais em português, inglês, espanhol, francês, italiano, alemão, japonês, coreano, mandarim, russo, hindi, árabe, turco e indonésio. Ele usa a estrutura de pares de versos reais para escolher entre alternativas dos três temas. A letra pode repetir partes, especialmente em músicas longas. Veja [o que foi treinado e avaliado](CALIBRACAO.md#canto-das-criações).

Os 131 itens de pronúncia incluem variantes regionais. Nos demais idiomas, escreva sua letra ou use a [tradução local do navegador](https://developer.chrome.com/docs/ai/translator-api) quando disponível. Em japonês, escreva em kana. A voz ainda pode soar artificial ou ter sotaque, sobretudo em idiomas sem timbre nativo. Os filtros de escrita e pronúncia não garantem que toda frase tenha sentido.

Os testes `npm run test:singing` e `npm run test:voices` exigem acesso aos dicionários. O primeiro verifica criação, cancelamento, prévia, karaokê, afinação e exportação. O segundo gera uma frase por timbre em cada um dos 14 idiomas. Para testar apenas dois idiomas, use `npm run test:voices -- pt en`.

## Usar o estúdio

Escolha **Cantar e gerar**, **Importar áudio** ou **Criar música**. Para experimentar primeiro, dê play na demonstração. Em **Escolha os sons**, alterne entre conjuntos e instrumentos individuais. Durante a criação, use **Trocar instrumentos** e **Voltar à criação** para ajustar a seleção sem perder os valores de duração e BPM.

A barra de reprodução acompanha a rolagem. No celular, toque em **Ver faixas** para chegar à lista. Use **Ver e ouvir** para conferir uma parte ou **Editar faixas** para abrir o modo manual. No computador, passe o ponteiro pela onda para consultar o tempo. Fora dos campos de edição, as setas esquerda e direita movem a reprodução em cinco segundos. Quando nenhum controle está selecionado, a barra de espaço toca ou pausa.

## Ajustar o estúdio à sua voz

Por padrão, **Canto → música**, **Canto ou assobio** e **Voz por volume** usam o começo da voz no microfone como referência para esta sessão. Cante em uma altura confortável para começar. O estúdio leva esse centro para perto de Dó4. Desça ou suba em relação ao seu próprio tom para tocar notas graves ou agudas.

Para começar uma música já em uma nota extrema, abra **Calibrar → Medir minha voz** e fale naturalmente durante quatro segundos. A medição descarta silêncios e saltos isolados. A indicação grave, média ou aguda descreve a altura central observada. A medição não classifica a extensão vocal. O navegador salva apenas o valor da referência. Use **Esquecer** para outra pessoa começar do zero ou desmarque **Ajustar à minha voz** para seguir a altura real.

A referência vale para o retorno e o arranjo da gravação. Ao incluir a voz original, o ajuste usa oitavas inteiras para preservar a tonalidade. Assovios muito agudos, gritos no modo expressivo, percussão vocal, a demonstração e os arquivos importados mantêm o tratamento próprio.

## Repetir e instrumentar um trecho

1. Abra **Trechos** no canto da onda. Arraste sobre a onda, em qualquer direção, ou marque **Marcar início A** e **Marcar fim B** durante a reprodução. Para ajustar com precisão, digite os tempos em minutos e segundos ou use as setas sobre um marcador. Cada passo vale um centésimo de segundo. Segure Shift para avançar ou recuar um segundo.
2. Ligue **Repetir trecho** e toque em **Ouvir de A**. Compare **Original** e **Arranjo** ou ouça uma fonte separada. O botão de repetição ao lado de Play também liga e desliga o loop. Desligá-lo mantém os pontos marcados. **Selecionar tudo** seleciona a música inteira.
3. Em **Instrumentos do trecho**, escolha um ou dois aparelhos por faixa. **Padrão da faixa** segue o arranjo geral. **Silêncio** retira aquela parte. Para ouvir só os aparelhos escolhidos, toque em **Silenciar as demais**. A bateria tem controles separados de bumbo, caixa e chimbal. Se houver vozes ou famílias de instrumentos detectadas, elas também aparecem.
4. Toque em **Aplicar ao trecho**. Para dividir a música, use **+ Novo trecho** ou arraste em outra parte. A lista de trechos salvos permite voltar a uma edição. Uma nova aplicação substitui só a área selecionada e conserva o que estava antes e depois. Há **Desfazer** e **Restaurar padrão**.

Ao mudar de instrumento ou conjunto, os aparelhos externos à nova seleção ficam suspensos nos trechos já salvos. Para usá-los novamente, marque a opção com os nomes deles abaixo do player. As escolhas e os silêncios continuam salvos.

As marcações são locais à sessão e usam segundos, inclusive se você mudar o BPM. **Baixar WAV** em **Arranjo** salva a música inteira com as mudanças, sem multiplicar o trecho em loop. O WAV do original continua intacto. As divisões mudam a orquestração das partes detectadas. Uma voz sem notas estáveis pode ser mantida ou silenciada. A reverberação de uma nota pode continuar depois da troca de instrumento.

## Criar música sem gravar

Em **Criar música → Andamento**, digite um valor de **40 a 240 BPM** (batidas por minuto) ou arraste o controle. A mudança também funciona durante a reprodução. **Auto** recupera o andamento sugerido pelo estilo. O BPM manual continua nas próximas músicas e variações até você voltar ao automático. A duração permanece exata porque o último acorde se ajusta ao tempo restante.

Escolha um instrumento, combine vários ou use um dos conjuntos. Abra **Criar música**, selecione uma duração entre **15 segundos e 10 minutos** e toque em **Gerar e ouvir**. Em [**Livre**](https://pedbip.github.io/mouth-percution/?v=273&estilo=livre), o gerador leva os instrumentos em conta e compõe do zero. Também é possível escolher Pop, Balanço, Ambiente, 8-bit, Handpan ou Eletrônica.

### Aprendiz 2.6

Cada toque em **Gerar e ouvir** cria uma nova estrutura, harmonia, melodia e divisão rítmica. A música pode desenvolver e retomar frases que acabou de compor. Reproduzir, editar um trecho ou exportar preserva a criação atual. **Outra versão** mantém o tema e varia a interpretação. Em **Conjuntos**, você escolhe os aparelhos e os efeitos.

Para experimentar, escolha **Instrumentos → Chiptune** e abra **Criar música**. Em **Clima 8-bit**, escolha um dos sete climas ou use **Livre** para combinar características rítmicas e melódicas a cada criação. **8-bit · Trio**, **Arcade** e **Cristal** acrescentam Stylophone ou Omnichord. Você também pode montar a própria combinação e selecionar **Estilo → 8-bit**.

Os links abaixo abrem o estúdio com o estilo selecionado. Cada criação é nova, mesmo ao reabrir o mesmo link ou usar o mesmo BPM.

| Clima | O que ouvir |
| --- | --- |
| [Suave](https://pedbip.github.io/mouth-percution/?v=273&estilo=suave) | Melodia arredondada, pausas e baixo mais presente. |
| [Plataforma](https://pedbip.github.io/mouth-percution/?v=273&estilo=plataforma) | Saltos curtos e respostas entre os tempos fortes. |
| [Corrida](https://pedbip.github.io/mouth-percution/?v=273&estilo=corrida) | Baixo em movimento e viradas rápidas. |
| [Aventura](https://pedbip.github.io/mouth-percution/?v=273&estilo=aventura) | Tema cantável e uma segunda voz que responde nas pausas. |
| [Batalha](https://pedbip.github.io/mouth-percution/?v=273&estilo=batalha) | Graves insistentes e cortes na batida. |
| [Funk arcade](https://pedbip.github.io/mouth-percution/?v=273&estilo=funk) | Acentos deslocados, notas curtas e baixo sincopado. |
| [Espacial](https://pedbip.github.io/mouth-percution/?v=273&estilo=espacial) | Notas longas e mais espaço entre os arpejos. |

Em [**Instrumentos → Handpan**](https://pedbip.github.io/mouth-percution/?v=273&estilo=handpan), o som grave do centro alterna com toques no anel e as notas continuam vibrando entre as mãos. Use o estilo **Handpan** para tocar as mesmas ideias com outra seleção de instrumentos.

Experimente também [Pop](https://pedbip.github.io/mouth-percution/?v=273&estilo=pop), [Balanço](https://pedbip.github.io/mouth-percution/?v=273&estilo=balanco), [Ambiente](https://pedbip.github.io/mouth-percution/?v=273&estilo=ambiente) e [Eletrônica](https://pedbip.github.io/mouth-percution/?v=273&estilo=eletronica).

As novas redes do Aprendiz escolhem notas, duração, força e ritmo. A cada frase, o gerador também pode ajustar a quantidade de toques e o espaço entre eles, sem mudar o BPM. Em conversões com a sonoridade 8-bit, o modo **Produção** toca as notas dos acordes em sequência, preservando a linha principal e o baixo reconhecidos. Veja [como foi feito o treino e o que os testes medem](CALIBRACAO.md).

Em músicas longas, temas e refrões voltam entre pontes e mudanças na intensidade. A onda indica a atividade das notas. **Baixar WAV** salva a criação em estéreo, a 44,1 kHz, com a duração escolhida. Dez minutos ocupam cerca de 106 MB.

Use **Voltar ao áudio** para recuperar o arquivo e a separação anteriores. Guarde o WAV da criação antes de voltar. O limite de importação de áudio continua em 5 minutos.

## Separar faixas no Aprendiz 2.4

1. Importe o áudio. A análise rápida começa sozinha. Se quiser ouvir as fontes, toque em **Separar faixas**. Na primeira vez, o navegador baixa cerca de 110 MB de modelos e bibliotecas. Você pode cancelar durante o processamento ou usar **Desfazer** depois.
2. Em **Faixas do MP3**, ouça a voz principal, os apoios detectados, a bateria, o baixo, o piano, as famílias instrumentais e a ambiência estimada. Toque na onda para escolher um trecho e em **Ouvir** em outra linha para trocar de fonte no mesmo ponto. O WAV de cada linha tem o mesmo início, duração e ajuste de volume global.
3. Em **Produção**, escolha um ou mais aparelhos. O Aprendiz combina características das fontes com as dos timbres de cada aparelho. Em **Ver e ouvir**, compare o arquivo, as fontes usadas e o que o instrumento vai tocar. O modo **Manual** mantém as escolhas de aparelho e timbre.

Com **Separar faixas**, o Aprendiz procura harmonias vocais e diferenças entre os canais estéreo. Se encontrar vozes de apoio, aparece um segundo seletor. Para cada grupo, escolha o canto gravado, instrumentos, ambos ou silêncio. **Separar voz** é a versão rápida e mantém o conjunto das vozes em uma única gravação.

O Aprendiz busca sete famílias no acompanhamento. Ele estima violão, guitarra, cordas de arco, sopros, metais, teclas e harpa ou lâminas. Quando a identificação é incerta, o som continua em **Outros instrumentos**. As notas reconhecidas têm linhas próprias no arranjo. O piano e o conjunto instrumental também orientam a análise dos acordes. A bateria fornece o pulso e as batidas. A ambiência é uma estimativa extraída dos outros instrumentos.

A separação funciona melhor quando as fontes têm sons distintos. Cantores em uníssono podem ficar juntos, e partes de um instrumento podem aparecer em várias faixas. Cada onda tem sua própria escala. Confira o nível e a indicação de sinal fraco antes de comparar. Os arquivos separados são mono, a 22,05 kHz. O original permanece disponível para comparação.

## Converter um MP3 com o Aprendiz

Ao abrir uma música, **Aprendiz → Produção** acompanha a linha principal mesmo quando o baixo ganha volume. Nos trechos em que só há uma voz ou um instrumento, o Aprendiz reduz entradas falsas de acompanhamento. Em notas longas, acompanha variações de força e pequenas inflexões de afinação. Quando a banda entra, ajusta o volume das partes para deixar a melodia audível.

Se duas linhas diferentes aparecem juntas, procure **2ª melodia → Ver e ouvir**. Essa faixa mostra as notas de apoio estimadas. No **Manual**, toque em **S** para ouvi-la sozinha, em **M** para silenciá-la ou escolha até dois instrumentos para tocá-la. O Aprendiz tenta evitar duplicar a melodia e o baixo. Ele também considera a segunda linha ao escolher a posição dos acordes.

No MP3 inteiro, a segunda linha pode vir de um cantor ou de um instrumento. Para procurar uma segunda voz no canto, use **Separar voz** ou **Separar faixas** e escolha a reprodução da voz em notas. As linhas de notas são estimativas e podem perder passagens rápidas, cantores em uníssono e partes encobertas.

Troque para **Equilibrado** para reduzir a intervenção na transcrição. Em MP3, **Sem revisão** volta à distribuição de instrumentos da versão 2.1. A troca aproveita o áudio já analisado. Em Produção, o efeito Natural inclui reflexões estéreo curtas. A exportação de faixas longas agenda os sons em blocos de seis segundos e preserva as notas que atravessam os blocos.

## Orquestração do Aprendiz 2.2

Em **Instrumentos → Combinar**, escolha os aparelhos que quer ouvir. Ao converter um MP3 ou gerar uma banda a partir de canto, a rede avalia timbres para voz, melodia, segunda melodia, baixo, acordes, bumbo, caixa, chimbal e efeitos. A decisão considera o registro da linha, a duração e a frequência das notas, os sons que coincidem com elas e o efeito escolhido. Uma frase rápida pode favorecer a Kalimba e uma voz longa pode favorecer o Otamatone Natural. O resultado depende da música e dos instrumentos disponíveis.

O arranjador compara formações, reduz a competição entre timbres parecidos e procura preservar um único baixo e um único bumbo. Em **Manual → Detalhar bateria**, cada batida pode ter um instrumento diferente. Para escolher a dupla de uma faixa, use os dois seletores da linha. O volume e o equilíbrio continuam sob seu controle.

A faixa **Efeitos** pode surgir nas pausas de músicas mais longas em **Produção** e em **Canto → música**. Ela responde à frase com uma repetição mais suave da nota final. Use **Ver e ouvir** para conferir ou **M** no Manual para silenciar. Essa resposta é criada pelo arranjador. O eco e a ambiência de cada instrumento também recebem ajustes independentes.

O [relatório de treino e comparação](CALIBRACAO.md) explica os exemplos, a avaliação e os limites do modelo. Os pesos são fixos e a conversão acontece localmente. As gravações de quem usa o site ficam fora do treino.

## Compare o que cada instrumento toca

Toque em **Ver e ouvir** abaixo do nome da parte. As ondas mostram o áudio original e a prévia de cada aparelho separadamente, antes do volume e do equilíbrio do mixer. Cada linha usa sua própria escala de amplitude. Os traços verticais indicam os ataques detectados. Abaixo das ondas aparecem a nota ou o som e os tempos de início e fim. Toque na onda para posicionar o cursor, use **Próximo som** para pular para a próxima entrada e **Ir para este ponto** para voltar à música.

Escolha janelas de 1, 3, 6 ou 12 segundos. Na bateria, abra a lista para ouvir só o bumbo (tum grave), a caixa (tá seco) ou o chimbal (tss metálico). A linha Original contém a gravação inteira. Os instrumentos são reconstruções das notas detectadas, e a voz extraída é uma estimativa.

## Orquestração neural

Ao importar um MP3, o app estima a pulsação local, compara os ataques de bateria, baixo, voz, acordes e melodia e corrige os desencontros mais prováveis. Ajusta também as durações para evitar notas graves sobrepostas, compensa o tempo de ataque das amostras e escolhe inversões de acordes que abrem espaço para a melodia. O **Ajuste de ritmo** começa em 90% no Automático para MP3. No Manual, reduza-o para conservar mais das diferenças de tempo do original.

Em **Canto → música**, a banda usa a linha cantada para escolher acordes, movimento do baixo, intensidade e ritmo. Com um MP3, toque em **Separar voz** e depois em **Recriar banda** para substituir o acompanhamento estimado por uma nova composição a partir do canto. **Outra versão** varia a base. **Voltar à banda** recupera a análise do arquivo.

### Como o Aprendiz revisa os arranjos

Ao importar áudio, o modelo compara 12 possíveis fundamentais de acorde com as alturas do baixo, a melodia e as notas que permanecem ao fundo. O modo **Equilibrado** exige evidência adicional se o acorde for curto e isolado. Depois, o app testa posições do mesmo acorde ao longo da frase para reduzir saltos e abrir espaço para o baixo e o canto. Em **Canto → música**, o modelo dá mais peso ao repertório de canções quando a linha cantada avança por graus próximos. Para arpejos, prioriza os exercícios de acordes. Consulte [dados, resultados e reprodução do treino](CALIBRACAO.md).

A revisão compara três intensidades de edição em cada trecho de até oito tempos. A rede estima a confiabilidade dos ataques por duração, intensidade, concentração de notas, salto e retorno de oitava, sobreposição vocal, proximidade da pulsação e repetições. A avaliação penaliza tanto o excesso de notas suspeitas quanto a perda de notas da frase. O canto tem proteção contra cortes. As opções **Mais fiel**, **Equilibrado** e **Mais limpo** mudam o peso dessas penalidades. **Sem revisão** permite comparar a transcrição antes dessa etapa. A análise recomeça da transcrição a cada troca.

O arquivo `docs/profiles.js` reúne medições dos 1.260 sons do catálogo. Para atualizar, use `python tools/profiles.py` com NumPy e SoundFile. O app compara ataque, sustentação, brilho, energia na fundamental e duração dentro das famílias escolhidas. Pode trocar o timbre nos trechos fortes, respeitando as escolhas fixas no Manual. Os sons web são amostras e articulações da biblioteca. Nem todos os controles e modelos físicos dos sintetizadores originais estão emulados.

## Separe o canto da banda

1. Importe o arquivo e toque em **Separar voz**. Na primeira vez, o navegador baixa cerca de 51 MB para o processamento local. Você pode cancelar a separação ou desfazê-la para recuperar a análise rápida.
2. A linha **Voz** segue o canto. **Melodia**, **Baixo**, **Acordes** e **Bateria** são estimados a partir do acompanhamento. Escolha **Instrumentos**, **Voz isolada**, **Voz + instrumentos** ou **Sem voz**. Para ouvir apenas o áudio extraído, escolha **Voz isolada** e ative **S** na linha Voz no Manual.
3. No **Manual**, selecione o primeiro instrumento e use **+ 2º aparelho** na mesma linha. O controle entre os nomes equilibra os dois timbres. O outro regula o volume da parte inteira. Escolher um aparelho novo também o ativa na biblioteca. **Detalhar bateria** dá controles independentes para bumbo, caixa e chimbal. **Agrupar bateria** volta à configuração do kit.
4. Para exportar as partes audíveis, selecione **Arranjo** e **Baixar WAV**. A separação pode deixar sons residuais e confundir instrumentos com canto. Vozes simultâneas ficam juntas. Com pouca evidência vocal, o app deixa a voz desativada ou mantém a análise rápida.

A separação usa [Spleeter 2stems](https://github.com/deezer/spleeter) na [conversão FP16 de sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/source-separation-models) e ONNX Runtime Web 1.22.0. Os arquivos estão em `docs/separation`, com licenças e avisos. O navegador precisa de WebAssembly SIMD. A análise usa janelas de 4096 amostras a 44,1 kHz, estima máscaras para voz e acompanhamento em blocos sobrepostos e combina os canais em uma faixa vocal mono. As demais partes são recriadas a partir de notas e ataques estimados.

## Kalimba

Escolha **Instrumentos → Kalimba** para tocar só com ela ou **Conjuntos → Kalimba e banda** para combiná-la com outros instrumentos. No solo, a Kalimba toca até o baixo e a percussão. Na banda, divide o arranjo com Seaboard, Omnichord e HandMusic. Em **Instrumentos → Combinar**, monte outra formação sem reimportar o MP3.

Em **Manual**, ative **Kalimba** para ver os controles de modelo e toque. **Livre** conserva as alturas da linha. Os 57 mapas da [Kalimba Composer 6.0.1](https://github.com/Pedbip/kalimba-composer) aproximam cada nota de uma lâmina disponível, preservando seu nome em outra oitava quando possível. Os acordes juntam lâminas repetidas e escalonam os ataques em até 19 ms entre notas. O modelo sugere um timbre, que pode ser trocado por qualquer um dos 11 do cartão.

No arranjo, duração, intensidade e função musical orientam a escolha entre aberto, unha, suave, abafado, uá e chocalho. É possível fixar um desses toques nas partes afinadas. No retorno ao vivo, o automático usa o toque aberto, pois a duração da nota ainda é desconhecida. Em **Ver e ouvir**, confira o toque e ouça a onda da Kalimba para ver as notas adaptadas.

## Otamatone

Escolha **Voz de bolso** para tocar a voz ou o tema no Otamatone, com Omnichord e percussão corporal. Em **Instrumentos**, escolha **Otamatone** para ouvir o aparelho sozinho. O Manual oferece 19 opções do Otamatone Composer 1.7.1, incluindo Natural nos registros médio, grave e agudo. Os índices anteriores continuam iguais. Veja os [créditos do banco](docs/credits.html).

A distribuição automática prioriza a voz e a melodia. O Aprendiz interpreta duração, intensidade, pulso, intervalo, pausa e densidade para escolher nota limpa, abertura de boca, vibrato tardio ou deslize. Em **Ver e ouvir**, confira os gestos do trecho selecionado. Em músicas importadas, desligar a revisão do Aprendiz desliga os gestos automáticos. Os acordes são arpejados apenas no Otamatone. O arranjo solo usa várias camadas do instrumento, com percussão derivada por filtros e envelopes.

## Escolha instrumentos completos

Importe um MP3 no modo Automático. Em **Instrumentos**, toque em **Omnichord** para ouvir um arranjo inteiramente dessa família. Para adicionar Stylophone ou Chiptune, toque em **Combinar** e selecione os instrumentos. **Só um** volta à seleção individual. O arranjo é recalculado sem precisar importar o arquivo de novo. A mesma escolha funciona com a banda criada a partir de canto.

O app distribui as partes entre as famílias escolhidas e seleciona sons por registro, duração, andamento e função musical. Uma mesma linha pode alternar ataques curtos e notas sustentadas. A tela mostra quais sons foram usados. Por exemplo, um arranjo de Omnichord pode combinar flauta, baixo elétrico, cordas, varreduras de harpa e bateria OM-108. As escolhas dependem das partes detectadas.

## Cante para criar música

1. Na entrada **Canto → música**, escolha o estilo e toque em **Cantar e gerar**. Use fones e cante ou assobie uma frase no seu ritmo. O retorno toca a melodia durante a gravação.
2. Toque em **Gerar música**. O app estima tom e andamento, ajusta a linha cantada e toca uma versão com acompanhamento. **Outra versão** alterna entre três variações sem regravar.
3. Para manter o canto, marque **Incluir voz original**. A gravação permanece com a afinação e o tempo originais. A linha instrumental fica mais baixa para dar espaço à voz. Para exportar a mixagem, selecione **Arranjo** e **Baixar WAV**.

Para usar um áudio que você já gravou, importe o arquivo e troque a entrada para **Canto → música**. Para transformar só as notas da voz, use **Canto ou assobio**.

O arranjo é criado localmente. O app avalia intervalos entre ataques e alinhamento das notas para estimar a pulsação. Escolhe uma sequência de tríades pela duração, força e posição das notas e procura inversões que suavizem as trocas. O baixo e a bateria seguem essa sequência, com acentos da voz, pausas e uma resolução final. O ritmo usa uma grade regular. Em frases muito curtas, com mudanças de andamento ou pouca definição de altura, a estimativa pode precisar de ajustes no Manual.

## Tocar com o NES

Em **Instrumentos → NES**, cante, importe um áudio ou crie uma faixa. O console funciona sozinho e com **Combinar**. Para ouvir o som direto, use o efeito limpo. Escolha o estilo **8-bit** na criação para obter um arranjo com ritmos e frases desse estilo.

| Canal | O que ouvir |
|---|---|
| Pulso 1 | Voz ou melodia principal |
| Pulso 2 | Respostas, melodia secundária e notas dos acordes alternadas em arpejo |
| Triângulo | Baixo em 32 passos por ciclo |
| Ruído | Caixa e chimbal dividindo um gerador de ruído |
| DPCM | Bumbo sintetizado para o app ou uma amostra local em formato `.dmc` |

Toque no desenho de uma onda para ouvir um exemplo isolado. Use a caixa de seleção para silenciar esse canal na música. Em **Ajustar som do console**, mude entre NTSC e PAL, altere a largura dos pulsos, sua duração e as varreduras de altura. Também há ajustes de duração para o baixo, velocidade dos arpejos, modo e períodos do ruído, sequenciador de quatro ou cinco etapas e velocidade da amostra. **Restaurar** desfaz os ajustes do painel. Amostras de até 4.081 bytes ficam só na memória da aba.

As faixas do arranjo compartilham cinco canais de hardware simulados. Um canal toca uma linha por vez. A voz tem prioridade nas disputas entre notas e a caixa tem prioridade quando coincide com o chimbal. Um trecho de acorde interrompido pode voltar quando a nota de maior prioridade terminar. O Aprendiz usa características de ondas semelhantes do Chiptune para avaliar a combinação. Todo o áudio do NES é sintetizado localmente, inclusive no retorno pelo microfone e no WAV.

O motor modela a parte sonora da [APU do NES](https://www.nesdev.org/wiki/NES_APU), com temporizadores, contadores, envelopes, varreduras, [reprodução DPCM](https://www.nesdev.org/wiki/DMC), [mistura não linear e filtros de saída](https://www.nesdev.org/wiki/APU_Mixer). O controle musical de intensidade, o mixer e os efeitos do estúdio também influenciam o áudio. O escopo exclui a CPU do console, interrupções, acesso à memória de cartuchos e chips de expansão. A simulação trabalha em tempo de áudio, sem precisão de ciclo de CPU.

## Automático e Manual

O modo **Automático** abre com nove conjuntos de dois ou mais instrumentos. Para usar um só, abra **Instrumentos** e escolha o aparelho. Selecione um estilo e importe um MP3, teste a voz ao vivo ou grave uma ideia. No celular, use fones com fio. Clique em **Calibrar → Medir ruído** e fique em silêncio por dois segundos.

| Estilo | Instrumentos |
|---|---|
| Estúdio | Handpan, Omnichord, Seaboard e HandMusic |
| 8-bit · Trio | Stylophone, Omnichord e Chiptune |
| 8-bit · Arcade | Stylophone e Chiptune |
| 8-bit · Cristal | Omnichord e Chiptune |
| 8-bit · NES | NES em destaque e Omnichord |
| Atmosfera | LIVEN Ø, Theremin e Seaboard |
| Voz de bolso | Otamatone, Omnichord e HandMusic |
| Pulso eletrônico | Kaossilator, Stylophone, Seaboard e HandMusic |
| Kalimba e banda | Kalimba, Seaboard, Omnichord e HandMusic |

Em **Manual**, ajuste os timbres, o tom, a escala, a correção, a grade rítmica e o efeito. O botão **Solo** da biblioteca mantém um instrumento por vez. O som das partes segue os instrumentos ativos. Mantenha **Automático · instrumento completo** para deixar o app escolher os sons ou fixe um timbre para as partes melódicas daquela família. Ao retornar ao Automático, os timbres voltam a ser escolhidos pelo app.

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
- Para bateria, HandMusic, Chiptune, Handpan, Omnichord, NES e Kaossilator usam kits dos próprios motores. Nas demais famílias, cortes, filtros e mudanças de velocidade transformam sons do próprio instrumento em percussão.
- O HandMusic automático usa as 56 gravações corporais como banco de sons. O ritmo de cada linha ganha batidas, e um acorde recebe um único ataque. Em **Manual → HandMusic → Batidas afinadas**, você pode habilitar ressonâncias melódicas de palmas, estalos, dedos e peito. Os sons sintéticos de objetos ficam disponíveis na seleção manual de timbres.
- A Kalimba usa quatro registros de referência por toque e deixa cada nota decair sem repetição. Nos outros timbres o sampler transpõe uma referência por som. Há mudanças de duração e cor nas extremidades da faixa. Efeitos e percussões podem ter altura fixa. Os sons são modelos e amostras dos motores Composer. O arranjo automático não reproduz todas as funções de cada aparelho físico. O WAV do arranjo é estéreo PCM de 16 bits a 44,1 kHz com normalização de pico. O efeito 8-bit quantiza a amplitude antes da mixagem final.
- Há 12 instrumentos. Além do NES com síntese em tempo real, há 1.260 sons selecionáveis em 11 bibliotecas. Os 1.531 MP3 incluem 253 variações adicionais da Kalimba e 18 articulações auxiliares de outros instrumentos. Veja os [créditos](https://pedbip.github.io/mouth-percution/credits.html).

| Biblioteca | Sons |
| --- | ---: |
| Chiptune | 500 |
| HandMusic | 398 |
| LIVEN Ambient Ø | 128 |
| Kaossilator | 100 |
| Theremin | 32 |
| Omnichord | 29 |
| Seaboard | 20 |
| Otamatone | 19 |
| Handpan | 13 |
| Kalimba | 11 |
| Stylophone | 10 |

## Desenvolvimento

O site estático está em `docs/` e usa caminhos relativos. Para executar localmente com Node.js 22 ou superior, use `npm start` e abra http://127.0.0.1:4173. Para usar o microfone fora da máquina local, sirva em HTTPS.

```sh
npm ci
npm test
npx playwright install chromium --only-shell
npm run test:browser
```

Os testes usam sinais de calibração sintéticos, uma mistura conhecida codificada em MP3 e o microfone virtual do Chromium. O teste do navegador separa um MP3 estéreo de vogais sintéticas, exporta a voz e as partes da banda, compara os timbres combinados e verifica energia em 1.760 Hz no WAV do assobio. Para verificar a publicação defina a variável de ambiente TEST_URL com a URL completa, incluindo a barra final.

Os MP3 do banco já estão incluídos. A reconstrução opcional com `python tools/bank.py` e `python tools/articulations.py` utiliza as instalações locais de dez bibliotecas em diretórios irmãos, com seus ambientes Python preparados, além do Node.js. Confira as pastas em `tools/bank.py` e `tools/chips.cjs`. A Kalimba usa `~/.codex/skills/kalimba-composer` ou a pasta indicada em `KALIMBA_SKILL`. Para comparar uma nova renderização antes de substituir os arquivos, aponte `MOUTH_DOCS` para uma pasta temporária. Rode `python tools/profiles.py` após atualizar o banco em `docs/`. Nenhuma gravação pessoal é necessária.

Na versão 2.2, conferimos a [Kalimba Composer 6.0.1](https://github.com/Pedbip/kalimba-composer/commit/8f41897b3755d6aac39f1780f8c21ff3181b1f9b) com o nome atualizado. Os 264 sons, 57 mapas e 11 nomes de timbre permaneceram idênticos aos usados pelo Aprendiz.

### Revisão das fontes na versão 2.1.0

Renderizamos novamente as notas de referência e comparamos os arquivos com o banco 2.0.0. As revisões identificam as fontes usadas para síntese. A aplicação web mantém o próprio motor de arranjo.

| Fonte | Revisão | Mudança no áudio da versão web |
| --- | --- | --- |
| Kalimba | 6.0.0 · `8433e52` | 264 amostras novas (11 timbres × 6 toques × 4 registros) |
| Otamatone | 1.7.1 local | Quatro variações Deluxe atualizadas e três Natural novas |
| Chiptune | `22efb89` | Grave · tabela 4-bit e Subgrave · pulso com referência MIDI 40. Rótulos em português preservados |
| HandMusic | `77ed400` | Mesmo áudio |
| Handpan | `5def65c` | Mesmo áudio |
| Kaossilator | `c25c4b7` | Mesmo áudio |
| LIVEN Ambient Ø | `dfa05d1` | Mesmo áudio |
| Omnichord | `733ab61` | Mesmo áudio |
| Seaboard | `0295477` | Mesmo áudio |
| Stylophone | `bed4b8d` | Mesmo áudio |
| Theremin | `4f10074` | Mesmo áudio |

## Treino e avaliação

O Aprendiz tem onze redes neurais pequenas. Duas aprenderam com [gravações históricas e anotações de instrumentos](CALIBRACAO.md). Três usam exercícios derivados de 149 canções de domínio público, com 100 obras para treino, 19 para validação e 30 para teste. As outras seis usam os pesos de `docs/weights.js` e foram treinadas com 1.088.000 exemplos sintéticos. O gerador simula frases em maior e menor, notas de passagem, desvios de afinação, variações de intensidade, ruído e erros de tempo de cada detector. A rede de ritmo aprende a escolher entre seis tipos de acompanhamento projetados para o app. A síntese continua usando os instrumentos Composer. Nenhum arquivo enviado pelo usuário entra no treino.

| Tarefa | Exemplos de treino | Teste sintético com mais ruído | Acerto |
| --- | ---: | ---: | ---: |
| Escolher o grau do acorde pelo canto e contexto | 320.000 | 32.000 | 52,4% |
| Identificar a tríade pela distribuição de alturas e pelo baixo | 240.000 | 24.000 | 95,9% |
| Escolher o tipo de acompanhamento | 96.000 | 9.600 | 74,3% |
| Distinguir ataques coincidentes e deslocados | 192.000 | 19.200 | 88,5% |
| Distinguir eventos musicais e artefatos simulados | 160.000 | 16.000 | 94,8% |
| Escolher o gesto da nota no Otamatone | 80.000 | 8.000 | 90,4% |

Os pesos são escolhidos pela perda de validação. As métricas em `tools/metrics.json` usam exemplos separados do treino e da validação. Medem coincidência com as classes do simulador. Uma frase pode admitir várias harmonizações e esses números não medem qualidade estética ou precisão em gravações reais.

- Para reproduzir o treino, use Python 3.12 com NumPy 2.5.5 e execute `python tools/train.py`. Os pesos e as métricas serão substituídos.
- `node tools/benchmark.js` compara a harmonização completa com o algoritmo anterior em exercícios independentes dos geradores de treino. Em 16.080 decisões, o número de acordes iguais aos de referência passou de 8.624 para 9.245. Os choques de semitom na primeira nota caíram de 793 para 453.
- `node --test tests/arranger.test.js` também mede erro temporal em ataques com andamento variável. No ensaio de 160 batidas, o erro absoluto médio passou de 14,5 ms na grade fixa de 25% para 3,0 ms no ajuste local de 90%. O teste compara as duas configurações completas, incluindo a intensidade de correção.
