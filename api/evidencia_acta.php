<?php
// api/evidencia_acta.php — Subida de fotos de Hoja de Conteo y Acta Electoral
if (session_status() === PHP_SESSION_NONE) session_start();
require_once __DIR__ . '/db.php';

header('Content-Type: application/json');

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'No autorizado. Por favor, inicie sesión.']);
    exit;
}

if (($_SESSION['rol'] ?? '') === 'INVITADO') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Acceso denegado.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Método no permitido.']);
    exit;
}

if (empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    http_response_code(413);
    echo json_encode(['success' => false, 'message' => 'Las imágenes superan el tamaño máximo permitido por el servidor.']);
    exit;
}

define('EVIDENCIA_DIR', dirname(__DIR__) . '/uploads/actas/');
define('EVIDENCIA_URL', 'uploads/actas/');
define('MAX_EVIDENCIA_SIZE', 8 * 1024 * 1024); // 8 MB
define('ALLOWED_EVIDENCIA_MIME', ['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

if (!is_dir(EVIDENCIA_DIR)) {
    mkdir(EVIDENCIA_DIR, 0755, true);
    file_put_contents(
        EVIDENCIA_DIR . '.htaccess',
        "Options -Indexes\n<FilesMatch '\\.(php|php5|phtml|sh)$'>\n  Deny from all\n</FilesMatch>\n"
    );
}

/**
 * Asegura que existan las columnas foto_hoja_conteo y foto_acta en acta_electoral.
 */
function asegurarColumnasEvidencia(PDO $pdo): void {
    $cols = ['foto_hoja_conteo', 'foto_acta'];
    foreach ($cols as $col) {
        try {
            $stmt = $pdo->query("SHOW COLUMNS FROM acta_electoral LIKE '$col'");
            if ($stmt->rowCount() === 0) {
                $pdo->exec("ALTER TABLE acta_electoral ADD COLUMN `$col` VARCHAR(255) NULL");
            }
        } catch (PDOException $e) {
            // Ignorar si ya existe o no tiene permisos
        }
    }
}

$id_mesa = preg_replace('/[^a-zA-Z0-9_-]/', '', trim($_POST['id_mesa'] ?? ''));
$tipo_eleccion = (int)($_POST['tipo_eleccion'] ?? 1);

if (empty($id_mesa)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Número de mesa requerido.']);
    exit;
}

if (strtoupper($_SESSION['rol'] ?? '') === 'DIGITADOR' && !empty($_SESSION['id_mesa']) && $_SESSION['id_mesa'] !== $id_mesa) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => "Acceso denegado: solo puedes subir evidencia de tu mesa asignada (N° {$_SESSION['id_mesa']})."]);
    exit;
}

asegurarColumnasEvidencia($pdo);

$guardadas = [];
$errores = [];

$campos = [
    'foto_hoja_conteo' => 'hoja_conteo',
    'foto_acta'        => 'acta'
];

$esAdmin = (strtoupper($_SESSION['rol'] ?? '') === 'ADMIN');

// Consultar estado actual de fotos para evitar que un DIGITADOR sobrescriba una foto ya subida
$fotosActuales = ['foto_hoja_conteo' => null, 'foto_acta' => null];
try {
    $sqlCur = ($tipo_eleccion === 5)
        ? "SELECT foto_hoja_conteo, foto_acta FROM acta_electoral WHERE id_mesa = ? AND id_tipo_eleccion = 5 LIMIT 1"
        : "SELECT foto_hoja_conteo, foto_acta FROM acta_electoral WHERE id_mesa = ? AND id_tipo_eleccion IN (1,2,3,4) LIMIT 1";
    $stmtCur = $pdo->prepare($sqlCur);
    $stmtCur->execute([$id_mesa]);
    $curRow = $stmtCur->fetch();
    if ($curRow) {
        $fotosActuales['foto_hoja_conteo'] = $curRow['foto_hoja_conteo'] ?? null;
        $fotosActuales['foto_acta'] = $curRow['foto_acta'] ?? null;
    }
} catch (PDOException $e) {}

foreach ($campos as $field => $tag) {
    if (!isset($_FILES[$field]) || $_FILES[$field]['error'] === UPLOAD_ERR_NO_FILE) {
        continue;
    }

    if (!$esAdmin && !empty($fotosActuales[$field])) {
        $errores[] = "La foto de $tag ya fue subida. Solo el Administrador puede reemplazarla.";
        continue;
    }

    $file = $_FILES[$field];
    if ($file['error'] !== UPLOAD_ERR_OK) {
        $errores[] = "Error al subir $tag (código {$file['error']}).";
        continue;
    }

    if ($file['size'] > MAX_EVIDENCIA_SIZE) {
        $errores[] = "La imagen de $tag supera el límite de 8 MB.";
        continue;
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);
    if (!in_array($mime, ALLOWED_EVIDENCIA_MIME, true)) {
        $errores[] = "Formato inválido para $tag. Solo JPG, PNG o WEBP.";
        continue;
    }

    $extMap = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif'
    ];
    $ext = $extMap[$mime] ?? 'jpg';

    $filename = sprintf('mesa_%s_t%d_%s_%s.%s', $id_mesa, $tipo_eleccion, $tag, date('Ymd_His'), $ext);
    $destPath = EVIDENCIA_DIR . $filename;
    $relUrl   = EVIDENCIA_URL . $filename;

    if (move_uploaded_file($file['tmp_name'], $destPath)) {
        $guardadas[$field] = $relUrl;
    } else {
        $errores[] = "No se pudo guardar el archivo de $tag en el servidor.";
    }
}

if (!empty($errores)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => implode(' ', $errores)]);
    exit;
}

// Actualizar las actas correspondientes en la BD si ya existen
if (!empty($guardadas)) {
    try {
        $sets = [];
        $params = [];
        foreach ($guardadas as $col => $url) {
            $sets[] = "`$col` = ?";
            $params[] = $url;
        }
        $params[] = $id_mesa;

        if ($tipo_eleccion === 5) {
            $sql = "UPDATE acta_electoral SET " . implode(', ', $sets) . " WHERE id_mesa = ? AND id_tipo_eleccion = 5";
            $pdo->prepare($sql)->execute($params);
        } else {
            // Para actas múltiples (1..4) de la mesa
            $sql = "UPDATE acta_electoral SET " . implode(', ', $sets) . " WHERE id_mesa = ? AND id_tipo_eleccion IN (1,2,3,4)";
            $pdo->prepare($sql)->execute($params);
        }
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error al vincular evidencia: ' . $e->getMessage()]);
        exit;
    }
}

echo json_encode([
    'success' => true,
    'message' => 'Evidencia fotográfica guardada correctamente.',
    'data'    => $guardadas
]);
?>
