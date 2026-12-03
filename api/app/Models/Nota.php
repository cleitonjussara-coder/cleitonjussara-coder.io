<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Schema;

class Nota extends Model
{
    public const TIPOS = ['RDA', 'RDM'];

    public const SUBTIPOS = ['Abastecimento', 'Hospedagem', 'Locação de Veículos', 'Pedágio', 'Manutenção de Veículos', 'Exames', 'Contabilidade',
        'Imposto - FGTS', 'Imposto - DARF', 'Imposto - IRPJ', 'Imposto - PIS/COFINS', 'Imposto - CSLL', 'Imposto - ISSQN', 'Outros'];

    /* Impostos (13/11/2026, pedido do gestor): uma categoria só do Faturamento com seis impostos dentro. Cada imposto é um subtipo
       "Imposto - X", então não precisa de coluna nova: a pasta IMPOSTOS e a coluna Impostos da planilha juntam pelo prefixo. */
    public static function ehImposto(?string $subtipo): bool
    {
        return str_starts_with(mb_strtolower(trim((string) $subtipo)), 'imposto');
    }

    /* colaborador CV (21/09/2026): cv = pagou com o cartão corporativo; carteira = do próprio bolso.
       25/09/2026: 'reembolso' virou 'carteira' — Reembolso e Repasse eram o mesmo dinheiro (o que vai
       para a conta do colaborador) com nomes diferentes por regime; unificado como Repasse na tela.
       'empresa' é novo: nota de faturamento que a empresa paga direto, sem passar pelo colaborador. */
    /** Com que dinheiro a despesa foi paga:
     *  cv        → cartão corporativo Alelo, no regime CV (aba CARTÃO CORPORATIVO)
     *  carteira  → bolso do colaborador, a devolver por repasse (aba CV REEMBOLSO)
     *  empresa   → nota de faturamento paga direto pela empresa; não entra no saldo de ninguém */
    public const PAGAMENTOS = ['cv', 'carteira', 'empresa'];

    /** Único consumidor aceito na nota, além de nenhum (24/09/2026):
     *  o CNPJ da Petermann & Morais. Nota no CPF de terceiro não presta
     *  contas — o app barra no lançamento. */
    public const CNPJ_EMPRESA = '17117768000142';

    /* Documento fiscal: cupom NFC-e, NF-e (XML/PDF), DANFE (NF-e impressa),
       NFS-e (serviço) ou outro comprovante (recibo). */
    public const DOCUMENTOS = ['nfce', 'nfe', 'danfe', 'nfse', 'outro'];

    /** Pasta de anexo para nota de Faturamento sem colaborador (28/09/2026):
     *  user_id pode ser null só nessas notas — mas o caminho do arquivo
     *  (FotoStorage) precisa de um nome de pasta, então usa esta em vez do
     *  user_id de ninguém. Nunca é um id real de colaborador (UUID). */
    public const PASTA_GERAL = 'geral';

    protected $table = 'notas';

    protected $keyType = 'string';

    public $incrementing = false;

    /* Tudo que o app manda no upsert. created_by/updated_by são preenchidos
       pelo controller (auditoria), nunca pelo cliente. */
    protected $fillable = [
        'id', 'user_id', 'tipo', 'subtipo', 'pagamento', 'cnpj', 'consumidor', 'razao_social', 'valor',
        'data', 'mes', 'ano', 'metodo_captura', 'chave_nfce', 'uf', 'modelo', 'documento', 'numero', 'serie', 'placa', 'hora', 'portal_nfse', 'nota_extra',
        'foto_path', 'qr_url', 'observacao', 'deleted', 'created_at',
    ];

    protected function casts(): array
    {
        return [
            'valor' => 'float',       // JSON numérico, como o PostgREST devolvia (o app soma direto)
            'data' => 'date:Y-m-d',
            'mes' => 'integer',
            'ano' => 'integer',
            'deleted' => 'boolean',
            'nota_extra' => 'boolean',   // só gestor/admin marcam (03/12/2026)
            'foto_em_branco' => 'boolean',   // null = ainda não analisada (só o servidor escreve; ver FotoEmBrancoAviso)
        ];
    }

    /* A coluna existe no banco? (memorizado). Protege o período entre publicar a API nova e a migração rodar:
       sem isto, gravar o resultado da análise quebraria com "no such column". */
    public static function temFotoEmBranco(): bool
    {
        static $tem = null;
        if ($tem === null) {
            try {
                $tem = Schema::hasColumn('notas', 'foto_em_branco');
            } catch (\Throwable) {
                $tem = false;
            }
        }

        return $tem;
    }

    /* Mesma proteção para a placa do recibo de pedágio (27/10/2026): API nova antes da migração não pode quebrar o upsert. */
    public static function temPlaca(): bool
    {
        static $tem = null;
        if ($tem === null) {
            try {
                $tem = Schema::hasColumn('notas', 'placa');
            } catch (\Throwable) {
                $tem = false;
            }
        }

        return $tem;
    }

    /* Mesma proteção para a hora do recibo de pedágio (09/11/2026). */
    public static function temHora(): bool
    {
        static $tem = null;
        if ($tem === null) {
            try {
                $tem = Schema::hasColumn('notas', 'hora');
            } catch (\Throwable) {
                $tem = false;
            }
        }

        return $tem;
    }

    /* Mesma proteção para a marca de nota extra (03/12/2026), com o memorizado esquecível para o teste de API antes da migração. */
    private static ?bool $temExtra = null;

    public static function temNotaExtra(): bool
    {
        if (self::$temExtra === null) {
            try {
                self::$temExtra = Schema::hasColumn('notas', 'nota_extra');
            } catch (\Throwable) {
                self::$temExtra = false;
            }
        }

        return self::$temExtra;
    }

    /** Só para teste: esquece o que foi memorizado. */
    public static function esquecerNotaExtra(): void
    {
        self::$temExtra = null;
    }

    /* Mesma proteção para o link da NFS-e do pedágio (05/11/2026). */
    public static function temPortalNfse(): bool
    {
        static $tem = null;
        if ($tem === null) {
            try {
                $tem = Schema::hasColumn('notas', 'portal_nfse');
            } catch (\Throwable) {
                $tem = false;
            }
        }

        return $tem;
    }

    /* Fechamento de mês (06/11/2026): mesma proteção, com o memorizado esquecível para o teste de API antes da migração. */
    private static ?bool $temFora = null;

    public static function temForaFechamento(): bool
    {
        if (self::$temFora === null) {
            try {
                self::$temFora = Schema::hasColumn('notas', 'fora_fechamento_em');
            } catch (\Throwable) {
                self::$temFora = false;
            }
        }

        return self::$temFora;
    }

    /** Só para teste: esquece o que foi memorizado. */
    public static function esquecerForaFechamento(): void
    {
        self::$temFora = null;
    }

    /** Link impresso no recibo, como https://site.com.br. Só site .br que não seja do governo; o resto vira null, sem recusar a nota. */
    public static function portalNormalizado(mixed $v): ?string
    {
        if (! is_string($v) || ! preg_match('#^(?:https?://)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.br)(/[a-z0-9._~/-]*)?$#i', trim($v), $m)) {
            return null;
        }
        $host = strtolower($m[1]);
        $url = 'https://'.$host.rtrim($m[2] ?? '', '/');

        return ($host === 'gov.br' || str_ends_with($host, '.gov.br') || strlen($url) > 120) ? null : $url;
    }

    public function dono(): BelongsTo
    {
        return $this->belongsTo(Colaborador::class, 'user_id');
    }

    /** A nota tem CNPJ? Vazio e "00000000000000" não são CNPJ: o app antigo gravava 14 zeros no recibo sem CNPJ. */
    public function temCnpj(): bool
    {
        $d = preg_replace('/\D/', '', (string) $this->cnpj);

        return $d !== '' && ! preg_match('/^0+$/', $d);
    }

    /**
     * Texto da coluna "CNPJ da nota" nas planilhas: o CNPJ formatado. Sem CNPJ: a razão social, se a nota tiver (como as
     * planilhas já faziam), ou vazio — os 14 zeros nunca saem como 00.000.000/0000-00. (21/10/2026: o Cleiton pediu "recibo"
     * no lugar e depois desistiu; a palavra NÃO é escrita.)
     */
    public function cnpjParaPlanilha(): string
    {
        return $this->temCnpj() ? $this->cnpjFormatado() : trim((string) $this->razao_social);
    }

    /** CNPJ no formato 00.000.000/0000-00; vazio se a nota não tem CNPJ (vazio ou só zeros). Valor fora do padrão (ex.: CPF) sai como está. */
    public function cnpjFormatado(): string
    {
        if (! $this->temCnpj()) {
            return '';
        }
        $c = (string) $this->cnpj;

        return preg_match('/^\d{14}$/', $c)
            ? preg_replace('/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/', '$1.$2.$3/$4-$5', $c)
            : $c;
    }

    /**
     * O que entra nos relatórios entregáveis (06/11/2026, decisão do dono): a planilha de um mês fechado não muda sozinha depois de
     * entregue. Fica de fora só a nota que chegou com o mês fechado, ainda sem conferência, enquanto o mês ESTIVER fechado. Olhar o
     * mês fechado agora, e não só a marca da nota, é o que impede esconder para sempre: reabriu o mês, tudo volta a aparecer, porque
     * mês aberto não promete planilha parada; nota movida para mês aberto também volta. Fechou de novo sem conferir, ela sai outra
     * vez, com o aviso no arquivo. As telas não usam este escopo: mostram o dinheiro real, com a nota.
     */
    public function scopeNoRelatorio(Builder $q): Builder
    {
        if (! self::seguraNotaEmRelatorio()) {
            return $q;
        }

        return $q->where(fn (Builder $w) => $w->whereNull('notas.fora_fechamento_em')->orWhereNotNull('notas.fora_conferida_em')
            ->orWhereNotExists(fn ($s) => self::mesFechadoDaNota($s)));
    }

    /** O contrário de noRelatorio: quem o relatório deixou de fora, para dizer quantas são e quanto valem. */
    public function scopeAguardandoConferencia(Builder $q): Builder
    {
        if (! self::seguraNotaEmRelatorio()) {
            return $q->whereRaw('1 = 0');
        }

        return $q->where('notas.deleted', false)->whereNotNull('notas.fora_fechamento_em')->whereNull('notas.fora_conferida_em')
            ->whereExists(fn ($s) => self::mesFechadoDaNota($s));
    }

    /* Banco antes da migração: sem as colunas ou sem a tabela, nada é segurado e os relatórios saem como antes. */
    private static function seguraNotaEmRelatorio(): bool
    {
        return self::temForaFechamento() && MesFechado::tabelaExiste();
    }

    private static function mesFechadoDaNota($s): void
    {
        $s->selectRaw('1')->from('meses_fechados')->whereColumn('meses_fechados.ano', 'notas.ano')->whereColumn('meses_fechados.mes', 'notas.mes');
    }

    /* Recorte da policy notas_sel: dono vê as suas; gestor/admin veem tudo. */
    public function scopeVisiveisPara(Builder $q, Colaborador $u): Builder
    {
        return $u->veTudo() ? $q : $q->where('user_id', $u->id);
    }
}
