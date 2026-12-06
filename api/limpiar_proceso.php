<?php
session_start();
require_once 'db.php';

// Validar si el usuario tiene sesión activa
if (!isset($_SESSION['user_id'])) {
    echo json_encode(['success' => false, 'message' => 'No autorizado.']);
    exit;
}

// Validar que el rol sea exactamente ADMIN
if (($_SESSION['rol'] ?? '') !== 'ADMIN') {
    echo json_encode(['success' => false, 'message' => 'Acceso denegado. Solo los administradores pueden limpiar el proceso.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'message' => 'Método no permitido.']);
    exit;
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true) ?? [];
$modo = $body['modo'] ?? ($_POST['modo'] ?? 'todo');

try {
    // Iniciar transacción de seguridad
    $pdo->beginTransaction();

    if ($modo === 'segunda_vuelta') {
        // Eliminar únicamente actas, votos y auditoría de Segunda Vuelta (id_tipo_eleccion = 5)
        $pdo->query("DELETE au FROM auditoria_acta au INNER JOIN acta_electoral a ON au.id_acta = a.id_acta WHERE a.id_tipo_eleccion = 5");
        $pdo->query("DELETE vr FROM voto_resultado vr INNER JOIN acta_electoral a ON vr.id_acta = a.id_acta WHERE a.id_tipo_eleccion = 5");
        $pdo->query("DELETE FROM acta_electoral WHERE id_tipo_eleccion = 5");

        if ($pdo->inTransaction()) {
            $pdo->commit();
        }

        // Limpiar fotos de Segunda Vuelta (t5)
        $actasDir = dirname(__DIR__) . '/uploads/actas/';
        if (is_dir($actasDir)) {
            foreach (glob($actasDir . '*_t5_*') as $file) {
                if (is_file($file)) @unlink($file);
            }
        }

        echo json_encode(['success' => true, 'message' => 'Elecciones Regionales Segunda Vuelta reiniciadas correctamente.']);
        exit;
    }

    // Eliminar datos de las tablas relacionadas a resultados (todo el proceso)
    // Se elimina en orden para respetar llaves foráneas
    $pdo->query("DELETE FROM auditoria_acta");
    $pdo->query("DELETE FROM voto_resultado");
    $pdo->query("DELETE FROM acta_electoral");

    if ($pdo->inTransaction()) {
        $pdo->commit();
    }
    
    // Intentar reiniciar auto-incrementos DESPUÉS del commit (ALTER causa commit implícito)
    try {
        $pdo->query("ALTER TABLE auditoria_acta AUTO_INCREMENT = 1");
        $pdo->query("ALTER TABLE voto_resultado AUTO_INCREMENT = 1");
    } catch(Throwable $e) {
        // Ignorar error de ALTER (posiblemente falta de permisos en el hosting)
    }

    // Limpiar fotos de evidencia subidas
    $actasDir = dirname(__DIR__) . '/uploads/actas/';
    if (is_dir($actasDir)) {
        foreach (glob($actasDir . 'mesa_*') as $file) {
            if (is_file($file)) @unlink($file);
        }
    }

    echo json_encode(['success' => true, 'message' => 'Proceso electoral limpiado correctamente.']);

} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    echo json_encode(['success' => false, 'message' => 'Error BD: ' . $e->getMessage()]);
}
?>
