<?php

/* Ajustes do Petermann App que não são do framework. Tudo vem do .env. */
return [

    /* Notificação no celular (Web Push, 24/09/2026). As chaves VAPID ficam
       no .env de cada ambiente — nunca no repositório. Sem elas o app
       simplesmente não oferece notificação. */
    'push' => [
        'public' => env('WEBPUSH_PUBLIC_KEY'),
        'private' => env('WEBPUSH_PRIVATE_KEY'),
        'subject' => env('WEBPUSH_SUBJECT', 'mailto:contato@pmservicosagronomicos.com.br'),
    ],


    /* Endereço do app (a PWA). É para onde o login Google e o link de
       redefinição de senha mandam a pessoa de volta. Sem barra no fim. */
    'front_url' => rtrim(env('FRONT_URL', 'https://app.pmservicosagronomicos.com.br/rda-rdm-app'), '/'),

    /* E-mail da solicitação de repasse (antes: gatilho enviar_email_repasse). */
    'repasse' => [
        'from' => env('REPASSE_EMAIL_FROM', 'Petermann App <app@pmservicosagronomicos.com.br>'),
        'to' => env('REPASSE_EMAIL_TO', 'repasse@pmservicosagronomicos.com.br'),
    ],

    /* Pedido de justificativa (19/10/2026): o gestor pede, pelo Rastreio, que um
       colaborador explique por que está sem lançar. Freio contra insistência:
       só um pedido aberto por pessoa e, depois de qualquer pedido, um intervalo
       mínimo antes do próximo (pedido cancelado não conta). */
    'justificativa' => [
        'intervalo_horas' => (int) env('JUSTIFICATIVA_INTERVALO_HORAS', 24),
    ],

    /* Aviso para corrigir nota (24/10/2026): o gestor avisa o dono pelo quadro "O que falta corrigir".
       Freio contra insistência: a MESMA nota só é avisada de novo depois deste intervalo (0 = sem freio). */
    'aviso_correcao' => [
        'intervalo_horas' => (int) env('AVISO_CORRECAO_INTERVALO_HORAS', 12),
        /* Vários avisos ao MESMO colaborador em seguida (o gestor percorrendo o quadro nota por nota) viram UM celular e UM
           e-mail: dentro desta janela o aviso novo entra só no sino. 0 = cada aviso notifica. */
        'agrupar_minutos' => (int) env('AVISO_CORRECAO_AGRUPAR_MINUTOS', 10),
    ],

    /* Login com Google (mesmo cliente OAuth do projeto CLEITON-PM). A URL de
       callback precisa estar cadastrada lá em "URIs de redirecionamento". */
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
    ],

    /* Aviso de erro por e-mail (20/09/2026): exceções da API e falha do
       backup. Sem ALERTA_EMAIL_TO, vai para o e-mail do repasse; aceita
       vários endereços separados por vírgula. */
    'alerta' => [
        'to' => env('ALERTA_EMAIL_TO') ?: env('REPASSE_EMAIL_TO', 'repasse@pmservicosagronomicos.com.br'),
        'intervalo' => (int) env('ALERTA_INTERVALO', 3600),   // segundos entre avisos do MESMO erro
        'max_dia' => (int) env('ALERTA_MAX_DIA', 20),
    ],

    /* Vencimento do domínio (01/12/2026): conferido no Registro.br pelo dominio:verificar. */
    'dominio' => [
        'nome' => env('DOMINIO_APP', 'pmservicosagronomicos.com.br'),
    ],

    /* Monitoramento do armazenamento (21/09/2026): ARMAZENAMENTO_LIMITE_MB é um
       teto de alerta (o plano é ilimitado; 0 = sem teto, sem %). O cron
       armazenamento:verificar avisa por e-mail nos percentuais abaixo. */
    'armazenamento' => [
        'limite_mb' => (int) env('ARMAZENAMENTO_LIMITE_MB', 0),
        'aviso_pct' => (float) env('ARMAZENAMENTO_AVISO_PCT', 80),
        'critico_pct' => (float) env('ARMAZENAMENTO_CRITICO_PCT', 90),
    ],

    /* Validade das URLs assinadas dos anexos (segundos). O app pedia 300 ao
       Supabase; mantido. */
    'foto_url_ttl' => (int) env('FOTO_URL_TTL', 300),

    /* Tamanho máximo do anexo em KB (fotos de cupom passam longe de 20 MB;
       o limite real da hospedagem é o upload_max_filesize do PHP). */
    'foto_max_kb' => (int) env('FOTO_MAX_KB', 20480),

    /* Leitura do odômetro por IA de visão (09/10/2026) — segunda tentativa do
       app quando o leitor do aparelho falha. A chave fica SÓ no .env do
       servidor; sem ela o recurso simplesmente não responde e o app segue com
       a digitação. Limite por colaborador por dia para não gastar à toa. */
    'anthropic' => [
        'key' => env('ANTHROPIC_API_KEY'),
        'modelo_odometro' => env('ANTHROPIC_MODELO_ODOMETRO', 'claude-haiku-5-5'),
        'limite_dia' => (int) env('ODOMETRO_IA_LIMITE_DIA', 30),
        /* Leitura de NOTA fiscal por foto (10/10/2026): IA primeiro, Tesseract de reserva. */
        'modelo_nota' => env('ANTHROPIC_MODELO_NOTA', 'claude-haiku-5-5'),
        'effort_nota' => env('ANTHROPIC_EFFORT_NOTA', 'low'),
        'limite_dia_notas' => (int) env('NOTA_IA_LIMITE_DIA', 80),
        /* Assistente do "Como usar" (01/11/2026): só texto da ajuda, nenhum dado de nota/pessoa. */
        'modelo_assistente' => env('ANTHROPIC_MODELO_ASSISTENTE', 'claude-haiku-5-5'),
        'limite_dia_assistente' => (int) env('ASSISTENTE_IA_LIMITE_DIA', 40),
    ],

    /* Só para desenvolvimento no Windows (curl do PHP sem CA): caminho de um
       ca-bundle.crt. Em produção fica vazio e o PHP usa o do sistema. */
    'ca_bundle' => env('CA_BUNDLE'),
];
