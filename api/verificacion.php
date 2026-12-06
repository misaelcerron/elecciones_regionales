<?php
// api/verificacion.php — Consola de Verificación y Auditoría de Actas (SOLO ADMIN)
if (session_status() === PHP_SESSION_NONE) session_start();
require_once __DIR__ . '/db.php';

header('Content-Type: application/json');

if (!isset($_SESSION['user_id']) || strtoupper($_SESSION['rol'] ?? '') !== 'ADMIN') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Acceso denegado. Solo el Administrador puede acceder a Verificación.']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
if ($method === 'POST' && empty($action)) {
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $action = $body['action'] ?? '';
}

switch ($action) {
    case 'list':
        listarActasParaVerificar();
        break;
    case 'detail':
        detalleActa();
        break;
    case 'aprobar':
        aprobarActa();
        break;
    case 'corregir':
        corregirActa();
        break;
    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Acción no reconocida.']);
}

function hasFotoColumns(PDO $pdo): bool {
    try {
        $stmt = $pdo->query("SHOW COLUMNS FROM acta_electoral LIKE 'foto_hoja_conteo'");
        return $stmt->rowCount() > 0;
    } catch (PDOException $e) {
        return false;
    }
}

function listarActasParaVerificar() {
    global $pdo;
    $id_tipo = isset($_GET['id_tipo_eleccion']) && $_GET['id_tipo_eleccion'] !== '' ? (int)$_GET['id_tipo_eleccion'] : 0;
    $estado  = trim($_GET['estado'] ?? '');

    $hasFotos = hasFotoColumns($pdo);
    $fotoCols = $hasFotos ? "a.foto_hoja_conteo, a.foto_acta," : "NULL AS foto_hoja_conteo, NULL AS foto_acta,";

    $where = [];
    $params = [];
    if ($id_tipo > 0) {
        $where[] = "a.id_tipo_eleccion = ?";
        $params[] = $id_tipo;
    }
    if (!empty($estado) && $estado !== 'TODOS') {
        $where[] = "a.estado = ?";
        $params[] = $estado;
    }
    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    try {
        $sql = "
            SELECT
                a.id_acta,
                a.id_mesa,
                a.id_tipo_eleccion,
                IFNULL(te.nombre, CONCAT('Tipo ', a.id_tipo_eleccion)) AS tipo_nombre,
                a.estado,
                a.total_ciudadanos_votaron,
                a.votos_blancos,
                a.votos_nulos,
                a.votos_impugnados,
                $fotoCols
                a.updated_at,
                m.electores_habiles,
                IFNULL(u.distrito, '') AS distrito,
                IFNULL(l.nombre_local, '') AS local_votacion
            FROM acta_electoral a
            LEFT JOIN tipo_eleccion te ON a.id_tipo_eleccion = te.id_tipo_eleccion
            LEFT JOIN mesa_sufragio m ON a.id_mesa = m.id_mesa
            LEFT JOIN local_votacion l ON m.id_local = l.id_local
            LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
            $whereSql
            ORDER BY a.updated_at DESC, a.id_mesa ASC
        ";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode(['success' => true, 'data' => $stmt->fetchAll()]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => $e->getMessage()]);
    }
}

function detalleActa() {
    global $pdo;
    $id_acta = trim($_GET['id_acta'] ?? '');
    if (empty($id_acta)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'id_acta requerido.']);
        return;
    }

    $hasFotos = hasFotoColumns($pdo);
    $fotoCols = $hasFotos ? "a.foto_hoja_conteo, a.foto_acta," : "NULL AS foto_hoja_conteo, NULL AS foto_acta,";

    try {
        $sql = "
            SELECT
                a.id_acta, a.id_mesa, a.id_tipo_eleccion, a.estado,
                a.total_ciudadanos_votaron, a.votos_blancos, a.votos_nulos, a.votos_impugnados,
                $fotoCols
                m.electores_habiles,
                IFNULL(u.distrito, '') AS distrito,
                IFNULL(l.nombre_local, '') AS local_votacion
            FROM acta_electoral a
            LEFT JOIN mesa_sufragio m ON a.id_mesa = m.id_mesa
            LEFT JOIN local_votacion l ON m.id_local = l.id_local
            LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
            WHERE a.id_acta = ?
            LIMIT 1
        ";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$id_acta]);
        $acta = $stmt->fetch();

        if (!$acta) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Acta no encontrada.']);
            return;
        }

        $sqlRes = "
            SELECT vr.id_partido, op.nombre, op.siglas, op.simbolo_url, vr.cantidad_votos
            FROM voto_resultado vr
            INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido
            WHERE vr.id_acta = ?
            ORDER BY CASE WHEN UPPER(op.nombre) LIKE '%PODEMOS%' THEN 0 ELSE 1 END, vr.id_partido ASC
        ";
        $stmtRes = $pdo->prepare($sqlRes);
        $stmtRes->execute([$id_acta]);
        $acta['resultados'] = $stmtRes->fetchAll();

        echo json_encode(['success' => true, 'data' => $acta]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => $e->getMessage()]);
    }
}

function aprobarActa() {
    global $pdo;
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $id_acta = trim($body['id_acta'] ?? '');
    $obs = trim($body['observacion'] ?? '') ?: 'Congruencia verificada con hoja de conteo y acta por Administrador';

    if (empty($id_acta)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'id_acta requerido.']);
        return;
    }

    try {
        $stmt = $pdo->prepare("SELECT estado FROM acta_electoral WHERE id_acta = ?");
        $stmt->execute([$id_acta]);
        $row = $stmt->fetch();
        if (!$row) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Acta no encontrada.']);
            return;
        }

        $pdo->prepare("UPDATE acta_electoral SET estado = 'CONTABILIZADA' WHERE id_acta = ?")->execute([$id_acta]);
        $pdo->prepare("INSERT INTO auditoria_acta (id_acta, estado_anterior, estado_nuevo, usuario_modificacion, observacion) VALUES (?, ?, 'CONTABILIZADA', ?, ?)")
            ->execute([$id_acta, $row['estado'], $_SESSION['username'] ?? 'admin', $obs]);

        echo json_encode(['success' => true, 'message' => 'Acta verificada y contabilizada.']);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => $e->getMessage()]);
    }
}

function corregirActa() {
    global $pdo;
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $id_acta = trim($body['id_acta'] ?? '');
    $total_votaron = (int)($body['total_votaron'] ?? 0);
    $blancos = (int)($body['votos_blancos'] ?? 0);
    $nulos = (int)($body['votos_nulos'] ?? 0);
    $impugnados = (int)($body['votos_impugnados'] ?? 0);
    $resultados = $body['resultados'] ?? [];
    $obs = trim($body['observacion'] ?? '') ?: 'Corrección de datos por Administrador tras revisión de acta/hoja de conteo';

    if (empty($id_acta)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'id_acta requerido.']);
        return;
    }

    try {
        $pdo->beginTransaction();

        $stmt = $pdo->prepare("SELECT id_mesa, id_tipo_eleccion, estado FROM acta_electoral WHERE id_acta = ?");
        $stmt->execute([$id_acta]);
        $acta = $stmt->fetch();
        if (!$acta) {
            $pdo->rollBack();
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Acta no encontrada.']);
            return;
        }

        $sumaPartidos = 0;
        foreach ($resultados as $r) {
            $sumaPartidos += max(0, (int)($r['votos'] ?? 0));
        }
        $sumaTotal = $sumaPartidos + $blancos + $nulos + $impugnados;

        $nuevoEstado = ($sumaTotal === $total_votaron) ? 'CONTABILIZADA' : 'OBSERVADA';
        $hash = hash('sha256', $acta['id_mesa'] . "_" . $acta['id_tipo_eleccion'] . "_" . $total_votaron . "_" . $sumaTotal);

        $pdo->prepare("UPDATE acta_electoral SET estado=?, total_ciudadanos_votaron=?, votos_blancos=?, votos_nulos=?, votos_impugnados=?, hash_sha256=? WHERE id_acta=?")
            ->execute([$nuevoEstado, $total_votaron, $blancos, $nulos, $impugnados, $hash, $id_acta]);

        $pdo->prepare("DELETE FROM voto_resultado WHERE id_acta = ?")->execute([$id_acta]);
        $stmtIns = $pdo->prepare("INSERT INTO voto_resultado (id_acta, id_partido, cantidad_votos) VALUES (?, ?, ?)");
        foreach ($resultados as $r) {
            $stmtIns->execute([$id_acta, (int)$r['id_partido'], max(0, (int)$r['votos'])]);
        }

        $pdo->prepare("INSERT INTO auditoria_acta (id_acta, estado_anterior, estado_nuevo, usuario_modificacion, observacion) VALUES (?, ?, ?, ?, ?)")
            ->execute([$id_acta, $acta['estado'], $nuevoEstado, $_SESSION['username'] ?? 'admin', $obs]);

        $pdo->commit();
        echo json_encode(['success' => true, 'message' => 'Datos corregidos y guardados correctamente.', 'estado' => $nuevoEstado]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => $e->getMessage()]);
    }
}
?>
