<?php
// api/descargar_evidencias.php — Descarga en bloque (ZIP) de Hojas de Conteo y Actas Electorales
// Filtrable por Tipo de Elección, Distrito, Local de Votación y Tipo de Documento (SOLO ADMIN)
if (session_status() === PHP_SESSION_NONE) session_start();
require_once __DIR__ . '/db.php';

if (!isset($_SESSION['user_id']) || strtoupper($_SESSION['rol'] ?? '') !== 'ADMIN') {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Acceso denegado. Solo el Administrador puede descargar evidencias en bloque.']);
    exit;
}

if (!class_exists('ZipArchive')) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'La extensión ZipArchive de PHP no está habilitada en el servidor. Use la opción Imprimir Bloque (PDF).']);
    exit;
}

$id_tipo  = isset($_GET['id_tipo_eleccion']) && $_GET['id_tipo_eleccion'] !== '' ? (int)$_GET['id_tipo_eleccion'] : 0;
$distrito = trim($_GET['distrito'] ?? '');
$local    = trim($_GET['local_votacion'] ?? '');
$docTipo  = trim($_GET['doc'] ?? 'ambos'); // ambos | hoja_conteo | acta

// Verificar que existan las columnas de fotos
try {
    $chk = $pdo->query("SHOW COLUMNS FROM acta_electoral LIKE 'foto_hoja_conteo'");
    if ($chk->rowCount() === 0) {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'Aún no hay fotografías registradas.']);
        exit;
    }
} catch (PDOException $e) {
    http_response_code(500);
    exit;
}

$where = ["(a.foto_hoja_conteo IS NOT NULL OR a.foto_acta IS NOT NULL)"];
$params = [];

if ($id_tipo > 0) {
    $where[] = "a.id_tipo_eleccion = ?";
    $params[] = $id_tipo;
}
if (!empty($distrito) && $distrito !== 'TODOS') {
    $where[] = "UPPER(IFNULL(u.distrito, '')) = UPPER(?)";
    $params[] = $distrito;
}
if (!empty($local) && $local !== 'TODOS') {
    $where[] = "UPPER(IFNULL(l.nombre_local, '')) = UPPER(?)";
    $params[] = $local;
}

$sql = "
    SELECT
        a.id_mesa,
        a.id_tipo_eleccion,
        a.foto_hoja_conteo,
        a.foto_acta,
        IFNULL(u.distrito, 'SIN_DISTRITO') AS distrito,
        IFNULL(l.nombre_local, 'SIN_LOCAL') AS local_votacion
    FROM acta_electoral a
    LEFT JOIN mesa_sufragio m ON a.id_mesa = m.id_mesa
    LEFT JOIN local_votacion l ON m.id_local = l.id_local
    LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
    WHERE " . implode(' AND ', $where) . "
    ORDER BY u.distrito ASC, l.nombre_local ASC, CAST(a.id_mesa AS UNSIGNED) ASC
";

$stmt = $pdo->prepare($sql);
$stmt->execute($params);
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

$rootDir = dirname(__DIR__) . '/';
$tmpZip = tempnam(sys_get_temp_dir(), 'evidencias_');
$zip = new ZipArchive();
if ($zip->open($tmpZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'No se pudo crear el archivo ZIP temporal.']);
    exit;
}

$countFiles = 0;
$sanitizeFolder = function (string $str): string {
    $s = preg_replace('/[^a-zA-Z0-9_-]+/', '_', trim($str));
    return trim($s, '_') ?: 'SIN_NOMBRE';
};

foreach ($rows as $r) {
    $distFolder = $sanitizeFolder($r['distrito']);
    $locFolder  = $sanitizeFolder($r['local_votacion']);
    $basePath   = $distFolder . '/' . $locFolder . '/';

    if (($docTipo === 'ambos' || $docTipo === 'hoja_conteo') && !empty($r['foto_hoja_conteo'])) {
        $fullPath = $rootDir . ltrim($r['foto_hoja_conteo'], '/');
        if (is_file($fullPath)) {
            $ext = pathinfo($fullPath, PATHINFO_EXTENSION) ?: 'jpg';
            $zip->addFile($fullPath, $basePath . "Mesa_{$r['id_mesa']}_t{$r['id_tipo_eleccion']}_hoja_conteo.{$ext}");
            $countFiles++;
        }
    }

    if (($docTipo === 'ambos' || $docTipo === 'acta') && !empty($r['foto_acta'])) {
        $fullPath = $rootDir . ltrim($r['foto_acta'], '/');
        if (is_file($fullPath)) {
            $ext = pathinfo($fullPath, PATHINFO_EXTENSION) ?: 'jpg';
            $zip->addFile($fullPath, $basePath . "Mesa_{$r['id_mesa']}_t{$r['id_tipo_eleccion']}_acta_electoral.{$ext}");
            $countFiles++;
        }
    }
}

$zip->close();

if ($countFiles === 0) {
    @unlink($tmpZip);
    http_response_code(404);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'No se encontraron archivos de imágenes para los filtros seleccionados.']);
    exit;
}

$nameParts = ['evidencias'];
if (!empty($distrito) && $distrito !== 'TODOS') $nameParts[] = $sanitizeFolder($distrito);
if (!empty($local) && $local !== 'TODOS')       $nameParts[] = $sanitizeFolder($local);
if ($docTipo !== 'ambos')                        $nameParts[] = $docTipo;
$zipFilename = implode('_', $nameParts) . '_' . date('Ymd_His') . '.zip';

header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="' . $zipFilename . '"');
header('Content-Length: ' . filesize($tmpZip));
header('Pragma: no-cache');
readfile($tmpZip);
@unlink($tmpZip);
exit;
?>
