<?php

/* Módulo Documentos e Avisos: desligado por padrão. Ligue com DOCUMENTOS_ATIVO=true no .env. */
return [
    'ativo' => (bool) env('DOCUMENTOS_ATIVO', false),

    /* Piloto: 'gestao' (padrão) = só gestor e admin enxergam o módulo; 'todos' = todo o time. */
    'liberado_para' => env('DOCUMENTOS_LIBERADO_PARA', 'gestao') === 'todos' ? 'todos' : 'gestao',

    'limites' => [
        'codigo_por_10min' => 3,
        'govbr_por_hora' => 10,
        'lembrete_horas' => 12,
        'codigo_minutos' => 10,
        'codigo_tentativas' => 5,
    ],

    /*
     * Texto que a pessoa aceita ao assinar PELO APP (caixa obrigatória "Li e concordo").
     * ATENÇÃO: texto PROVISÓRIO. PRECISA de revisão jurídica (contabilidade/advogado) antes de ligar
     * o módulo em produção. Mudou uma vírgula? Troque também a versão: o servidor só aceita a versão
     * vigente, e cada assinatura grava a versão e o SHA-256 do texto no evento e no comprovante.
     */
    'aceite_app' => [
        'versao' => '2026-11-v1',
        'texto' => 'Declaro que li o documento e concordo em assiná-lo eletronicamente, reconhecendo como minha '
            .'a assinatura desenhada, confirmada por código enviado ao meu e-mail e por selfie.',
    ],

    /*
     * E-mails em massa (documento novo e aviso geral com "todos"): a Locaweb não tem worker de fila,
     * então o envio é síncrono. Pausa entre um e-mail e o próximo e espera antes da única nova
     * tentativa quando o Resend responde 429 (limite de envio). Os testes zeram as duas.
     */
    'email' => [
        'pausa_ms' => (int) env('DOCUMENTOS_EMAIL_PAUSA_MS', 250),
        'espera_429_ms' => (int) env('DOCUMENTOS_EMAIL_ESPERA_429_MS', 1000),
    ],
];
