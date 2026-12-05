<?php

namespace App\Http\Controllers;

use App\Models\Colaborador;
use App\Models\Repasse;
use App\Services\FechamentoMes;
use App\Services\PushService;
use App\Services\RepasseEmailService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Repasses (PIX / transferências recebidas e solicitações).
 *   ver     → dono, ou gestor/admin
 *   inserir → só o dono
 *   editar  → dono, ou admin
 *   atender → gestor/admin marca o PEDIDO como pago (21/09/2026): grava
 *             atendido_em/por no pedido e cria o repasse RECEBIDO do
 *             colaborador (pedido_id aponta para o pedido).
 */
class RepasseController extends Controller
{
    private const SO_O_GESTOR_REGISTRA = 'Repasse e recarga quem registra é o gestor. Se o dinheiro caiu e não aparece, fale com ele.';

    public function __construct(private RepasseEmailService $email, private PushService $push, private FechamentoMes $fechamento) {}

    public function index(Request $r): JsonResponse
    {
        $u = $r->user();
        $q = Repasse::query()->visiveisPara($u);

        if ($since = $r->query('since')) {
            /* O app manda ISO ("2026-09-20T02:43:49.923Z"); o SQLite guarda
               "2026-09-20 02:43:49" e compara como TEXTO — o "T" é maior que
               o espaço, então linhas alteradas no MESMO dia ficavam de fora
               do sync incremental (achado em 20/09/2026). Normaliza para o
               formato do banco, em UTC. */
            try {
                $since = \Carbon\Carbon::parse($since)->utc()->format('Y-m-d H:i:s');
            } catch (\Throwable) {
            }
            $q->where('updated_at', '>=', $since);
        }
        if ($r->filled('ano')) {
            $q->where('ano', (int) $r->query('ano'));
        }
        /* 04/12/2026 (simulações): todos os anos MENOS um — a Equipe já tem o ano aberto e baixava ele duas vezes */
        if ($r->filled('sem_ano')) {
            $q->where('ano', '<>', (int) $r->query('sem_ano'));
        }
        if ($r->filled('mes')) {
            $q->where('mes', (int) $r->query('mes'));
        }
        if ($r->filled('user_id')) {
            $q->where('user_id', $r->query('user_id'));
        }
        if (in_array($r->query('deleted'), ['0', '1'], true)) {
            $q->where('deleted', $r->query('deleted') === '1');
        }
        $q->orderByDesc('data')->orderByDesc('created_at');

        /* 04/12/2026: mesmo JSON, sem um objeto Eloquent por repasse (ver App\Support\ListaRapida) */
        return response()->json(\App\Support\ListaRapida::linhas($q) ?? $q->get());
    }

    /** PUT /repasses/{id} — upsert. Dispara o e-mail de solicitação se for o caso. */
    public function upsert(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        /* 25/09/2026: 'reembolso' virou 'carteira'. Um aparelho que ficou
           offline durante a troca pode ter isso na fila de sincronização —
           normaliza antes de validar, em vez de recusar com 422 pra sempre. */
        if ($r->input('destino') === 'reembolso') {
            $r->merge(['destino' => 'carteira']);
        }
        $d = $r->validate([
            'user_id' => ['required', 'string', 'size:36', Rule::exists('colaboradores', 'id')],
            'tipo' => ['required', Rule::in(['RDA', 'RDM'])],
            'valor' => ['required', 'numeric', 'min:0'],
            'data' => ['required', 'date_format:Y-m-d'],
            'mes' => ['required', 'integer', 'between:1,12'],
            'ano' => ['required', 'integer', 'min:2020'],
            'descricao' => ['nullable', 'string'],
            'kind' => ['nullable', Rule::in(Repasse::KINDS)],
            'destino' => ['nullable', Rule::in(Repasse::DESTINOS)],   // CV: recarga do cartão ou carteira (24/09/2026)
            'deleted' => ['nullable', 'boolean'],
            'created_at' => ['nullable', 'date'],
        ]);
        $d['kind'] = $d['kind'] ?? 'received';
        $d['deleted'] = (bool) ($d['deleted'] ?? false);

        abort_if($u->soLeitura(), 403, 'Contabilidade só consulta e baixa relatórios; não lança repasses');
        /* 23/09/2026: lançar PARA OUTRO colaborador é coisa de gestor/admin —
           é como o gestor registra o repasse que já pagou, entrando direto no
           saldo da pessoa (sem a 2ª etapa, que é só para pedido atendido). */
        abort_unless($d['user_id'] === $u->id || $u->gerencia(), 403, 'Sem permissão para lançar repasse de outro colaborador');


        /* 24/09/2026: HOJE é o presente — nada é gravado com data adiante
           dele. O app já barra na hora de salvar; aqui o servidor garante,
           inclusive para aparelho com app antigo.
           Até dois dias à frente o registro NÃO é recusado, e sim trazido
           para hoje: nesse intervalo a causa quase sempre é relógio de
           celular adiantado, e recusar deixaria o lançamento preso no
           aparelho para sempre, sem conseguir subir. Mais que isso é
           absurdo (a nota que veio com 2045) e aí sim é recusado. */
        if (! empty($d['data'])) {
            $hoje = \Illuminate\Support\Carbon::now('America/Sao_Paulo')->startOfDay();
            $dataInformada = \Illuminate\Support\Carbon::parse($d['data'])->startOfDay();
            if ($dataInformada->greaterThan($hoje)) {
                if ($hoje->diffInDays($dataInformada) > 2) {
                    abort(422, 'A data está no futuro (' . $d['data'] . '). O lançamento registra algo que já aconteceu — corrija a data.');
                }
                Log::warning('data no futuro trazida para hoje', [
                    'id' => $id,
                    'veio' => $d['data'],
                    'gravado' => $hoje->format('Y-m-d'),
                ]);
                $d['data'] = $hoje->format('Y-m-d');
            }
        }
        /* 24/09/2026: mês e ano SEGUEM A DATA, sempre. Chegavam do aparelho
           e podiam vir do filtro da tela ou de uma chave de NFS-e mal
           formada — foi assim que uma nota de 22/09/2026 foi gravada em
           2045 e sumiu de toda lista filtrada por período. Corrigir aqui
           protege também o aparelho que ainda não atualizou o app. */
        if (! empty($d['data'])) {
            $dt = \Illuminate\Support\Carbon::parse($d['data']);
            $mesCerto = (int) $dt->format('n');
            $anoCerto = (int) $dt->format('Y');
            if ((int) ($d['mes'] ?? 0) !== $mesCerto || (int) ($d['ano'] ?? 0) !== $anoCerto) {
                Log::warning('mes/ano corrigidos pela data', [
                    'id' => $id,
                    'veio' => ($d['mes'] ?? '?') . '/' . ($d['ano'] ?? '?'),
                    'data' => $dt->format('Y-m-d'),
                ]);
            }
            $d['mes'] = $mesCerto;
            $d['ano'] = $anoCerto;
        }
        /* 03/11/2026: ler e gravar numa transação só. Separadas, duas chamadas juntas passavam pelas mesmas
           checagens (pedido aberto, repetido) e o dinheiro entrava em dobro. Push e e-mail ficam de fora. */
        [$rep, $novo] = DB::transaction(function () use ($id, $d, $u) {
            $this->pegarEscrita($id);

            return $this->gravar($id, $d, $u);
        });

        /* Depois de gravado — falha de e-mail nunca impede o registro. */
        $this->enviarEmailUmaVez($rep);

        /* 24/09/2026: o pedido também toca no celular de quem gerencia. O
           push é aviso, nunca caminho principal: qualquer erro fica no log e
           o registro segue valendo. */
        if ($novo && $rep->kind === 'requested') {
            $dono = $rep->dono?->nome ?: 'Um colaborador';
            $oque = $rep->destino === 'recarga' ? 'recarga do cartão' : 'repasse';
            $this->push->avisarGestores(
                'Pedido de ' . $oque,
                $dono . ' pediu ' . $this->emReais($rep->valor) . ' (' . $rep->tipo . ').',
                '/',
                'pedido-' . $rep->id
            );
        }

        /* 07/11/2026: o gestor lançou repasse ou recarga direto para outra pessoa → toca no celular DELA. Antes só o
           "Marcar como pago" do pedido avisava; o lançamento direto (que também encerra o pedido aberto) chegava calado. */
        if ($novo && $rep->kind === 'received' && ! $rep->deleted && $rep->user_id !== $u->id && $u->gerencia()) {
            try {
                $oque = $rep->destino === 'recarga' ? 'Recarga do cartão registrada' : 'Repasse registrado';
                $this->push->enviar(
                    $rep->user_id,
                    $oque . ' ✅',
                    $this->emReais($rep->valor) . ' (' . $rep->tipo . ') — já está no seu saldo.',
                    '/',
                    'repasse-' . $rep->id
                );
            } catch (\Throwable $e) {
                Log::warning('push de repasse lançado pelo gestor falhou: ' . $e->getMessage());
            }
        }

        return response()->json($rep->fresh());
    }

    /**
     * 03/11/2026: o serviço olha email_sent e só grava a marca depois do envio, então um reenvio por timeout
     * com a Resend ainda respondendo mandava dois e-mails. Com a trava, quem chega enquanto o e-mail sai
     * não espera nem envia; quem pega a trava relê a marca. Se o envio falhar, o próximo reenvio tenta.
     * Sem a trava (cache fora do ar) o e-mail segue como antes: repetido é melhor que perdido.
     */
    private function enviarEmailUmaVez(Repasse $rep): void
    {
        if ($rep->kind !== 'requested') {
            return;
        }
        try {
            Cache::lock('repasse-email-' . $rep->id, 60)->get(fn () => $this->email->enviarSePreciso($rep->fresh()));
        } catch (\Throwable $e) {
            Log::warning('trava do e-mail de repasse indisponível: ' . $e->getMessage(), ['id' => $rep->id]);
            $this->email->enviarSePreciso($rep);
        }
    }

    /** O miolo do upsert, sempre dentro de DB::transaction. Devolve [registro, se é novo]. */
    private function gravar(string $id, array $d, Colaborador $u): array
    {
        $rep = Repasse::find($id);
        $novo = ! $rep;                 // 24/09/2026: só o pedido NOVO toca o celular
        /* 24/10/2026: para o colaborador (C.V. ou RDM/RDA) só existe UM pedido aberto por vez — enquanto o último não for confirmado
           (ou cancelado), não entra outro. Vale para aparelho com app antigo também. */
        if ($novo && $d['kind'] === 'requested' && ! $d['deleted'] && ! $u->gerencia()) {
            $aberto = Repasse::where('user_id', $d['user_id'])->where('kind', 'requested')
                ->where('deleted', false)->whereNull('atendido_em')->exists();
            abort_if($aberto, 422, 'Já existe um pedido pendente. Aguarde o gestor lançar o pagamento (ou cancele o pedido) antes de fazer outro.');
        }
        /* 05/11/2026: só gestor/admin registra repasse e recarga. Com o colaborador registrando também, o mesmo
           dinheiro entrava duas vezes, em dois registros sem vínculo. Vale para aparelho com app antigo e para
           virar o próprio pedido em recebido. O que ele já tinha registrado segue editável (registroDoDono). */
        $viraRecebido = $d['kind'] === 'received' && (! $rep || ($rep->kind && $rep->kind !== 'received'));
        abort_if($viraRecebido && ! $u->gerencia(), 403, self::SO_O_GESTOR_REGISTRA);
        if ($rep) {
            abort_unless($rep->user_id === $u->id || $u->gerencia(), 403, 'Sem permissão para este repasse');
            /* 04/12/2026 (verificação de 30/11, defeito 7): pedido RECUSADO é encerrado. O reenvio da fila do colaborador
               (edição feita sem sinal, por exemplo) gravava deleted=false e o pedido voltava aberto e pagável. Responde 200
               sem gravar — a fila esvazia e o aparelho recebe a versão recusada no próximo sync. Só a gestão mexe nele. */
            if ($rep->recusado_em && ! $u->gerencia()) {
                Log::info('reenvio de pedido recusado ignorado', ['id' => $id, 'user' => $u->email]);

                return [$rep, false];
            }
            $eraApagado = (bool) $rep->deleted;
            /* 01/10/2026: o gestor relatou repasse e recarga "sumindo". Causa
               confirmada no código: o dono do registro podia gravar
               deleted=true (ou mudar valor/tipo de lançamento) num REPASSE
               RECEBIDO, numa RECARGA ou num PEDIDO JÁ PAGO — todos lançados ou
               pagos pelo gestor. Quem paga é quem registra, então só gestor ou
               admin cancela ou altera dinheiro registrado. O colaborador
               segue podendo apagar/editar o PRÓPRIO pedido ainda não atendido. */
            /* o que o PRÓPRIO colaborador registrou (07/10/2026) ele corrige e apaga */
            $registroDoDono = $rep->created_by === $u->id && ! $rep->pedido_id && ! $rep->atendido_em;
            if (! $u->gerencia() && ! $registroDoDono && ($rep->kind === 'received' || ! $rep->kind || $rep->atendido_em || $rep->pedido_id)) {
                $mudaValor = abs((float) $d['valor'] - (float) $rep->valor) > 0.004;
                $mudaKind = ($d['kind'] ?? 'received') !== ($rep->kind ?: 'received');
                /* sem destino e 'carteira' são o mesmo dinheiro: só a recarga muda de conta */
                $mudaRecarga = (($d['destino'] ?? null) === 'recarga') !== ($rep->destino === 'recarga');
                /* 03/11/2026: tipo e data também são do gestor — mudavam com HTTP 200, levando o valor para
                   outra conta ou outro mês. mes/ano ficam de fora: saem da data, e um registro antigo com
                   mês errado não pode barrar o reenvio. A descrição segue editável. */
                $mudaTipo = $d['tipo'] !== $rep->tipo;
                $mudaData = $d['data'] !== $rep->data->format('Y-m-d');
                /* 03/11/2026: cancelar e DESFAZER o cancelamento — deleted=false num repasse que o gestor
                   cancelou punha o dinheiro de volta no saldo. Reenvio do que já está cancelado segue passando. */
                $mudaDeleted = $d['deleted'] !== (bool) $rep->deleted;
                if ($mudaDeleted || $mudaValor || $mudaKind || $mudaRecarga || $mudaTipo || $mudaData) {
                    Log::warning('repasse registrado pelo gestor: alteração do colaborador recusada', [
                        'id' => $id, 'user' => $u->email, 'apagar' => $d['deleted'],
                    ]);
                    abort(403, 'Repasse e recarga registrados pelo gestor só o gestor cancela ou altera. Fale com ele.');
                }
            }
            /* Fechamento de mês (06/11/2026): depois das permissões, como na nota. A data nova entra na conta: mover o dinheiro
               para dentro de um mês fechado muda a planilha dele. Reenvio idêntico responde 200 sem gravar, para não prender a fila.
               A exceção sai da transação sem gravar nada. */
            if ($periodo = $this->fechamento->periodoTravado($rep, $d['data'])) {
                if ($this->reenvioIdentico($rep, $d)) {
                    return [$rep, false];
                }
                throw new HttpResponseException($this->fechamento->recusa($rep, $periodo, $u));
            }
            unset($d['created_at']);
            $rep->fill($d);
            $rep->updated_by = $u->id;
            $rep->save();
            /* 04/12/2026 (defeito 15, decisão do Cleiton): o pagamento que encerrou um pedido foi apagado → o pedido volta
               a ficar aberto; desfeita a exclusão (e o pedido ainda aberto) → volta a ser encerrado por ele. */
            if ($rep->kind === 'received' && $rep->pedido_id && $eraApagado !== (bool) $rep->deleted) {
                $pedido = Repasse::lockForUpdate()->find($rep->pedido_id);
                if ($pedido && ! $pedido->deleted) {
                    if ($rep->deleted && $pedido->atendido_em) {
                        $pedido->forceFill(['atendido_em' => null, 'atendido_por' => null, 'updated_by' => $u->id])->save();
                        Log::info('pagamento apagado: pedido reaberto', ['pedido' => $pedido->id, 'pagamento' => $rep->id, 'por' => $u->email]);
                    } elseif (! $rep->deleted && ! $pedido->atendido_em) {
                        $pedido->forceFill(['atendido_em' => now(), 'atendido_por' => $u->id, 'updated_by' => $u->id])->save();
                    }
                }
            }
        } else {
            abort_unless($d['user_id'] === $u->id || $u->gerencia(), 403, 'Repasse só pode ser lançado pelo próprio colaborador');
            /* Registro NOVO só nasce com id em UUID (24/10/2026): o app gera com crypto.randomUUID() e põe o id em atributos
               de HTML (onclick) — um id com aspas seria código rodando na tela do gestor. Mesma regra de notas e de KM. */
            abort_unless(Str::isUuid($id), 422, 'Identificador de repasse inválido.');
            /* 06/11/2026: dinheiro novo em mês fechado muda a planilha entregue. Ao contrário da nota, quem lança aqui é o gestor, que
               pode reabrir. Pedido não é dinheiro na mão e vem da fila do colaborador, que não pode prender: esse entra. */
            if ($d['kind'] === 'received' && ! $d['deleted'] && $this->fechamento->dataFechada($d['data'])) {
                throw new HttpResponseException($this->fechamento->recusaRepasseNovo($d['data'], $u));
            }
            /* Duplo toque / reenvio com outro id (24/10/2026): recebido idêntico criado há menos de 2 minutos
               para a mesma pessoa é recusado, sem apagar nada. Quem lança de propósito espera e lança de novo. */
            if ($d['kind'] === 'received' && ! $d['deleted']) {
                $repetido = Repasse::where('user_id', $d['user_id'])->where('kind', 'received')->where('deleted', false)
                    ->where('tipo', $d['tipo'])->where('valor', $d['valor'])->whereDate('data', $d['data'])
                    ->where('created_at', '>=', now()->subMinutes(2))
                    ->when(($d['destino'] ?? null) === 'recarga', fn ($q) => $q->where('destino', 'recarga'),
                        fn ($q) => $q->where(fn ($w) => $w->whereNull('destino')->orWhere('destino', '!=', 'recarga')))
                    ->exists();
                abort_if($repetido, 422, 'Um lançamento igual acabou de ser registrado. Confira a lista antes de lançar de novo.');
            }
            $rep = new Repasse(['id' => $id] + $d);
            $rep->created_by = $u->id;
            $rep->updated_by = $u->id;
            $rep->save();
        }
        /* Nasce confirmado, venha de onde vier (23/09/2026): o que o
           colaborador registra, o que o gestor lança direto para ele e o que
           sai de um pedido marcado como pago. Não há mais 2ª etapa. */
        if ($rep->kind === 'received' && ! $rep->confirmado_em && ! $rep->pedido_id) {
            $rep->forceFill(['confirmado_em' => now(), 'confirmado_por' => $rep->user_id])->save();
        }

        /* 24/10/2026: o gestor lançou o pagamento direto para quem tem pedido aberto → o pedido se encerra sozinho
           (mesma pessoa e mesmo destino: recarga ou repasse). O lançamento vira o "recebido" daquele pedido. */
        if ($novo && $rep->kind === 'received' && ! $rep->deleted && ! $rep->pedido_id
            && $u->gerencia() && $rep->user_id !== $u->id) {
            /* 04/12/2026 (defeito 15): só pedido do MESMO tipo — pagamento de RDA não encerra pedido de RDM */
            $aberto = Repasse::where('user_id', $rep->user_id)->where('kind', 'requested')->where('tipo', $rep->tipo)
                ->where('deleted', false)->whereNull('atendido_em')
                ->where(fn ($q) => $rep->destino === 'recarga' ? $q->where('destino', 'recarga') : $q->where(fn ($w) => $w->whereNull('destino')->orWhere('destino', '!=', 'recarga')))
                ->orderBy('data')->lockForUpdate()->first();
            if ($aberto) {
                $rep->forceFill(['pedido_id' => $aberto->id])->save();
                $aberto->forceFill(['atendido_em' => now(), 'atendido_por' => $u->id, 'updated_by' => $u->id])->save();
            }
        }

        return [$rep, $novo];
    }

    /** PATCH /repasses/{id}/atendido {valor?} — gestor/admin. Idempotente: pedido já atendido devolve o
     *  que existe. `valor` é opcional (25/09/2026): o gestor pode pagar um valor diferente do pedido
     *  (ex.: pediu 900, mas o acerto é 850) — o pedido guarda o que foi PEDIDO, o repasse guarda o que
     *  foi PAGO. */
    public function atendido(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403, 'Só gestor ou admin marca o pedido como pago');
        $valor = $r->validate(['valor' => ['nullable', 'numeric', 'min:0.01']])['valor'] ?? null;
        [$pedido, $recebido, $jaEstava] = $this->encerrarPedido($id, $u, $valor, 'Repasse do pedido de ');

        if ($jaEstava) {
            return response()->json(['pedido' => $pedido, 'recebido' => $recebido, 'ja_estava' => true]);
        }

        $oque = $pedido->destino === 'recarga' ? 'Recarga do cartão registrada' : 'Repasse pago';
        $this->push->enviar(
            $pedido->user_id,
            $oque . ' ✅',
            $this->emReais($pedido->valor) . ' — já está no seu saldo.',
            '/',
            'pago-' . $pedido->id
        );

        return response()->json(['pedido' => $pedido->fresh(), 'recebido' => $recebido->fresh(), 'ja_estava' => false]);
    }

    /** PATCH /repasses/{id}/recusar {motivo?} — gestor/admin recusa um PEDIDO aberto (18/11/2026).
     *  O pedido sai do saldo e das pendências como antes (deleted=true), mas guarda quem recusou, quando e o
     *  motivo, e o colaborador é avisado. Pedido já pago não se recusa (409); já recusado responde ja_estava. */
    public function recusar(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->gerencia(), 403, 'Só gestor ou admin recusa um pedido');
        $motivo = trim((string) ($r->validate(['motivo' => ['nullable', 'string', 'max:200']])['motivo'] ?? ''));

        [$pedido, $jaEstava] = DB::transaction(function () use ($id, $u, $motivo) {
            $this->pegarEscrita($id);
            $pedido = Repasse::lockForUpdate()->findOrFail($id);
            abort_unless(in_array(strtolower((string) $pedido->kind), ['requested', 'request', 'pedido', 'solicitado'], true), 422, 'Este repasse não é um pedido');
            if ($pedido->recusado_em) {
                return [$pedido, true];
            }
            abort_if($pedido->atendido_em, 409, 'Este pedido já foi pago. Para desfazer, corrija o repasse recebido.');
            abort_if($pedido->deleted, 404, 'Pedido excluído');
            $pedido->forceFill([
                'deleted' => true,
                'recusado_em' => now(),
                'recusado_por' => $u->id,
                'motivo_recusa' => $motivo === '' ? null : $motivo,
                'updated_by' => $u->id,
            ])->save();

            return [$pedido, false];
        });

        if (! $jaEstava) {
            $oque = $pedido->destino === 'recarga' ? 'Pedido de recarga recusado' : 'Pedido de repasse recusado';
            $this->push->enviar(
                $pedido->user_id,
                $oque,
                $this->emReais($pedido->valor) . ' (' . $pedido->tipo . ') recusado por ' . ($u->nome ?: 'a gestão')
                    . ($pedido->motivo_recusa ? ': "' . $pedido->motivo_recusa . '"' : '') . '.',
                '/',
                'recusado-' . $pedido->id
            );
            Log::info('pedido recusado', ['pedido' => $pedido->id, 'por' => $u->email, 'motivo' => $pedido->motivo_recusa]);
        }

        return response()->json(['pedido' => $pedido->fresh(), 'ja_estava' => $jaEstava]);
    }

    /** PATCH /repasses/{id}/recebi {valor?} — o DONO do pedido confirma que o dinheiro caiu.
     *  `valor` é o que realmente foi depositado (pode ser maior ou menor que o pedido). Idempotente.
     *  05/11/2026: o botão saiu do app. Aparelho antigo ainda chama: pedido já pago responde ja_estava,
     *  pedido aberto é recusado, porque quem encerra é o pagamento lançado pelo gestor. */
    public function recebi(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $valor = $r->validate(['valor' => ['nullable', 'numeric', 'min:0.01']])['valor'] ?? null;
        $pedido = Repasse::findOrFail($id);
        abort_unless($pedido->user_id === $u->id, 403, 'Só quem fez o pedido confirma o recebimento');
        abort_unless($pedido->atendido_em || $u->gerencia(), 403, self::SO_O_GESTOR_REGISTRA);
        [$pedido, $recebido, $jaEstava] = $this->encerrarPedido($id, $u, $valor, 'Recebimento do pedido de ');

        if ($jaEstava) {
            return response()->json(['pedido' => $pedido, 'recebido' => $recebido, 'ja_estava' => true]);
        }

        $pago = (float) $recebido->valor;
        $oque = $pedido->destino === 'recarga' ? 'recarga do cartão' : 'repasse';
        $dif = abs($pago - (float) $pedido->valor) > 0.004
            ? ' (pedido de ' . $this->emReais($pedido->valor) . ')' : '';
        $this->push->avisarGestores(
            'Recebimento confirmado',
            ($pedido->dono?->nome ?: 'Um colaborador') . ' confirmou ' . $oque . ' de ' . $this->emReais($pago) . $dif . ' (' . $pedido->tipo . ').',
            '/',
            'recebido-' . $recebido->id
        );

        return response()->json(['pedido' => $pedido->fresh(), 'recebido' => $recebido->fresh(), 'ja_estava' => false]);
    }

    /**
     * Encerra o pedido criando o recebido dele. Devolve [pedido, recebido, já estava encerrado].
     *
     * 03/11/2026: atendido e recebi liam "em aberto" e só depois criavam o recebido; duas chamadas
     * juntas criavam dois, dinheiro em dobro no saldo. Agora o pedido é relido DENTRO da transação
     * (IMMEDIATE no SQLite; lockForUpdate para o MySQL) e quem chega depois encontra o pedido encerrado.
     * Sem índice único de propósito: os dados de produção ainda não foram conferidos para isso.
     */
    private function encerrarPedido(string $id, Colaborador $u, ?float $valor, string $rotulo): array
    {
        return DB::transaction(function () use ($id, $u, $valor, $rotulo) {
            $this->pegarEscrita($id);
            $pedido = Repasse::lockForUpdate()->findOrFail($id);
            abort_if($pedido->deleted, 404, 'Pedido excluído');
            abort_unless(in_array(strtolower((string) $pedido->kind), ['requested', 'request', 'pedido', 'solicitado'], true), 422, 'Este repasse não é um pedido');

            if ($pedido->atendido_em) {
                return [$pedido, Repasse::where('pedido_id', $pedido->id)->where('deleted', false)->first(), true];
            }

            $hoje = now('America/Sao_Paulo');
            $recebido = new Repasse([
                'id' => (string) Str::uuid(),
                'user_id' => $pedido->user_id,
                'tipo' => $pedido->tipo,
                'valor' => $valor ?? (float) $pedido->valor,
                'data' => $hoje->format('Y-m-d'),
                'mes' => (int) $hoje->format('n'),
                'ano' => (int) $hoje->format('Y'),
                'descricao' => $rotulo . $pedido->data->format('d/m/Y') . ($pedido->descricao ? ' — ' . $pedido->descricao : ''),
                'kind' => 'received',
                'deleted' => false,
            ]);
            /* 23/09/2026 (2ª decisão): o registro do gestor JÁ VALE. Quem paga é
               quem registra, então o repasse entra no saldo, no gráfico e na
               planilha na hora — sem esperar o "recebi" do colaborador. */
            $recebido->forceFill([
                'pedido_id' => $pedido->id,
                'confirmado_em' => now(),
                'confirmado_por' => $u->id,
                /* 24/09/2026: pedido de recarga do cartão vira recarga recebida —
                   sem isto o valor cairia na coluna de reembolso da planilha. */
                'destino' => $pedido->destino,
                'created_by' => $u->id,
                'updated_by' => $u->id,
            ])->save();
            $pedido->forceFill(['atendido_em' => now(), 'atendido_por' => $u->id, 'updated_by' => $u->id])->save();

            return [$pedido, $recebido, false];
        });
    }

    /**
     * Pega a vez de escrever ANTES de ler, com uma escrita que não muda nada (nem o updated_at).
     *
     * 03/11/2026: o Laravel só aplica o transaction_mode IMMEDIATE em PHP 8.4 ou mais novo. Abaixo disso a
     * transação nasce DEFERRED: quem leu e depois tenta gravar leva "database is locked" na hora, sem
     * esperar o busy_timeout (visto com duas chamadas reais em PHP 8.3). Assim o resultado é o mesmo em
     * qualquer versão: a segunda chamada espera a primeira e responde ja_estava, em vez de erro 500.
     */
    private function pegarEscrita(string $id): void
    {
        DB::table('repasses')->where('id', $id)->update(['updated_by' => DB::raw('updated_by')]);
    }

    /* O aparelho reenviou o que o servidor já tem? Sem destino e 'carteira' são o mesmo dinheiro, como na trava do colaborador acima. */
    private function reenvioIdentico(Repasse $rep, array $d): bool
    {
        $texto = fn (mixed $v): ?string => ($s = trim((string) $v)) === '' ? null : $s;

        return $d['user_id'] === $rep->user_id
            && $d['tipo'] === $rep->tipo
            && abs((float) $d['valor'] - (float) $rep->valor) < 0.005
            && $d['data'] === $rep->data->format('Y-m-d')
            && ($d['kind'] ?? 'received') === ($rep->kind ?: 'received')
            && (($d['destino'] ?? null) === 'recarga') === ($rep->destino === 'recarga')
            && $d['deleted'] === (bool) $rep->deleted
            && (! array_key_exists('descricao', $d) || $texto($d['descricao']) === $texto($rep->descricao));
    }

    private function emReais($v): string
    {
        return 'R$ ' . number_format((float) $v, 2, ',', '.');
    }

    /**
     * PATCH /repasses/{id}/confirmar {aceita:true|false}
     *
     * A confirmação do colaborador saiu do fluxo em 23/09/2026: o repasse que
     * o gestor registra já vale. O endpoint continua de pé só para o aparelho
     * que ainda não atualizou o app — "recebi" responde OK (o repasse já está
     * confirmado) e "não recebi" é recusado, porque desfazer um repasse
     * registrado agora é decisão do gestor, não do aparelho.
     */
    public function confirmar(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $rec = Repasse::findOrFail($id);
        abort_unless($rec->user_id === $u->id, 403, 'Só quem recebe confirma o repasse');
        abort_if($rec->deleted, 404, 'Repasse excluído');
        abort_unless(! $rec->kind || $rec->kind === 'received', 422, 'Este registro não é um repasse recebido');
        $aceita = $r->boolean('aceita', true);
        abort_unless($aceita, 422, 'O repasse registrado pelo gestor já vale. Se o dinheiro não chegou, fale com o gestor — só ele desfaz o lançamento.');

        if ($aceita) {
            if (! $rec->confirmado_em) {
                /* 06/11/2026: só repasse confirmado entra no saldo e no relatório, então confirmar agora mudaria o mês fechado */
                if ($periodo = $this->fechamento->periodoTravado($rec)) {
                    return $this->fechamento->recusa($rec, $periodo, $u);
                }
                $rec->forceFill(['confirmado_em' => now(), 'confirmado_por' => $u->id])->save();
                Log::info('repasse confirmado pelo colaborador', ['repasse' => $rec->id, 'user' => $u->email]);
            }

            return response()->json(['repasse' => $rec->fresh()]);
        }

    }
}
