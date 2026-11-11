<?php

use App\Documentos\Http\DocumentoController;
use App\Http\Middleware\ExigeConfirmacao;
use App\Http\Middleware\SomenteLeitura;
use Illuminate\Support\Facades\Route;

/* Rotas do módulo Documentos e Avisos (prefixo /api/documentos, só com DOCUMENTOS_ATIVO ligado).
   Já chegam com auth:sanctum + ExigeConfirmacao + SomenteLeitura (AppServiceProvider). */

/* Download por link assinado: a assinatura é a autorização, então fica fora do login. */
Route::get('/arquivo/{path}', [DocumentoController::class, 'baixar'])
    ->where('path', '.+')
    ->withoutMiddleware(['auth:sanctum', ExigeConfirmacao::class, SomenteLeitura::class])
    ->name('documentos.arquivo.baixar');

Route::get('/', [DocumentoController::class, 'index']);
Route::post('/', [DocumentoController::class, 'store']);
Route::get('/{id}', [DocumentoController::class, 'show'])->whereUuid('id');
