<?php

use App\Http\Controllers\PushController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\ArquivosController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\AvisoCorrecaoController;
use App\Http\Controllers\BackupController;
use App\Http\Controllers\BuscaController;
use App\Http\Controllers\CnpjController;
use App\Http\Controllers\ColaboradorController;
use App\Http\Controllers\ConviteController;
use App\Http\Controllers\FechamentoController;
use App\Http\Controllers\FotoController;
use App\Http\Controllers\FrotaController;
use App\Http\Controllers\JustificativaController;
use App\Http\Controllers\KmPainelController;
use App\Http\Controllers\NotaController;
use App\Http\Controllers\PontoController;
use App\Http\Controllers\RastreioController;
use App\Http\Controllers\RelatorioController;
use App\Http\Controllers\RepasseController;
use App\Http\Middleware\ExigeConfirmacao;
use App\Http\Middleware\SomenteLeitura;
use App\Services\GoogleOAuth;
use Illuminate\Support\Facades\Route;

/* Todas as rotas ficam sob /api (prefixo padrão do Laravel). O app chama
   API_URL + caminho; ver rda-rdm-app/js/api.js. */

/* `google` diz ao app se o login Google está configurado — sem isto o app
   sairia para /auth/google/redirect e voltaria com erro. */
Route::get('/ping', fn () => [
    'ok' => true,
    'app' => config('app.name'),
    'hora' => now()->toIso8601String(),
    'google' => app(GoogleOAuth::class)->configurado(),
]);

/* 05/12/2026 (A5): monitor externo (GitHub Actions, de 6 em 6 h) — diz se backups e tarefas agendadas estão
   rodando. Sem login, sem dado de pessoa: só ok + frases curtas. 200 sempre; quem decide falhar é o monitor. */
Route::get('/saude/externa', fn () => response()->json(app(\App\Services\SaudeSistema::class)->externo()))
    ->middleware('throttle:12,1,saude-externa');

/* ── sem token ─────────────────────────────────────────────── */
Route::prefix('auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:10,1,cadastro');
    Route::get('/convites/{token}', [ConviteController::class, 'ver'])->middleware('throttle:30,1,convite');   // público: a tela de cadastro mostra o convite
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');   // limites em AppServiceProvider
    Route::post('/forgot', [AuthController::class, 'forgot'])->middleware('throttle:5,1,esqueci-senha');
    Route::post('/reset', [AuthController::class, 'reset'])->middleware('throttle:10,1,troca-senha');
    Route::get('/google/redirect', [AuthController::class, 'googleRedirect'])->name('auth.google.redirect');
    Route::get('/google/callback', [AuthController::class, 'googleCallback'])->name('auth.google.callback');
});

/* Anexo: assinatura temporária OU Bearer — o controller decide. */
Route::get('/fotos/{path}', [FotoController::class, 'show'])->where('path', '.*')->name('fotos.show');

/* ── com token (Sanctum) ───────────────────────────────────── */
Route::middleware(['auth:sanctum', ExigeConfirmacao::class, SomenteLeitura::class])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::patch('/me', [AuthController::class, 'updateMe']);
    Route::post('/me/foto', [AuthController::class, 'fotoPerfil']);
    Route::delete('/me/foto', [AuthController::class, 'removerFotoPerfil']);

    Route::get('/colaboradores', [ColaboradorController::class, 'index']);
    Route::get('/colaboradores/atividade', [RastreioController::class, 'atividade']);   // rastreio da equipe (11/10/2026) — antes do {id}
    Route::get('/colaboradores/historico', [ColaboradorController::class, 'historico']);   // troca de papel/regime (26/09/2026) — antes do {id}, senão "historico" vira id
    Route::post('/convites', [ConviteController::class, 'criar']);
    Route::get('/convites', [ConviteController::class, 'lista']);
    Route::get('/colaboradores/{id}', [ColaboradorController::class, 'show']);
    Route::patch('/colaboradores/{id}', [ColaboradorController::class, 'update']);
    /* desativar / excluir colaborador (20/09/2026) */
    Route::patch('/colaboradores/{id}/ativo', [ColaboradorController::class, 'ativo']);
    Route::post('/colaboradores/{id}/confirmar', [ColaboradorController::class, 'confirmar']);   // libera entrada de cadastro novo (22/09/2026)
    Route::post('/colaboradores/{id}/excluir', [ColaboradorController::class, 'excluir']);
    Route::delete('/colaboradores/{id}/excluir', [ColaboradorController::class, 'cancelarExclusao']);

    Route::get('/busca', [BuscaController::class, 'index']);   // busca geral do app (06/11/2026): só leitura, cada papel vê o que já pode ver
    Route::get('/notas', [NotaController::class, 'index']);
    Route::get('/gestao/historico', [NotaController::class, 'historicoEquipe']);   // 04/12/2026: Início da gestão, uma chamada
    Route::post('/notas/chave-existe', [NotaController::class, 'chaveExiste']);
    Route::post('/notas/duplicada', [NotaController::class, 'duplicada']);   // chave, NFS-e, nº+fornecedor, dia+valor+fornecedor em TODAS as notas (21/10/2026)
    Route::post('/notas/existem', [NotaController::class, 'existem']);
    Route::post('/notas/consultar-qr', [NotaController::class, 'consultarQr']);
    Route::post('/assistente/perguntar', [\App\Http\Controllers\AssistenteController::class, 'perguntar'])->middleware('throttle:12,1,assistente');   // RAG da ajuda (01/11/2026)
    Route::post('/notas/ler-foto', [NotaController::class, 'lerFoto'])->middleware('throttle:20,1,ia-nota');   // IA de visão lê a nota (10/10/2026); 20/min além do teto diário (09/11/2026). O 3º parâmetro dá contador próprio: sem ele, todo throttle:N,1 divide o mesmo contador da pessoa
    Route::post('/notas/reparar-fotos', [NotaController::class, 'repararFotos']);
    Route::put('/notas/{id}', [NotaController::class, 'upsert']);
    Route::patch('/notas/{id}/tipo', [NotaController::class, 'corrigirTipo']);   // gestor corrige RDA⇄RDM (23/09/2026)
    Route::patch('/notas/{id}/lixeira', [NotaController::class, 'lixeira']);   // gestor/admin manda para a lixeira (ou restaura) sem reenviar a nota (30/10/2026)
    Route::get('/notas/apagadas', [NotaController::class, 'apagadas']);   // lápides (25/09/2026)
    Route::get('/notas/{id}/historico', [NotaController::class, 'historico']);   // quem mudou o quê na nota (06/11/2026)
    Route::delete('/notas/{id}', [NotaController::class, 'destroy']);
    Route::post('/notas/{id}/foto', [NotaController::class, 'foto']);
    Route::get('/notas/{id}/foto/original', [NotaController::class, 'fotoOriginal']);             // 13/11/2026: há foto original guardada?
    Route::post('/notas/{id}/foto/original', [NotaController::class, 'restaurarFotoOriginal']);   // e voltar a ela

    /* Notificação no celular (24/09/2026) */
    Route::get('/push/chave', [PushController::class, 'chave']);
    Route::post('/push/inscrever', [PushController::class, 'inscrever']);
    Route::delete('/push/inscrever', [PushController::class, 'desinscrever']);
    Route::post('/push/testar', [PushController::class, 'testar']);
    Route::get('/push/equipe', [PushController::class, 'equipe']);   // gestor/admin: quem tem aviso ligado (12/11/2026)
    Route::post('/push/lembrar', [PushController::class, 'lembrar'])->middleware('throttle:10,1,push-lembrar');

    Route::get('/repasses', [RepasseController::class, 'index']);
    Route::put('/repasses/{id}', [RepasseController::class, 'upsert']);
    Route::patch('/repasses/{id}/atendido', [RepasseController::class, 'atendido']);     // 1ª etapa: gestor marca o pedido como pago (21/09/2026)
    Route::patch('/repasses/{id}/recusar', [RepasseController::class, 'recusar']);       // gestor recusa o pedido com motivo; o colaborador é avisado (18/11/2026)
    Route::patch('/repasses/{id}/recebi', [RepasseController::class, 'recebi']);         // CV: o próprio colaborador confirma que o pedido caiu, podendo mudar o valor (24/10/2026)
    Route::patch('/repasses/{id}/confirmar', [RepasseController::class, 'confirmar']);   // 2ª etapa: colaborador confirma o recebimento (23/09/2026)

    /* fechamento de mês (06/11/2026): gestor/admin fecham e reabrem; Contador lê (SomenteLeitura barra a escrita dele) */
    Route::get('/fechamento', [FechamentoController::class, 'index']);
    Route::get('/fechamento/aguardando', [FechamentoController::class, 'aguardando']);
    Route::get('/fechamento/resumo', [FechamentoController::class, 'resumo']);   // 27/11/2026: o que falta olhar antes de fechar
    Route::post('/fechamento/fechar', [FechamentoController::class, 'fechar']);
    Route::post('/fechamento/reabrir', [FechamentoController::class, 'reabrir']);
    Route::post('/fechamento/fora/{id}/conferir', [FechamentoController::class, 'conferir']);

    /* folha por linhas (build 687; no 686 era um total por mês): gestor, admin e contador. As notas extras digitadas do 686
       (/notas-extras) saíram no 687: a nota extra virou nota marcada (notas.nota_extra); a tabela notas_extras fica. */
    Route::get('/folha', [\App\Http\Controllers\FolhaLancamentosController::class, 'index']);
    Route::get('/folha/historico', [\App\Http\Controllers\FolhaLancamentosController::class, 'historico']);   // quem criou/alterou/apagou (build 693)
    Route::post('/folha/{id}/restaurar', [\App\Http\Controllers\FolhaLancamentosController::class, 'restaurar']);   // linha apagada por engano (build 693)
    Route::post('/folha', [\App\Http\Controllers\FolhaLancamentosController::class, 'store']);
    Route::put('/folha/{id}', [\App\Http\Controllers\FolhaLancamentosController::class, 'update']);
    Route::delete('/folha/{id}', [\App\Http\Controllers\FolhaLancamentosController::class, 'destroy']);
    Route::get('/faturamento/fora', [\App\Http\Controllers\FaturamentoForaController::class, 'index']);
    Route::put('/faturamento/fora', [\App\Http\Controllers\FaturamentoForaController::class, 'marcar']);

    Route::post('/fotos/urls', [FotoController::class, 'urls']);

    Route::get('/relatorio/cv', [RelatorioController::class, 'cv']);
    Route::get('/relatorio/equipe', [RelatorioController::class, 'equipe']);
    Route::get('/relatorio/cv-equipe', [RelatorioController::class, 'cvEquipe']);
    /* fila das planilhas da equipe (06/11/2026): pede, acompanha e baixa; relatorios:processar gera */
    Route::post('/relatorio/cv-equipe/pedido', [\App\Http\Controllers\RelatorioPedidoController::class, 'pedir'])->middleware('throttle:10,1,planilha-pedido');
    Route::get('/relatorio/pedidos/{id}', [\App\Http\Controllers\RelatorioPedidoController::class, 'ver']);
    Route::get('/relatorio/pedidos/{id}/arquivo', [\App\Http\Controllers\RelatorioPedidoController::class, 'arquivo']);
    Route::get('/relatorio/km', [RelatorioController::class, 'km']);   // Planilha de KM montada no servidor (31/10/2026)
    Route::get('/relatorio/rdmrda',[RelatorioController::class, 'rdmrda']);   // modelo RDM/RDA da empresa (21/09/2026)
    Route::get('/relatorio/faturamento', [RelatorioController::class, 'faturamento']);   // pago direto pela empresa (26/09/2026)

    /* arquivos no servidor, no lugar do Drive (19/09/2026) */
    Route::get('/arquivos/resumo', [ArquivosController::class, 'resumo']);
    Route::get('/arquivos/notas', [ArquivosController::class, 'notas']);
    Route::get('/arquivos/zip', [ArquivosController::class, 'zip']);
    Route::get('/arquivos/soma-total', [ArquivosController::class, 'somaTotal']);   // faturamento + extras + folha + equipe (build 687)
    Route::get('/arquivos/zip-equipe', [ArquivosController::class, 'zipEquipe']);   // todas as notas da equipe, de uma vez (03/10/2026)
    Route::get('/backup/banco', [BackupController::class, 'banco']);
    Route::get('/backup/lista', [BackupController::class, 'lista']);
    Route::get('/backup/completo', [BackupController::class, 'completo']);
    Route::get('/backup/arquivo/{nome}', [BackupController::class, 'arquivo']);
    Route::get('/backup/drive', [BackupController::class, 'driveStatus']);          // cópia no Google Drive (21/09/2026)
    Route::get('/backup/drive/url', [BackupController::class, 'driveUrl']);
    Route::post('/backup/drive/enviar', [BackupController::class, 'driveEnviar']);
    Route::delete('/backup/drive', [BackupController::class, 'driveDesconectar']);
    Route::get('/admin/status', [AdminController::class, 'status']);
    Route::post('/admin/migrar', [AdminController::class, 'migrar']);
    Route::get('/admin/armazenamento', [AdminController::class, 'armazenamento']);   // monitoramento de disco (21/09/2026)
    Route::get('/admin/saude', [AdminController::class, 'saude']);   // cartão Saúde do sistema no Perfil (06/11/2026)
    Route::get('/admin/dominio', [AdminController::class, 'dominio']);   // vencimento do domínio do app (01/12/2026)

    /* frota: veículos + registros de km (16/09/2026) */
    Route::get('/veiculos', [FrotaController::class, 'veiculos']);
    Route::put('/veiculos/{id}', [FrotaController::class, 'veiculoUpsert']);
    Route::post('/km/ler-foto', [FrotaController::class, 'lerFoto'])->middleware('throttle:20,1,ia-km');   // IA de visão, 2ª tentativa (09/10/2026) — antes do {id}
    Route::get('/km', [FrotaController::class, 'index']);
    Route::put('/km/{id}', [FrotaController::class, 'upsert']);
    Route::delete('/km/{id}', [FrotaController::class, 'destroy']);
    Route::post('/km/{id}/foto', [FrotaController::class, 'foto']);
    Route::get('/frota/resumo', [FrotaController::class, 'resumo']);
    Route::get('/frota/anual', [FrotaController::class, 'anual']);
    Route::get('/frota/historico', [KmPainelController::class, 'historico']);   // histórico de km com filtros (21/10/2026)
    Route::get('/frota/painel', [KmPainelController::class, 'painel']);         // dia/semana/mês + ranking (21/10/2026)

    /* ponto de presença (18/09/2026) */
    Route::get('/ponto', [PontoController::class, 'index']);
    Route::post('/ponto/bater', [PontoController::class, 'bater']);
    Route::get('/ponto/resumo', [PontoController::class, 'resumo']);
    Route::put('/ponto/{id}', [PontoController::class, 'upsert']);
    Route::delete('/ponto/{id}', [PontoController::class, 'destroy']);
    Route::get('/feriados', [PontoController::class, 'feriados']);
    Route::put('/feriados', [PontoController::class, 'feriadoUpsert']);
    Route::delete('/feriados/{data}', [PontoController::class, 'feriadoDelete']);

    /* atividade em campo (08/11/2026): início/fim por fazenda e campo, com localização; o gestor liga por pessoa */
    Route::get('/atividades-campo', [\App\Http\Controllers\AtividadeCampoController::class, 'index']);
    Route::get('/atividades-campo/equipe', [\App\Http\Controllers\AtividadeCampoController::class, 'equipe']);
    Route::get('/atividades-campo/campos', [\App\Http\Controllers\AtividadeCampoController::class, 'campos']);   // buscador do início (08/11/2026)
    /* cadastro de campos (09/11/2026): gestor, admin e focal criam e corrigem campo sem registrar atividade.
       PUT e não PATCH: PATCH /atividades-campo/{id} é a correção de um registro. */
    Route::post('/atividades-campo/campos', [\App\Http\Controllers\AtividadeCampoController::class, 'cadastrarCampo'])->middleware('throttle:30,1,campo');
    Route::put('/atividades-campo/campos', [\App\Http\Controllers\AtividadeCampoController::class, 'editarCampo'])->middleware('throttle:30,1,campo');
    Route::post('/atividades-campo/iniciar', [\App\Http\Controllers\AtividadeCampoController::class, 'iniciar'])->middleware('throttle:30,1,campo');
    Route::post('/atividades-campo/{id}/finalizar', [\App\Http\Controllers\AtividadeCampoController::class, 'finalizar'])->middleware('throttle:30,1,campo');
    Route::patch('/atividades-campo/{id}', [\App\Http\Controllers\AtividadeCampoController::class, 'editar'])->middleware('throttle:30,1,campo');   // corrigir registro (09/11/2026)
    /* lixeira (09/11/2026): apagar/restaurar registro e campo; apagar de vez só gestor e admin */
    Route::get('/atividades-campo/lixeira', [\App\Http\Controllers\AtividadeCampoController::class, 'lixeira']);
    Route::get('/atividades-campo/campos/lixeira', [\App\Http\Controllers\AtividadeCampoController::class, 'lixeiraCampos']);
    Route::post('/atividades-campo/campos/apagar', [\App\Http\Controllers\AtividadeCampoController::class, 'apagarCampo'])->middleware('throttle:30,1,campo');
    Route::post('/atividades-campo/campos/restaurar', [\App\Http\Controllers\AtividadeCampoController::class, 'restaurarCampo'])->middleware('throttle:30,1,campo');
    Route::post('/atividades-campo/campos/definitivo', [\App\Http\Controllers\AtividadeCampoController::class, 'apagarCampoDefinitivo'])->middleware('throttle:30,1,campo');
    Route::delete('/atividades-campo/{id}', [\App\Http\Controllers\AtividadeCampoController::class, 'apagar'])->middleware('throttle:30,1,campo');
    Route::post('/atividades-campo/{id}/restaurar', [\App\Http\Controllers\AtividadeCampoController::class, 'restaurar'])->middleware('throttle:30,1,campo');
    Route::delete('/atividades-campo/{id}/definitivo', [\App\Http\Controllers\AtividadeCampoController::class, 'apagarDefinitivo'])->middleware('throttle:30,1,campo');

    /* pedido de justificativa (19/10/2026): gestor pede pelo Rastreio, colaborador responde */
    Route::get('/justificativas', [JustificativaController::class, 'index']);
    Route::get('/justificativas/sino', [JustificativaController::class, 'sino']);
    Route::post('/justificativas', [JustificativaController::class, 'store'])->middleware('throttle:20,1,justificativa');
    Route::post('/justificativas/{id}/responder', [JustificativaController::class, 'responder'])->middleware('throttle:20,1,justificativa');
    Route::patch('/justificativas/{id}/visto', [JustificativaController::class, 'visto']);
    Route::delete('/justificativas/{id}', [JustificativaController::class, 'cancelar']);

    /* aviso para corrigir nota (24/10/2026): gestor/admin avisa o dono pelo quadro "O que falta corrigir" */
    Route::get('/avisos-correcao', [AvisoCorrecaoController::class, 'index']);
    Route::get('/avisos-correcao/sino', [AvisoCorrecaoController::class, 'sino']);
    Route::post('/avisos-correcao', [AvisoCorrecaoController::class, 'store'])->middleware('throttle:30,1,aviso-correcao');
    Route::patch('/avisos-correcao/{id}/visto', [AvisoCorrecaoController::class, 'visto']);

    /* "✓ conferido" (18/11/2026): gestor/admin marca nota e repasse já conferidos na ficha da Equipe */
    Route::get('/conferencias', [\App\Http\Controllers\ConferenciaController::class, 'index']);
    Route::get('/conferencias/faltam', [\App\Http\Controllers\ConferenciaController::class, 'faltam']);
    Route::put('/conferencias', [\App\Http\Controllers\ConferenciaController::class, 'salvar'])->middleware('throttle:120,1,conferencia');
    Route::put('/conferencias/lote', [\App\Http\Controllers\ConferenciaController::class, 'lote'])->middleware('throttle:20,1,conferencia-lote');

    Route::get('/cnpj/{cnpj}', [CnpjController::class, 'show']);
    Route::put('/cnpj/{cnpj}', [CnpjController::class, 'upsert']);
});
