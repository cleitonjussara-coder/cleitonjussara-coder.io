<?php

namespace App\Documentos\Http;

use App\Documentos\Arquivos;
use App\Documentos\Fluxo;
use App\Documentos\PdfAssinado;
use App\Documentos\Permissoes;
use App\Documentos\VerificadorGovbr;
use App\Documentos\Models\Documento;
use App\Http\Controllers\Controller;
use App\Models\Colaborador;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * Assinatura pelo gov.br (10/11/2026): o colaborador assina o PDF no gov.br e devolve o arquivo;
 * o servidor confere integridade, cadeia ICP-Brasil e CPF antes de aceitar.
 */
class AssinaturaController extends Controller
{
    /** POST /documentos/{id}/govbr (multipart, campo "arquivo") */
    public function govbr(Request $r, string $id, VerificadorGovbr $verificador, PdfAssinado $comprovante): JsonResponse
    {
        $doc = Documento::find($id);
        $linha = $doc ? Permissoes::destinatario($r->user(), $doc) : null;
        abort_unless($doc && $linha, 404, 'Documento não encontrado.');

        if ($doc->tipo !== 'contrato') {
            return response()->json(['message' => 'Este documento é de ciência: não precisa de assinatura.', 'errors' => ['tipo' => ['Este documento é de ciência: não precisa de assinatura.']]], 422);
        }
        Fluxo::exigirAberto($linha, $doc); // 409 antes de gastar a conferência

        $v = Validator::make($r->all(), ['arquivo' => ['required', 'file', 'max:10240']], [
            'arquivo.required' => 'Escolha o PDF assinado.',
            'arquivo.file' => 'Escolha o PDF assinado.',
            'arquivo.max' => 'O PDF passa de 10 MB.',
        ]);
        $bytes = '';
        $v->after(function ($v) use ($r, &$bytes) {
            $f = $r->file('arquivo');
            if ($f && $f->isValid()) {
                $bytes = (string) file_get_contents($f->getRealPath()); // lido uma vez só
                if (! str_starts_with($bytes, '%PDF-')) {
                    $v->errors()->add('arquivo', 'O arquivo precisa ser um PDF.');
                }
            }
        });
        $v->validate();

        /** @var Colaborador $u */
        $u = $r->user();
        $res = $verificador->verificar($bytes, Arquivos::bytes($doc->arquivo_original_path), (string) $u->cpf);
        if (! $res->ok) {
            Fluxo::registrar($linha, 'govbr_rejeitado', $r, ['motivo' => $res->motivo]);

            return response()->json(['message' => $res->motivo, 'errors' => ['arquivo' => [$res->motivo]]], 422);
        }

        /* caminho único por tentativa: quem perde a corrida não sobrescreve o arquivo de quem ganhou */
        $path = Arquivos::guardar('assinados/'.$doc->id.'/'.$linha->id, 'assinado-govbr-'.Str::uuid().'.pdf', $bytes);
        $hash = hash('sha256', $bytes);
        try {
            Fluxo::concluir($linha, 'assinado', 'govbr', $r, [
                'arquivo_assinado_path' => $path, 'hash_assinado' => $hash,
                'govbr_cpf' => $res->cpf, 'govbr_nome' => $res->nome, 'govbr_assinado_em' => $res->assinadoEm,
            ], 'assinado_govbr', ['hash' => $hash]);
        } catch (\Throwable $e) {
            try {
                Storage::disk('documentos')->delete($path); // só o arquivo desta tentativa
            } catch (\Throwable $ex) {
                Log::warning('Documentos: arquivo da tentativa não apagado', ['path' => $path, 'erro' => $ex->getMessage()]);
            }
            throw $e;
        }

        try {
            $comprovante->comprovante($linha->fresh()); // Tarefa 6; a assinatura já está gravada
        } catch (\Throwable $e) {
            Log::warning('Documentos: comprovante não gerado', ['destinatario' => $linha->id, 'erro' => $e->getMessage()]);
        }

        return response()->json(['situacao' => 'assinado', 'metodo' => 'govbr']);
    }
}
