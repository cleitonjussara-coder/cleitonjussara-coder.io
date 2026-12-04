import { mount, unmount } from 'svelte';
import App from './App.svelte';

/* Ponte com o app vanilla — terceira tela migrada (27/09/2026). Arquivos
   tem estado de navegação (colaborador/ano/mês) e é chamado de FORA
   (gestor.js: `Arquivos.abrirColab(id)`), então o objeto público continua
   se chamando `window.Arquivos` — substitui o arquivos.js original,
   mesmo nome, mesmas funções.

   Cada ação (mudar ano, abrir colaborador...) refaz a busca e REMONTA o
   componente do zero — igual ao render() de antes, que sempre trocava o
   innerHTML inteiro. As strings com HTML embutido (o "3 sem anexo" em
   laranja, por exemplo) continuam sendo montadas aqui, exatamente como no
   arquivos.js original — o componente só as insere com {@html}, não
   reformata nada. */

let instancia = null;
let elAlvo = null;
let dep = null;

let ano = null;
let colab = null;
const FAT = { faturamento: true, nome: 'Faturamento' }; // "colaborador" de mentira: a pasta Faturamento (empresa pagou direto)
let mes = null;
let folha = false; // dentro da pasta Folha de pagamento do colaborador (28/11/2026)
let extrasPasta = false; // dentro da subpasta "Notas extras" do Faturamento (build 687)
let resumo = null;
let lista = null;
/* Busca do ano inteiro, abaixo dos meses de cada pasta (05/11/2026): notas do ano e os filtros de cada tela. Os filtros
   ficam aqui porque toda ação remonta o componente; sem isso, mudar a categoria de uma nota limparia a busca. */
let listaAno = null;
let filtroMes = null;
let filtroAno = null;
/* Categorias abertas no mês do Faturamento: guardadas aqui para não fecharem quando uma ação remonta a tela */
let abertasMes = {};
/* Quadro dos meses da pasta: começa oculto e fica como a pessoa deixou enquanto ela anda pelos meses */
let mesesAbertos = false;
/* Gráficos da pasta: começam ocultos a cada pasta e ficam como a pessoa deixou enquanto ela anda pelos meses */
let graficosAbertos = false;
/* Número do último render(). Toda busca na rede confere, ao voltar, se ainda é a mais recente: o botão Arquivos da
   ficha faz switchView (que busca a lista) e logo depois abrirColab — a lista, chegando atrasada, desenhava por
   cima da pasta já aberta (22/10/2026). */
let seq = 0;

/* Chave "incluir notas extras" (build 687, 03/12/2026): window.FatExtras (fat-ajuste.js) guarda no aparelho. O resumo, o ZIP, a
   planilha e o PDF do Faturamento vão com extras=1|0; o resumo guardado vale só para a chave com que veio. */
const extrasOn = () => !!globalThis.FatExtras?.ligado?.();
const ext = () => (extrasOn() ? 1 : 0);
/* resumo.faturamento.extras é {qtd, total} desde o 687 */
const extrasDe = (x) => ({
  qtd: Number(x?.extras?.qtd) || 0,
  total: Number(x?.extras?.total) || 0,
  com_anexo: Number(x?.extras?.com_anexo) || 0,
});
/* "sem anexo" da pasta Faturamento sem as notas extras (build 687: elas ficam na subpasta delas). Servidor antigo sem
   extras.com_anexo: conta como antes. */
const semAnexoFat = (x) => {
  const e = extrasDe(x);
  return Math.max(0, x.qtd - e.qtd - (x.com_anexo - e.com_anexo));
};
async function buscarResumo() {
  const e = ext();
  const r = await dep.sb.arquivos.resumo(ano, e);
  return { ...r, _ext: e };
}
const resumoVale = () => !!resumo && resumo.ano === ano && resumo._ext === ext();

const ini = (n) =>
  (n || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

function montar(elementoAlvo, deps) {
  elAlvo = elementoAlvo;
  dep = deps;
  if (ano === null) ano = dep.filAno;
  render();
}

function desmontar() {
  if (instancia) {
    unmount(instancia);
    instancia = null;
  }
  elAlvo = null;
}

function mostrar(nivel, dados) {
  if (!elAlvo) return;
  if (instancia) {
    unmount(instancia);
    instancia = null;
  }
  elAlvo.innerHTML = '';
  instancia = mount(App, {
    target: elAlvo,
    props: {
      nivel,
      dados,
      ano,
      onMudarAno: mudarAno,
      onAndarMes: andarMes,
      onAbrirColab: abrirColab,
      onAbrirFaturamento: abrirFaturamento,
      onAbrirMes: abrirMes,
      onVoltarMeses: voltarMeses,
      onVoltarColabs: voltarColabs,
      onMoverNota: moverNota,
      onExcluirNota: excluirNota,
      onEditarNota: editarNotaArq,
      onVer: ver,
      onBaixarZip: baixarZip,
      onTentarDeNovo: render,
      onBaixarEquipe: baixarEquipe,
      onBaixarPlanilhas: baixarPlanilhas,
      onBaixarPlanilhaFat: baixarPlanilhaFat,
      meses: dep.MESES_LONGO.slice(1),
      onFiltro: guardarFiltro,
      onCarregarAno: carregarAno,
      brl: dep.brl,
      onAbertas: (a) => {
        abertasMes = a;
      },
      onBaixarRelatorio: baixarRelatorioFat,
      onMesesAbertos: (v) => {
        mesesAbertos = v;
      },
      mesesCurtos: dep.MESES,
      onGraficosAbertos: (v) => {
        graficosAbertos = v;
      },
      onAbrirFolha: abrirFolha,
      onAbrirExtras: abrirExtras,
      onAbrirFolhaValores: () => dep.abrirCustoFolha?.(),
      onLigarExtras: ligarExtras,
      onContarFolha: contarFolha,
      folhaAcoes: {
        onEnviar: enviarFolha,
        onAbrir: abrirDocFolha,
        onApagar: apagarFolha,
        onRestaurar: restaurarFolha,
        onBaixarZip: baixarZipFolha,
      },
    },
  });
  dep.carregarAvatares?.();
}

async function render() {
  if (!elAlvo) return;
  if (!navigator.onLine) {
    mostrar('offline', null);
    return;
  }
  if (!dep.veEquipe() && !colab) colab = { user_id: dep.user.id, nome: dep.user.nome || dep.user.email };
  const s = ++seq;
  try {
    if (colab && folha && dep.veFolha?.()) await renderFolha(s);
    else if (colab?.faturamento && extrasPasta) await renderExtras(s);
    else if (colab && mes) await renderMes(s);
    else if (colab) await renderMeses(s);
    else await renderColabs(s);
  } catch (e) {
    if (s === seq) mostrar('erro', { mensagem: e?.message || 'erro' });
  }
}

async function renderColabs(s) {
  dep.voltarRodape(null);
  mostrar('carregando', null);
  const r = await buscarResumo();
  if (s !== seq) return; // outra tela já foi pedida
  resumo = r;
  const cs = resumo.colaboradores || [];
  const { brl, esc } = dep;
  const totalNotas = cs.reduce((s, c) => s + c.qtd, 0);
  const totalValor = cs.reduce((s, c) => s + c.total, 0);
  const semAnexo = cs.reduce((s, c) => s + (c.qtd - c.com_anexo), 0);

  const f = resumo.faturamento;
  /* build 686: o total da pasta já soma a folha; ano só com folha mostra o total, não "sem notas". Build 687: as notas extras
     ficam na subpasta delas (fora da contagem) e só somam com a chave ligada (o servidor já manda o total certo) */
  const fQtd = f ? f.qtd - extrasDe(f).qtd : 0;
  const faturamento = f
    ? {
        sub:
          fQtd || f.total
            ? `${fQtd} nota${fQtd === 1 ? '' : 's'} · ${brl(f.total)}${semAnexoFat(f) ? ` · <span style="color:#ffd166">${semAnexoFat(f)} sem anexo</span>` : ''}`
            : `sem notas em ${ano}`,
      }
    : null;
  const cabecalhoSub = `${totalNotas} nota${totalNotas === 1 ? '' : 's'} em ${ano} · ${brl(totalValor)}${semAnexo ? ` · <b style="color:#ffd166">${semAnexo} sem anexo</b>` : ''}`;
  /* Saldo que a empresa deve (28/10/2026): faixas de cor pelo valor — até R$ 1.000 amarelo, até R$ 3.000 laranja, acima vermelho */
  const saldoDe = (c) => {
    const s = c.saldo;
    if (!s || c.role === 'contabilidade' || (c.ativo === false && !c.qtd)) return null; // Contador não lança notas: não tem saldo nem colunas de valores
    const deve = s.deve > 0.004 ? s.deve : 0;
    const nivel = !deve ? 0 : deve < 1000 ? 1 : deve < 3000 ? 2 : 3;
    const item = (rotulo, v) =>
      v == null ? { rotulo, valor: '—', neg: false } : { rotulo, valor: brl(v), neg: v < -0.004 };
    /* Saldo do ano anterior (04/11/2026): o que veio dos anos passados, já dentro dos saldos acima. RDM e RDA no sinal deste
       cartão (positivo = empresa deve); no C.V. são o reembolso. Sem o campo (API antiga) diz que não tem, não mostra zero. */
    /* cartão e reembolso têm sinais opostos no JSON: por extenso, para ninguém ler "-" como a mesma coisa nos dois */
    const porExtenso = (v, devePositivo) => {
      const x = Math.round((Number(v) || 0) * 100) / 100;
      if (!x) return brl(0);
      return `${brl(Math.abs(x))} ${(devePositivo ? x > 0 : x < 0) ? 'a empresa deve' : 'a favor da empresa'}`;
    };
    const anterior =
      s.rdm_anterior == null
        ? 'indisponível'
        : `${s.cv ? `Cartão ${porExtenso(s.cartao_anterior, false)} · Reembolso ` : ''}RDM ${porExtenso(s.rdm_anterior, true)} · RDA ${porExtenso(s.rda_anterior, true)}`;
    return {
      nivel,
      rotulo: deve ? 'EMPRESA DEVE' : 'SALDO',
      valor: deve ? brl(deve) : 'Em dia',
      partes: [
        { rotulo: 'RDM', valor: brl(s.rdm) },
        { rotulo: 'RDA', valor: brl(s.rda) },
      ],
      anterior,
      itens: [
        item(s.cv ? 'RDA (bolso)' : 'RDA', s.rda),
        item(s.cv ? 'RDM (bolso)' : 'RDM', s.rdm),
        item('Saldo cartão', s.cartao_saldo),
        item('Gasto cartão', s.cartao_gasto),
        item('Gasto carteira', s.carteira),
      ],
    };
  };
  const colaboradores = cs.map((c) => {
    const contador = c.role === 'contabilidade'; // cartão do Contador: só o nome e o papel
    const vazio = !c.qtd && !contador;
    return {
      saldo: saldoDe(c),
      busca: `${c.nome || ''} ${c.email || ''}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(),
      userId: c.user_id,
      fotoPath: c.foto_path || '',
      iniciais: ini(c.nome || c.email),
      vazio,
      nomeHtml: `${esc(c.nome || c.email)}${c.ativo === false ? ' <span style="font-size:14px;opacity:.75">🚫 desativado</span>' : ''}`,
      subHtml: contador
        ? 'Contador'
        : vazio
          ? `sem notas em ${ano}`
          : `${c.qtd} nota${c.qtd === 1 ? '' : 's'}${c.qtd - c.com_anexo ? ` · <span style="color:#ffd166">${c.qtd - c.com_anexo} sem anexo</span>` : ''}`,
    };
  });
  mostrar('colabs', { cabecalhoSub, colaboradores, faturamento });
}

async function renderMeses(s) {
  if (!resumoVale()) {
    const r = await buscarResumo();
    if (s !== seq) return;
    resumo = r;
  }
  const c = colab.faturamento
    ? { ...FAT, ...(resumo.faturamento || { qtd: 0, total: 0, com_anexo: 0, meses: [] }) }
    : (resumo.colaboradores || []).find((x) => x.user_id === colab.user_id) || {
        ...colab,
        qtd: 0,
        total: 0,
        com_anexo: 0,
        meses: [],
      };
  colab = c;
  dep.voltarRodape(dep.veEquipe() ? 'Arquivos.voltarColabs()' : null, '‹ Pastas'); // quem só vê a própria pasta volta pelo "Voltar para" do rodapé, para a tela de onde veio (07/11/2026: antes ia ao Início)
  mostrar('carregando', null);
  const { brl, esc } = dep;
  const porMes = {};
  (c.meses || []).forEach((m) => {
    porMes[m.mes] = m;
  });
  /* na pasta Faturamento as notas extras não entram na contagem: ficam na subpasta "Notas extras" */
  const qtdDe = (x) => (c.faturamento ? x.qtd - extrasDe(x).qtd : x.qtd);
  const semAnexoDe = (x) => (c.faturamento ? semAnexoFat(x) : x.qtd - x.com_anexo);
  const qtd = qtdDe(c);
  const meses = [];
  for (let m = 1; m <= 12; m++) {
    const d = porMes[m];
    meses.push({
      mes: m,
      nome: dep.MESES[m - 1],
      vazio: !d,
      qtdTxt: d ? qtdDe(d) + (qtdDe(d) === 1 ? ' nota' : ' notas') : '—',
      valTxt: d ? brl(d.total) : '',
      alertaTxt: d && semAnexoDe(d) ? `${semAnexoDe(d)} sem anexo` : '',
    });
  }
  mostrar('meses', {
    veFolha: !c.faturamento && c.role !== 'contabilidade' && !!dep.veFolha?.(),
    cabecalhoTitulo: `📁 ${esc(c.nome || c.email)}`,
    cabecalhoSub: qtd || c.total ? '' : `0 notas em ${ano}`,
    temNotas: !!qtd,
    /* ZIP do Faturamento: build 693, os arquivos das extras vão sempre (subpasta "Notas extras"), com ou sem a chave */
    comAnexo: c.com_anexo,
    temZip: (Number(c.qtd) || 0) > 0, // ano só com notas extras também baixa o ZIP
    ehFaturamento: !!c.faturamento,
    chaveExtras: extrasOn(),
    fat: c.faturamento ? cartoesFat(c) : null,
    meses,
    mesesAbertos,
    graficosAbertos,
    filtro: filtroAno || FILTRO_VAZIO,
    filtroPadrao: FILTRO_VAZIO,
    acoes: !!c.faturamento || !!dep.veEquipe(),
    podeExcluir: !!c.faturamento && !!dep.podeExcluir?.(),
    dataMin: `${ano}-01-01`,
    dataMax: `${ano}-12-31`,
    resumoAno:
      qtd || c.total
        ? {
            totalTxt: brl(c.total),
            qtd,
            anexoTxt: !qtd ? 'sem notas' : semAnexoDe(c) ? `${semAnexoDe(c)} sem anexo` : 'todas com anexo',
            temAlerta: !!semAnexoDe(c),
            inclTxt: c.faturamento ? inclTxt(c.folha, c.extras, c.fora_qtd, c.fora_total) : '',
          }
        : null,
  });
}

const FILTRO_VAZIO = { busca: '', cat: '', de: '', ate: '' };
/* build 686: o que o total da pasta Faturamento traz além das notas, e as notas fora que ele não soma. Build 687: as notas
   extras entram em "inclui" só com a chave ligada; desligada, a frase diz que não somam. */
function inclTxt(folha, extras, foraQtd, foraTotal) {
  const { brl } = dep;
  const x = extrasDe({ extras });
  const partes = [];
  if (folha > 0) partes.push(`folha ${brl(folha)}`);
  if (x.total > 0 && extrasOn()) partes.push(`notas extras ${brl(x.total)}`);
  const inclui = partes.length ? `inclui ${partes.join(' · ')}` : '';
  const semChave = x.total > 0 && !extrasOn() ? `notas extras ${brl(x.total)} não somam (chave desligada)` : '';
  const fora = foraQtd
    ? `${foraQtd} nota${foraQtd === 1 ? '' : 's'} fora do faturamento (${brl(foraTotal || 0)}) não soma${foraQtd === 1 ? '' : 'm'}`
    : '';
  return [inclui, semChave, fora].filter(Boolean).join(' · ');
}
/* Cartões da pasta Faturamento do ano (build 687): a folha por linhas (abre a tela da Equipe) e a subpasta Notas extras */
function cartoesFat(c) {
  const { brl } = dep;
  const x = extrasDe(c);
  const on = extrasOn();
  return {
    folhaTxt: Number(c.folha) > 0 ? `folha de ${ano}: ${brl(c.folha)}` : `nenhuma folha lançada em ${ano}`,
    extrasQtdTxt: x.qtd ? `${x.qtd} nota${x.qtd === 1 ? '' : 's'}` : `nenhuma nota extra em ${ano}`,
    extrasTotalTxt: x.qtd ? `${brl(x.total)} ${on ? 'no total' : 'não soma (chave desligada)'}` : '',
    extrasOn: on,
  };
}
const semAcento = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/* Blocos da pasta modelo, na ordem oficial. Cada nota vira uma linha da lista: data, nome inteiro e valor. */
function agrupar(ns) {
  const { esc, fmtData } = dep;
  const ordem = [
    'RDA ALIMENTAÇÃO',
    'RDM · ABASTECIMENTO',
    'RDM · HOSPEDAGENS',
    'RDM · PEDÁGIO',
    'RDM · MANUTENÇÃO DE VEÍCULOS',
    'RDM · EXAMES',
    'RDM · CONTABILIDADE',
    'RDM · IMPOSTOS',
    'RDM · OUTROS',
  ];
  const gruposMap = {};
  ns.forEach((n) => {
    (gruposMap[n.grupo] = gruposMap[n.grupo] || []).push(n);
  });
  const chaves = Object.keys(gruposMap).sort(
    (a, b) => ((ordem.indexOf(a) + 100) % 100) - ((ordem.indexOf(b) + 100) % 100)
  );
  return chaves.map((g) => ({
    nome: g,
    itens: gruposMap[g].map((n) => ({
      id: n.id,
      temAnexo: !!n.foto_path,
      titulo: esc(n.arquivo || ''),
      tipoTxt: !n.foto_path ? '⚠️ sem anexo' : n.ext === 'pdf' ? '📄' : n.ext === 'xml' ? '🧾' : '🖼️',
      dataTxt: fmtData(n.data),
      dataIso: n.data || '',
      nome: n.razao_social || n.arquivo || 'Sem nome',
      razao: (n.razao_social || '').trim(),
      valor: Number(n.valor) || 0,
      fora: !!n.fora, // build 686: fora do faturamento — fica na lista, não soma
      conta: n.fora ? 0 : Number(n.valor) || 0,
      busca: semAcento(`${n.razao_social || ''} ${n.numero || ''} ${n.arquivo || ''}`),
    })),
  }));
}

/* Notas do ano da pasta aberta, para o painel e a busca. A resposta atrasada de outro ano ou pasta não fica guardada. */
const pastaDe = (c) => (c?.faturamento ? 'faturamento' : c?.user_id);
async function carregarAno() {
  if (!listaAno) {
    const a = ano,
      pasta = pastaDe(colab);
    const l = await dep.sb.arquivos.notas(colab.user_id, a, null, colab.faturamento, ext());
    if (a !== ano || pasta !== pastaDe(colab)) return { grupos: [] };
    listaAno = l;
  }
  return { grupos: agrupar(semExtras(listaAno.notas || [])) };
}

/* a lista normal do Faturamento não mostra as notas extras (build 687): elas ficam na subpasta "Notas extras" */
const semExtras = (ns) => (colab?.faturamento ? ns.filter((n) => !n.extra) : ns);

function guardarFiltro(f) {
  if (mes) filtroMes = f;
  else filtroAno = f;
}

async function renderMes(s) {
  dep.voltarRodape(
    'Arquivos.voltarMeses()',
    `‹ ${colab.faturamento ? 'Faturamento' : (colab.nome || 'Meses').split(' ')[0]}`
  );
  mostrar('carregando', null);
  const l = await dep.sb.arquivos.notas(colab.user_id, ano, mes, colab.faturamento, ext());
  if (s !== seq) return;
  lista = l;
  const ns = semExtras(lista.notas || []);
  const { brl, esc } = dep;
  /* build 686: na pasta Faturamento o total do mês é o do servidor (o da Planilha): notas menos as fora + folha + notas
     extras que somam. A nota fora continua na lista, riscada, sem somar. */
  if (colab.faturamento && !resumoVale()) {
    try {
      const r = await buscarResumo();
      if (s !== seq) return;
      resumo = r;
    } catch {
      /* sem o resumo, soma a lista */
    }
  }
  const doMes = colab.faturamento ? (resumo?.faturamento?.meses || []).find((m) => m.mes === mes) : null;
  const fora = ns.filter((n) => n.fora);
  const somaNotas = ns.reduce((s, n) => s + (n.fora ? 0 : Number(n.valor) || 0), 0);
  const total = doMes ? doMes.total : somaNotas;
  const incl = colab.faturamento
    ? inclTxt(
        doMes?.folha,
        doMes?.extras,
        fora.length,
        fora.reduce((s, n) => s + (Number(n.valor) || 0), 0)
      )
    : '';
  const comAnexo = ns.filter((n) => n.foto_path).length;
  /* build 696 (pedido do Paulo, 04/12/2026): folha e notas extras do mês viram cartões na lista de categorias, no formato
     dos outros (valor, barra, Abrir ▼). A barra passa a ser sobre o total do mês, o mesmo da grade. */
  const especiais = colab.faturamento ? await cartoesEspeciais(doMes) : [];
  if (s !== seq) return;

  const mm = String(mes).padStart(2, '0');
  const padrao = {
    ...FILTRO_VAZIO,
    de: `${ano}-${mm}-01`,
    ate: `${ano}-${mm}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`,
  };
  const grupos = agrupar(ns);
  /* Categorias recolhidas e painel em todas as pastas (05/11/2026): cada pasta só mostra as categorias que têm nota.
     Os relatórios são só do Faturamento: os da API não existem por colaborador. */
  const recolher = !!ns.length;
  const somaDe = (g) => g.itens.reduce((s, n) => s + n.conta, 0);
  const maior = recolher ? grupos.reduce((a, g) => (somaDe(g) > somaDe(a) ? g : a)) : null;
  const comResumo = recolher || !!doMes?.total || !!incl;
  const semAnexo = ns.length - comAnexo;
  mostrar('mes', {
    cabecalhoTitulo: `📁 ${esc(colab.nome || colab.email)} · ${dep.MESES_LONGO[mes]}`,
    cabecalhoSub: comResumo
      ? ''
      : `${ns.length} nota${ns.length === 1 ? '' : 's'} · ${brl(total)} · ${comAnexo} com anexo`,
    recolher,
    relatorios: !!colab.faturamento && recolher,
    ehFaturamento: !!colab.faturamento,
    chaveExtras: extrasOn(),
    abertas: abertasMes,
    graficosAbertos,
    resumo: comResumo
      ? {
          totalTxt: brl(total),
          qtd: ns.length,
          anexoTxt: !ns.length ? 'sem notas' : semAnexo ? `${semAnexo} sem anexo` : 'todas com anexo',
          temAlerta: !!semAnexo,
          /* maior gasto entre as categorias das notas (a folha e os extras não têm nota na lista) */
          maiorPct:
            maior && somaNotas > 0
              ? ((somaDe(maior) / somaNotas) * 100).toLocaleString('pt-BR', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                }) + '%'
              : '—',
          maiorNome: maior ? maior.nome.replace('RDM · ', '') : '',
          inclTxt: incl,
        }
      : null,
    temNotas: !!ns.length,
    /* ZIP do mês (build 693): leva também os arquivos das notas extras, que a lista normal não mostra */
    comAnexo: (lista.notas || []).filter((n) => n.foto_path).length,
    temZip: !!(lista.notas || []).length,
    /* 🔀 Categoria: Faturamento (30/10/2026) e pastas de colaborador (05/11/2026), para quem o servidor deixa corrigir.
       A lixeira segue só no Faturamento. */
    acoes: !!colab.faturamento || !!dep.veEquipe(),
    podeExcluir: !!colab.faturamento && !!dep.podeExcluir?.(),
    mes, // sem isto o botão do mês baixava o ano inteiro (22/10/2026)
    grupos,
    especiais,
    totalMes: especiais.length && doMes ? Number(doMes.total) || 0 : 0, // base da barra quando há folha ou extras
    filtro: filtroMes || padrao,
    filtroPadrao: padrao,
    dataMin: padrao.de,
    dataMax: padrao.ate,
  });
}

/* Cartões "💼 FOLHA DE PAGAMENTO" e "⭐ NOTAS EXTRAS" do mês (build 696). Os valores são os do resumo do servidor (os da
   grade); as linhas da folha vêm de GET /folha e, sem resposta, o cartão mostra só o total. Extra marcada "fora" fica na
   lista e não soma, como nas categorias. Com a chave desligada, o cartão das extras mostra o valor sem barra. */
async function cartoesEspeciais(doMes) {
  const out = [];
  const folhaMes = Number(doMes?.folha) || 0;
  if (folhaMes > 0) {
    let linhas = null;
    try {
      const r = await dep.sb.folhaLancamentos.ano(ano);
      linhas = (r?.lancamentos || []).filter((l) => Number(l.mes) === mes);
    } catch {
      /* sem as linhas, o cartão mostra só o total */
    }
    out.push({
      nome: '💼 FOLHA DE PAGAMENTO',
      tipo: 'folha',
      valor: folhaMes,
      conta: folhaMes,
      qtdTxt: linhas?.length ? `${linhas.length} lançamento${linhas.length === 1 ? '' : 's'}` : 'folha do mês',
      folha: (linhas || []).map((l) => ({
        id: l.id,
        nome: l.descricao || 'Folha',
        dataTxt: l.data_pagamento ? `pago em ${dep.fmtData(l.data_pagamento)}` : 'sem data de pagamento',
        valor: Number(l.valor) || 0,
      })),
      itens: [],
    });
  }
  const notasExtras = (lista?.notas || []).filter((n) => n.extra);
  if (notasExtras.length) {
    const itens = agrupar(notasExtras).flatMap((g) => g.itens);
    const on = extrasOn();
    const valor = extrasDe(doMes).total || itens.reduce((t, n) => t + n.conta, 0);
    out.push({
      nome: '⭐ NOTAS EXTRAS',
      tipo: 'extras',
      valor,
      conta: on ? valor : 0,
      qtdTxt: `${itens.length} nota${itens.length === 1 ? '' : 's'}${on ? '' : ' · não somam (chave desligada)'}`,
      itens,
    });
  }
  return out;
}

function limparBuscas() {
  listaAno = null;
  filtroMes = null;
  filtroAno = null;
  abertasMes = {};
}
function mudarAno(d) {
  ano += d;
  resumo = null;
  lista = null;
  if (mes) mes = null;
  limparBuscas();
  render();
}
function abrirFaturamento() {
  colab = FAT;
  mes = null;
  folha = false;
  extrasPasta = false;
  mesesAbertos = false;
  graficosAbertos = false;
  limparBuscas();
  render();
}
function abrirColab(id) {
  colab = (resumo?.colaboradores || []).find((c) => c.user_id === id) || { user_id: id };
  mes = null;
  folha = false;
  extrasPasta = false;
  mesesAbertos = false;
  graficosAbertos = false;
  limparBuscas();
  render();
}
function abrirMes(m) {
  mes = m;
  filtroMes = null;
  abertasMes = {};
  render();
}
function voltarMeses() {
  folha = false;
  extrasPasta = false;
  mes = null;
  lista = null;
  filtroMes = null;
  abertasMes = {};
  render();
}
function voltarColabs() {
  colab = null;
  mes = null;
  folha = false;
  extrasPasta = false;
  lista = null;
  limparBuscas();
  render();
}

/* ── Notas extras do Faturamento (build 687, 03/12/2026) ───────────
   Subpasta do Faturamento do ano: as notas marcadas nota_extra, por categoria, com os arquivos (abrem e baixam como as outras).
   O total só soma no faturamento com a chave ligada; desligada aparece em cinza, como informação. A extra marcada "fora"
   fica riscada e nunca soma. */
function abrirExtras() {
  extrasPasta = true;
  mes = null;
  render();
}
function ligarExtras(b) {
  globalThis.FatExtras?.ligar(!!b);
  resumo = null; // o total do servidor muda com a chave
  lista = null;
  render();
}
async function renderExtras(s) {
  dep.voltarRodape('Arquivos.voltarMeses()', '‹ Faturamento');
  mostrar('carregando', null);
  if (!listaAno) {
    const l = await dep.sb.arquivos.notas(colab.user_id, ano, null, true, ext());
    if (s !== seq) return;
    listaAno = l;
  }
  if (!resumoVale()) {
    try {
      const r = await buscarResumo();
      if (s !== seq) return;
      resumo = r;
    } catch {
      /* sem o resumo, soma a lista */
    }
  }
  const { brl } = dep;
  const ns = (listaAno.notas || []).filter((n) => n.extra);
  const grupos = agrupar(ns).map((g) => {
    const soma = g.itens.reduce((t, n) => t + n.conta, 0);
    return { ...g, resumoTxt: `${g.itens.length} nota${g.itens.length === 1 ? '' : 's'} · ${brl(soma)}` };
  });
  const somaLista = ns.reduce((t, n) => t + (n.fora ? 0 : Number(n.valor) || 0), 0);
  const doResumo = resumo?.faturamento ? extrasDe(resumo.faturamento) : null;
  const on = extrasOn();
  const total = doResumo ? doResumo.total : somaLista;
  mostrar('extras', {
    cabecalhoTitulo: `⭐ Notas extras · ${ano}`,
    cabecalhoSub: `${ns.length} nota${ns.length === 1 ? '' : 's'} · ${ns.filter((n) => n.foto_path).length} com anexo`,
    grupos,
    temNotas: !!ns.length,
    totalTxt: brl(total),
    extrasOn: on,
    chaveExtras: on,
    acoes: true,
    podeExcluir: !!dep.podeExcluir?.(),
  });
}

/* ── Folha de pagamento (28/11/2026) ─────────────────────────── */
function abrirFolha() {
  folha = true;
  mes = null;
  render();
}
const contarFolha = () => dep.sb.folha.listar(colab.user_id, ano).then((r) => r.itens.length);

async function renderFolha(s) {
  dep.voltarRodape('Arquivos.voltarMeses()', `‹ ${(colab.nome || 'Pasta').split(' ')[0]}`);
  mostrar('carregando', null);
  if (!colab.nome) {
    // chegou direto pela ficha ou pela volta de outra tela
    resumo = resumoVale() ? resumo : await buscarResumo();
    colab = (resumo.colaboradores || []).find((c) => c.user_id === colab.user_id) || colab;
  }
  const r = await dep.sb.folha.listar(colab.user_id, ano);
  if (s !== seq) return;
  const hoje = globalThis.FusoBR.hojeISO();
  mostrar('folha', {
    cabecalhoSub: `${dep.esc(colab.nome || colab.email || '')} · <span class="arq-folha-cad">🔒 Só gestor e contador</span>`,
    itens: r.itens,
    apagados: r.apagados,
    podeApagar: r.pode_apagar,
    podePedirAssinatura: r.pode_pedir_assinatura,
    temCpf: r.tem_cpf,
    competenciaPadrao: String(ano) === hoje.slice(0, 4) ? hoje.slice(0, 7) : `${ano}-12`,
  });
}

async function enviarFolha(form, assinatura) {
  if (!navigator.onLine) throw new Error('Precisa de internet para enviar.');
  form.append('colaborador_id', colab.user_id);
  const r = await dep.sb.folha.enviar(form);
  const a = Number(r.item.competencia.slice(0, 4));
  if (a !== ano) {
    ano = a;
    resumo = null;
    limparBuscas();
  } // mostra o ano onde o documento foi parar
  dep.toast(assinatura ? 'Enviado para assinatura ✅' : 'Salvo na pasta ✅');
  render();
}

async function apagarFolha(id, motivo) {
  await dep.sb.folha.apagar(id, motivo);
  dep.toast('Foi para Apagados');
  render();
}

async function restaurarFolha(id) {
  try {
    await dep.sb.folha.restaurar(id);
    dep.toast('Documento restaurado ✅');
    render();
  } catch (e) {
    dep.toast('Não foi possível restaurar: ' + (e.message || 'erro'), 'err');
  }
}

/* A aba é aberta já no toque (senão o iPhone bloqueia) e recebe o endereço temporário depois */
async function abrirDocFolha(d, qual) {
  const aba = window.open('', '_blank');
  try {
    const url =
      qual === 'comprovante'
        ? await dep.sb.folha.comprovante(d.id, d.colaborador_id)
        : await dep.sb.folha.link(d.id, qual, d.colaborador_id);
    if (aba) aba.location.href = url;
    else window.location.href = url;
  } catch (e) {
    aba?.close();
    dep.toast('Não foi possível abrir: ' + (e.message || 'erro'), 'err');
  }
}

async function baixarZipFolha() {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(true, `Montando o ZIP da folha de ${ano}…`);
  try {
    const blob = await dep.sb.folha.zip(colab.user_id, ano);
    _salvarBlob(blob, `Folha_${(colab.nome || 'colaborador').replace(/[^A-Za-z0-9_-]+/g, '_')}_${ano}.zip`);
    dep.toast('ZIP pronto ✅');
  } catch (e) {
    dep.toast('Não foi possível montar o ZIP: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

/* A nota pode vir do mês aberto ou da busca do ano, abaixo dos meses */
const _notaDaLista = (id) =>
  (lista?.notas || []).find((x) => x.id === id) || (listaAno?.notas || []).find((x) => x.id === id);
function moverNota(id) {
  const n = _notaDaLista(id);
  if (n) dep.moverNotaFat?.(n);
}
function excluirNota(id) {
  const n = _notaDaLista(id);
  if (n) dep.excluirNotaFat?.(n);
}
function editarNotaArq(id) {
  const n = _notaDaLista(id);
  if (n) dep.editarNotaFat?.(n);
} // 21/11/2026: ✏️ na lista das pastas
function recarregar() {
  lista = null;
  listaAno = null;
  resumo = null;
  render();
}

function ver(id) {
  const n = _notaDaLista(id);
  if (!n) return;
  /* Lote 2 (17/11/2026): nota sem anexo também abre — dados da nota, histórico e a ficha da pessoa */
  if (!n.foto_path) {
    dep.verNotaSemAnexo?.(n, colab);
    return;
  }
  dep.verFotoCompartilhado(n);
}
/* Lote 2: dentro de um mês, as setas andam de mês (antes trocavam o ano e jogavam para fora do mês) */
function andarMes(d) {
  if (!mes) {
    mudarAno(d);
    return;
  }
  let m = mes + d;
  if (m < 1 || m > 12) {
    ano += d;
    m = d > 0 ? 1 : 12;
    resumo = null;
    listaAno = null;
    filtroAno = null;
  }
  mes = m;
  lista = null;
  filtroMes = null;
  abertasMes = {};
  render();
}

async function baixarZip(m) {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(true, m ? `Montando o ZIP de ${dep.MESES_LONGO[m]}…` : `Montando o ZIP de ${ano} (pode levar 1 min)…`);
  try {
    const blob = await dep.sb.arquivos.zip(colab.user_id, ano, m, colab.faturamento, ext());
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const nome = (colab.pasta || colab.nome || 'colaborador').replace(/[^A-Za-z0-9_-]+/g, '_');
    a.href = url;
    a.download = `Notas_${nome}_${ano}${m ? '-' + String(m).padStart(2, '0') : ''}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    dep.toast(`ZIP pronto (${(blob.size / 1024 / 1024).toFixed(1)} MB) ✅`);
  } catch (e) {
    dep.toast('Não foi possível montar o ZIP: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

function _salvarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* 03/10/2026 (pedido da contabilidade): tudo da equipe numa tacada. */
async function baixarEquipe(m) {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(
    true,
    m
      ? `Montando o ZIP da equipe — ${dep.MESES_LONGO[m]}…`
      : `Montando o ZIP da equipe — ${ano} (pode levar alguns minutos)…`
  );
  try {
    const blob = await dep.sb.arquivos.zipEquipe(ano, m);
    _salvarBlob(blob, `Notas_Equipe_${ano}${m ? '-' + String(m).padStart(2, '0') : ''}.zip`);
    dep.toast(`ZIP da equipe pronto (${(blob.size / 1024 / 1024).toFixed(1)} MB) ✅`);
  } catch (e) {
    dep.toast('Não foi possível montar o ZIP da equipe: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

async function baixarPlanilhas() {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(true, `Gerando as planilhas de ${ano}… CV uns 5 s, RDM/RDA uns 20 s por pessoa`);
  try {
    const blob = await dep.sb.relatorio.cvEquipe(ano, null, 'zip');
    _salvarBlob(blob, `Planilhas_Equipe_${ano}.zip`);
    dep.toast(`Planilhas prontas (${(blob.size / 1024 / 1024).toFixed(1)} MB) ✅`);
  } catch (e) {
    dep.toast('Não foi possível gerar as planilhas: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

/* Planilha própria de Faturamento (22/10/2026): ano inteiro, RESUMO + uma aba por mês — a mesma que vai dentro do ZIP. */
async function baixarPlanilhaFat() {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(true, `Gerando a Planilha de Faturamento de ${ano}…`);
  try {
    const blob = await dep.sb.relatorio.faturamento(ano, null, 'xlsx', ext());
    _salvarBlob(blob, `Planilha_Faturamento_${ano}.xlsx`);
    dep.toast(`Planilha pronta (${(blob.size / 1024 / 1024).toFixed(1)} MB) ✅`);
  } catch (e) {
    dep.toast('Não foi possível gerar a planilha: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

/* Relatório do mês aberto (05/11/2026): sempre o mês inteiro, mesmo com filtro ligado, como o ZIP. */
async function baixarRelatorioFat(formato) {
  if (!navigator.onLine) {
    dep.toast('Precisa de internet', 'err');
    return;
  }
  dep.setLoading(true, `Gerando o relatório de ${dep.MESES_LONGO[mes]}…`);
  try {
    const blob = await dep.sb.relatorio.faturamento(ano, mes, formato, ext());
    _salvarBlob(blob, `Relatorio_Faturamento_${ano}-${String(mes).padStart(2, '0')}.${formato}`);
    dep.toast('Relatório pronto ✅');
  } catch (e) {
    dep.toast('Não foi possível gerar o relatório: ' + (e.message || 'erro'), 'err');
  } finally {
    dep.setLoading(false);
  }
}

function reset() {
  folha = false;
  extrasPasta = false;
  colab = null;
  mes = null;
  lista = null;
  mesesAbertos = false;
  graficosAbertos = false;
  limparBuscas();
}

/* Voltar para Arquivos reabre a pasta e o mês onde a pessoa estava (07/11/2026, pedido do Cleiton: "voltando para início da
   aba"). switchView() guarda isto ao sair e devolve ao voltar, antes de montar. */
function estado() {
  return { colab, mes, folha, extrasPasta, ano, mesesAbertos, graficosAbertos };
}
function restaurar(e) {
  if (!e) return;
  colab = e.colab || null;
  mes = e.mes || null;
  folha = !!e.folha;
  extrasPasta = !!e.extrasPasta;
  lista = null;
  if (e.ano) ano = e.ano;
  mesesAbertos = !!e.mesesAbertos;
  graficosAbertos = !!e.graficosAbertos;
}

/* MESMO NOME do módulo original (window.Arquivos) — substitui o
   arquivos.js de antes, não convive com ele. gestor.js chama
   Arquivos.abrirColab(id) direto; switchView() chama Arquivos.reset() ao
   sair e Arquivos.montar(el, deps) ao entrar (ver app.js). */
window.Arquivos = {
  montar,
  desmontar,
  mudarAno,
  andarMes,
  abrirColab,
  abrirFaturamento,
  abrirMes,
  voltarMeses,
  voltarColabs,
  ver,
  baixarZip,
  reset,
  recarregar,
  estado,
  restaurar,
};
