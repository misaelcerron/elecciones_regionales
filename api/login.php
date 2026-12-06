<?php
session_start();
require_once 'db.php';

$json = file_get_contents('php://input');
$data = json_decode($json, true);

if (!$data) {
    echo json_encode(['success' => false, 'message' => 'Datos inválidos.']);
    exit;
}

$username = trim($data['username'] ?? '');
$password = trim($data['password'] ?? '');

try {
    $stmt = $pdo->prepare("SELECT id, username, password_hash, rol, id_mesa FROM usuarios WHERE username = ?");
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    // Si aún no se creó digitador_general desde el panel, crearlo automáticamente con digitador@
    if (!$user && $username === 'digitador_general' && $password === 'digitador@') {
        $hashGen = password_hash('digitador@', PASSWORD_DEFAULT);
        $pdo->prepare("INSERT IGNORE INTO usuarios (username, password_hash, rol, id_mesa) VALUES ('digitador_general', ?, 'DIGITADOR', NULL)")
            ->execute([$hashGen]);
        $stmt->execute([$username]);
        $user = $stmt->fetch();
    }

    $isPasswordValid = $user && (
        password_verify($password, $user['password_hash']) ||
        ($user['username'] === 'invitado' && ($password === 'invitado' || $password === 'invitado123'))
    );

    if ($user && $isPasswordValid) {
        // Login correcto
        $rol = $user['rol'];
        if ($rol === 'OPERADOR') $rol = 'DIGITADOR';

        $_SESSION['user_id'] = $user['id'];
        $_SESSION['username'] = $user['username'];
        $_SESSION['rol'] = $rol;
        $_SESSION['id_mesa'] = $user['id_mesa'] ?? null;

        // Redirección inteligente por rol:
        // DIGITADOR -> Solo ingreso de votos (segunda_vuelta.html / index.html)
        // INVITADO  -> Solo visualización de estadísticas (dashboard.html)
        // ADMIN     -> Panel principal (dashboard.html)
        $redirect = 'dashboard.html';
        if ($rol === 'DIGITADOR') {
            $redirect = !empty($_SESSION['id_mesa']) ? 'segunda_vuelta.html' : 'index.html';
        }

        echo json_encode([
            'success' => true,
            'redirect' => $redirect,
            'rol' => $rol,
            'username' => $user['username'],
            'id_mesa' => $_SESSION['id_mesa']
        ]);
    } else {
        echo json_encode(['success' => false, 'message' => 'Usuario o contraseña incorrectos.']);
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'message' => 'Error de servidor.']);
}
?>
