<?php

namespace App\Console\Commands;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Models\Repasse;
use App\Services\PontoCalculo;
use App\Services\SaudeSistema;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Resend\Laravel\Facades\Resend;
use Throwable;

/**
 * php84 artisan resumo:semanal [--seco]
 *
 * 05/12/2026 (automação A5 da verificação de 04/12, "resumo semanal de pendências"). Segunda-feira cedo, um
 * e-mail para a gestão (gestor e admin ativos com e-mail) com o que espera alguém:
 *   - cadastros esperando confirmação de entrada;
 *   - pedidos de repasse/recarga sem resposta;
 *   - notas que chegaram em mês fechado e aguardam conferência;
 *   - notas do mês passado e deste sem anexo;
 *   - documentos sem assinatura (só com o módulo Documentos ligado);
 *   - backups e tarefas automáticas com problema (o mesmo do monitor externo).
 * Só números e nomes de pessoas da equipe (que a gestão já vê no app); nenhum valor de nota. Semana sem nada
 * pendente também manda, curto, para a gestão saber que o resumo está vivo. Agendado pelo agendador do
 * Laravel (routes/console.php), segunda 07:50 de Brasília.
 */
class ResumoSemanal extends Command
{
    protected $signature = 'resumo:semanal {--seco : só mostra o texto, sem mandar}';

    protected $description = 'E-mail semanal para a gestão com as pendências';

    public function handle(SaudeSistema $saude): int
    {
        $linhas = $this->pendencias($saude);
        $hoje = now(PontoCalculo::TZ);
        $assunto = '[Petermann App] Resumo da semana — '.($linhas ? count($linhas).' ponto(s) para olhar' : 'nada pendente');
        $texto = "Resumo de pendências — semana de {$hoje->format('d/m/Y')}\n\n"
            .($linhas ? implode("\n", array_map(fn ($l) => '• '.$l, $linhas)) : 'Nada pendente nesta semana.')
            ."\n\nTudo isso aparece no app (Início, sino e Equipe → Fechamento de mês).\n"
            ."— E-mail automático, toda segunda-feira, só para gestor e admin.";

        $this->line($assunto."\n\n".$texto);
        if ($this->option('seco')) {
            return self::SUCCESS;
        }
        if (! Cache::add('resumo-semanal:'.$hoje->format('o-W'), 1, now()->addDays(6))) {
            $this->line('Já enviado nesta semana.');

            return self::SUCCESS;
        }
        $para = Colaborador::whereIn('role', ['gestor', 'admin'])->where('ativo', true)
            ->whereNotNull('email')->pluck('email')->filter()->unique()->values()->all();
        if (! $para || ! config('resend.api_key')) {
            Log::warning('resumo semanal sem destino/RESEND_API_KEY');
            $this->warn('Sem destinatário ou sem RESEND_API_KEY: nada enviado.');

            return self::SUCCESS;
        }
        try {
            Resend::emails()->send([
                'from' => config('petermann.repasse.from'),
                'to' => $para,
                'subject' => $assunto,
                'text' => $texto,
            ]);
            $this->info('Enviado para '.count($para).' pessoa(s).');

            return self::SUCCESS;
        } catch (Throwable $e) {
            Cache::forget('resumo-semanal:'.$hoje->format('o-W'));   // tenta de novo na próxima rodada
            Log::error('resumo semanal: não consegui enviar o e-mail ('.$e->getMessage().')');

            return self::FAILURE;
        }
    }

    /** @return list<string> */
    public function pendencias(SaudeSistema $saude): array
    {
        $l = [];
        $nomes = fn ($ids) => Colaborador::whereIn('id', collect($ids)->unique()->take(500)->values()->all())
            ->orderBy('nome')->get()->map(fn ($c) => $c->nome ?: $c->email)->take(8)->implode(', ');

        if (Schema::hasColumn('colaboradores', 'confirmado_em')) {
            $esperando = Colaborador::whereNull('confirmado_em')->where('ativo', true)->get(['id', 'nome', 'email']);
            if ($esperando->isNotEmpty()) {
                $l[] = $this->qtd($esperando->count(), 'cadastro', 'cadastros').' esperando confirmação de entrada: '.$nomes($esperando->pluck('id')).'.';
            }
        }

        $pedidos = Repasse::where('deleted', false)
            ->whereIn('kind', ['requested', 'request', 'pedido', 'solicitado'])->whereNull('atendido_em')
            ->when(Schema::hasColumn('repasses', 'recusado_em'), fn ($q) => $q->whereNull('recusado_em'))
            ->whereIn('user_id', Colaborador::where('ativo', true)->select('id'))
            ->get(['user_id']);
        if ($pedidos->isNotEmpty()) {
            $l[] = $this->qtd($pedidos->count(), 'pedido', 'pedidos').' de repasse sem resposta: '.$nomes($pedidos->pluck('user_id')).'.';
        }

        if (Schema::hasColumn('notas', 'fora_fechamento_em')) {
            $fora = Nota::query()->aguardandoConferencia()->count();
            if ($fora > 0) {
                $l[] = $this->qtd($fora, 'nota chegou', 'notas chegaram').' em mês fechado e '.($fora === 1 ? 'aguarda' : 'aguardam').' conferência.';
            }
        }

        $agora = now(PontoCalculo::TZ);
        $passado = $agora->copy()->subMonthNoOverflow();
        $semAnexo = Nota::where('deleted', false)->whereNull('foto_path')
            ->where(fn ($q) => $q->where(fn ($a) => $a->where('ano', $agora->year)->where('mes', $agora->month))
                ->orWhere(fn ($a) => $a->where('ano', $passado->year)->where('mes', $passado->month)))
            ->get(['user_id']);
        if ($semAnexo->isNotEmpty()) {
            $l[] = $this->qtd($semAnexo->count(), 'nota', 'notas').' deste mês e do anterior sem anexo: '.$nomes($semAnexo->pluck('user_id')).'.';
        }

        if (config('documentos.ativo') && Schema::hasTable('documento_destinatarios')) {
            $docs = \App\Documentos\Models\DocumentoDestinatario::query()->whereIn('situacao', ['enviado', 'visualizado'])
                ->whereIn('colaborador_id', Colaborador::where('ativo', true)->select('id'))
                ->whereIn('documento_id', \App\Documentos\Models\Documento::query()->whereNull('cancelado_em')->select('id'))
                ->get(['documento_id', 'colaborador_id']);
            if ($docs->isNotEmpty()) {
                $l[] = $this->qtd($docs->pluck('documento_id')->unique()->count(), 'documento', 'documentos').' sem assinatura de '
                    .$this->qtd($docs->pluck('colaborador_id')->unique()->count(), 'pessoa', 'pessoas').': '.$nomes($docs->pluck('colaborador_id')).'.';
            }
        }

        foreach ($saude->externo()['problemas'] as $p) {
            $l[] = 'Sistema: '.$p;
        }

        return $l;
    }

    private function qtd(int $n, string $um, string $varios): string
    {
        return $n === 1 ? "1 {$um}" : "{$n} {$varios}";
    }
}
