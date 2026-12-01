<?php

namespace App\Console\Commands;

use App\Services\Dominio;
use Illuminate\Console\Command;

/**
 * php84 artisan dominio:verificar
 *
 * Confere o vencimento do domínio no Registro.br e avisa a gestão (e-mail e celular) quando está perto. Não precisa de
 * linha própria no crontab: o armazenamento:verificar (cron diário) chama este.
 */
class DominioVerificar extends Command
{
    protected $signature = 'dominio:verificar';

    protected $description = 'Confere o vencimento do domínio do app e avisa quando está perto';

    public function handle(Dominio $dominio): int
    {
        $s = $dominio->verificar();
        $this->info(sprintf('dominio: %s vence em %s (%s dias), situação %s%s', $s['dominio'], $s['vence_em'] ?? '?',
            $s['dias'] ?? '?', $s['situacao'] ?: '?', $s['erro'] ? " — {$s['erro']}" : ''));

        return self::SUCCESS;
    }
}
