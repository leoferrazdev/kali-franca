<?php
declare(strict_types=1);

header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');

function responder(int $status): void
{
    http_response_code($status);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    responder(405);
}

$tipo = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if ($tipo !== 'application/json') {
    responder(415);
}

$corpo = file_get_contents('php://input', false, null, 0, 4097);
if ($corpo === false || strlen($corpo) > 4096) {
    responder(413);
}

$dados = json_decode($corpo, true);
$nome = is_string($dados['nome'] ?? null) ? trim($dados['nome']) : '';
$email = is_string($dados['email'] ?? null) ? trim($dados['email']) : '';
$celular = is_string($dados['celular'] ?? null) ? $dados['celular'] : '';
$jaFez = $dados['jaFez'] ?? null;
$digitos = preg_replace('/\D/', '', $celular);

if ($nome === '' || strlen($nome) > 400 || strlen($email) > 254
    || !filter_var($email, FILTER_VALIDATE_EMAIL) || !is_bool($jaFez)
    || strlen($celular) > 24 || !preg_match('/^(?:55)?[1-9]\d9\d{8}$/D', $digitos)) {
    responder(422);
}

try {
    $curl = curl_init('https://membros.kalifranca.com.br/api/nova-eu/cadastros');
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $corpo,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Origin: https://kalifranca.com.br'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    responder($status === 204 ? 204 : 503);
} catch (Throwable $erro) {
    error_log('Nova Eu: falha ao registrar cadastro no Supabase');
    responder(503);
}