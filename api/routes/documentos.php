<?php

use Illuminate\Support\Facades\Route;

/* Rotas do módulo Documentos e Avisos (prefixo /api/documentos, só com DOCUMENTOS_ATIVO ligado).
   Provisória: a Tarefa 2 troca esta rota por um controller. */
Route::get('/', fn () => response()->json(['documentos' => []]));
