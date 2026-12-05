<?php

namespace App\Console\Commands;

use App\Models\Colaborador;
use App\Models\Repasse;
use App\Services\PushService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * php84 artisan lembretes:diarios [--seco] [--dias=2]
 *
 * 05/12/2026 (automação A5 da verificação de 04/12, "lembrete diário de documento sem assinatura e pedido
 * parado"). Uma vez por dia avisa SÓ a gestão (gestor e admin, por push no celular) do que está parado há
 * mais de --dias dias:
 *   - pedidos de repasse/recarga sem atender e sem recusar;
 *   - documentos enviados para assinar que alguém ativo ainda não assinou nem deu ciência (só com o módulo
 *     Documentos ligado).
 * Nada parado: não manda nada. Colaborador não recebe este aviso (o lembrete dele continua sendo o botão
 * "Lembrar" do documento, manual). Agendado pelo agendador do Laravel (routes/console.php), 07:40 de Brasília.
 */
class LembretesDiarios extends Command
{
    protected $signature = 'lembretes:diarios {--seco : só mostra, sem mandar} {--dias=2 : parado há mais que isto}';

    protected $description = 'Avisa a gestão dos pedidos e documentos parados';

    public function handle(PushService $push): int
    {
        $dias = max(1, (int) $this->option('dias'));
        $corte = now()->subDays($dias);

        $pedidos = Repasse::where('deleted', false)
            ->whereIn('kind', ['requested', 'request', 'pedido', 'solicitado'])->whereNull('atendido_em')
            ->when(Schema::hasColumn('repasses', 'recusado_em'), fn ($q) => $q->whereNull('recusado_em'))
            ->where('created_at', '<', $corte)
            ->whereIn('user_id', Colaborador::where('ativo', true)->select('id'))
            ->get(['id', 'user_id']);

        [$docs, $pessoasDocs] = $this->documentosPendentes($corte);

        $partes = [];
        if ($pedidos->isNotEmpty()) {
            $n = $pedidos->count();
            $partes[] = ($n === 1 ? '1 pedido de repasse' : "{$n} pedidos de repasse")." sem resposta há mais de {$dias} dias";
        }
        if ($docs > 0) {
            $partes[] = ($docs === 1 ? '1 documento' : "{$docs} documentos").' sem assinatura de '
                .($pessoasDocs === 1 ? '1 pessoa' : "{$pessoasDocs} pessoas")." há mais de {$dias} dias";
        }
        $this->info($partes ? implode('; ', $partes) : 'Nada parado.');
        if (! $partes || $this->option('seco')) {
            return self::SUCCESS;
        }

        /* uma vez por dia, mesmo se o agendador rodar de novo (Brasília) */
        if (! Cache::add('lembretes-diarios:'.now('America/Sao_Paulo')->toDateString(), 1, now()->addDay())) {
            $this->line('Já avisado hoje.');

            return self::SUCCESS;
        }
        $enviados = $push->avisarGestores('Parado esperando você', ucfirst(implode('; ', $partes)).'.', './?abrir=sino', 'lembrete-diario');
        $this->line("Avisos entregues: {$enviados}");

        return self::SUCCESS;
    }

    /** @return array{0:int,1:int} documentos e pessoas com assinatura pendente há mais que o corte */
    private function documentosPendentes($corte): array
    {
        if (! config('documentos.ativo') || ! Schema::hasTable('documento_destinatarios')) {
            return [0, 0];
        }
        $linhas = \App\Documentos\Models\DocumentoDestinatario::query()
            ->whereIn('situacao', ['enviado', 'visualizado'])
            ->whereIn('colaborador_id', Colaborador::where('ativo', true)->select('id'))
            ->whereIn('documento_id', \App\Documentos\Models\Documento::query()->whereNull('cancelado_em')
                ->where('enviado_em', '<', $corte)->select('id'))
            ->get(['documento_id', 'colaborador_id']);

        return [$linhas->pluck('documento_id')->unique()->count(), $linhas->pluck('colaborador_id')->unique()->count()];
    }
}
