<?php

namespace App\Documentos;

use App\Documentos\Http\DocumentoController;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Models\DocumentoEvento;
use Dompdf\Dompdf;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\StreamReader;
use Throwable;

/**
 * PDFs da conclusão (10/11/2026):
 * - carimbo: cópia do original com o desenho da assinatura no rodapé da última página (método app);
 * - comprovante: uma página com título, hashes, método, nome, CPF mascarado e linha do tempo.
 * O original nunca é alterado. No gov.br o assinado também não (quebraria a assinatura):
 * o comprovante fica num arquivo separado.
 */
class PdfAssinado
{
    /** Carimbo: 60 mm × 20 mm, à direita, com nome, CPF e data/hora logo abaixo. */
    private const LARGURA = 60;

    private const ALTURA = 20;

    private const MARGEM = 10;

    /**
     * Cópia do original com o desenho na última página.
     * Devolve null se o FPDI gratuito não ler o PDF (tabela de referências comprimida, por exemplo).
     *
     * @param  array{nome?:string, cpf?:string, data?:string}  $dados
     */
    public function carimbar(string $original, string $desenhoPng, array $dados): ?string
    {
        $tmp = null;
        try {
            $pdf = new Fpdi('P', 'mm');
            $pdf->SetAutoPageBreak(false);
            $paginas = $pdf->setSourceFile(StreamReader::createByString($original));
            if ($paginas < 1) {
                return null;
            }
            $tmp = $this->pngPlano($desenhoPng);

            for ($i = 1; $i <= $paginas; $i++) {
                $tpl = $pdf->importPage($i);
                $t = $pdf->getTemplateSize($tpl);
                $pdf->AddPage($t['orientation'], [$t['width'], $t['height']]);
                $pdf->useTemplate($tpl, 0, 0, $t['width'], $t['height']);

                if ($i === $paginas) {
                    $x = $t['width'] - self::LARGURA - self::MARGEM;
                    $y = $t['height'] - self::ALTURA - self::MARGEM - 9; // 3 linhas de texto abaixo
                    $pdf->Image($tmp, $x, $y, self::LARGURA, self::ALTURA, 'PNG');
                    $pdf->SetFont('Helvetica', '', 6.5);
                    $pdf->SetTextColor(0, 0, 0);
                    $pdf->SetXY($x, $y + self::ALTURA);
                    foreach ([
                        (string) ($dados['nome'] ?? ''),
                        'CPF '.(string) ($dados['cpf'] ?? ''),
                        'Assinado pelo app em '.(string) ($dados['data'] ?? ''),
                    ] as $linha) {
                        $pdf->SetX($x);
                        $pdf->Cell(self::LARGURA, 3, $this->latin1($linha), 0, 2, 'C');
                    }
                }
            }

            return $pdf->Output('S');
        } catch (Throwable $e) {
            Log::info('Documentos: PDF não carimbado (o FPDI não leu o original)', ['erro' => $e->getMessage()]);

            return null;
        } finally {
            if ($tmp) {
                @unlink($tmp);
            }
        }
    }

    /** Junta PDFs na ordem dada (o carimbado e o comprovante), importando as páginas de cada um. */
    public function juntar(string ...$partes): string
    {
        $pdf = new Fpdi('P', 'mm');
        $pdf->SetAutoPageBreak(false);
        foreach ($partes as $parte) {
            $n = $pdf->setSourceFile(StreamReader::createByString($parte));
            for ($i = 1; $i <= $n; $i++) {
                $tpl = $pdf->importPage($i);
                $t = $pdf->getTemplateSize($tpl);
                $pdf->AddPage($t['orientation'], [$t['width'], $t['height']]);
                $pdf->useTemplate($tpl, 0, 0, $t['width'], $t['height']);
            }
        }

        return $pdf->Output('S');
    }

    /** Gera o comprovante com o estado gravado, guarda em comprovante_path e devolve o caminho. */
    public function comprovante(DocumentoDestinatario $d): string
    {
        $bytes = $this->gerar($d);
        $path = Arquivos::guardar('assinados/'.$d->documento_id.'/'.$d->id, 'comprovante-'.Str::uuid().'.pdf', $bytes);
        $d->forceFill(['comprovante_path' => $path])->save();

        return $path;
    }

    /**
     * Bytes do comprovante. Com $desenho/$selfie (bytes), usa estes no lugar dos guardados:
     * é a cópia que vai anexada ao fim do PDF carimbado, gerada antes da conclusão ser gravada.
     */
    public function gerar(DocumentoDestinatario $d, ?string $desenho = null, ?string $selfie = null, bool $anexo = false, ?array $aceite = null): string
    {
        $doc = $d->documento()->first();
        $col = $d->colaborador()->first();
        $desenho ??= $d->assinatura_desenho_path ? $this->lerOuNull($d->assinatura_desenho_path) : null;
        $selfie ??= $d->selfie_path ? $this->lerOuNull($d->selfie_path) : null;

        $eventos = DocumentoEvento::where('destinatario_id', $d->id)->orderBy('ocorrido_em')->orderBy('created_at')->get()
            ->map(fn (DocumentoEvento $e) => [
                'quando' => $e->ocorrido_em?->format('d/m/Y H:i'),
                'evento' => self::NOMES_EVENTO[$e->evento] ?? $e->evento,
                'ip' => $e->ip,
                'aparelho' => $e->user_agent,
                'local' => $e->latitude !== null ? round((float) $e->latitude, 5).', '.round((float) $e->longitude, 5) : null,
            ])->all();

        /* texto aceito na assinatura pelo app: vem do evento assinado_app (ou, na cópia anexada, ainda antes de gravá-lo) */
        if ($aceite === null && $d->metodo === 'app') {
            $det = DocumentoEvento::where('destinatario_id', $d->id)->where('evento', 'assinado_app')->latest('ocorrido_em')->first()?->detalhes;
            $aceite = is_array($det) && isset($det['aceite_versao']) ? $det : null;
        }
        $aceiteTela = $aceite ? [
            'versao' => (string) $aceite['aceite_versao'],
            'sha256' => (string) ($aceite['aceite_sha256'] ?? ''),
            /* o texto só é repetido quando é o da versão vigente (o hash prova qual foi) */
            'texto' => $aceite['aceite_versao'] === Aceite::versao() ? Aceite::texto() : null,
        ] : null;

        $html = view('documentos.comprovante', [
            'aceite' => $aceiteTela,
            'titulo' => (string) $doc?->titulo,
            'hashOriginal' => (string) $doc?->hash_original,
            'hashAssinado' => $d->hash_assinado,
            'anexo' => $anexo,
            'metodo' => match ($d->metodo) {
                'govbr' => 'Assinatura digital pelo gov.br',
                'app' => 'Assinatura pelo app (código por e-mail, desenho e selfie)',
                'ciencia' => 'Ciência pelo app',
                default => (string) $d->metodo,
            },
            'carimbado' => $d->metodo === 'app' ? (bool) $d->carimbado : null,
            'nome' => (string) $col?->nome,
            'cpf' => DocumentoController::mascararCpf($d->metodo === 'govbr' && $d->govbr_cpf ? $d->govbr_cpf : $col?->cpf),
            'concluidoEm' => $d->concluido_em?->format('d/m/Y H:i'),
            'eventos' => $eventos,
            'desenho' => $desenho !== null ? $this->dataUriDesenho($desenho) : null,
            'selfie' => $selfie !== null ? $this->dataUriSelfie($selfie) : null,
            'geradoEm' => now('America/Sao_Paulo')->format('d/m/Y H:i'),
        ])->render();

        $pdf = new Dompdf(['isRemoteEnabled' => false, 'defaultFont' => 'DejaVu Sans']);
        $pdf->loadHtml($html, 'UTF-8');
        $pdf->setPaper('A4');
        $pdf->render();

        return (string) $pdf->output();
    }

    private const NOMES_EVENTO = [
        'visualizado' => 'Abriu o documento',
        'codigo_enviado' => 'Código enviado por e-mail',
        'assinado' => 'Assinado',
        'assinado_app' => 'Assinatura pelo app gravada',
        'assinado_govbr' => 'PDF assinado no gov.br conferido',
        'govbr_rejeitado' => 'PDF do gov.br recusado na conferência',
        'ciente' => 'Ciência registrada',
        'recusado' => 'Recusado',
        'lembrete' => 'Lembrete enviado',
        'cancelado' => 'Documento cancelado',
    ];

    private function lerOuNull(string $path): ?string
    {
        try {
            return Arquivos::bytes($path);
        } catch (Throwable) {
            return null;
        }
    }

    /** Desenho achatado sobre branco, como PNG simples (sem entrelaçamento nem transparência). */
    private function pngBytesPlano(string $png): string
    {
        $img = @imagecreatefromstring($png);
        if (! $img) {
            throw new \RuntimeException('Desenho ilegível.');
        }
        $w = imagesx($img);
        $h = imagesy($img);
        $fundo = imagecreatetruecolor($w, $h);
        imagefill($fundo, 0, 0, imagecolorallocate($fundo, 255, 255, 255));
        imagecopy($fundo, $img, 0, 0, 0, 0, $w, $h);
        imageinterlace($fundo, false);
        ob_start();
        imagepng($fundo);
        $out = (string) ob_get_clean();
        imagedestroy($img);
        imagedestroy($fundo);

        return $out;
    }

    /** O FPDF lê imagem de arquivo: grava o desenho achatado num temporário. */
    private function pngPlano(string $png): string
    {
        $tmp = tempnam(sys_get_temp_dir(), 'desenho');
        file_put_contents($tmp, $this->pngBytesPlano($png));

        return $tmp;
    }

    private function dataUriDesenho(string $png): ?string
    {
        try {
            return 'data:image/png;base64,'.base64_encode($this->pngBytesPlano($png));
        } catch (Throwable) {
            return null;
        }
    }

    /** Selfie reduzida (até 480 px) em JPEG: o comprovante fica leve. */
    private function dataUriSelfie(string $bytes): ?string
    {
        $img = @imagecreatefromstring($bytes);
        if (! $img) {
            return null;
        }
        $w = imagesx($img);
        $h = imagesy($img);
        $f = min(1, 480 / max($w, $h));
        $nw = max(1, (int) round($w * $f));
        $nh = max(1, (int) round($h * $f));
        $out = imagecreatetruecolor($nw, $nh);
        imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255));
        imagecopyresampled($out, $img, 0, 0, 0, 0, $nw, $nh, $w, $h);
        ob_start();
        imagejpeg($out, null, 80);
        $jpg = (string) ob_get_clean();
        imagedestroy($img);
        imagedestroy($out);

        return 'data:image/jpeg;base64,'.base64_encode($jpg);
    }

    /** As fontes padrão do FPDF são Latin-1 (Windows-1252). */
    private function latin1(string $s): string
    {
        return (string) mb_convert_encoding($s, 'Windows-1252', 'UTF-8');
    }
}
