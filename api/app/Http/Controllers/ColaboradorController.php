<?php

namespace App\Http\Controllers;

use App\Models\Colaborador;
use App\Models\KmRegistro;
use App\Models\Nota;
use App\Models\Ponto;
use App\Models\Repasse;
use App\Models\Veiculo;
use App\Services\FechamentoMes;
use App\Services\FotoStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Colaboradores. Além de listar/editar (papel, núcleo), desde 20/09/2026:
 *   • desativar/reativar (gestor ou admin) — a pessoa não entra mais e some
 *     das listas, mas o histórico dela fica;
 *   • excluir de vez — apaga TUDO (notas, anexos, repasses, km, pontos,
 *     foto de perfil, tokens). Desde 30/09/2026 o GESTOR (só ele, nem o admin) exclui direto,
 *     numa chamada só (a confirmação é na tela do app); antes exigia DUAS
 *     pessoas. Ninguém exclui a si mesmo.
 */
class ColaboradorController extends Controller
{
    public function __construct(private FotoStorage $fotos, private FechamentoMes $fechamento) {}

    /** GET /colaboradores[?todos=1] — sem `todos`, só os ativos. */
    public function index(Request $r): JsonResponse
    {
        $u = $r->user();
        $q = Colaborador::query()->orderBy('nome');
        if (! $u->veTudo()) {
            $q->whereKey($u->id);
        } elseif (! $r->boolean('todos')) {
            $q->where('ativo', true);
        }

        return response()->json($q->get()->map(fn ($c) => $this->comPedido($c)));
    }

    public function show(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($id === $u->id || $u->veTudo(), 403);

        return response()->json($this->comPedido(Colaborador::findOrFail($id)));
    }

    public function update(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $alvo = Colaborador::findOrFail($id);
        /* Quem manda na empresa é o GESTOR; "admin" é o papel técnico de quem
           cuida do sistema (22/09/2026). Por isso gestor e admin editam nome,
           papel, núcleo e regime de qualquer um — inclusive o gestor rebaixar
           um admin, que é como o dono retoma o controle quando o sistema sair
           da fase de teste. A única regra que sobra: ninguém muda o próprio
           papel (nem o regime); o próprio nome, sim. */
        $gereOutro = $id !== $u->id && $u->gerencia();
        abort_unless($id === $u->id || $gereOutro, 403, 'Só gestor ou admin edita outros perfis');

        $d = $r->validate([
            'nome' => ['sometimes', 'string', 'max:120'],
            'cpf' => ['sometimes', 'nullable', 'string', 'max:14'],   // exceção da regra de consumidor (24/09/2026)
            'role' => ['sometimes', Rule::in(Colaborador::ROLES)],
            'nucleo' => ['sometimes', 'string', 'max:60'],
            'regime' => ['sometimes', Rule::in(Colaborador::REGIMES)],
            'atividade_campo' => ['sometimes', 'boolean'],   // 08/11/2026: só gestor/admin liga (inclusive para si)
            'focal_campo' => ['sometimes', 'boolean'],       // 09/11/2026: focal acompanha a equipe em campo
        ]);
        /* focal_campo (09/11/2026): mesma regra da atividade_campo — só gestor/admin liga, e só se a coluna já existe */
        foreach (['atividade_campo', 'focal_campo'] as $chave) {
            if (! $u->gerencia() || ! Schema::hasColumn('colaboradores', $chave)) {
                unset($d[$chave]);
            } elseif (array_key_exists($chave, $d)) {
                $d[$chave] = (bool) $d[$chave];
            }
        }
        /* 04/11/2026: ninguém muda o próprio papel direto, nem o admin. Núcleo e regime o admin segue mudando em si mesmo,
           para testar os dois regimes. Limite conhecido: o admin edita papéis de outros, então pode promover outra conta
           e ela mudar o papel dele; isso só some quando ele for rebaixado em produção. */
        if (! $gereOutro) {
            unset($d['role']);
        }
        if (! $gereOutro && ! $u->ehAdmin()) {
            unset($d['nucleo'], $d['regime']);
        }
        /* Contador não tem cartão nem Frota: o regime dele é sempre o padrão
           (14/10/2026). Sem isto, um "CV" esquecido abria Frota/KM para ele. */
        if (($d['role'] ?? $alvo->role) === 'contabilidade') {
            $d['regime'] = 'rdm_rda';
        }
        if (isset($d['nome'])) {
            $d['nome'] = trim($d['nome']);
        }
        if (array_key_exists('cpf', $d)) {
            $so = preg_replace('/[^0-9]/', '', (string) $d['cpf']);
            $d['cpf'] = strlen($so) === 11 ? $so : null;
            /* 04/12/2026 (verificação de 30/11, defeito 6; decisão do Cleiton): o CPF valida a assinatura dos documentos. O
               colaborador grava o próprio CPF UMA vez; depois de gravado, só gestor ou admin trocam (e fica no histórico).
               Reenvio do mesmo CPF passa: o Perfil manda o campo a cada "Salvar". */
            if ($alvo->cpf && $d['cpf'] !== $alvo->cpf && ! $u->gerencia()) {
                abort(403, 'Seu CPF já está cadastrado. Para trocar, fale com o gestor.');
            }
        }
        if (isset($d['role']) && $d['role'] !== $alvo->role) {
            Log::info('papel alterado', ['alvo' => $alvo->email, 'de' => $alvo->role, 'para' => $d['role'], 'por' => $u->email]);
        }
        /* Histórico visível no app (26/09/2026): até aqui só o role ia pro
           log de texto (acima) — e o regime nem isso. O gestor não tinha
           como ver quem trocou o papel ou o regime de alguém sem entrar no
           servidor. Uma linha por campo mudado, junto do Histórico de nota
           e repasse (build 287). */
        $txt = fn ($v) => is_bool($v) ? ($v ? 'sim' : 'não') : $v;
        /* CPF (04/12/2026): a troca fica no histórico só com os 3 últimos dígitos — o número inteiro é dado pessoal */
        $cpfCurto = fn ($v) => $v ? '***'.substr((string) $v, -3) : null;
        foreach (['role', 'regime', 'atividade_campo', 'focal_campo', 'cpf'] as $campo) {
            if (array_key_exists($campo, $d) && $txt($d[$campo]) !== $txt($alvo->$campo)
                && ($campo !== 'cpf' || $alvo->cpf)) {   // primeiro preenchimento do CPF não é troca
                DB::table('colaboradores_historico')->insert([
                    'id' => (string) Str::uuid(),
                    'colaborador_id' => $alvo->id,
                    'campo' => $campo,
                    'de' => $campo === 'cpf' ? $cpfCurto($alvo->cpf) : $txt($alvo->$campo),
                    'para' => $campo === 'cpf' ? $cpfCurto($d[$campo]) : $txt($d[$campo]),
                    'alterado_por' => $u->id,
                    'alterado_em' => now(),
                ]);
            }
        }
        $alvo->update($d);

        return response()->json($this->comPedido($alvo->fresh()));
    }

    /** PATCH /colaboradores/{id}/ativo {ativo: bool} — gestor ou admin, nunca em si mesmo. */
    public function ativo(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403, 'Só gestor ou admin desativa colaborador');
        abort_if($id === $u->id, 422, 'Você não pode desativar a si mesmo');
        $alvo = Colaborador::findOrFail($id);
        $d = $r->validate(['ativo' => ['required', 'boolean']]);

        $alvo->forceFill(['ativo' => $d['ativo'], 'desativado_em' => $d['ativo'] ? null : now()])->save();
        if (! $d['ativo']) {
            $alvo->tokens()->delete();   // derruba as sessões abertas nos aparelhos
        }
        Log::info('colaborador '.($d['ativo'] ? 'reativado' : 'desativado'), ['alvo' => $alvo->email, 'por' => $u->email]);

        return response()->json($this->comPedido($alvo->fresh()));
    }

    /**
     * POST /colaboradores/{id}/confirmar — libera a entrada de quem acabou de
     * se cadastrar (22/09/2026). Só gestor/admin. Idempotente: confirmar de
     * novo não muda quem confirmou nem quando.
     * body {aceita:false} recusa — desativa a conta e derruba as sessões.
     */
    public function confirmar(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403, 'Só gestor ou admin confirma a entrada de um colaborador');
        $alvo = Colaborador::findOrFail($id);
        $aceita = $r->boolean('aceita', true);

        if (! $aceita) {
            $alvo->forceFill(['ativo' => false, 'desativado_em' => now()])->save();
            $alvo->tokens()->delete();
            Log::info('entrada recusada', ['alvo' => $alvo->email, 'por' => $u->email]);

            return response()->json($this->comPedido($alvo->fresh()));
        }

        if (! $alvo->confirmado()) {
            $alvo->forceFill(['confirmado_em' => now(), 'confirmado_por' => $u->id, 'ativo' => true, 'desativado_em' => null])->save();
            Log::info('entrada confirmada', ['alvo' => $alvo->email, 'por' => $u->email, 'via' => $alvo->criado_via]);
        }

        return response()->json($this->comPedido($alvo->fresh()));
    }

    /**
     * Aviso de cadastro novo aguardando liberação. O sino do gestor já mostra
     * pelos dados que o app baixa; o e-mail é para o caso de ninguém abrir o
     * app — a pessoa fica travada até alguém confirmar. Nunca derruba o
     * cadastro se o envio falhar.
     */
    public static function avisarEntradaPendente(Colaborador $novo): void
    {
        try {
            $via = ['convite' => 'pelo link de convite', 'google' => 'entrando com o Google', 'livre' => 'pelo cadastro do app'][$novo->criado_via] ?? 'pelo app';
            app(\App\Services\AlertaErro::class)->avisar(
                'Novo cadastro aguardando liberação: '.$novo->nome,
                "{$novo->nome} ({$novo->email}) criou uma conta {$via} em ".now(\App\Services\PontoCalculo::TZ)->format('d/m/Y H:i')."."
                ."\n\nEle NÃO consegue usar o app até um gestor ou admin confirmar a entrada:"
                ."\nabra o app → Equipe → o cartão da pessoa aparece como \"aguardando liberação\" → Confirmar entrada."
                ."\n\nSe você não reconhece esse cadastro, use Recusar: a conta é desativada na hora.",
                'entrada-pendente-'.$novo->id,
            );
        } catch (\Throwable $e) {
            Log::warning('aviso de entrada pendente falhou: '.$e->getMessage());
        }

        /* 24/09/2026: o mesmo aviso no celular de quem gerencia. Separado do
           bloco acima de propósito — se o e-mail falhar, a notificação ainda
           sai, e vice-versa. */
        try {
            app(\App\Services\PushService::class)->avisarGestores(
                'Cadastro novo aguardando liberação',
                ($novo->nome ?: $novo->email).' criou uma conta e não usa o app até você liberar.',
                '/',
                'entrada-'.$novo->id,
            );
        } catch (\Throwable $e) {
            Log::warning('push de entrada pendente falhou: '.$e->getMessage());
        }
    }

    /**
     * POST /colaboradores/{id}/excluir — apaga o colaborador e tudo dele na
     * hora → {status:'excluido', …}. Só o gestor, nunca a si mesmo, e com
     * body {confirmacao:'EXCLUIR'}.
     * (30/09/2026: deixou de exigir a 2ª pessoa; o app pede confirmação.)
     */
    public function excluir(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->role === 'gestor', 403, 'Só o gestor exclui colaborador');
        abort_if($id === $u->id, 422, 'Você não pode excluir a si mesmo');
        $alvo = Colaborador::findOrFail($id);
        /* 30/09/2026: a confirmação é digitar EXCLUIR. O app pede, mas o
           servidor confere também — chamada direta sem a palavra não apaga. */
        $d = $r->validate(['confirmacao' => ['required', 'string']]);
        abort_unless(mb_strtoupper(trim($d['confirmacao'])) === 'EXCLUIR', 422, 'Digite EXCLUIR para confirmar');

        /* 06/11/2026: excluir apaga tudo dele, e isso mudaria em silêncio a planilha dos meses fechados. Recusa e diz quais meses.
           Lançamento na lixeira não conta: não está na planilha. A saída sem reabrir é desativar, que mantém o histórico. */
        $meses = $this->fechamento->mesesComRegistrosDe($alvo->id);
        if ($meses !== []) {
            return response()->json([
                'message' => 'Este colaborador tem lançamentos em mês fechado ('.implode(', ', array_column($meses, 'rotulo')).'). Reabra esses meses para excluir, ou apenas desative: ele sai da equipe e o histórico fica.',
                'mes_fechado' => true,
                'meses' => $meses,
            ], 423);
        }

        /* 04/12/2026 (verificação de 30/11, defeito 10; decisão do Cleiton): holerite e documentos ligados à pessoa ficariam sem
           dono (inacessíveis na pasta da folha e sem quem assinou). Recusa e sugere desativar, como no mês fechado. Conta também
           os cancelados: são o registro do que foi enviado. */
        $docs = (Schema::hasTable('documentos') && Schema::hasColumn('documentos', 'colaborador_id')
                ? DB::table('documentos')->where('colaborador_id', $alvo->id)->count() : 0)
            + (Schema::hasTable('documento_destinatarios')
                ? DB::table('documento_destinatarios')->where('colaborador_id', $alvo->id)->count() : 0);
        if ($docs > 0) {
            return response()->json([
                'message' => 'Este colaborador tem holerite ou documentos na pasta dele ('.$docs.'). Excluir deixaria esses arquivos sem dono. Desative: ele sai da equipe e os documentos ficam.',
                'tem_documentos' => true,
                'documentos' => $docs,
            ], 423);
        }

        /* executa */
        $contagem = DB::transaction(function () use ($alvo, $u) {
            /* 04/11/2026: sem lápide as cópias ficavam nos aparelhos da gestão para sempre (o sync incremental não vê linha
               que sumiu). Vale também para a nota que já estava na lixeira. Em lotes pelo limite de variáveis do SQLite. */
            $avisosDasNotas = 0;
            $agora = now();
            foreach (Nota::where('user_id', $alvo->id)->pluck('id')->chunk(200) as $lote) {
                DB::table('notas_apagadas')->upsert(
                    $lote->map(fn ($id) => ['id' => $id, 'user_id' => $alvo->id, 'apagada_por' => $u->id, 'apagada_em' => $agora])->values()->all(),
                    ['id'],
                    ['user_id', 'apagada_por', 'apagada_em'],
                );
                /* aviso em nome de outra pessoa (a nota mudou de dono depois) apontaria para nota que não existe mais */
                if (\App\Models\AvisoCorrecao::tabelaExiste()) {
                    $avisosDasNotas += \App\Models\AvisoCorrecao::whereIn('nota_id', $lote->all())->delete();
                }
            }
            /* 06/11/2026: histórico das notas dele, para não deixar dado pessoal órfão. Lê das lápides, e não das notas: elas
               já incluem as que ele apagou de vez antes, cujo histórico sobreviveu de propósito (ver NotaController::destroy).
               Lápide antiga pode ser de nota que renasceu e hoje é de outro dono ou do Faturamento sem colaborador (ver
               apagadaEmDefinitivo): essa nota está viva e a auditoria dela fica. */
            $historicoDasNotas = 0;
            if (\App\Models\NotaHistorico::tabelaExiste()) {
                foreach (DB::table('notas_apagadas')->where('user_id', $alvo->id)->pluck('id')->chunk(200) as $lote) {
                    $vivasDeOutro = Nota::whereIn('id', $lote->all())
                        ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', '!=', $alvo->id))->pluck('id');
                    $historicoDasNotas += \App\Models\NotaHistorico::whereIn('nota_id', $lote->diff($vivasDeOutro)->all())->delete();
                }
            }
            $c = [
                'historico_notas' => $historicoDasNotas,
                'notas' => Nota::where('user_id', $alvo->id)->delete(),
                'repasses' => Repasse::where('user_id', $alvo->id)->delete(),
                'km' => KmRegistro::where('user_id', $alvo->id)->delete(),
                'pontos' => Ponto::where('user_id', $alvo->id)->delete(),
            'atividades_campo' => \App\Models\AtividadeCampo::tabelaExiste() ? \App\Models\AtividadeCampo::where('user_id', $alvo->id)->delete() : 0,   // 08/11/2026
                'justificativas' => \App\Models\Justificativa::tabelaExiste() ? \App\Models\Justificativa::where('colaborador_id', $alvo->id)->delete() : 0,   // 19/10/2026
                'avisos_correcao' => $avisosDasNotas + (\App\Models\AvisoCorrecao::tabelaExiste() ? \App\Models\AvisoCorrecao::where('colaborador_id', $alvo->id)->delete() : 0),   // 24/10/2026
            ];
            /* 04/11/2026: a chave estrangeira já leva junto, mas só com ela ligada no SQLite (DB_FOREIGN_KEYS) */
            \App\Models\PushSubscription::where('user_id', $alvo->id)->delete();
            Veiculo::where('responsavel_id', $alvo->id)->update(['responsavel_id' => null]);
            $alvo->tokens()->delete();
            $alvo->delete();

            return $c;
        });
        /* Pasta do colaborador: anexos das notas, perfil, km-*.jpg, miniaturas e espera. 04/11/2026: os arquivos só saem depois
           do commit; dentro da transação, uma falha voltava o banco com os comprovantes já perdidos. Nota que mudou de dono
           antes de o PUT mover o arquivo (04/11/2026) segue com o anexo nesta pasta: esse fica, senão ela perde o comprovante. */
        try {
            $disco = $this->fotos->disk();
            $deOutros = Nota::where('foto_path', 'like', $alvo->id.'/%')->pluck('foto_path')->all();
            $apagou = $deOutros === []
                ? $disco->deleteDirectory($alvo->id)
                : $disco->delete(array_values(array_diff($disco->allFiles($alvo->id), $deOutros)));
            if (! $apagou) {
                Log::warning('exclusão: pasta de fotos não apagada', ['alvo' => $alvo->id]);
            }
            if ($deOutros !== []) {
                Log::warning('exclusão: anexos de notas de outros donos ficaram na pasta', ['alvo' => $alvo->id, 'arquivos' => count($deOutros)]);
            }
        } catch (\Throwable $e) {
            Log::warning('exclusão: pasta de fotos não apagada: '.$e->getMessage());
        }
        Log::warning('colaborador EXCLUÍDO', ['alvo' => $alvo->email, 'por' => $u->email] + $contagem);

        return response()->json(['status' => 'excluido'] + $contagem);
    }

    /** DELETE /colaboradores/{id}/excluir — cancela um pedido pendente (gestor/admin). */
    public function cancelarExclusao(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403);
        $alvo = Colaborador::findOrFail($id);
        $alvo->forceFill(['exclusao_pedida_por' => null, 'exclusao_pedida_em' => null])->save();
        Log::info('exclusão de colaborador CANCELADA', ['alvo' => $alvo->email, 'por' => $u->email]);

        return response()->json($this->comPedido($alvo->fresh()));
    }

    /**
     * GET /colaboradores/historico?since= — trocas de papel/regime dos
     * últimos N dias, pro Histórico do app (26/09/2026). Só gestor/admin,
     * igual à tela que consome isso.
     */
    public function historico(Request $r): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403, 'Só gestor ou admin vê o histórico de papel/regime');
        $q = DB::table('colaboradores_historico');
        if ($since = $r->query('since')) {
            try {
                $since = \Carbon\Carbon::parse($since)->utc()->format('Y-m-d H:i:s');
            } catch (\Throwable) {
            }
            $q->where('alterado_em', '>=', $since);
        }

        /* 16/10/2026: data em ISO UTC com "Z" (DB::table a devolve crua, sem fuso, e o Histórico a lia como horário local). */
        return response()->json(
            $q->orderByDesc('alterado_em')->limit(500)->get(['id', 'colaborador_id', 'campo', 'de', 'para', 'alterado_por', 'alterado_em'])
                ->map(function ($l) {
                    $l->alterado_em = $l->alterado_em ? \Carbon\Carbon::parse($l->alterado_em, 'UTC')->toISOString() : null;

                    return $l;
                })->values()
        );
    }

    /** JSON do colaborador + nome de quem pediu a exclusão (para a tela). */
    private function comPedido(Colaborador $c): array
    {
        $a = $c->toArray();
        $a['exclusao_pedida_por_nome'] = $c->exclusao_pedida_por
            ? (Colaborador::find($c->exclusao_pedida_por)?->nome ?? '(removido)') : null;

        return $a;
    }
}
