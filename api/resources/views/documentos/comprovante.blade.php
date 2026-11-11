<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Comprovante de assinatura</title>
<style>
    @page { margin: 14mm 14mm 12mm 14mm; }
    body { font-family: 'DejaVu Sans', sans-serif; font-size: 8.5pt; color: #111; }
    h1 { font-size: 13pt; margin: 0 0 2mm 0; }
    .sub { color: #555; margin: 0 0 4mm 0; }
    table { width: 100%; border-collapse: collapse; }
    .dados td { padding: 1.2mm 0; vertical-align: top; }
    .dados td.r { width: 34mm; color: #555; }
    .hash { font-family: 'DejaVu Sans Mono', monospace; font-size: 7.5pt; word-wrap: break-word; }
    .aviso { margin: 2mm 0 4mm 0; padding: 2mm; border: 0.3mm solid #999; font-size: 8pt; }
    .eventos th, .eventos td { border-bottom: 0.2mm solid #ccc; padding: 1mm; text-align: left; vertical-align: top; font-size: 7.5pt; }
    .eventos th { background: #eee; }
    .ua { color: #555; font-size: 6.5pt; }
    .imagens td { vertical-align: top; padding-top: 3mm; }
    .imagens img.desenho { width: 60mm; height: 20mm; border: 0.3mm solid #ccc; }
    .imagens img.selfie { max-width: 40mm; max-height: 50mm; border: 0.3mm solid #ccc; }
    .rodape { margin-top: 4mm; color: #555; font-size: 7pt; }
</style>
</head>
<body>
<h1>Comprovante de assinatura</h1>
<p class="sub">Petermann &amp; Morais — módulo Documentos e Avisos</p>

<table class="dados">
    <tr><td class="r">Documento</td><td>{{ $titulo }}</td></tr>
    <tr><td class="r">Método</td><td>{{ $metodo }}</td></tr>
    <tr><td class="r">Assinante</td><td>{{ $nome }}@if ($cpf) — CPF {{ $cpf }}@endif</td></tr>
    @if ($concluidoEm)
        <tr><td class="r">Assinado em</td><td>{{ $concluidoEm }} (horário de Brasília)</td></tr>
    @endif
    <tr><td class="r">SHA-256 do original</td><td class="hash">{{ $hashOriginal }}</td></tr>
    <tr><td class="r">SHA-256 do assinado</td><td class="hash">
        @if ($hashAssinado)
            {{ $hashAssinado }}
        @elseif ($anexo)
            O hash deste arquivo assinado fica no comprovante separado e no registro do sistema.
        @else
            Não há arquivo assinado separado.
        @endif
    </td></tr>
    @if ($aceite)
        <tr><td class="r">Texto aceito</td><td>@if ($aceite['texto'])“{{ $aceite['texto'] }}”<br>@endif<span class="ua">versão {{ $aceite['versao'] }} · SHA-256 do texto</span> <span class="hash">{{ $aceite['sha256'] }}</span></td></tr>
    @endif
    @if ($carimbado === false)
        <tr><td class="r">Carimbo</td><td>O PDF original não pôde ser lido para o carimbo: este comprovante, com o desenho, é a prova da assinatura.</td></tr>
    @endif
</table>

<p class="aviso">A integridade se confere pelo hash SHA-256 acima. Um PDF pode receber atualização que muda o que aparece na tela; vale o hash, não a aparência.</p>

<table class="eventos">
    <tr><th style="width:24mm">Quando (Brasília)</th><th style="width:42mm">Evento</th><th style="width:26mm">IP</th><th>Aparelho</th></tr>
    @foreach ($eventos as $e)
        <tr>
            <td>{{ $e['quando'] }}</td>
            <td>{{ $e['evento'] }}@if ($e['local'])<br><span class="ua">local {{ $e['local'] }}</span>@endif</td>
            <td>{{ $e['ip'] }}</td>
            <td class="ua">{{ \Illuminate\Support\Str::limit((string) $e['aparelho'], 140) }}</td>
        </tr>
    @endforeach
</table>

@if ($desenho || $selfie)
    <table class="imagens">
        <tr>
            @if ($desenho)
                <td><div>Assinatura desenhada</div><img class="desenho" src="{{ $desenho }}" alt="assinatura"></td>
            @endif
            @if ($selfie)
                <td><div>Selfie no momento da assinatura</div><img class="selfie" src="{{ $selfie }}" alt="selfie"></td>
            @endif
        </tr>
    </table>
@endif

<p class="rodape">Comprovante gerado em {{ $geradoEm }} (horário de Brasília).</p>
</body>
</html>
