# Assinatura desenhada dentro do PDF, no local definido por quem envia

Pedido do Cleiton em 13/11/2026, testando o piloto na homologação: "colocar a assinatura dentro do arquivo para ele ficar assinado no local definido". Abordagem 1 escolhida por ele ("Pode seguir com a 1").

## Por quê
Hoje a assinatura desenhada no app (método `app`) é posta pelo FPDI gratuito no rodapé da última página, numa cópia regravada do PDF. Com PDF moderno (1.5+, tabela de referências comprimida) ou que já vem assinado digitalmente pela empresa, o FPDI não lê e a assinatura vai só para a folha do comprovante (`carimbado=false`). Foi o caso do teste real: "Documentos admissionais", PDF 1.6 com 10 assinaturas ICP-Brasil da empresa (Paulo). A empresa quer a assinatura do colaborador **dentro do documento, em cima da linha de assinatura**.

## Objetivos
- Quem envia (contabilidade/gestão) marca, ao enviar um **contrato**, em qual página e em que ponto o colaborador assina. Todos os destinatários daquele documento assinam no mesmo local.
- Ao assinar pelo app, o desenho entra **dentro do PDF**, no retângulo marcado, com nome, CPF mascarado e data/hora em letras pequenas embaixo.
- Funciona com PDF moderno e com PDF já assinado digitalmente, **sem invalidar as assinaturas digitais que já existiam** (gravação incremental: os bytes originais ficam intactos e o carimbo é acrescentado no fim do arquivo).

## Fora do escopo
- Assinatura pelo gov.br: o gov.br decide onde põe a assinatura dele; nada muda nesse caminho.
- Holerite/ciência: não tem assinatura desenhada; sem marcação de local.
- Vários locais por documento (rubrica em cada página): fica para depois.
- Colaborador escolher/arrastar o local: decidido que quem define é quem envia.

## Anti-objetivos (seria fracasso mesmo funcionando)
- Regravar o PDF inteiro e fazer as assinaturas da empresa aparecerem como "documento alterado" ou inválidas.
- Assinatura caindo fora do lugar (escala/rotação de página errada) sem ninguém perceber.
- Envio travar porque a marcação do local é obrigatória e a tela não carregou as páginas.

## Abordagens consideradas
1. **Escolhida — marcar na prévia + carimbo incremental próprio.** Tela de envio mostra as páginas (renderizadas no navegador) e quem envia toca no local. No servidor, um gravador incremental em PHP puro lê o PDF (inclusive tabela comprimida e object streams), localiza a página e acrescenta no fim do arquivo uma anotação de carimbo (/Annot /Stamp com aparência própria contendo a imagem do desenho e o texto) mais a nova versão do objeto da página com /Annots atualizado e uma nova seção de referências com /Prev. Custo: o mais trabalhoso; mantém assinaturas anteriores válidas.
2. FPDI PDF-Parser pago: lê PDF moderno, mas regrava o arquivo inteiro (assinaturas da empresa quebram na cópia) e exige licença. Descartada.
3. Igual à 1 sem prévia (página + posição pronta): impreciso em contrato com a linha no meio da página. Descartada.

## Como funciona (decidido)
**Envio (contabilidade/gestão)**
- Em "Enviar documento", com tipo **Contrato** e PDF escolhido, aparece o bloco "Onde o colaborador assina": prévia da página (começa na última), setas para trocar de página, e o toque na página posiciona um retângulo "Assinatura do colaborador" (tamanho fixo proporcional à largura da página; o toque marca o centro). Tocar de novo move o retângulo.
- A marcação é **opcional**: sem marcar, vale o comportamento antigo (rodapé da última página), e a tela avisa "Sem local marcado: a assinatura vai no fim da última página". Se a prévia não carregar (PDF que o navegador não abre), o envio segue sem marcação.
- O app manda junto ao envio: `assinatura_pagina` (1..N), `assinatura_x`, `assinatura_y`, `assinatura_largura`, `assinatura_altura` em **frações da página (0 a 1)**, origem no canto superior esquerdo da página como ela aparece na tela.

**Servidor**
- Migração nova em `documentos`: as 5 colunas acima, `nullable`. Validação: página ≥ 1 e ≤ nº de páginas (quando der para contar), frações entre 0 e 1, retângulo dentro da página.
- Ao concluir assinatura pelo app: tenta o **carimbo incremental** no local marcado (ou no rodapé da última página, se não houver marcação). Converte as frações para coordenadas da página respeitando /MediaBox, /CropBox e /Rotate.
- Arquivo assinado = bytes do original + incremento. O comprovante continua como arquivo **separado** (hoje é juntado ao carimbado via FPDI; juntar regravaria o arquivo e quebraria as assinaturas anteriores). `carimbado=true` quando o incremento deu certo.
- Se o gravador incremental não conseguir (PDF criptografado, estrutura que ele não entende), cai no caminho de hoje: tenta FPDI e, se também falhar, folha anexa com `carimbado=false`. Nada de erro para o colaborador.
- Texto do carimbo, embaixo do desenho: nome completo, "CPF ***.456.789-**" (mascarado, como na tela) e "Assinado pelo app em DD/MM/AAAA HH:MM" (horário de Brasília).
- Hash do original continua conferido antes de carimbar (regra existente `originalIntegro`).

## Restrições
- PHP 8.3/8.4 na Locaweb, sem `shell_exec` (sem qpdf/ghostscript): tudo em PHP puro (zlib disponível).
- Prévia no navegador: pdf.js (pdfjs-dist, licença Apache-2.0), carregado só ao abrir a marcação; o arquivo do worker vai junto com os demais em `rda-rdm-app/js` e no SW.
- Textos em português do Brasil; o desenho da tela segue o resto do módulo.
- Testes do gravador com: PDF de tabela clássica (gerado pelo FPDF), PDF com tabela comprimida e object streams, PDF já assinado (byte range); conferir que os bytes do original continuam idênticos no começo do arquivo e que o resultado abre (reparse pelo próprio leitor e, se possível, pelo FPDI/pdf.js em teste).

## Decisões tomadas na revisão do desenho (chamadas do Claude, para o Cleiton conferir)
1. **Arquivo assinado e comprovante:** no caminho incremental, `arquivo_assinado_path` = original + incremento, sem folha juntada; `hash_assinado` é desse arquivo, e o comprovante separado (já existe para download) mostra esse hash. O caminho FPDI de reserva continua como hoje (carimbado + comprovante juntado).
2. **Critério de aceite com PDF já assinado:** os bytes do original ficam idênticos e as assinaturas anteriores continuam conferindo (byte range intacto). Se uma assinatura anterior for de **certificação que proíbe alterações** (/DocMDP com /P 1), não carimba: vai para a folha anexa como hoje. O PDF real do teste (assinaturas do Paulo) não tem /DocMDP, então aceita anotação. Aviso amarelo do Adobe do tipo "houve alterações permitidas depois de assinar" é aceitável.
3. **Testes:** PDFs sintéticos gerados no próprio teste (tabela clássica pelo FPDF; tabela comprimida + object stream e PDF com byte range escritos por um gerador de teste). O PDF real "Documentos admissionais" tem dados pessoais e NÃO entra no repositório; ele é testado na homologação.
4. **Formato do incremento:** original com tabela clássica → incremento com tabela clássica; original com tabela comprimida → incremento com tabela comprimida. Arquivo híbrido (/XRefStm), criptografado ou que o leitor não entenda → reserva (FPDI, depois folha anexa). Página dentro de object stream: grava nova versão do objeto da página como objeto comum.
5. **Página/retângulo inválido na hora de assinar** (página não existe, retângulo fora da página): carimba no rodapé da última página. Na hora do envio, o servidor só confere frações entre 0 e 1 e retângulo dentro da página; conta páginas com o leitor novo quando conseguir.
6. **Geometria:** rotação só 0/90/180/270, por página; /MediaBox, /CropBox e /Rotate herdados do /Parent são resolvidos; /CropBox limitado ao /MediaBox. O carimbo fica em pé como na tela.
7. **Documentos já enviados:** sem marcação (colunas vazias), seguem o comportamento antigo. Não há edição de documento enviado, então a marcação só existe no envio.
8. **Campos de local:** só valem para Contrato. Em Ciência são ignorados. Se vier só parte dos 5 campos → 422.
9. **Prévia:** reusa o pdf.js que o app já carrega (3.11.174, mesmo endereço `_PDFJS_BASE` do app.js), em vez de empacotar outro; o envio já exige internet.
10. **Texto do carimbo:** dentro do retângulo, na faixa de baixo (desenho em cima, ~70% da altura; texto em ~30%), fonte Helvetica com acentos em Latin-1 (caractere fora disso vira o mais próximo sem acento). Se não couber, diminui a fonte; nunca sai da página.

## Fica com quem constrói
Tamanho exato do retângulo, ícones e texto dos botões da prévia; formato interno do gravador; se a anotação usa /Stamp ou /Widget sem campo (desde que imprima e apareça em leitores comuns: Adobe, Chrome, visualizador do Android).
