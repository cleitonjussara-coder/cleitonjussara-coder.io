<?php

namespace App\Http\Controllers;

use App\Models\Colaborador;
use App\Services\GoogleOAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Cadastro, login e senha — o que era o Supabase Auth.
 * Token de acesso: Sanctum (Bearer), guardado pelo app no aparelho.
 */
class AuthController extends Controller
{
    /* ── e-mail / senha ─────────────────────────────────────── */

    public function register(Request $r): JsonResponse
    {
        /* 04/11/2026: normaliza ANTES de validar. O unique compara sensível a maiúsculas: "FULANO@X" passava por ele e o
           INSERT em minúsculas estourava em 500. Só register tem isso; login, forgot e reset não usam unique. */
        if (is_string($r->input('email'))) {
            $r->merge(['email' => strtolower(trim($r->input('email')))]);
        }
        $d = $r->validate([
            'nome' => ['nullable', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:colaboradores,email'],
            'password' => ['required', 'string', 'min:8', 'max:200'],   // 04/11/2026: era 6; vale só para senha nova, quem já tem segue entrando
            'convite' => ['nullable', 'string', 'max:64'],   // link do gestor (21/09/2026): define o papel
        ]);

        /* Com convite, o papel vem do convite (contabilidade, p.ex.) e o
           convite é queimado; a validade é conferida ANTES de criar a conta. */
        $convite = null;
        if (! empty($d['convite'])) {
            $convite = \App\Models\Convite::where('token', $d['convite'])->first();
            abort_unless($convite && $convite->valido(), 422, 'Convite inválido, usado ou vencido — peça outro ao gestor');
        }

        /* 22/09/2026: TODO cadastro novo nasce pendente — inclusive o feito
           por link de convite ("de todos", decisão do Cleiton). Gestor e admin
           confirmam a entrada pela Equipe; até lá o token só abre a tela de
           espera (App\Http\Middleware\ExigeConfirmacao). */
        $user = Colaborador::create([
            'id' => (string) Str::uuid(),
            'nome' => trim($d['nome'] ?? '') ?: Str::before($d['email'], '@'),
            'email' => $d['email'],
            'password' => $d['password'],
            'role' => $convite?->role ?? 'colaborador',
        ] + (Colaborador::temConfirmacao() ? ['criado_via' => $convite ? 'convite' : 'livre', 'confirmado_em' => null] : []));
        if ($convite) {
            ConviteController::consumir($convite->token, $user);
        }
        ColaboradorController::avisarEntradaPendente($user);

        return $this->sessao($user, 201);
    }

    public function login(Request $r): JsonResponse
    {
        $d = $r->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = Colaborador::where('email', strtolower(trim($d['email'])))->first();
        if (! $user || ! $user->password || ! Hash::check($d['password'], $user->password)) {
            /* Mensagem única de propósito: não revela se o e-mail existe. */
            throw ValidationException::withMessages(['email' => 'E-mail ou senha incorretos']);
        }
        /* 10/11/2026 (auditoria, item 8): só depois da senha certa — antes, quem sabia só o e-mail
           descobria que a pessoa já trabalhou na empresa */
        if (! $user->ativo) {
            throw ValidationException::withMessages(['email' => 'Conta desativada. Fale com o gestor ou o administrador.']);
        }

        /* Hash antigo do Supabase ($2a$10$…): o PHP valida igual, mas
           aproveita para regravar no custo atual. */
        if (Hash::needsRehash($user->password)) {
            $user->forceFill(['password' => $d['password']])->save();
        }

        return $this->sessao($user);
    }

    public function logout(Request $r): JsonResponse
    {
        $r->user()?->currentAccessToken()?->delete();

        return response()->json(['ok' => true]);
    }

    public function me(Request $r): JsonResponse
    {
        /* desativado com token ainda no aparelho: derruba a sessão */
        if (! $r->user()->ativo) {
            $r->user()->tokens()->delete();
            abort(401, 'Conta desativada');
        }

        return $this->usuarioComModulos($r->user());
    }

    /** O mesmo formato do /me (13/11/2026): quem devolve o usuário sem `documentos` faz o menu sumir no app. */
    private function usuarioComModulos(\App\Models\Colaborador $u): JsonResponse
    {
        return response()->json(array_merge($u->toArray(), [
            'documentos' => ['ativo' => (bool) config('documentos.ativo'), 'liberado_para' => config('documentos.liberado_para')],
        ]));
    }

    public function updateMe(Request $r): JsonResponse
    {
        $d = $r->validate(['nome' => ['required', 'string', 'max:120']]);
        $r->user()->update(['nome' => trim($d['nome'])]);

        return $this->usuarioComModulos($r->user()->fresh());
    }

    /** POST /me/foto (multipart file) — foto do perfil; DELETE /me/foto remove. */
    public function fotoPerfil(Request $r, \App\Services\FotoStorage $fotos): JsonResponse
    {
        $u = $r->user();
        $r->validate(['file' => ['required', 'file', 'image', 'max:'.config('petermann.foto_max_kb')]]);
        $path = $fotos->salvarPara($u->id, 'perfil', $r->file('file'), $r->input('ext'));
        $u->forceFill(['foto_path' => $path])->save();

        return $this->usuarioComModulos($u->fresh());
    }

    public function removerFotoPerfil(Request $r, \App\Services\FotoStorage $fotos): JsonResponse
    {
        $u = $r->user();
        $fotos->apagarVersoesDe($u->id, 'perfil');
        $u->forceFill(['foto_path' => null])->save();

        return $this->usuarioComModulos($u->fresh());
    }

    /* ── recuperação de senha ───────────────────────────────── */

    public function forgot(Request $r): JsonResponse
    {
        $d = $r->validate(['email' => ['required', 'email']]);
        try {
            Password::sendResetLink(['email' => strtolower($d['email'])]);
        } catch (Throwable $e) {
            Log::warning('reset de senha: '.$e->getMessage());
        }

        /* Resposta genérica sempre: dizer "não cadastrado" revelaria quem
           tem conta para qualquer um que digite endereços na tela. */
        return response()->json(['ok' => true]);
    }

    public function reset(Request $r): JsonResponse
    {
        $d = $r->validate([
            'email' => ['required', 'email'],
            'token' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'max:200'],
        ]);

        $status = Password::reset(
            ['email' => strtolower($d['email']), 'token' => $d['token'], 'password' => $d['password']],
            function (Colaborador $user, string $password) {
                $user->forceFill(['password' => $password])->save();
                $user->tokens()->delete();          // derruba as sessões antigas
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => 'O link expirou ou já foi usado — peça outro.']);
        }

        return response()->json(['ok' => true]);
    }

    /* ── Google ─────────────────────────────────────────────── */

    public function googleRedirect(Request $r, GoogleOAuth $g): RedirectResponse
    {
        if (! $g->configurado()) {
            /* Volta para o app com o erro: é uma navegação do navegador, não
               um fetch — um JSON aqui deixaria a pessoa presa nesta página. */
            return redirect()->away(config('petermann.front_url').'/#auth_error=indisponivel');
        }
        $url = $g->urlDeAutorizacao(
            route('auth.google.callback'),
            $r->boolean('drive'),
            $r->string('hint')->toString() ?: null,
        );

        return redirect()->away($url);
    }

    public function googleCallback(Request $r, GoogleOAuth $g): RedirectResponse
    {
        $front = config('petermann.front_url').'/';
        $state = $g->lerState($r->query('state'));

        if (! $state || $r->query('error') || ! $r->query('code')) {
            $motivo = $r->query('error') === 'access_denied' ? 'cancelado' : 'invalido';
            if (! empty($state['backup'])) {
                return redirect()->away($front.'#drive_backup='.$motivo);
            }

            return redirect()->away($front.'#auth_error='.$motivo);
        }

        /* Autorização do backup no Drive (21/09/2026): não é login — só guarda
           o refresh_token para o cron e volta ao Perfil. O uid do state é de
           quem clicou — gestor ou admin (22/09/2026) — e a URL só sai por
           /backup/drive/url, que é autenticada. */
        if (! empty($state['backup'])) {
            try {
                $adm = Colaborador::find($state['uid'] ?? '');
                abort_unless($adm?->manutencao(), 403);
                $tok = $g->trocarCode($r->query('code'), route('auth.google.callback'));
                if (empty($tok['refresh_token'])) {
                    throw new \RuntimeException('Google não devolveu refresh_token');
                }
                /* A tela do Google deixa DESMARCAR a permissão do Drive: o token sai
                   válido, mas sem drive.file, e gravá-lo por cima do que funcionava
                   deixava o cartão "ligada" com "insufficient authentication scopes"
                   (15/10/2026). Sem a permissão não conecta e a conexão atual fica. */
                if (! str_contains((string) ($tok['scope'] ?? ''), \App\Services\DriveBackup::SCOPE)) {
                    Log::warning('drive backup: Google não concedeu a permissão do Drive', ['quem' => $adm->email, 'scope' => $tok['scope'] ?? '']);
                    app(\App\Services\DriveBackup::class)->registrarErro('A permissão do Drive não foi marcada na tela do Google — conecte de novo e marque a caixa do Drive.');

                    return redirect()->away($front.'#drive_backup=sem_permissao');
                }
                $info = $g->userInfo($tok['access_token']);
                app(\App\Services\DriveBackup::class)->conectar($tok['refresh_token'], strtolower($info['email']));
                Log::info('drive backup conectado', ['quem' => $adm->email, 'papel' => $adm->role, 'conta' => $info['email']]);

                return redirect()->away($front.'#drive_backup=ok');
            } catch (Throwable $e) {
                Log::warning('drive backup callback: '.$e->getMessage());

                return redirect()->away($front.'#drive_backup=google');
            }
        }

        try {
            $tok = $g->trocarCode($r->query('code'), route('auth.google.callback'));
            $info = $g->userInfo($tok['access_token']);
        } catch (Throwable $e) {
            Log::warning('google callback: '.$e->getMessage());

            return redirect()->away($front.'#auth_error=google');
        }

        /* 10/11/2026 (auditoria, item 9): a conta é ligada pelo e-mail, então ele precisa ser verificado pelo Google */
        $verificado = $info['email_verified'] ?? false;
        if ($verificado !== true && $verificado !== 'true') {
            Log::warning('google callback: e-mail não verificado', ['email' => $info['email'] ?? null]);

            return redirect()->away($front.'#auth_error=google');
        }
        $email = strtolower($info['email']);
        $user = Colaborador::where('google_id', $info['sub'])->first()
            ?? Colaborador::where('email', $email)->first();

        if (! $user) {
            /* Primeiro acesso pelo Google: cria o perfil (era o gatilho
               handle_new_user), nome vindo do Google ou do e-mail. */
            $user = Colaborador::create([
                'id' => (string) Str::uuid(),
                'nome' => trim($info['name'] ?? '') ?: Str::before($email, '@'),
                'email' => $email,
                'google_id' => $info['sub'],
                'email_verified_at' => now(),
            ] + (Colaborador::temConfirmacao() ? ['criado_via' => 'google', 'confirmado_em' => null] : []));
            ColaboradorController::avisarEntradaPendente($user);
        } elseif (! $user->google_id) {
            $user->forceFill(['google_id' => $info['sub'], 'email_verified_at' => $user->email_verified_at ?? now()])->save();
        }
        if (! $user->ativo) {
            return redirect()->away($front.'#auth_error=desativada');
        }

        $frag = [
            'token' => $user->createToken('google')->plainTextToken,
        ];
        /* Token do Google só vai ao app se o escopo do Drive foi pedido e
           concedido: é o que deixa gestor/admin entrar já com o Drive ligado. */
        $driveOk = ! $user->soLeitura() && ! empty($state['drive']) && str_contains($tok['scope'] ?? '', 'auth/drive');
        if ($driveOk) {
            $frag['google_token'] = $tok['access_token'];
            $frag['google_exp'] = time() + (int) ($tok['expires_in'] ?? 3300);
        }
        /* sem segredos: só para saber por que o Drive não veio (16/09/2026) */
        Log::info('google callback', ['email' => $email, 'drive_pedido' => ! empty($state['drive']), 'drive_concedido' => $driveOk, 'scope' => $tok['scope'] ?? '']);

        return redirect()->away($front.'#'.http_build_query($frag));
    }

    /* ── helpers ────────────────────────────────────────────── */

    private function sessao(Colaborador $user, int $status = 200): JsonResponse
    {
        return response()->json([
            'token' => $user->createToken('app')->plainTextToken,
            'user' => $user,
        ], $status);
    }
}
