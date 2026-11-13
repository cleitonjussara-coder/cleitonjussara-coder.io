# Assinatura no local definido — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A assinatura desenhada pelo app entra dentro do PDF, no retângulo marcado por quem envia, por gravação incremental que preserva assinaturas digitais anteriores.

**Architecture:** Um leitor de PDF em PHP puro (tabela clássica e comprimida, object streams, árvore de páginas) e um gravador incremental que acrescenta uma anotação /Stamp com aparência (imagem do desenho + texto) e nova versão do objeto da página. O envio guarda o local em frações da página; a assinatura pelo app tenta o incremental, depois o FPDI, depois a folha anexa. A tela de envio mostra a página com o pdf.js que o app já carrega.

**Tech Stack:** Laravel 13 / PHP 8.3 (zlib, GD), PHPUnit; Svelte 5 (svelte-documentos), app JS puro (rda-rdm-app), pdf.js 3.11.174 (CDN, já usado pelo app).

**Spec:** `docs/superpowers/specs/2026-11-13-documentos-assinatura-no-local-design.md` (inclui a seção "Decisões tomadas na revisão do desenho" — vale como requisito).

## Global Constraints

- Sem `shell_exec`/qpdf/ghostscript: PHP puro.
- Bytes do original intactos: `substr($resultado, 0, strlen($original)) === $original`.
- Local em frações (0..1) da página como aparece na tela, origem no canto superior esquerdo: `assinatura_pagina` (1..N), `assinatura_x`, `assinatura_y`, `assinatura_largura`, `assinatura_altura` (x,y = canto superior esquerdo do retângulo).
- Só para tipo `contrato`; em `ciencia` os campos são ignorados; conjunto parcial → 422.
- Reserva em cascata: incremental → FPDI (comportamento atual) → folha anexa (`carimbado=false`). Nunca erro para quem assina.
- /DocMDP com /P 1 em assinatura anterior → não carimba (reserva: folha anexa, sem FPDI, para não regravar).
- PDF criptografado (/Encrypt) ou híbrido (/XRefStm) → incremental devolve null.
- Texto do carimbo: nome completo, `CPF ` + CPF mascarado (`DocumentoController::mascararCpf`), `Assinado pelo app em DD/MM/AAAA HH:MM` (Brasília); Helvetica WinAnsi (Latin-1; fora disso translitera).
- Nunca commitar o PDF real "Documentos admissionais" (dados pessoais).
- Testes: `export PATH="/c/Users/user/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe:$PATH"; cd api; php artisan test ...`; nunca `--no-configuration`.

## Review Focus

1. Página com /Rotate 90 → o carimbo aparece em pé, no lugar marcado na tela (teste na Task 2).
2. Página cujo /MediaBox e /Rotate vêm herdados do /Parent (teste na Task 1).
3. Página que já tem /Annots (array direto ou referência indireta) → anotações antigas preservadas (teste na Task 2).
4. Assinar duas pessoas o mesmo documento: cada cópia parte do original, não da cópia da outra (teste na Task 3).
5. PDF que o pdf.js não abre na tela de envio → envio segue sem marcação, com aviso (Task 4, verificação manual).

---

### Task 1: Leitor de PDF

**Files:**
- Create: `api/app/Documentos/Pdf/LeitorPdf.php`
- Create: `api/tests/Feature/Documentos/Pdf/GeradorPdfTeste.php` (gerador de PDFs sintéticos para os testes: tabela clássica, tabela comprimida com object stream, com /Rotate e atributos herdados, com revisão incremental "assinada" contendo /ByteRange e opcional /DocMDP P 1, com /Encrypt)
- Test: `api/tests/Feature/Documentos/Pdf/LeitorPdfTest.php`

**Interfaces:**
- Produces: `LeitorPdf::abrir(string $bytes): LeitorPdf` (lança `PdfNaoSuportado` — `api/app/Documentos/Pdf/PdfNaoSuportado.php`, extends RuntimeException — para criptografado, híbrido ou estrutura ilegível); `->usaTabelaComprimida(): bool`; `->ultimaTabela(): int` (offset do startxref final); `->trailer(): array`; `->tamanhoTabela(): int` (/Size); `->objeto(int $num): mixed` (valor PHP: arrays para dicionários com chaves sem barra, `['__ref'=>[num,gen]]` para referências, `['__stream'=>dict,'dados'=>bytes decodificados]` para streams); `->paginas(): int`; `->pagina(int $n): array{num:int,gen:int,dict:array,mediaBox:float[4],cropBox:float[4],rotacao:int}` (atributos herdados resolvidos; cropBox limitado ao mediaBox; rotação normalizada 0/90/180/270); `->proibeAlteracoes(): bool` (algum /Sig com /Reference /TransformMethod /DocMDP e /P 1).
- Produces (helper de serialização usado pela Task 2): `LeitorPdf::serializar(mixed $valor): string` (inverso do formato acima, sem streams).

- [ ] **Step 1:** Testes em `LeitorPdfTest`: `test_le_tabela_classica` (paginas()=2, pagina(2)['mediaBox']=[0,0,595,842]); `test_le_tabela_comprimida_com_object_stream` (página dentro de ObjStm, paginas()=3); `test_heranca_de_mediabox_e_rotacao` (pagina(1) herda /Rotate 90 do /Parent → rotacao=90); `test_segue_revisoes_incrementais` (objeto redefinido na revisão mais nova vence); `test_detecta_docmdp_p1` (true) e `test_assinatura_comum_nao_proibe` (false); `test_criptografado_e_hibrido_nao_suportados` (expectException PdfNaoSuportado).
- [ ] **Step 2:** Rodar `php artisan test --filter=LeitorPdfTest` → FAIL.
- [ ] **Step 3:** Implementar. Tokenizador PDF (números, nomes com #xx, strings literais/hex, arrays, dicionários, referências `n g R`, `stream…endstream` usando /Length direto ou indireto); tabela clássica e xref stream (/W, /Index, Flate com preditor PNG /Columns); cadeia /Prev; objetos comprimidos via /ObjStm (/N, /First). Nada de regex sobre o arquivo inteiro para achar objetos — usar os offsets da tabela.
- [ ] **Step 4:** `php artisan test --filter=LeitorPdfTest` → PASS.
- [ ] **Step 5:** Commit `feat(documentos): leitor de PDF em PHP puro (tabela comprimida e object streams)`.

### Task 2: Carimbo incremental

**Files:**
- Create: `api/app/Documentos/Pdf/CarimboIncremental.php`
- Test: `api/tests/Feature/Documentos/Pdf/CarimboIncrementalTest.php`

**Interfaces:**
- Consumes: `LeitorPdf` e `GeradorPdfTeste` (Task 1).
- Produces: `CarimboIncremental::carimbar(string $original, string $desenhoPng, array $dados, ?array $local): ?string` — `$dados` = `['nome'=>..,'cpf'=>..,'data'=>..]`; `$local` = `['pagina'=>int,'x'=>float,'y'=>float,'largura'=>float,'altura'=>float]` ou null (null, página inexistente ou retângulo fora → rodapé da última página: largura 60mm, altura 20mm, margem 10mm, canto inferior direito, como o `PdfAssinado` atual). Devolve original + incremento, ou null (`PdfNaoSuportado`, `proibeAlteracoes()`, ou qualquer falha — loga `Log::info('Documentos: carimbo incremental não aplicado', [...])`).

- [ ] **Step 1:** Testes: `test_bytes_do_original_ficam_intactos` (prefixo idêntico, classic e comprimida); `test_resultado_reabre_e_tem_o_carimbo` (LeitorPdf::abrir(resultado) → pagina(n)['dict']['Annots'] contém uma anotação Subtype Stamp com Rect dentro do cropBox e /AP /N); `test_local_marcado_vira_rect_certo` (página 595x842 sem rotação, local x=.1,y=.8,l=.4,a=.1 → Rect ≈ [59.5, 84.2, 297.5, 168.4] ±0.5); `test_rotacao_90_fica_em_pe` (Rect calculado pela rotação inversa e /AP com /Matrix girada; conferir os 4 números); `test_annots_existentes_preservadas` (array direto e referência indireta); `test_docmdp_p1_devolve_null`; `test_assinatura_anterior_mantem_byterange` (os bytes cobertos pelo /ByteRange da revisão anterior continuam idênticos); `test_reabre_no_fpdi_quando_classico` (FPDI setSourceFile no resultado clássico não lança); `test_local_invalido_cai_no_rodape`.
- [ ] **Step 2:** `php artisan test --filter=CarimboIncrementalTest` → FAIL.
- [ ] **Step 3:** Implementar. Imagem: decodificar PNG com GD em RGB 8 bits + canal alfa como /SMask (assim a linha de assinatura por baixo continua visível), ambos FlateDecode. Aparência /AP /N: form XObject com /BBox do tamanho do Rect, desenho nos ~70% de cima e 3 linhas de texto Helvetica (/Encoding /WinAnsiEncoding) nos ~30% de baixo, fonte reduzida até caber. Incremento: novos objetos a partir de `tamanhoTabela()`, nova versão do objeto da página (com /Annots acrescido; se /Annots era referência, novo objeto do array), anotação com `/F 4` (imprimir) e `/P` apontando a página; seção de referências no mesmo formato do original (tabela clássica com trailer /Prev, ou xref stream com /Prev, /Root, /Info e /ID copiados do trailer), `startxref` e `%%EOF`.
- [ ] **Step 4:** `php artisan test --filter=CarimboIncrementalTest` → PASS; `php artisan test tests/Feature/Documentos` → PASS.
- [ ] **Step 5:** Commit `feat(documentos): carimbo incremental da assinatura (preserva assinaturas digitais anteriores)`.

### Task 3: Local no envio e carimbo na assinatura pelo app

**Files:**
- Create: `api/database/migrations/2026_11_13_000001_add_local_assinatura_to_documentos.php` (5 colunas nullable: `assinatura_pagina` unsignedSmallInteger, `assinatura_x`/`_y`/`_largura`/`_altura` decimal(6,5); up e down)
- Modify: `api/app/Documentos/Models/Documento.php` (fillable/casts)
- Modify: `api/app/Documentos/Http/DocumentoController.php` (store: validação e gravação; `formatar`: devolve `local_assinatura` ou null)
- Modify: `api/app/Documentos/Http/AssinaturaController.php:~195-210` (cascata)
- Test: `api/tests/Feature/Documentos/LocalAssinaturaTest.php`

**Interfaces:**
- Consumes: `CarimboIncremental::carimbar` (Task 2).
- Produces: POST `/api/documentos` aceita `assinatura_pagina`, `assinatura_x`, `assinatura_y`, `assinatura_largura`, `assinatura_altura`; GET devolve `local_assinatura: {pagina,x,y,largura,altura}|null`.

- [ ] **Step 1:** Testes: `test_contrato_grava_local`; `test_conjunto_parcial_422`; `test_fracoes_fora_de_0_a_1_ou_retangulo_fora_422` (x+largura>1 ou y+altura>1); `test_pagina_maior_que_o_pdf_422` (quando o LeitorPdf conta as páginas); `test_ciencia_ignora_local`; `test_assinatura_app_carimba_incremental` (arquivo_assinado começa com os bytes do original, carimbado=true, hash_assinado = sha256 do arquivo, sem página de comprovante juntada); `test_dois_destinatarios_partem_do_original` (cada assinado começa com o original e tem um só carimbo); `test_docmdp_p1_vai_para_folha_anexa` (carimbado=false, sem arquivo assinado); `test_pdf_que_incremental_nao_le_cai_no_fpdi` (simular PdfNaoSuportado com PDF clássico criptografado não serve — usar mock/partial de CarimboIncremental devolvendo null → caminho FPDI atual, carimbado=true com comprovante juntado).
- [ ] **Step 2:** `php artisan test --filter=LocalAssinaturaTest` → FAIL.
- [ ] **Step 3:** Implementar. Na assinatura pelo app: `$incremental = app(CarimboIncremental::class)->carimbar($original, $desenho, $dados, $doc->localAssinatura())`; se não null → `arquivo_assinado` = ele (sem juntar); se null e `LeitorPdf` disse `proibeAlteracoes` → direto à folha anexa; senão caminho FPDI atual. Comentários com data 13/11/2026 explicando o porquê.
- [ ] **Step 4:** `php artisan test tests/Feature/Documentos` → PASS; suíte inteira `php artisan test` (a única falha aceitável é nenhuma).
- [ ] **Step 5:** Commit `feat(documentos): local da assinatura no envio e carimbo incremental na assinatura pelo app`.

### Task 4: Tela de marcar o local

**Files:**
- Create: `svelte-documentos/src/LocalAssinatura.svelte` (prévia + toque)
- Modify: `svelte-documentos/src/EnviarDocumento.svelte` (bloco só para tipo contrato com PDF; envia os 5 campos)
- Modify: `svelte-documentos/src/main.js` e `App.svelte` (opção `carregarPdf` repassada até o envio)
- Modify: `rda-rdm-app/js/app.js` (`renderDocumentos` passa `carregarPdf: async () => { await _ensurePdfJs(); return window.pdfjsLib; }`)
- Build: `npm --prefix svelte-documentos run build`

**Interfaces:**
- Consumes: POST com os 5 campos (Task 3).
- Produces: `montar(el, { token, papel, base, aoSair, carregarPdf })`; `<LocalAssinatura arquivo={File} onlocal={(local|null) => …} carregarPdf />` onde `local = {pagina,x,y,largura,altura}`.

- [ ] **Step 1:** Implementar conforme a imagem aprovada (`svelte-documentos/capturas-app/5-proposta-local-assinatura.png`): título "Onde o colaborador assina", texto "Toque na página, no lugar da assinatura. Tocar de novo muda o lugar.", setas ‹ › com "Página N de M" (começa na última), canvas da página (pdf.js `getDocument({data, isEvalSupported:false, standardFontDataUrl, cMapUrl, cMapPacked:true})` com os mesmos endereços do app.js), retângulo laranja tracejado "✍️ Assinatura aqui" de largura 0.4 e altura 0.08 da página centrado no toque e limitado às bordas, linha "✓ Local marcado na página N" ou "Sem local marcado: a assinatura vai no fim da última página". Sem `carregarPdf` ou se o pdf.js falhar: só a linha "Não foi possível mostrar a página. A assinatura vai no fim da última página." e o envio segue. O retângulo é medido na página exibida (viewport do pdf.js com a rotação da página), então as frações já são "como aparece na tela".
- [ ] **Step 2:** Build e conferir `git status --short rda-rdm-app` (só `js/svelte-documentos.js` e `js/app.js`); `node --check rda-rdm-app/js/app.js`.
- [ ] **Step 3:** Verificação no navegador pelo coordenador (preview local com API local): escolher um PDF de 2 páginas, marcar na página 2, enviar, assinar pelo app e abrir o PDF assinado — carimbo no lugar. Print para o Cleiton.
- [ ] **Step 4:** Commit `feat(documentos): marcar na página onde o colaborador assina`.
