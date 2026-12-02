/* 13/11/2026 — envio que nem saía do celular ("Sem conexão com o servidor", nada no log de acesso):
   o seletor de arquivo do Android/iPhone entrega só uma REFERÊNCIA (Drive, WhatsApp, Downloads).
   Até a pessoa preencher título e destinatários ela pode expirar, e o fetch falha antes de enviar
   (mesmo padrão do caso José, 20/10/2026). Copiamos os bytes para a memória na hora da escolha. */

const LIMITE = 10 * 1024 * 1024; // o servidor aceita até 10 MB

/** Cópia do arquivo em memória, ou { erro } com a mensagem para a tela. */
export async function copiarArquivo(f) {
  if (!f) return { arquivo: null };
  if (f.size > LIMITE) return { erro: 'O arquivo passa de 10 MB. Escolha um arquivo menor.' };
  try {
    const bytes = await f.arrayBuffer();
    if (!bytes.byteLength) throw new Error('vazio');
    return {
      arquivo: new File([bytes], f.name, { type: f.type || 'application/octet-stream', lastModified: f.lastModified }),
    };
  } catch {
    return {
      erro: 'Não foi possível ler o arquivo. Baixe-o para o celular (Arquivos ou Downloads) e escolha de novo.',
    };
  }
}
