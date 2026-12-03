'use strict';
/* Leitura do recibo de pedágio no aparelho (rda-rdm-app/js/ocr.js, parseFiscalText).    node scripts/testar-ocr-pedagio.js
 * Caso do Romário (09/11/2026): Rota dos Grãos, duas passagens no mesmo dia, mesmo valor e placa. O número fica em
 * "ID RECIBO/DFE:PKPM242B8334/" e o CNPJ vem partido na quebra de linha ("…/0001" e "-07" na linha de baixo). */
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const w = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'ocr.js'), 'utf8'), {
  window: w,
  document: {},
  console,
  setTimeout,
  CustomEvent: function () {},
});

const rotaDosGraos = (via, hora, id) => `***BOA VIAGEM***
DOC. FISCAL EQUIVALENTE - IN 1731/17 Art.2
CONCESSIONARIA ROTA DOS GRAOS - 41.315.638/0001
-07
PRACA PEDAGIO:Primavera do Leste VIA:${via}
DATA:01.10.2026 HORA:${hora} OPERADOR:00418
VALOR PAGO:R$ 10.90 CAT.COB:01
F.PAGTO:DEBITO/CREDITO PLACA:UVK4H82
ID RECIBO/DFE:${id}/
Valor aprx. de tributos 18,24% (fonte:IBPT)
Para incluir PLACA/CPF/CNPJ acesse ate 7 dias
http://dfe.rotadosgraos.com.br
***0800 1300130***`;

/* EPR Triângulo Mineiro (09/11/2026): duas passagens no mesmo dia, mesmo valor e placa; o OCR lê a placa TXI1F14 como "TX11F14". */
const epr = (hora, praca, dfe, placa) => `EPR TRIANGULO MINEIRO CNPJ: 48.127.012/0001-08
08.10.2026 ${hora}
${praca} Via:04 Leste Operador:00766
DFE N: ${dfe} Placa: ${placa} Classe: 01
R$14.00 DEBITO TRIB:18.24%(IBPT) Recibo:${dfe}
MASTERCARD DEBITO REDE
550209******9013 A:674164
DEBITO A VISTA VALOR:14,00
214671103074988 DOC:504295698 (SiTef)
Incluir placa, CPF/CNPJ no doc. fiscal em até 7 dias:
www.eprtriangulo.com.br DUVIDAS: 0800-452-0365`;

const stone = (hora, aut, servico) => `VIA CLIENTE stone
UBERABA/MG
COMPRA SONIA BEATRIZ RODRIGUE
14/11/2026 · ${hora} CNPJ: 53.801.766/0001-31
CRÉDITO R$ 15,99
MASTERCARD - ****6608 AUT ${aut}
SN PB09228N76551 | SDK v.:4.14.0
(Isso não é cupom fiscal)
Serviço de ${servico}
Quantidade: 1
Valor total: R$ 15,99`;

/* EcoRodovias (03/12/2026): passagens no mesmo dia e valor. A parte de cima do recibo não traz SEQ No — o número é o
 * "COMPR", e a data vem com ano de dois dígitos ("07.10.26-08:56"). */
const rpv = (compr, quando) => `Eco050 BR050 KM051 SUL CNPJ:19208022000170
Registro de Passagem Veicular (RPV)
PISTA: 06 - P4 - ARAGUARI II - SUL
COMPR:${compr} VALOR: 6,30 ARAGUARI II
${quando} CNPJ/CPF:19.208.022/0001-70 CIDADE
-UF:UBERLANDIA-MG CARTAO: xxxx.xxxx.xxxx.5149 AUTORIZACA
O: 719978 ARQC:578DACB2AA05B0D9 AID: A0000000041010
TRANSACAO APROVADA PELO EMISSOR`;
const rpvBaixo = `SEQ No:EDD5B7B9-FA28-43D4-BA9D-0A521FEE79E7
Operador: c008000301 - 30/09/2026 08:46:17
Categoria: 01 Tarifa: R$ 6,30 Placa: REM8H68
https://nfsevia.ecorodovias.com.br`;

/* Texto que o Tesseract do app tirou das FOTOS de verdade (03/12/2026, recibos do Cleiton), sem retoque: COMPR vira
 * "CONPR", "07" vira "67", o ponto vira dois-pontos, o "·" da Stone vira "+", e no recibo com o topo cortado não sobra
 * nenhuma palavra de pedágio além do "COMPR … VALOR". */
const foto = {
  eco0856: `CC . e 2 dg PS

CN IDP RF OI
UM RPA O)

Ds SD Ima

PD TDPNÍSOAS

Z Eco650 BROSG KHO51 SUL CNPJ: 19208022006170

á Registro de Passagem Veicular (RPV) ES

: PISTA: O6 - P4 - ARAGUARI II - SUL :
COMPR:335743926 — VALOR: 6,30 ARAGUARI II

67.10.26-08:56 CNPJ/CPF: 19.208.022/0001-70 CIDADE

O) -UF:UBERLANDIA-MG CARTAO: xxxk.xxXX.XXXX.5149 AUTORIZACA

Á O: 719978 ARGC:5780ACHZAROSBODS RAID: ANOOGOONO4tO1O

A —TRANSACAO APROVADA PELO EMISSOR

j

fá” PAR à

DA PE CAE o.
BISA ASA SS a`,
  eco0651: `A TES E ET oo CSA CNO oo

j Ecob5o BROSO KMO51 SUL CNPJ:I192060220007 40)

] Registro de Passegen Veicular (RPY)

; PISTA: 09 - P4 - ARAGUARI IL - NORTE

 — COMPR:333434818 — VALOR: 6,30 ARAGUARI 11

07.10.26-06:51 CNPJ/CPF :19.206.027/0001-70 CIDADE

“UF: UBERLANDIA -MG CARTAO: xxx. KKK. KxXX. 5149 AUTORIZACA
1: 26770) ARGC:OBEZFGOSIBBASABC ATD: RONONGONC41010

: IRANSACHO APROVADA PELO EMISSOR

À

A FP`,
  eco0846: `Eco050 BROS0 KHO51 SUL CNPJ: 19208022000170 à
& Ã Registro de Passagens Veicular (RPU)
* o PISTA; D4 - P4 - ARAGUARI 11 - SUL
CONPR:3357442868 — VALOR: 6,30 ARAGUARI II
o 80.09.26-08;46 CNPJ/CPF:19.208.022/0001-70 CIDADE
UEM ER ANDIA-Hã CARTAO: XXKX.XAXX. KXKX 5149 RAUTORIZACA
"e 905789 SEGSEBSOSOOCTE IGF ATO: ANONOOOOGAIAiO
TRANSACAO im no EMISSOR .
- CATE TRTADAA. sas
: EN CCEeScre eo TIBIA E.
E ' í ASA E): |
£O No: EDDSB7B9-FAZB-43D4-BA9D-OASZIFEETIE?
00000301 - 30/09/2026 08:46:17 |
; Of Tarifa; R$ 6,30. Placa: RENONGS
to : K$.6,30
tos (CAS e IRS) e garar NFS-e Via acesse
nfsevia, ecorodovias, con.`,
  eco0642: `Tm
;
COMPR:333122644 — VALOR: 6,30 ARAGUARI 11
30:09.26-06:42 CHPJ/CPF:19.208.022/0091-70 CIDADE |
F UBERLANDIA Ná CARTAO: xi nx xx. 5448 BUTORIZACA
4BSASAOCEGDEBASE GIO: AosOOONGs Toto |
2ED95217-75C2-4D0B-82F5-E17FF69872F7
166 S9/09/2026 06:42:40
: 1; R$ 6,30 Placa: REMBHGS`,
  stone1610: `[ » Vatlóoraotars Tm 4,
VIA CLIENTE
UBERABA/MG stone
COMPRA SONIA BEATRIZ RODRIGUE
14/11/2026 + 16:10 CNPJ: 53.601.766/0001-31
CRÉDITO R$15,99
MASTERCARD - ****6608 ahi
SN PBO9228N76551 | SDK v.:4.14.0
o)
C
O
do
77
" A avandogu LAUNDRY
& rK) letelegerne ES KIT
“4 (Isso não é cupom fiscal)
é | Serviço de Lavagem
Só |
2 | » Quantidade: 1
ês » Valor total: R$ 15,99
encicaguameNsicas DRAS=AODS Tod
x : RARA doc Ss RERssa o o; TERIA`,
  stone1656: `VIA NTE
aa. stonê
(O ComMPRA SONIA BEATRIZ RODRIGU
VA 14/11/2026 + 16:56 CNPJ: 53.801.766/0001-31

CRÉDITO R$15,99

= MASTERCARD - +***6608 AUT O7TARSA
HA SN PBO9228N76551 | SDK v.:4.14.0
& — TITAAATa
| (Isso não é cupom fiscal)
ns ;
2 Serviço de Secagem
» Quantidade: 1º 0
' » Valor total: R$ 15,9!`,
};

const casos = [
  [
    'foto real pedágio 07/10 08:56 ("67.10.26", CNPJ do topo ilegível)',
    foto.eco0856,
    { numero: '335743926', data: '2026-10-07', hora: '08:56', cnpj: '19208022000170' },
  ],
  ['foto real pedágio 07/10 06:51', foto.eco0651, { numero: '333434818', data: '2026-10-07', hora: '06:51' }],
  ['foto real pedágio 30/09 08:46 ("CONPR", "Passagens")', foto.eco0846, { data: '2026-09-30', hora: '08:46:17' }],
  [
    'foto real pedágio 30/09 06:42 (topo cortado, "30:09.26")',
    foto.eco0642,
    { numero: '333122644', data: '2026-09-30', hora: '06:42' },
  ],
  ['foto real lavagem 16:10 ("+" no lugar do "·")', foto.stone1610, { data: '2026-11-14', hora: '16:10' }],
  ['foto real secagem 16:56', foto.stone1656, { data: '2026-11-14', hora: '16:56' }],
  ['"CONPR" com o número certo', rpv('335744288', '30.09.26-08:46').replace('COMPR', 'CONPR'), { numero: '335744288' }],
  [
    'EcoRodovias só a parte de cima 08:56',
    rpv('335743926', '07.10.26-08:56'),
    { numero: '335743926', data: '2026-10-07', hora: '08:56', valor: 6.3, cnpj: '19208022000170' },
  ],
  [
    'EcoRodovias só a parte de cima 06:51',
    rpv('333434818', '07.10.26-06:51'),
    { numero: '333434818', data: '2026-10-07', hora: '06:51' },
  ],
  [
    'EcoRodovias "COMPR" lido como "C0MPR"',
    rpv('335743926', '07.10.26-08:56').replace('COMPR', 'C0MPR'),
    { numero: '335743926' },
  ],
  [
    'EcoRodovias com as duas partes: SEQ vale mais que o COMPR',
    `${rpv('335744288', '30.09.26-08:46')}\n${rpvBaixo}`,
    { numero: 'EDD5B7B9-FA28-43D4-BA9D-0A521FEE79E7', data: '2026-09-30', hora: '08:46:17' },
  ],
  ['"COMPR:" fora de pedágio não vira número', 'LOJA X\nCOMPR:123456789\nVALOR: 10,00', { numero: null }],
  ['Stone lavagem: número é a autorização', stone('16:10', '043564', 'Lavagem'), { numero: '43564' }],
  ['Stone secagem: número é a autorização', stone('16:56', '075933', 'Secagem'), { numero: '75933' }],
  [
    'Stone junto de cupom com número: vale o do cupom',
    `NFC-e Nº 123456 Serie 1\n${stone('16:10', '043564', 'Lavagem')}`,
    { numero: '123456' },
  ],
  [
    'Stone junto de cupom com chave: AUT não vira número',
    `31261153801766000131650010001234561000000010\n${stone('16:10', '043564', 'Lavagem')}`,
    { numero: null },
  ],
  ['"AUT" de outra maquininha não vira número', 'CIELO\nAUT 043564\nVALOR: 10,00', { numero: null }],
  [
    'EPR Indianópolis 11:47',
    epr('11:47:02', 'P4 - INDIANOPOLIS', 'NLOLUCVB828M', 'TXI1F14'),
    {
      numero: 'NLOLUCVB828M',
      cnpj: '48127012000108',
      placa: 'TXI1F14',
      hora: '11:47:02',
      valor: 14,
      data: '2026-10-08',
      portal_nfse: 'https://www.eprtriangulo.com.br',
    },
  ],
  [
    'EPR Monte Carmelo 12:42',
    epr('12:42:50', 'P3 - MONTE CARMELO', 'SHTL9GVB8262', 'TXI1F14'),
    { numero: 'SHTL9GVB8262', placa: 'TXI1F14', hora: '12:42:50', valor: 14, data: '2026-10-08' },
  ],
  [
    'EPR "DFE N:" lido como "OFE N;"',
    epr('11:47:02', 'P4', 'NLOLUCVB828M', 'TXI1F14').replace('DFE N:', 'OFE N;'),
    { numero: 'NLOLUCVB828M' },
  ],
  [
    'EPR sem a linha do DFE (só Recibo:)',
    epr('11:47:02', 'P4', 'NLOLUCVB828M', 'TXI1F14').replace(/DFE N: \S+/, ''),
    { numero: 'NLOLUCVB828M' },
  ],
  [
    'EPR placa lida como TX11F14',
    epr('11:47:02', 'P4 - INDIANOPOLIS', 'NLOLUCVB828M', 'TX11F14'),
    { placa: 'TXI1F14' },
  ],
  [
    'Rota dos Grãos 11:12',
    rotaDosGraos('03 Norte', '11:12:51', 'MNTQHC2B81IM'),
    {
      numero: 'MNTQHC2B81IM',
      cnpj: '41315638000107',
      placa: 'UVK4H82',
      hora: '11:12:51',
      valor: 10.9,
      data: '2026-10-01',
    },
  ],
  [
    'Rota dos Grãos 17:48',
    rotaDosGraos('06 Sul', '17:48:34', 'PKPM242B8334'),
    {
      numero: 'PKPM242B8334',
      cnpj: '41315638000107',
      placa: 'UVK4H82',
      hora: '17:48:34',
      valor: 10.9,
      data: '2026-10-01',
    },
  ],
  [
    'WAY 153 (DFE N:) continua',
    'PEDAGIO WAY 153\nDFE N: JLEE546J82JK\nPlaca: REM8H68',
    { numero: 'JLEE546J82JK', placa: 'REM8H68' },
  ],
  ['site dfe.xxx.com.br não vira número', 'PRACA PEDAGIO: X\nhttp://dfe.rotadosgraos.com.br', { numero: null }],
  /* 14/11/2026: comprovantes Stone da lavanderia, R$ 15,99 no mesmo dia — só a hora separa (antes só lia hora em pedágio) */
  [
    'Stone lavanderia 16:10',
    stone('16:10', '043564', 'Lavagem'),
    { hora: '16:10', cnpj: '53801766000131', data: '2026-11-14' },
  ],
  [
    'Stone lavanderia 16:56',
    stone('16:56', '075933', 'Secagem'),
    { hora: '16:56', cnpj: '53801766000131', data: '2026-11-14' },
  ],
  ['Stone com ponto lido como -', stone('16:56', '075933', 'Secagem').replace('·', '-'), { hora: '16:56' }],
];
let falhas = 0;
for (const [nome, texto, esperado] of casos) {
  const r = w.OCR.parseFiscalText(texto);
  for (const [k, v] of Object.entries(esperado)) {
    const ok = r[k] === v;
    if (!ok) falhas++;
    console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome} · ${k}: ${JSON.stringify(r[k])} (esperado ${JSON.stringify(v)})`);
  }
}
if (falhas) {
  console.error(`\n${falhas} falha(s)`);
  process.exit(1);
}
console.log('\ntudo certo');
