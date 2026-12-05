<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /**
     * 05/12/2026 (A4): vale também quando o teste recria o app no meio (refreshApplication, como os de Documentos
     * fazem para ligar o módulo) — antes o app recriado voltava para api/storage, a mesma pasta de todos os lotes.
     */
    protected function refreshApplication()
    {
        parent::refreshApplication();
        $this->usarPastaDosTestes();
    }

    /**
     * 12/11/2026: Storage::fake grava em storage_path('framework/testing/disks'). Dentro da pasta do OneDrive, o
     * OneDrive (ou o antivírus) segura a foto recém-gravada e o rename do FotoStorage dá "Acesso negado (code: 5)":
     * o publicar.sh reprovou ~150 testes de anexo sem nada errado no código. Os arquivos dos testes ficam na pasta
     * temporária do sistema, fora de qualquer pasta sincronizada. No servidor (Linux) nada muda.
     *
     * 05/12/2026 (A4): com os testes em lotes paralelos (scripts/phpunit-paralelo.js), cada lote tem a sua pasta —
     * dois processos gravando o mesmo backup, foto ou documento se atropelariam.
     */
    private function usarPastaDosTestes(): void
    {
        $lote = preg_replace('/\D/', '', (string) getenv('TESTE_LOTE'));
        $dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'notas-pm-testes'.($lote !== '' ? '-'.$lote : '');
        if (! is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }
        $this->app->useStoragePath($dir);
        /* teste que não chama Storage::fake usaria o disco real, já resolvido dentro da pasta do projeto */
        $this->app['config']->set('filesystems.disks.fotos.root', $dir.DIRECTORY_SEPARATOR.'app'.DIRECTORY_SEPARATOR.'fotos');
        $this->app['config']->set('filesystems.disks.documentos.root', $dir.DIRECTORY_SEPARATOR.'app'.DIRECTORY_SEPARATOR.'documentos');
        $this->app['filesystem']->forgetDisk(['fotos', 'documentos']);
    }
}
