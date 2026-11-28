<?php

namespace App\Documentos;

use App\Documentos\Models\Documento;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/** Arquivos do módulo, no disco próprio "documentos" (privado). Quem baixa usa link assinado de curta duração. */
class Arquivos
{
    /** Guarda o PDF original do documento e devolve o caminho e o SHA-256. */
    public static function guardarOriginal(Documento $d, UploadedFile $f): array
    {
        $bytes = (string) file_get_contents($f->getRealPath());

        return [
            'path' => self::guardar('originais/'.$d->id, 'original.pdf', $bytes),
            'hash' => hash('sha256', $bytes),
        ];
    }

    /** Grava bytes em pasta/nome e devolve o caminho relativo ao disco. */
    public static function guardar(string $pasta, string $nome, string $bytes): string
    {
        $path = trim($pasta, '/').'/'.$nome;
        Storage::disk('documentos')->put($path, $bytes);

        return $path;
    }

    /** Link temporário (rota assinada documentos.arquivo.baixar). */
    public static function link(string $path, int $segundos = 300): string
    {
        return URL::temporarySignedRoute('documentos.arquivo.baixar', now()->addSeconds($segundos), ['path' => $path]);
    }

    public static function bytes(string $path): string
    {
        return (string) Storage::disk('documentos')->get($path);
    }
}
