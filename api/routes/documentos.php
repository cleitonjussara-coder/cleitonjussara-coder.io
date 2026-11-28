<?php

use App\Documentos\Http\AssinaturaController;
use App\Documentos\Http\AvisoGeralController;
use App\Documentos\Http\DocumentoController;
use App\Documentos\Http\FolhaController;
use App\Documentos\Http\LiberadoParaGestao;
use App\Http\Middleware\ExigeConfirmacao;
use App\Http\Middleware\SomenteLeitura;
use Illuminate\Support\Facades\Route;

/* Rotas do módulo Documentos e Avisos (prefixo /api/documentos, só com DOCUMENTOS_ATIVO ligado).
   Já chegam com auth:sanctum + ExigeConfirmacao + SomenteLeitura (AppServiceProvider). */

/* Download por link assinado: a assinatura é a autorização, então fica fora do login. */
Route::get('/arquivo/{path}', [DocumentoController::class, 'baixar'])
    ->where('path', '.+')
    ->withoutMiddleware(['auth:sanctum', ExigeConfirmacao::class, LiberadoParaGestao::class, SomenteLeitura::class])
    ->name('documentos.arquivo.baixar');

/* Avisos gerais: declarados antes de /{id} (que de todo modo só aceita UUID). */
Route::get('/avisos', [AvisoGeralController::class, 'index']);
Route::post('/avisos', [AvisoGeralController::class, 'store']);
Route::get('/avisos/{id}', [AvisoGeralController::class, 'show'])->whereUuid('id');
Route::post('/avisos/{id}/ciente', [AvisoGeralController::class, 'ciente'])->whereUuid('id');
Route::post('/avisos/{id}/lembrar', [AvisoGeralController::class, 'lembrar'])->whereUuid('id');
Route::post('/avisos/{id}/cancelar', [AvisoGeralController::class, 'cancelar'])->whereUuid('id');

/* Folha de pagamento por colaborador (28/11/2026): a pasta dentro de Arquivos. */
Route::get('/folha', [FolhaController::class, 'index']);
Route::post('/folha', [FolhaController::class, 'store']);
Route::get('/folha/zip', [FolhaController::class, 'zip']);
Route::post('/folha/{id}/restaurar', [FolhaController::class, 'restaurar'])->whereUuid('id');

Route::get('/', [DocumentoController::class, 'index']);
Route::post('/', [DocumentoController::class, 'store']);
Route::get('/{id}', [DocumentoController::class, 'show'])->whereUuid('id');
Route::get('/{id}/arquivo', [DocumentoController::class, 'arquivo'])->whereUuid('id');
Route::post('/{id}/ciente', [DocumentoController::class, 'ciente'])->whereUuid('id');
Route::post('/{id}/recusar', [DocumentoController::class, 'recusar'])->whereUuid('id');
Route::post('/{id}/lembrar', [DocumentoController::class, 'lembrar'])->whereUuid('id');
Route::post('/{id}/cancelar', [DocumentoController::class, 'cancelar'])->whereUuid('id');
Route::post('/{id}/govbr', [AssinaturaController::class, 'govbr'])->whereUuid('id')->middleware('throttle:10,60,documentos-govbr');
Route::post('/{id}/codigo', [AssinaturaController::class, 'codigo'])->whereUuid('id')->middleware('throttle:3,10,documentos-codigo');
Route::post('/{id}/assinar-app', [AssinaturaController::class, 'assinarApp'])->whereUuid('id')->middleware('throttle:10,1,documentos-assinar-app');
Route::get('/{id}/comprovante', [DocumentoController::class, 'comprovante'])->whereUuid('id');
