<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
 * Agendador do Laravel (05/12/2026, automações A5 da verificação de 04/12).
 *
 * As tarefas antigas continuam no crontab da Locaweb, uma linha cada (não mudam). As novas rodam por aqui,
 * com UMA linha no crontab, a cada 10 minutos (cadastro por SSH, que depende do dono renovar no painel):
 *   0,10,20,30,40,50 * * * * /usr/bin/php84 /home/storage/c/d7/cb/pmservicosagronomico/api-petermann/artisan schedule:run
 * Por isso os horários abaixo terminam em 0. Horários em Brasília (o servidor fica em UTC).
 * Cada uma anota quando rodou (App\Support\Agendamentos): parou, o monitor externo avisa.
 */
use Illuminate\Support\Facades\Schedule;

Schedule::command('lembretes:diarios')->dailyAt('07:40')->timezone('America/Sao_Paulo')->withoutOverlapping(30);
Schedule::command('backup:testar')->weeklyOn(0, '05:10')->timezone('America/Sao_Paulo')->withoutOverlapping(60);
Schedule::command('resumo:semanal')->weeklyOn(1, '07:50')->timezone('America/Sao_Paulo')->withoutOverlapping(30);
