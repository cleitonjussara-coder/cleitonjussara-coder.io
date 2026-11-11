<?php

/* Módulo Documentos e Avisos: desligado por padrão. Ligue com DOCUMENTOS_ATIVO=true no .env. */
return [
    'ativo' => (bool) env('DOCUMENTOS_ATIVO', false),

    'limites' => [
        'codigo_por_10min' => 3,
        'govbr_por_hora' => 10,
        'lembrete_horas' => 12,
        'codigo_minutos' => 10,
        'codigo_tentativas' => 5,
    ],
];
