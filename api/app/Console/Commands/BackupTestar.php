<?php

namespace App\Console\Commands;

use App\Services\AlertaErro;
use App\Services\BackupCompleto;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use PDO;
use Throwable;
use ZipArchive;

/**
 * php84 artisan backup:testar
 *
 * 05/12/2026 (automação A5 da verificação de 04/12, "teste semanal de abrir o backup"). A restauração foi
 * provada à mão em 05-06/11/2026; isto repete a prova toda semana, sozinho: pega o backup do banco mais novo
 * (banco-*.zip; sem ele, o completo petermann-*.zip), extrai o database.sqlite numa pasta temporária, roda o
 * PRAGMA integrity_check e compara a contagem de notas, repasses e colaboradores com o banco em uso.
 * A cópia temporária é apagada no fim. Só lê o backup: não restaura nada.
 *
 * Falha (sai com código 1 e manda o aviso por e-mail do AlertaErro) quando o zip não abre, o banco não está
 * íntegro, ou alguma tabela do backup tem menos da metade das linhas de hoje (backup de outro banco, vazio
 * ou cortado). Backup é de até 1 dia atrás, então diferença pequena para menos ou para mais é normal.
 * Agendado pelo agendador do Laravel (routes/console.php), domingo 05:10 de Brasília.
 */
class BackupTestar extends Command
{
    protected $signature = 'backup:testar {--arquivo= : nome de um zip da pasta de backups (padrão: o mais novo)}';

    protected $description = 'Abre o backup mais novo numa cópia temporária e confere se o banco está íntegro';

    private const TABELAS = ['notas', 'repasses', 'colaboradores'];

    public function handle(BackupCompleto $backup, AlertaErro $alerta): int
    {
        $zipPath = $this->escolher($backup);
        if (! $zipPath) {
            return $this->falhar($alerta, 'Nenhum backup na pasta para testar.');
        }
        $nome = basename($zipPath);
        $tmp = storage_path('app/teste-backup-'.getmypid().'.sqlite');
        @unlink($tmp);
        try {
            $zip = new ZipArchive;
            if ($zip->open($zipPath) !== true) {
                return $this->falhar($alerta, "O zip {$nome} não abre.");
            }
            $origem = $zip->getStream('database.sqlite');   // em partes: o banco não passa inteiro pela memória
            $destino = $origem ? fopen($tmp, 'wb') : false;
            $copiou = $origem && $destino && stream_copy_to_stream($origem, $destino) > 0;
            $origem && fclose($origem);
            $destino && fclose($destino);
            $zip->close();
            if (! $copiou) {
                return $this->falhar($alerta, "O zip {$nome} não tem o database.sqlite (ou ele está vazio).");
            }

            $pdo = new PDO('sqlite:'.$tmp, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            $integro = (string) $pdo->query('PRAGMA integrity_check')->fetchColumn();
            if ($integro !== 'ok') {
                return $this->falhar($alerta, "O banco do backup {$nome} não está íntegro: ".mb_substr($integro, 0, 200));
            }
            $linhas = [];
            foreach (self::TABELAS as $t) {
                $doBackup = (int) $pdo->query('SELECT COUNT(*) FROM '.$t)->fetchColumn();
                $hoje = (int) DB::table($t)->count();
                $linhas[] = sprintf('  %-14s backup %7d · hoje %7d', $t, $doBackup, $hoje);
                if ($hoje > 0 && $doBackup < $hoje / 2) {
                    $this->line(implode("\n", $linhas));

                    return $this->falhar($alerta, "O backup {$nome} tem {$doBackup} linhas em {$t}; o banco de hoje tem {$hoje}.");
                }
            }
            $pdo = null;
            $this->info("Backup {$nome} abriu e está íntegro.");
            $this->line(implode("\n", $linhas));

            return self::SUCCESS;
        } catch (Throwable $e) {
            return $this->falhar($alerta, "Não consegui abrir o backup {$nome}: ".mb_substr($e->getMessage(), 0, 200));
        } finally {
            $pdo = null;
            @unlink($tmp);
        }
    }

    private function escolher(BackupCompleto $backup): ?string
    {
        if ($a = $this->option('arquivo')) {
            $p = $backup->pasta().'/'.basename((string) $a);

            return is_file($p) ? $p : null;
        }
        foreach ([BackupCompleto::PREFIXO_BANCO, BackupCompleto::PREFIXO_COMPLETO] as $prefixo) {
            $b = $backup->listar($prefixo)[0] ?? null;
            if ($b) {
                return $backup->pasta().'/'.$b['nome'];
            }
        }

        return null;
    }

    private function falhar(AlertaErro $alerta, string $motivo): int
    {
        $this->error($motivo);
        $alerta->avisar('Teste semanal do backup falhou', $motivo."\n\nO teste só lê o backup; nada foi restaurado nem apagado.", 'backup-testar');

        return self::FAILURE;
    }
}
