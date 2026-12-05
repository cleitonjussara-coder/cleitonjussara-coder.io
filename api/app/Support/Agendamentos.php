<?php

namespace App\Support;

use Throwable;

/**
 * Registro das tarefas agendadas (05/12/2026, automação A5 da verificação de 04/12).
 *
 * Cada comando da lista abaixo, ao terminar, anota quando rodou e com que código saiu em
 * storage/app/agendamentos.json (sem migração: o plano B da publicação não roda migração). O painel
 * de saúde e o monitor externo (GET /api/saude/externa + GitHub Actions) leem daqui.
 *
 * "Parou" = já rodou alguma vez e a última vez é mais velha que o limite. Tarefa que nunca rodou
 * neste servidor não acusa nada: o crontab da Locaweb não é lido pelo app, e um comando que nunca foi
 * agendado não pode virar alarme falso.
 */
class Agendamentos
{
    /** Comando => horas sem rodar até acusar (folga sobre a frequência do crontab / do agendador). */
    public const LIMITES_HORAS = [
        'relatorios:processar' => 1,      // a cada minuto (fila das planilhas da equipe)
        'campo:verificar' => 2,           // a cada 30 min
        'schedule:run' => 1,              // agendador do Laravel (a cada 10 min), se cadastrado
        'backup:gerar' => 26,             // diário (banco 02:30, fotos 02:45; completo aos domingos)
        'armazenamento:verificar' => 26,  // diário 04:10 (também chama o dominio:verificar)
        'tokens:limpar' => 26,            // diário 04:40
        'cartoes:verificar' => 26,        // diário 07:20
        'lembretes:diarios' => 26,        // diário (agendador)
        'fechamento:avisar' => 24,        // de 10 em 10 min no crontab; 1 dia sem rodar já acusa (pedido do Cleiton, 05/12/2026)
        'backup:testar' => 8 * 24,        // semanal (agendador)
        'resumo:semanal' => 8 * 24,       // semanal (agendador)
    ];

    /** Nome legível para o painel e para o e-mail. */
    public const NOMES = [
        'relatorios:processar' => 'fila das planilhas da equipe',
        'campo:verificar' => 'aviso da atividade em campo',
        'schedule:run' => 'agendador de tarefas',
        'backup:gerar' => 'backup',
        'armazenamento:verificar' => 'medição do armazenamento e do domínio',
        'tokens:limpar' => 'limpeza de sessões antigas',
        'cartoes:verificar' => 'aviso de saldo dos cartões',
        'lembretes:diarios' => 'lembretes diários da gestão',
        'fechamento:avisar' => 'aviso de nota em mês fechado',
        'backup:testar' => 'teste semanal de abrir o backup',
        'resumo:semanal' => 'resumo semanal de pendências',
    ];

    public static function arquivo(): string
    {
        return storage_path('app/agendamentos.json');
    }

    public static function vigiado(?string $comando): bool
    {
        return $comando !== null && isset(self::LIMITES_HORAS[$comando]);
    }

    /** Anota o fim de uma execução. Nunca lança: falhar aqui não pode derrubar a tarefa. */
    public static function registrar(string $comando, int $codigo, ?int $quando = null): void
    {
        if (! self::vigiado($comando)) {
            return;
        }
        try {
            $f = fopen(self::arquivo(), 'c+');
            if (! $f) {
                return;
            }
            try {
                flock($f, LOCK_EX);   // duas tarefas terminando juntas não podem apagar a anotação uma da outra
                $dados = json_decode(stream_get_contents($f) ?: '[]', true);
                $dados = is_array($dados) ? $dados : [];
                $quando ??= time();
                $antes = $dados[$comando] ?? [];
                $dados[$comando] = [
                    'ultima' => $quando,
                    'codigo' => $codigo,
                    'ultima_ok' => $codigo === 0 ? $quando : ($antes['ultima_ok'] ?? null),
                ];
                ftruncate($f, 0);
                rewind($f);
                fwrite($f, json_encode($dados, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
                fflush($f);
            } finally {
                flock($f, LOCK_UN);
                fclose($f);
            }
        } catch (Throwable) {
        }
    }

    public static function ler(): array
    {
        $txt = @file_get_contents(self::arquivo());
        $d = $txt ? json_decode($txt, true) : [];

        return is_array($d) ? $d : [];
    }

    /**
     * Tarefas que pararam ou cuja última execução falhou.
     *
     * @return list<array{comando:string,nome:string,motivo:string,horas:float,limite:int}>
     */
    public static function problemas(?int $agora = null): array
    {
        $agora ??= time();
        $out = [];
        foreach (self::ler() as $comando => $r) {
            if (! self::vigiado($comando) || ! isset($r['ultima'])) {
                continue;
            }
            $limite = self::LIMITES_HORAS[$comando];
            $horas = round(($agora - (int) $r['ultima']) / 3600, 1);
            $motivo = null;
            if ($horas > $limite) {
                $motivo = 'parou';
            } elseif ((int) ($r['codigo'] ?? 0) !== 0) {
                $motivo = 'falhou';
            }
            if ($motivo) {
                $out[] = ['comando' => $comando, 'nome' => self::NOMES[$comando] ?? $comando, 'motivo' => $motivo, 'horas' => $horas, 'limite' => $limite];
            }
        }
        usort($out, fn ($a, $b) => strcmp($a['comando'], $b['comando']));

        return $out;
    }
}
