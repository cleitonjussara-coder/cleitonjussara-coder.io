# Cadeia de certificados do gov.br

Esta pasta guarda, em PEM (`*.pem`), os certificados das autoridades
certificadoras que emitem as assinaturas do assinador gov.br. O
`App\Documentos\VerificadorGovbr` junta todos os `*.pem` daqui e só aceita
assinatura cujo certificado feche cadeia até uma raiz desta pasta.

**Pasta vazia = nenhuma assinatura gov.br é aceita** ("A assinatura não é do
gov.br."). Isso é proposital: com a lista vazia o openssl usaria as CAs do
sistema operacional, e aí qualquer certificado comercial passaria.

## Situação em 10/11/2026: FALTAM OS CERTIFICADOS

A cadeia usada pelo assinador gov.br não é a da ICP-Brasil. Pelos relatórios
de validação publicados, ela é:

1. `Autoridade Certificadora Raiz do Governo Federal do Brasil v1` (raiz)
2. `AC Intermediaria do Governo Federal do Brasil v1`
3. `AC Final do Governo Federal do Brasil v1` (emite o certificado da pessoa)

Não foi possível baixá-la de um domínio oficial `gov.br`/`iti.gov.br`:

- O repositório do ITI (https://www.gov.br/iti/pt-br/assuntos/repositorio,
  "Repositório AC-Raiz" e "Cadeias da ICP-Brasil") só tem as cadeias da
  ICP-Brasil; não há página da cadeia "Governo Federal do Brasil v1".
- A página oficial
  https://www.gov.br/governodigital/pt-br/identidade/assinatura-eletronica/saiba-como-importar-os-certificados-do-gov-br-no-adobe-acrobat-reader
  ensina a importar o arquivo `Cadeia_GovBr-der.p7b`, mas o link de download
  aponta para fora do gov.br (`arquivos.ufsc.br`), então não foi usado.

## Como completar

1. Pegue a cadeia de uma fonte oficial (ex.: exporte do próprio PDF assinado
   no gov.br pelo Adobe Reader > Propriedades da assinatura > Mostrar
   certificado, ou do `Cadeia_GovBr-der.p7b` indicado pela página acima,
   conferindo as impressões digitais com o ITI).
2. Converta para PEM, um arquivo por certificado:
   `openssl pkcs7 -inform DER -in Cadeia_GovBr-der.p7b -print_certs -out cadeia.pem`
   (separe em `ac-raiz-gov-br-v1.pem`, `ac-intermediaria-gov-br-v1.pem`,
   `ac-final-gov-br-v1.pem`).
3. Preencha a tabela abaixo (`sha256sum *.pem` e
   `openssl x509 -in X.pem -noout -enddate`).
4. Rode `test_pdf_real_do_govbr_passa` com o PDF real em
   `api/tests/fixtures/documentos/`.

| Arquivo | Origem (URL) | SHA-256 | Vence em |
|---|---|---|---|
| (nenhum ainda) | | | |
