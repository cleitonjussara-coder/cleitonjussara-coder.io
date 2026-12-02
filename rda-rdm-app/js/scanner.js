'use strict';
/* ─────────────────────────────────────────────────────────────
   SCANNER.js — "digitalizar documento" na câmera da nota (19/10/2026)

   Modelo: o scanner de documentos do celular (contorno azul sobre a nota ao
   vivo, disparo quando a imagem estabiliza, página endireitada no final).

   Três partes, todas em JS puro (sem biblioteca, sem WebAssembly) para
   rodar igual em qualquer aparelho com getUserMedia — Android, iPhone, PC:
   1. achar()      — acha o papel num quadro (claro e neutro, maior bloco
                     conectado) e devolve os 4 cantos. Roda em ~3 ms numa
                     miniatura de 240 px, então cabe até em celular modesto.
   2. aoVivo()     — desenha o contorno sobre o vídeo e avisa quando os
                     cantos ficaram parados (disparo automático).
   3. endireitar() — na foto final, acha os cantos de novo e corrige a
                     perspectiva (homografia) + realça como scanner (realcar:
                     tira a sombra, papel branco, letra escura e nítida).

   REGRA DE OURO: nunca piorar a foto. Qualquer dúvida (sem papel, papel
   cortado pela borda, quadrilátero torto, falta de memória, erro) devolve a
   foto original intacta. O contorno ainda ganha folga de ~1,5% para a letra
   da borda não encostar no corte.
───────────────────────────────────────────────────────────── */
window.Scanner = (() => {
  const CROMA_MAX = 55; // papel e tinta são neutros; tecido colorido não
  const AREA_MIN = 0.1; // menor fração do quadro que vale como "a nota"
  const AREA_MAX = 0.95; // acima disso o "papel" é o fundo (mesa branca)
  const PREENCHE = 0.8; // quanto do quadrilátero tem que ser papel (letra e QR são buracos, mas poucos)
  const FOLGA = 0.01; // folga do contorno, fração do lado médio do papel
  const MAX_SAIDA = 3000; // maior lado da página endireitada
  const FUNDO_FINO = 0.72; // o quanto o fundo pode cair num vinco ou sombra estreita, em relação ao fundo largo
  const REALCE_GAMA = 1.3; // escurece a tinta: letra desbotada sob sol forte continua legível
  const GRAD_BORDA = 22; // degrau de brilho (0..255, entre vizinhos a 2 px) que já é borda do papel e barra o crescimento
  const BORDA = 0.012; // canto a menos que isto da borda do quadro = papel cortado

  function _otsu(h, de) {
    let tot = 0,
      soma = 0;
    for (let t = de; t < 256; t++) {
      tot += h[t];
      soma += t * h[t];
    }
    if (!tot) return 128;
    let somaB = 0,
      pesoB = 0,
      melhor = -1,
      limiar = 128;
    for (let t = de; t < 256; t++) {
      pesoB += h[t];
      if (!pesoB) continue;
      const pesoF = tot - pesoB;
      if (!pesoF) break;
      somaB += t * h[t];
      const mB = somaB / pesoB,
        mF = (soma - somaB) / pesoF;
      const e = pesoB * pesoF * (mB - mF) * (mB - mF);
      if (e > melhor) {
        melhor = e;
        limiar = t;
      }
    }
    return limiar;
  }

  /* Área de polígono (shoelace), frações ou px — o chamador sabe. */
  function _area(q) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i],
        b = q[(i + 1) % 4];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  }
  function _convexo(q) {
    let sinal = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i],
        b = q[(i + 1) % 4],
        c = q[(i + 2) % 4];
      const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (!z) return false;
      const s = z > 0 ? 1 : -1;
      if (sinal && s !== sinal) return false;
      sinal = s;
    }
    return true;
  }
  const _dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* ── 1. Achar o papel ───────────────────────────────────────
     d = RGBA (ImageData.data) de W×H. Devolve
       { quad: [TL, TR, BR, BL] em frações 0..1, area, cortada }  ou null. */
  function achar(d, W, H) {
    const n = W * H;
    const cinza = new Uint8Array(n),
      croma = new Uint8Array(n),
      hist = new Uint32Array(256);
    for (let i = 0, p = 0; p < n; i += 4, p++) {
      const r = d[i],
        g = d[i + 1],
        b = d[i + 2];
      const y = (r * 0.299 + g * 0.587 + b * 0.114) | 0;
      cinza[p] = y;
      hist[y]++;
      const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
      const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
      croma[p] = mx - mn;
    }
    // 1º Otsu separa o escuro; se o que sobra ainda tem dois grupos (tecido médio × papel claro), o 2º separa de novo
    const t1 = _otsu(hist, 0);
    const t2 = _otsu(hist, t1 + 1);
    let nLo = 0,
      sLo = 0,
      nHi = 0,
      sHi = 0;
    for (let v = t1 + 1; v < 256; v++) {
      if (v <= t2) {
        nLo += hist[v];
        sLo += v * hist[v];
      } else {
        nHi += hist[v];
        sHi += v * hist[v];
      }
    }
    const separa = nLo > 0 && nHi > 0 && sHi / nHi - sLo / nLo >= 30 && Math.min(nLo, nHi) / (nLo + nHi) >= 0.12;
    let thr = separa ? t2 : t1;

    /* maior componente conectado (8 vizinhos). 04/11/2026: piso ou parede clara no canto da foto ganhava do cupom por ser
       maior. Um papel solto na foto não toca a moldura: havendo um bloco assim com tamanho de nota, ele vale. Se o cupom é
       menos claro que o piso, ele cai abaixo do 2º limiar: aí repete com o 1º, que o separa da mesa. */
    const rot = new Int32Array(n),
      pilha = new Int32Array(n);
    let melhorN = 0,
      melhorId = 0,
      soltoN = 0,
      soltoId = 0;
    const componentes = (limite) => {
      const M = new Uint8Array(n);
      for (let p = 0; p < n; p++) M[p] = cinza[p] > limite && croma[p] < CROMA_MAX ? 1 : 0;

      // erosão 3×3: solta pontes finas entre o papel e manchas claras
      const E = new Uint8Array(n);
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (
            M[i] &&
            M[i - 1] &&
            M[i + 1] &&
            M[i - W] &&
            M[i + W] &&
            M[i - W - 1] &&
            M[i - W + 1] &&
            M[i + W - 1] &&
            M[i + W + 1]
          )
            E[i] = 1;
        }
      }
      rot.fill(0);
      melhorN = melhorId = soltoN = soltoId = 0;
      let id = 0;
      for (let p0 = 0; p0 < n; p0++) {
        if (!E[p0] || rot[p0]) continue;
        id++;
        let topo = 0,
          cont = 0,
          toca = false;
        pilha[topo++] = p0;
        rot[p0] = id;
        while (topo) {
          const p = pilha[--topo];
          cont++;
          const x = p % W,
            y = (p - x) / W;
          if (x <= 1 || y <= 1 || x >= W - 2 || y >= H - 2) toca = true;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= H) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= W) continue;
              const q = yy * W + xx;
              if (E[q] && !rot[q]) {
                rot[q] = id;
                pilha[topo++] = q;
              }
            }
          }
        }
        if (cont > melhorN) {
          melhorN = cont;
          melhorId = id;
        }
        if (!toca && cont > soltoN) {
          soltoN = cont;
          soltoId = id;
        }
      }
    };
    const papelMin = n * AREA_MIN * 0.5;
    componentes(thr);
    if (soltoN < papelMin && thr !== t1) {
      componentes(t1);
      if (soltoN >= papelMin) thr = t1;
      else componentes(thr);
    }
    if (soltoN >= papelMin) {
      melhorN = soltoN;
      melhorId = soltoId;
    }
    if (!melhorId || melhorN < n * AREA_MIN * 0.5) return null;

    /* 19/10/2026 — o contorno cortava o cupom em dois casos reais: (1) sombra no pé/topo da nota: o papel sombreado fica
       abaixo do limiar de brilho e some da máscara; (2) borda curva/enrolada do papel: os 4 cantos formam um quadrilátero
       que fica por dentro do papel no meio dos lados. Agora: (1) o miolo CLARO cresce para dentro da sombra (histerese:
       pixels neutros acima de uma fração do brilho do papel e CONECTADOS ao miolo); (2) cada lado do quadrilátero é
       empurrado para fora até envolver todo o papel achado. */
    const sel = new Uint8Array(n);
    let selN = 0;
    for (let p = 0; p < n; p++)
      if (rot[p] === melhorId) {
        sel[p] = 1;
        selN++;
      }
    {
      const gh = new Uint32Array(256);
      for (let p = 0; p < n; p++) if (sel[p]) gh[cinza[p]]++;
      let c = 0,
        P = 255;
      for (let v = 0; v < 256; v++) {
        c += gh[v];
        if (c >= selN * 0.8) {
          P = v;
          break;
        }
      }
      for (const k of [0.45, 0.6]) {
        const thr2 = P * k;
        if (thr2 >= thr) continue; // não é mais baixo que o limiar do miolo: nada a ganhar
        const M2 = new Uint8Array(n);
        for (let p = 0; p < n; p++) M2[p] = cinza[p] > thr2 && croma[p] < CROMA_MAX ? 1 : 0;
        /* a sombra muda de brilho aos poucos; a borda do papel (contra mesa, tecido, volante) é um degrau. Pixels de borda
           forte não entram no crescimento — ele para na borda em vez de vazar para o fundo escuro. Letra também é borda
           forte, mas é ilha dentro do papel: o crescimento a contorna. */
        const E2 = M2;
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (!M2[i]) continue;
            const gx = cinza[i + 1] - cinza[i - 1],
              gy = cinza[i + W] - cinza[i - W];
            if ((gx < 0 ? -gx : gx) > GRAD_BORDA || (gy < 0 ? -gy : gy) > GRAD_BORDA) E2[i] = 0;
          }
        }
        for (let p = 0; p < n; p++) if (sel[p]) E2[p] = 1; // o miolo claro nunca sai
        const alc = new Uint8Array(n);
        let topo = 0,
          cont = 0;
        for (let p = 0; p < n; p++)
          if (sel[p] && E2[p]) {
            alc[p] = 1;
            pilha[topo++] = p;
            cont++;
          }
        while (topo) {
          const p = pilha[--topo];
          const x = p % W,
            y = (p - x) / W;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= H) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= W) continue;
              const q = yy * W + xx;
              if (E2[q] && !alc[q]) {
                alc[q] = 1;
                pilha[topo++] = q;
                cont++;
              }
            }
          }
        }
        const preenchida = (m) => {
          // área do bloco preenchido linha a linha (texto e QR não contam como buraco)
          let t = 0;
          for (let y = 0; y < H; y++) {
            let a = -1,
              b = -1;
            for (let x = 0; x < W; x++)
              if (m[y * W + x]) {
                if (a < 0) a = x;
                b = x;
              }
            if (a >= 0) t += b - a + 1;
          }
          return t;
        };
        const antes = preenchida(sel),
          depois = preenchida(alc);
        if (depois > antes * 1.6 || depois > n * AREA_MAX) continue; // vazou para o fundo (mesa clara): tenta um limiar mais exigente
        for (let p = 0; p < n; p++) sel[p] = alc[p];
        selN = cont;
        break;
      }
    }

    /* cantos do convexo pelos extremos: x+y mínimo = canto superior esquerdo, x+y máximo = inferior direito,
       x−y máximo = superior direito, x−y mínimo = inferior esquerdo. Vale para nota torta e em perspectiva. */
    let tl = null,
      tr = null,
      br = null,
      bl = null;
    let sMin = Infinity,
      sMax = -Infinity,
      dMax = -Infinity,
      dMin = Infinity;
    const lmin = new Int16Array(H).fill(W),
      lmax = new Int16Array(H).fill(-1);
    for (let p = 0; p < n; p++) {
      if (!sel[p]) continue;
      const y = (p / W) | 0,
        x = p - y * W;
      if (x < lmin[y]) lmin[y] = x;
      if (x > lmax[y]) lmax[y] = x;
      const s = x + y,
        df = x - y;
      if (s < sMin) {
        sMin = s;
        tl = { x, y };
      }
      if (s > sMax) {
        sMax = s;
        br = { x, y };
      }
      if (df > dMax) {
        dMax = df;
        tr = { x, y };
      }
      if (df < dMin) {
        dMin = df;
        bl = { x, y };
      }
    }
    if (!tl || !tr || !br || !bl) return null;

    const px = [tl, tr, br, bl].map((c) => ({ x: c.x + 0.5, y: c.y + 0.5 }));
    const areaPx = _area(px);
    if (areaPx < n * AREA_MIN || areaPx > n * AREA_MAX) return null;
    if (!_convexo(px)) return null;

    // o quadrilátero tem que ser PAPEL: letras e QR são buracos pequenos, mas um "L" ou um bloco irregular não passa
    let cheio = 0;
    for (let y = 0; y < H; y++) if (lmax[y] >= lmin[y]) cheio += lmax[y] - lmin[y] + 1;
    if (cheio < areaPx * PREENCHE) return null;

    const lados = [_dist(px[0], px[1]), _dist(px[1], px[2]), _dist(px[2], px[3]), _dist(px[3], px[0])];
    const piso = Math.min(W, H) * 0.12;
    if (Math.min(...lados) < piso) return null;
    // lados opostos muito diferentes = não é papel retangular visto de frente (é o mapa de claro pegando outra coisa)
    if (
      Math.max(lados[0], lados[2]) / Math.min(lados[0], lados[2]) > 2.2 ||
      Math.max(lados[1], lados[3]) / Math.min(lados[1], lados[3]) > 2.2
    )
      return null;

    /* envolve o papel: cada lado vai para fora até o ponto mais distante do papel achado (laterais curvas, canto
       dobrado), mais a folga (1 px da erosão + FOLGA do tamanho do papel) para a letra da borda não encostar no corte */
    const cx = (px[0].x + px[1].x + px[2].x + px[3].x) / 4,
      cy = (px[0].y + px[1].y + px[2].y + px[3].y) / 4;
    const lado = (lados[0] + lados[1] + lados[2] + lados[3]) / 4;
    const margem = 1.5 + lado * FOLGA; // 1,5 px: a erosão e a borda excluída do crescimento
    const retas = [];
    for (let i = 0; i < 4; i++) {
      const a = px[i],
        b = px[(i + 1) % 4];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        l = Math.hypot(dx, dy) || 1;
      let nx = dy / l,
        ny = -dx / l;
      if (nx * (a.x - cx) + ny * (a.y - cy) < 0) {
        nx = -nx;
        ny = -ny;
      }
      let maxd = 0;
      for (let y = 0; y < H; y++) {
        if (lmax[y] < lmin[y]) continue;
        for (const X of [lmin[y], lmax[y] + 1]) {
          for (const Y of [y, y + 1]) {
            const d = nx * (X - a.x) + ny * (Y - a.y);
            if (d > maxd) maxd = d;
          }
        }
      }
      retas.push({ nx, ny, c: nx * a.x + ny * a.y + maxd + margem });
    }
    const quad = [];
    for (let i = 0; i < 4; i++) {
      const r1 = retas[(i + 3) % 4],
        r2 = retas[i]; // o canto i é o encontro do lado anterior com o lado i
      const det = r1.nx * r2.ny - r1.ny * r2.nx;
      let X, Y;
      if (Math.abs(det) < 1e-6) {
        // lados paralelos (degenerado): empurra o canto pelo centro
        const dx = px[i].x - cx,
          dy = px[i].y - cy,
          l = Math.hypot(dx, dy) || 1;
        X = px[i].x + (dx / l) * margem;
        Y = px[i].y + (dy / l) * margem;
      } else {
        X = (r1.c * r2.ny - r1.ny * r2.c) / det;
        Y = (r1.nx * r2.c - r1.c * r2.nx) / det;
      }
      quad.push({ x: Math.max(0, Math.min(1, X / W)), y: Math.max(0, Math.min(1, Y / H)) });
    }
    if (!_convexo(quad.map((c) => ({ x: c.x * W, y: c.y * H }))) || _area(quad) * n > n * AREA_MAX) return null;
    const cortada = quad.some((c) => c.x < BORDA || c.x > 1 - BORDA || c.y < BORDA || c.y > 1 - BORDA);

    /* Recorte CURVO (19/10/2026): o quadrilátero envolve o papel, então numa nota enrolada ou de bordas onduladas ele
       leva junto fundo nos trechos onde a borda entra. Aqui cada lado ganha a forma real: de pontos ao longo do lado,
       anda-se para dentro até achar papel (a distância é o "vão"), a curva do vão é suavizada (mediana) e a folga é
       mantida. O contorno ao vivo e o recorte final seguem essa curva; os cantos continuam sendo os do quadrilátero. */
    const K = 48,
      dmax = Math.min(W, H) * 0.2,
      passo = 0.5;
    /* fechamento morfológico (dilata e erode 7×7, por imagem integral): texto e QR até a borda esfarelam a máscara em
       pontos, e "o primeiro pixel de papel" pararia dentro da nota. Fechada, a máscara é papel contínuo; o contorno
       externo praticamente não muda (só tampa vãos de até ~6 px, o que só aumenta o recorte). */
    const integral = (m) => {
      const I = new Int32Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) {
        let linha = 0;
        for (let x = 0; x < W; x++) {
          linha += m[y * W + x];
          I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + linha;
        }
      }
      return I;
    };
    const caixa = (I, x, y, r) => {
      const xa = Math.max(0, x - r),
        xb = Math.min(W, x + r + 1),
        ya = Math.max(0, y - r),
        yb = Math.min(H, y + r + 1);
      return [
        I[yb * (W + 1) + xb] - I[ya * (W + 1) + xb] - I[yb * (W + 1) + xa] + I[ya * (W + 1) + xa],
        (xb - xa) * (yb - ya),
      ];
    };
    const RF = 3,
      dil = new Uint8Array(n),
      fec = new Uint8Array(n),
      I1 = integral(sel);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dil[y * W + x] = caixa(I1, x, y, RF)[0] > 0 ? 1 : 0;
    const I2 = integral(dil);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const c = caixa(I2, x, y, RF);
        fec[y * W + x] = c[0] === c[1] ? 1 : 0;
      }
    const qp = quad.map((c) => ({ x: c.x * W, y: c.y * H }));
    const curvas = [],
      contorno = [];
    let algumaCurva = false;
    for (let i = 0; i < 4; i++) {
      const a = qp[i],
        b = qp[(i + 1) % 4],
        nx = retas[i].nx,
        ny = retas[i].ny; // n aponta para fora
      const g = new Float32Array(K + 1);
      for (let k = 0; k <= K; k++) {
        const t = k / K,
          ex = a.x + (b.x - a.x) * t,
          ey = a.y + (b.y - a.y) * t;
        let achou = -1;
        for (let d = 0; d <= dmax; d += passo) {
          const x1 = Math.floor(ex - nx * d),
            y1 = Math.floor(ey - ny * d),
            x2 = Math.floor(ex - nx * (d + 1.5)),
            y2 = Math.floor(ey - ny * (d + 1.5));
          if (x1 < 0 || y1 < 0 || x1 >= W || y1 >= H || x2 < 0 || y2 < 0 || x2 >= W || y2 >= H) continue;
          if (fec[y1 * W + x1] && fec[y2 * W + x2]) {
            achou = d;
            break;
          } // papel confirmado logo adiante (não conta pontinho solto)
        }
        g[k] = achou < 0 ? margem : achou; // sem papel à vista: não entra (mantém a folga)
      }
      // mediana de 7 amostras: letra, QR e ruído não viram degrau no contorno
      const gm = new Float32Array(K + 1);
      for (let k = 0; k <= K; k++) {
        const w = [];
        for (let j = Math.max(0, k - 3); j <= Math.min(K, k + 3); j++) w.push(g[j]);
        w.sort((p1, p2) => p1 - p2);
        gm[k] = w[w.length >> 1];
      }
      const lim = Math.min(W, H) * 0.12;
      const desl = new Float32Array((K + 1) * 2),
        pts = [];
      for (let k = 0; k <= K; k++) {
        const t = k / K,
          taper = Math.min(1, t / 0.05, (1 - t) / 0.05); // os cantos ficam exatos
        const e = Math.min(lim, Math.max(0, gm[k] - margem)) * taper;
        if (e > 1.2) algumaCurva = true;
        desl[k * 2] = (-nx * e) / W;
        desl[k * 2 + 1] = (-ny * e) / H; // para dentro, em fração do quadro
        pts.push({ x: (a.x + (b.x - a.x) * t - nx * e) / W, y: (a.y + (b.y - a.y) * t - ny * e) / H });
      }
      curvas.push(desl);
      for (let k = 0; k < K; k++) contorno.push(pts[k]); // o último ponto de um lado é o primeiro do seguinte
    }
    return {
      quad,
      area: areaPx / n,
      cortada,
      curvas: algumaCurva ? curvas : null,
      contorno: algumaCurva ? contorno : null,
      K,
    };
  }

  /* ── 2. Ao vivo ─────────────────────────────────────────────
     Desenha o contorno sobre o <video> (object-fit: cover) e chama
     aoEstabilizar() uma vez quando o contorno fica parado por ~1,1 s.
     opts: { aoEstado(estado) com 'procura'|'achou'|'parado'|'cortada' , aoEstabilizar() , automatico }.
     Devolve { parar(), setAutomatico(b), liberar() }. */
  const LARG_VIVO = 240;
  const PARADO_MS = 1100;
  const MOVE_MAX = 0.025; // quanto o canto pode andar (fração do quadro) e ainda contar como parado
  function aoVivo(video, canvas, opts = {}) {
    const mini = document.createElement('canvas');
    const mctx = mini.getContext('2d', { willReadFrequently: true });
    let suave = null,
      ativo = true,
      timer = null,
      ultimo = null,
      desde = 0,
      estado = '',
      disparou = false,
      auto = opts.automatico !== false,
      liberaEm = 0;

    /* contorno curvo só se for uma forma sã: sem laço, sem fugir muito dos 4 cantos; senão desenha os 4 cantos (o "desformatado") */
    const _areaPoly = (p) =>
      Math.abs(
        p.reduce((a, c, k) => {
          const d = p[(k + 1) % p.length];
          return a + c.x * d.y - d.x * c.y;
        }, 0)
      ) / 2;
    function _formaSegura(r) {
      const c = r.contorno;
      if (!c || c.length < 4) return r.quad;
      const ok = c.every(
        (p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02
      );
      const aq = _areaPoly(r.quad),
        ac = _areaPoly(c);
      return ok && aq > 0 && ac / aq > 0.8 && ac / aq < 1.2 ? c : r.quad;
    }
    function _estado(e) {
      if (e !== estado) {
        estado = e;
        try {
          opts.aoEstado && opts.aoEstado(e);
        } catch (_) {}
      }
    }

    function _desenhar(quad, cor) {
      // quad = polígono em frações 0..1 (contorno curvo, ou os 4 cantos)
      const g = canvas.getContext('2d');
      const cw = canvas.clientWidth,
        ch = canvas.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1); // linha nítida no celular, sem estourar memória
      const pw = Math.round(cw * dpr),
        ph = Math.round(ch * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, cw, ch);
      if (!quad) {
        suave = null;
        return;
      }
      const vw = video.videoWidth,
        vh = video.videoHeight;
      if (!vw || !vh || !cw || !ch) return; // vídeo ainda sem tamanho / tela escondida: nada de desenho torto
      /* o contorno anda em direção ao novo (metade do caminho por quadro): sem tremer nem pular; troca de forma recomeça */
      if (suave && suave.length === quad.length)
        quad = quad.map((c, i) => ({
          x: suave[i].x + (c.x - suave[i].x) * 0.55,
          y: suave[i].y + (c.y - suave[i].y) * 0.55,
        }));
      suave = quad;
      const k = Math.min(cw / vw, ch / vh); // object-fit: contain (prévia mostra a foto inteira)
      const ox = (cw - vw * k) / 2,
        oy = (ch - vh * k) / 2;
      g.beginPath();
      quad.forEach((c, i) => {
        const X = ox + c.x * vw * k,
          Y = oy + c.y * vh * k;
        i ? g.lineTo(X, Y) : g.moveTo(X, Y);
      });
      g.closePath();
      g.fillStyle = cor === 'verde' ? 'rgba(46,204,113,.30)' : 'rgba(30,120,255,.32)';
      g.fill();
      g.lineWidth = 3;
      g.lineJoin = 'round';
      g.strokeStyle = cor === 'verde' ? 'rgba(46,204,113,.95)' : 'rgba(80,160,255,.95)';
      g.stroke();
    }

    function _passo() {
      if (!ativo) return;
      try {
        if (!video.videoWidth || video.readyState < 2) return;
        const W = LARG_VIVO,
          H = Math.max(1, Math.round((video.videoHeight * W) / video.videoWidth));
        if (mini.width !== W || mini.height !== H) {
          mini.width = W;
          mini.height = H;
        }
        mctx.drawImage(video, 0, 0, W, H);
        const r = achar(mctx.getImageData(0, 0, W, H).data, W, H);
        if (!r) {
          ultimo = null;
          desde = 0;
          _desenhar(null);
          _estado('procura');
          return;
        }
        const agora = Date.now();
        const parou = ultimo && r.quad.every((c, i) => Math.hypot(c.x - ultimo[i].x, c.y - ultimo[i].y) < MOVE_MAX);
        if (!parou) {
          desde = agora;
        }
        ultimo = r.quad;
        if (r.cortada) {
          desde = agora;
          _desenhar(_formaSegura(r), 'azul');
          _estado('cortada');
          return;
        }
        const firme = parou && agora - desde >= PARADO_MS;
        _desenhar(_formaSegura(r), firme ? 'verde' : 'azul');
        _estado(firme ? 'parado' : 'achou');
        if (firme && auto && !disparou && agora >= liberaEm) {
          disparou = true;
          try {
            opts.aoEstabilizar && opts.aoEstabilizar();
          } catch (_) {}
        }
      } catch (_) {
        /* quadro falhou (vídeo trocando de resolução, memória): tenta no próximo */
      }
    }
    /* cadência adaptativa: celular lento gasta mais por quadro; o intervalo cresce com o custo (4× o tempo medido, mínimo
       220 ms) para a câmera e os toques nunca ficarem travados esperando o scanner */
    function _agendar() {
      timer = setTimeout(() => {
        const t0 = performance.now();
        _passo();
        if (ativo) {
          espera = Math.max(220, Math.min(1500, (performance.now() - t0) * 4));
          _agendar();
        }
      }, espera);
    }
    let espera = 220;
    _agendar();
    return {
      parar() {
        ativo = false;
        clearTimeout(timer);
        try {
          const g = canvas.getContext('2d');
          g.clearRect(0, 0, canvas.width, canvas.height);
        } catch (_) {}
      },
      setAutomatico(b) {
        auto = !!b;
      },
      /* 21/11/2026: quem recebeu o aoEstabilizar e NÃO disparou (câmera em sequência esperando a troca de nota) devolve o
         disparo, sem zerar o contorno — sem isto o automático ficava gasto e a câmera "travava" em "tirando a foto" */
      rearmar() {
        disparou = false;
      },
      /* depois de um disparo que a pessoa recusou (foto borrada): espera um tempo antes de poder disparar sozinho de novo */
      liberar(msEspera = 2500) {
        disparou = false;
        desde = Date.now();
        ultimo = null;
        liberaEm = Date.now() + msEspera;
      },
    };
  }

  /* ── 3. Endireitar ──────────────────────────────────────────
     Homografia: mapeia cada pixel da página de saída (u,v) no quadro de
     origem (x,y). Resolve o sistema 8×8 pelos 4 cantos. */
  function _homografia(dst, src) {
    const A = [],
      b = [];
    for (let i = 0; i < 4; i++) {
      const { x: u, y: v } = dst[i],
        { x, y } = src[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const N = 8;
    for (let c = 0; c < N; c++) {
      let m = c;
      for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
      if (Math.abs(A[m][c]) < 1e-12) return null;
      [A[c], A[m]] = [A[m], A[c]];
      [b[c], b[m]] = [b[m], b[c]];
      for (let r = c + 1; r < N; r++) {
        const f = A[r][c] / A[c][c];
        for (let k = c; k < N; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    const h = new Array(N);
    for (let r = N - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < N; k++) s -= A[r][k] * h[k];
      h[r] = s / A[r][r];
    }
    return h;
  }

  /* Recorta e endireita `quad` (px do quadro de origem) de src (RGBA, sw×sh) numa página dw×dh. */
  /* `curvas` (opcional, de achar): deslocamento para dentro de cada lado ao longo dele (K+1 amostras por lado, em fração
     do quadro). Entra como correção sobre a homografia, com mistura de Coons: o centro da página mexe pela metade do
     que mexem os lados, e a borda curva do cupom vira a borda reta da página. */
  function aplanar(src, sw, sh, quad, dw, dh, curvas, K) {
    const h = _homografia(
      [
        { x: 0, y: 0 },
        { x: dw, y: 0 },
        { x: dw, y: dh },
        { x: 0, y: dh },
      ],
      quad
    );
    if (!h) return null;
    const out = new Uint8ClampedArray(dw * dh * 4);
    let dT = null,
      dB = null,
      dL = null,
      dR = null;
    if (curvas && K) {
      const amostra = (c, t, rev) => {
        // c = lado (K+1 pares), t em 0..1 ao longo da página
        const f = (rev ? 1 - t : t) * K,
          i = Math.min(K - 1, Math.floor(f)),
          r = f - i;
        return [(c[i * 2] * (1 - r) + c[(i + 1) * 2] * r) * sw, (c[i * 2 + 1] * (1 - r) + c[(i + 1) * 2 + 1] * r) * sh];
      };
      dT = new Float32Array(dw * 2);
      dB = new Float32Array(dw * 2);
      for (let u = 0; u < dw; u++) {
        const t = (u + 0.5) / dw,
          a = amostra(curvas[0], t, false),
          b = amostra(curvas[2], t, true); // topo TL→TR; base BR→BL lida ao contrário
        dT[u * 2] = a[0];
        dT[u * 2 + 1] = a[1];
        dB[u * 2] = b[0];
        dB[u * 2 + 1] = b[1];
      }
      dL = new Float32Array(dh * 2);
      dR = new Float32Array(dh * 2);
      for (let v = 0; v < dh; v++) {
        const t = (v + 0.5) / dh,
          a = amostra(curvas[3], t, true),
          b = amostra(curvas[1], t, false); // esquerda BL→TL lida ao contrário; direita TR→BR
        dL[v * 2] = a[0];
        dL[v * 2 + 1] = a[1];
        dR[v * 2] = b[0];
        dR[v * 2 + 1] = b[1];
      }
    }
    for (let v = 0; v < dh; v++) {
      for (let u = 0; u < dw; u++) {
        const w = h[6] * (u + 0.5) + h[7] * (v + 0.5) + 1;
        let x = (h[0] * (u + 0.5) + h[1] * (v + 0.5) + h[2]) / w - 0.5;
        let y = (h[3] * (u + 0.5) + h[4] * (v + 0.5) + h[5]) / w - 0.5;
        if (dT) {
          const s = (u + 0.5) / dw,
            t = (v + 0.5) / dh;
          x += (1 - t) * dT[u * 2] + t * dB[u * 2] + (1 - s) * dL[v * 2] + s * dR[v * 2];
          y += (1 - t) * dT[u * 2 + 1] + t * dB[u * 2 + 1] + (1 - s) * dL[v * 2 + 1] + s * dR[v * 2 + 1];
        }
        const o = (v * dw + u) * 4;
        const x0 = Math.floor(x),
          y0 = Math.floor(y);
        if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
          // fora da foto (ou na última linha): vizinho mais próximo, ou branco
          const xi = Math.min(sw - 1, Math.max(0, Math.round(x))),
            yi = Math.min(sh - 1, Math.max(0, Math.round(y))),
            s = (yi * sw + xi) * 4;
          out[o] = src[s];
          out[o + 1] = src[s + 1];
          out[o + 2] = src[s + 2];
          out[o + 3] = 255;
          continue;
        }
        const fx = x - x0,
          fy = y - y0,
          s = (y0 * sw + x0) * 4,
          s2 = s + sw * 4;
        const w00 = (1 - fx) * (1 - fy),
          w10 = fx * (1 - fy),
          w01 = (1 - fx) * fy,
          w11 = fx * fy;
        out[o] = src[s] * w00 + src[s + 4] * w10 + src[s2] * w01 + src[s2 + 4] * w11;
        out[o + 1] = src[s + 1] * w00 + src[s + 5] * w10 + src[s2 + 1] * w01 + src[s2 + 5] * w11;
        out[o + 2] = src[s + 2] * w00 + src[s + 6] * w10 + src[s2 + 2] * w01 + src[s2 + 6] * w11;
        out[o + 3] = 255;
      }
    }
    return out;
  }

  /* Clareia o papel: estica o brilho para que o papel (a maioria dos pixels) vire quase branco e a tinta continue
     escura. Só quando há folga para esticar; cor e proporção ficam como estão. */
  function clarear(px) {
    const hist = new Uint32Array(256),
      n = px.length / 4;
    for (let i = 0; i < px.length; i += 4) hist[(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0]++;
    let c = 0,
      lo = 0,
      hi = 255,
      achouLo = false;
    for (let v = 0; v < 256; v++) {
      c += hist[v];
      if (!achouLo && c >= n * 0.01) {
        lo = v;
        achouLo = true;
      }
      if (c >= n * 0.85) {
        hi = v;
        break;
      }
    }
    if (hi - lo < 40 || hi > 250) return; // já está claro, ou contraste baixo demais para esticar sem inventar
    const k = 255 / (hi - lo);
    for (let i = 0; i < px.length; i += 4) {
      px[i] = (px[i] - lo) * k;
      px[i + 1] = (px[i + 1] - lo) * k;
      px[i + 2] = (px[i + 2] - lo) * k;
    }
  }

  /* Realce de documento (03/11/2026, "igual ao scanner do Drive"): o clarear() estica o brilho da foto inteira por
     igual, então a sombra da mão e o reflexo continuavam lá e a letra de cupom térmico (cinza-claro) ficava lavada —
     parecia desfocada. Aqui o fundo é medido POR REGIÃO (tom do papel em blocos, sem a letra), cada pixel é dividido
     pelo fundo do seu lugar (sombra some, papel fica branco por igual), a curva escurece a tinta clara e uma máscara
     de nitidez leve devolve a borda da letra que a amostragem da perspectiva amacia. Cor fica (carimbo, logo). */
  const REALCE_NITIDEZ = 0.8; // força da máscara de nitidez (0 = nenhuma)
  function realcar(px, w, h) {
    const n = w * h;
    const L = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) L[i] = px[j] * 0.299 + px[j + 1] * 0.587 + px[j + 2] * 0.114;

    // 1) fundo em blocos: percentil 90 do brilho (letra e QR são minoria no bloco), alarga 1 bloco e suaviza
    const B = Math.max(12, Math.round(Math.min(w, h) / 40));
    const gw = Math.ceil(w / B),
      gh = Math.ceil(h / B);
    let g = new Float32Array(gw * gh);
    const hist = new Uint32Array(256);
    for (let by = 0; by < gh; by++) {
      for (let bx = 0; bx < gw; bx++) {
        hist.fill(0);
        let cnt = 0;
        const x0 = bx * B,
          y0 = by * B,
          x1 = Math.min(w, x0 + B),
          y1 = Math.min(h, y0 + B);
        for (let y = y0; y < y1; y += 2)
          for (let x = x0; x < x1; x += 2) {
            hist[L[y * w + x] | 0]++;
            cnt++;
          }
        let c = 0,
          v = 255;
        for (let k = 0; k < 256; k++) {
          c += hist[k];
          if (c >= cnt * 0.9) {
            v = k;
            break;
          }
        }
        g[by * gw + bx] = v;
      }
    }
    /* cópia fina do fundo, antes de alargar: acompanha vinco e sombra estreita (borrão cinza no print de 04/11/2026). O fundo
       largo abaixo é quem manda em letra grossa e QR; a fina só pode descer até FUNDO_FINO dele. */
    const fino = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        let a = 0,
          c = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy,
              xx = x + dx;
            if (yy < 0 || xx < 0 || yy >= gh || xx >= gw) continue;
            a += g[yy * gw + xx];
            c++;
          }
        fino[y * gw + x] = a / c;
      }
    const vizinhos = (fn) => {
      const o = new Float32Array(gw * gh);
      for (let y = 0; y < gh; y++)
        for (let x = 0; x < gw; x++) {
          let a = 0,
            c = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const yy = y + dy,
                xx = x + dx;
              if (yy < 0 || xx < 0 || yy >= gh || xx >= gw) continue;
              const v = g[yy * gw + xx];
              if (fn === 'max') {
                if (v > a) a = v;
              } else {
                a += v;
                c++;
              }
            }
          o[y * gw + x] = fn === 'max' ? a : a / c;
        }
      g = o;
    };
    vizinhos('max');
    vizinhos('media');
    vizinhos('media');

    // 2) divide pelo fundo do lugar (interpolado entre os centros dos blocos) + curva que escurece a tinta clara
    const curva = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      const t = Math.min(1, Math.max(0, (v / 255 - 0.08) / (0.9 - 0.08)));
      curva[v] = 255 * Math.pow(t, REALCE_GAMA);
    }
    const Lo = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      const gy = Math.min(gh - 1, Math.max(0, (y + 0.5) / B - 0.5));
      const y0 = Math.max(0, Math.min(gh - 2, Math.floor(gy))),
        y1 = Math.min(gh - 1, y0 + 1),
        fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = Math.min(gw - 1, Math.max(0, (x + 0.5) / B - 0.5));
        const x0 = Math.max(0, Math.min(gw - 2, Math.floor(gx))),
          x1 = Math.min(gw - 1, x0 + 1),
          fx = gx - x0;
        const largo =
          (g[y0 * gw + x0] * (1 - fx) + g[y0 * gw + x1] * fx) * (1 - fy) +
          (g[y1 * gw + x0] * (1 - fx) + g[y1 * gw + x1] * fx) * fy;
        const perto =
          (fino[y0 * gw + x0] * (1 - fx) + fino[y0 * gw + x1] * fx) * (1 - fy) +
          (fino[y1 * gw + x0] * (1 - fx) + fino[y1 * gw + x1] * fx) * fy;
        const fundo = Math.min(largo, Math.max(perto, largo * FUNDO_FINO));
        const i = y * w + x;
        const v = Math.min(255, (L[i] * 255) / Math.max(fundo, 60)); // ganho no máximo ~4x: foto escura não vira chuvisco
        Lo[i] = curva[v | 0];
      }
    }

    // 3) nitidez: Lo + a·(Lo − borrado 3×3), e a cor acompanha a razão de brilho
    for (let y = 0; y < h; y++) {
      const ya = y > 0 ? y - 1 : y,
        yb = y < h - 1 ? y + 1 : y;
      for (let x = 0; x < w; x++) {
        const xa = x > 0 ? x - 1 : x,
          xb = x < w - 1 ? x + 1 : x;
        const i = y * w + x;
        const borr =
          (Lo[ya * w + xa] +
            2 * Lo[ya * w + x] +
            Lo[ya * w + xb] +
            2 * Lo[y * w + xa] +
            4 * Lo[i] +
            2 * Lo[y * w + xb] +
            Lo[yb * w + xa] +
            2 * Lo[yb * w + x] +
            Lo[yb * w + xb]) /
          16;
        const alvo = Lo[i] + REALCE_NITIDEZ * (Lo[i] - borr);
        const j = i * 4,
          k = alvo / Math.max(L[i], 1);
        if (alvo >= 254) {
          px[j] = px[j + 1] = px[j + 2] = 255;
          continue;
        } // papel: branco limpo, sem tom de cor
        const r = px[j],
          gg = px[j + 1],
          b = px[j + 2];
        if (Math.max(r, gg, b) - Math.min(r, gg, b) < CROMA_MAX) {
          px[j] = px[j + 1] = px[j + 2] = alvo;
          continue;
        } // tom fraco (sombra azulada, papel amarelado) vira cinza
        px[j] = px[j] * k;
        px[j + 1] = px[j + 1] * k;
        px[j + 2] = px[j + 2] * k; // Uint8ClampedArray prende em 0..255
      }
    }
  }

  async function _carregar(blob) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch (_) {}
    return await new Promise((res, rej) => {
      const url = URL.createObjectURL(blob),
        im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        res(im);
      };
      im.onerror = () => {
        URL.revokeObjectURL(url);
        rej(new Error('imagem'));
      };
      im.src = url;
    });
  }
  const _larg = (im) => im.naturalWidth || im.width,
    _alt = (im) => im.naturalHeight || im.height;
  /* iPhone: a memória de canvas é pequena e só volta quando a largura vai a zero; sem isso, depois de algumas fotos o
     canvas novo sai em branco e a tela de recorte falha */
  const _soltar = (...cs) =>
    cs.forEach((c) => {
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    });

  /* Sombra dura sobre o papel (03/11/2026): o achar enxerga só a parte clara e a nota seria cortada na linha da sombra,
     sem aviso. Se logo além de um lado ainda há traço de letra tão denso quanto logo antes dele, o papel continua: não
     endireita. O recorte abre com a foto como veio e a pessoa enquadra. */
  function _papelContinua(im, quad, W0, H0) {
    const k = Math.min(1, 1100 / Math.max(W0, H0)),
      w = Math.max(1, Math.round(W0 * k)),
      h = Math.max(1, Math.round(H0 * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    _soltar(c);
    const cinza = (x, y) => {
      const i = (y * w + x) * 4;
      return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    };
    const croma = (x, y) => {
      const i = (y * w + x) * 4;
      return Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    };
    /* traços por pixel numa faixa paralela ao lado, de `de` a `ate` (fração do tamanho da nota) para fora do centro */
    const q = quad.map((p) => ({ x: p.x * w, y: p.y * h }));
    const cx = q.reduce((s, p) => s + p.x, 0) / 4,
      cy = q.reduce((s, p) => s + p.y, 0) / 4;
    const faixa = (a, b, de, ate) => {
      const nx = (a.x + b.x) / 2 - cx,
        ny = (a.y + b.y) / 2 - cy;
      let tracos = 0,
        n = 0;
      for (let t = 0.12; t <= 0.88; t += 0.004) {
        for (let m = de; m <= ate; m += 0.006) {
          const x = Math.round(a.x + (b.x - a.x) * t + nx * m),
            y = Math.round(a.y + (b.y - a.y) * t + ny * m);
          if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
          n++;
          if (croma(x, y) > 40) continue; // tecido colorido, mesa: tinta de nota é neutra
          if (Math.abs(cinza(x + 1, y) - cinza(x - 1, y)) + Math.abs(cinza(x, y + 1) - cinza(x, y - 1)) > 34) tracos++;
        }
      }
      return n > 40 ? tracos / n : 0;
    };
    for (let i = 0; i < 4; i++) {
      const a = q[i],
        b = q[(i + 1) % 4];
      const fora = faixa(a, b, 0.06, 0.2),
        dentro = faixa(a, b, -0.24, -0.1);
      if (dentro > 0.012 && fora > dentro * 0.45) return true;
    }
    return false;
  }

  /* blob (foto) → { blob, endireitou }. Nunca lança: em qualquer dúvida devolve a foto original. */
  async function endireitar(blob) {
    try {
      if (!blob || !/^image\//i.test(blob.type || '')) return { blob, endireitou: false };
      const im = await _carregar(blob);
      const W0 = _larg(im),
        H0 = _alt(im);
      if (!W0 || !H0) return { blob, endireitou: false };

      const mw = 320,
        mh = Math.max(1, Math.round((H0 * mw) / W0));
      const mini = document.createElement('canvas');
      mini.width = mw;
      mini.height = mh;
      const mg = mini.getContext('2d', { willReadFrequently: true });
      mg.drawImage(im, 0, 0, mw, mh);
      const r = achar(mg.getImageData(0, 0, mw, mh).data, mw, mh);
      // papel cortado pela borda da foto: a página endireitada perderia o que já faltava e ainda daria falsa sensação de nota inteira
      _soltar(mini);
      let continua = false;
      if (r && !r.cortada) {
        try {
          continua = _papelContinua(im, r.quad, W0, H0);
        } catch (_) {}
      }
      if (!r || r.cortada || continua) {
        try {
          im.close && im.close();
        } catch (_) {}
        return { blob, endireitou: false };
      }

      // origem: no máximo 4096 px no maior lado (memória de celular modesto; a foto da câmera já vem limitada a isso)
      const k0 = Math.min(1, 4096 / Math.max(W0, H0));
      const sw = Math.round(W0 * k0),
        sh = Math.round(H0 * k0);
      const orig = document.createElement('canvas');
      orig.width = sw;
      orig.height = sh;
      const og = orig.getContext('2d', { willReadFrequently: true });
      og.drawImage(im, 0, 0, sw, sh);
      try {
        im.close && im.close();
      } catch (_) {}
      const src = og.getImageData(0, 0, sw, sh).data;
      _soltar(orig);

      const q = r.quad.map((c) => ({ x: c.x * sw, y: c.y * sh }));
      const topo = _dist(q[0], q[1]),
        base = _dist(q[3], q[2]),
        esq = _dist(q[0], q[3]),
        dir = _dist(q[1], q[2]);
      /* proporção pela média dos lados; o tamanho, pelo lado maior: só a média tirava pixels da ponta perto da câmera */
      const amplia = Math.max((2 * Math.max(topo, base)) / (topo + base), (2 * Math.max(esq, dir)) / (esq + dir));
      let dw = Math.round(((topo + base) / 2) * amplia),
        dh = Math.round(((esq + dir) / 2) * amplia);
      const esc = Math.min(1, MAX_SAIDA / Math.max(dw, dh));
      dw = Math.max(1, Math.round(dw * esc));
      dh = Math.max(1, Math.round(dh * esc));
      if (dw < 200 || dh < 200) return { blob, endireitou: false };

      /* só os 4 cantos, como o scanner do Drive: seguir a borda amassada do cupom (curvas) ondulava as linhas de texto e a
         letra parecia desfocada em parte da foto. A curva continua no contorno ao vivo. */
      const px = aplanar(src, sw, sh, q, dw, dh);
      if (!px) return { blob, endireitou: false };
      realcar(px, dw, dh);
      const cv = document.createElement('canvas');
      cv.width = dw;
      cv.height = dh;
      cv.getContext('2d').putImageData(new ImageData(px, dw, dh), 0, 0);
      const out = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.95));
      _soltar(cv);
      if (!out || out.size < 5000) return { blob, endireitou: false };
      return { blob: out, endireitou: true };
    } catch (_) {
      return { blob, endireitou: false };
    }
  }

  return { achar, aoVivo, aplanar, clarear, realcar, endireitar, _homografia };
})();
