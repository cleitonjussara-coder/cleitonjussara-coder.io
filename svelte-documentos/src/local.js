/* Marca do local da assinatura: contas puras (frações da página como exibida, origem no canto superior esquerdo). */
export const LARGURA = 0.4;
export const ALTURA = 0.08;

const arred = (n) => Math.round(n * 1e5) / 1e5;

/** Toque (fração 0..1 da página) → retângulo centrado no toque, limitado às bordas, em 5 casas (decimal(6,5) do banco). */
export function retanguloDoToque(fx, fy, largura = LARGURA, altura = ALTURA) {
  const lim = (v, max) => Math.min(Math.max(v, 0), max);
  let x = arred(lim(fx - largura / 2, 1 - largura));
  let y = arred(lim(fy - altura / 2, 1 - altura));
  const l = arred(largura);
  const a = arred(altura);
  // o arredondamento não pode fazer a soma passar de 1 (o servidor recusa)
  if (x + l > 1) x = arred(1 - l);
  if (y + a > 1) y = arred(1 - a);
  return { x, y, largura: l, altura: a };
}
