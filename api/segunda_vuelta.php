<?php
// api/segunda_vuelta.php — Módulo de Segunda Vuelta (Solo Presidencia Regional)
// Agrupaciones clasificadas: Partido Frente de la Esperanza 2021 y Podemos Perú
if (session_status() === PHP_SESSION_NONE) session_start();
require_once __DIR__ . '/db.php';

header('Content-Type: application/json');

define('TIPO_ELECCION_SEGUNDA_VUELTA', 5);

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

if ($method === 'POST' && empty($action)) {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true);
    $action = $body['action'] ?? 'guardar';
}

switch ($action) {
    case 'organizaciones':
        listarOrganizacionesSegundaVuelta();
        break;
    case 'validar_mesa':
        validarMesaSegundaVuelta();
        break;
    case 'guardar':
        guardarActaSegundaVuelta();
        break;
    case 'verificar':
        verificarActaSegundaVuelta();
        break;
    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Acción no reconocida.']);
}

/**
 * Obtiene (o crea si no existen) las 2 agrupaciones políticas que pasaron a Segunda Vuelta:
 * 1. Partido Frente de la Esperanza 2021
 * 2. Podemos Perú
 */
function obtenerOrganizacionesSegundaVuelta(PDO $pdo): array {
    $definiciones = [
        [
            'clave'   => 'podemos',
            'nombre'  => 'Podemos Perú',
            'siglas'  => 'PP',
            'like'    => ['%Podemos%'],
            'fallback_logo' => 'img/podemos_peru_logo.jpg'
        ],
        [
            'clave'   => 'frente',
            'nombre'  => 'Partido Frente de la Esperanza 2021',
            'siglas'  => 'FE',
            'like'    => ['%Frente de la Esperanza%', '%Esperanza 2021%'],
            'fallback_logo' => null
        ]
    ];

    $resultado = [];

    foreach ($definiciones as $def) {
        $found = null;

        foreach ($def['like'] as $pattern) {
            $stmt = $pdo->prepare(
                "SELECT id_partido, nombre, siglas, simbolo_url
                 FROM organizacion_politica
                 WHERE UPPER(nombre) LIKE UPPER(?)
                 ORDER BY id_partido ASC
                 LIMIT 1"
            );
            $stmt->execute([$pattern]);
            $row = $stmt->fetch();
            if ($row) {
                $found = $row;
                break;
            }
        }

        if (!$found) {
            // Intentar insertar si no existe aún en organizacion_politica
            try {
                $stmtIns = $pdo->prepare(
                    "INSERT INTO organizacion_politica (nombre, siglas, simbolo_url) VALUES (?, ?, ?)"
                );
                $stmtIns->execute([$def['nombre'], $def['siglas'], $def['fallback_logo']]);
                $found = [
                    'id_partido'  => (int)$pdo->lastInsertId(),
                    'nombre'      => $def['nombre'],
                    'siglas'      => $def['siglas'],
                    'simbolo_url' => $def['fallback_logo']
                ];
            } catch (PDOException $e) {
                // Fallback si la columna siglas no existiera todavía
                $stmtIns = $pdo->prepare(
                    "INSERT INTO organizacion_politica (nombre, simbolo_url) VALUES (?, ?)"
                );
                $stmtIns->execute([$def['nombre'], $def['fallback_logo']]);
                $found = [
                    'id_partido'  => (int)$pdo->lastInsertId(),
                    'nombre'      => $def['nombre'],
                    'siglas'      => $def['siglas'],
                    'simbolo_url' => $def['fallback_logo']
                ];
            }
        }

        if (empty($found['simbolo_url']) && !empty($def['fallback_logo'])) {
            $found['simbolo_url'] = $def['fallback_logo'];
        }

        $found['id_partido'] = (int)$found['id_partido'];
        $resultado[] = $found;
    }

    return $resultado;
}

function listarOrganizacionesSegundaVuelta() {
    global $pdo;
    try {
        $orgs = obtenerOrganizacionesSegundaVuelta($pdo);
        echo json_encode(['success' => true, 'data' => $orgs]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error al obtener organizaciones: ' . $e->getMessage()]);
    }
}

function validarMesaSegundaVuelta() {
    global $pdo;
    $id_mesa = trim($_GET['id_mesa'] ?? '');

    if (empty($id_mesa)) {
        echo json_encode(['success' => false, 'message' => 'Debe indicar un número de mesa.']);
        exit;
    }

    if (strtoupper($_SESSION['rol'] ?? '') === 'DIGITADOR' && !empty($_SESSION['id_mesa']) && $_SESSION['id_mesa'] !== $id_mesa) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => "Acceso denegado: solo tienes permiso para digitar tu mesa asignada (N° {$_SESSION['id_mesa']})."]);
        exit;
    }

    $personeroTableExists = false;
    try {
        $pdo->query("SELECT 1 FROM personero LIMIT 1");
        $personeroTableExists = true;
    } catch (PDOException $e) {
        $personeroTableExists = false;
    }

    try {
        if ($personeroTableExists) {
            $sql = "
                SELECT
                    m.id_mesa,
                    m.electores_habiles,
                    IFNULL(u.departamento, 'PASCO') AS departamento,
                    IFNULL(u.provincia, '') AS provincia,
                    IFNULL(u.distrito, '') AS distrito,
                    IFNULL(l.nombre_local, '') AS local_votacion,
                    p.nombres_apellidos AS personero_nombre,
                    p.dni AS personero_dni,
                    p.celular AS personero_celular,
                    p.tipo AS personero_tipo
                FROM mesa_sufragio m
                LEFT JOIN local_votacion l ON m.id_local = l.id_local
                LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
                LEFT JOIN personero p ON m.id_mesa = p.id_mesa
                WHERE m.id_mesa = ?
                LIMIT 1
            ";
        } else {
            $sql = "
                SELECT
                    m.id_mesa,
                    m.electores_habiles,
                    IFNULL(u.departamento, 'PASCO') AS departamento,
                    IFNULL(u.provincia, '') AS provincia,
                    IFNULL(u.distrito, '') AS distrito,
                    IFNULL(l.nombre_local, '') AS local_votacion,
                    NULL AS personero_nombre,
                    NULL AS personero_dni,
                    NULL AS personero_celular,
                    NULL AS personero_tipo
                FROM mesa_sufragio m
                LEFT JOIN local_votacion l ON m.id_local = l.id_local
                LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
                WHERE m.id_mesa = ?
                LIMIT 1
            ";
        }

        $stmt = $pdo->prepare($sql);
        $stmt->execute([$id_mesa]);
        $mesa = $stmt->fetch();

        if (!$mesa) {
            echo json_encode([
                'success' => false,
                'message' => "La mesa N° {$id_mesa} no está registrada en el padrón."
            ]);
            return;
        }

        // Buscar si ya existe acta de Segunda Vuelta (id_tipo_eleccion = 5)
        $hasFotoCols = false;
        try {
            $chkCol = $pdo->query("SHOW COLUMNS FROM acta_electoral LIKE 'foto_hoja_conteo'");
            $hasFotoCols = ($chkCol->rowCount() > 0);
        } catch (PDOException $e) {
            $hasFotoCols = false;
        }

        $sqlActa = $hasFotoCols
            ? "SELECT id_acta, estado, total_ciudadanos_votaron, votos_blancos, votos_nulos, votos_impugnados, foto_hoja_conteo, foto_acta FROM acta_electoral WHERE id_mesa = ? AND id_tipo_eleccion = ?"
            : "SELECT id_acta, estado, total_ciudadanos_votaron, votos_blancos, votos_nulos, votos_impugnados FROM acta_electoral WHERE id_mesa = ? AND id_tipo_eleccion = ?";
        $stmtActa = $pdo->prepare($sqlActa);
        $stmtActa->execute([$id_mesa, TIPO_ELECCION_SEGUNDA_VUELTA]);
        $actaRow = $stmtActa->fetch();

        $actaData = null;
        $registrada = false;

        if ($actaRow) {
            $registrada = true;
            $stmtRes = $pdo->prepare("SELECT id_partido, cantidad_votos FROM voto_resultado WHERE id_acta = ?");
            $stmtRes->execute([$actaRow['id_acta']]);
            $resPartidos = $stmtRes->fetchAll(PDO::FETCH_KEY_PAIR);

            $actaData = [
                'id_acta'          => $actaRow['id_acta'],
                'estado'           => $actaRow['estado'],
                'total_votaron'    => (int)$actaRow['total_ciudadanos_votaron'],
                'votos_blancos'    => (int)$actaRow['votos_blancos'],
                'votos_nulos'      => (int)$actaRow['votos_nulos'],
                'votos_impugnados' => (int)$actaRow['votos_impugnados'],
                'foto_hoja_conteo' => $actaRow['foto_hoja_conteo'] ?? null,
                'foto_acta'        => $actaRow['foto_acta'] ?? null,
                'resultados'       => $resPartidos
            ];
        }

        $mesa['segunda_vuelta_registrada'] = $registrada;
        $mesa['acta_data'] = $actaData;

        echo json_encode(['success' => true, 'data' => $mesa]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error de base de datos: ' . $e->getMessage()]);
    }
}

function guardarActaSegundaVuelta() {
    global $pdo;

    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'No autorizado. Por favor, inicie sesión.']);
        return;
    }

    if (($_SESSION['rol'] ?? '') === 'INVITADO') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Acceso denegado.']);
        return;
    }

    $data = json_decode(file_get_contents('php://input'), true);
    if (!$data || empty($data['id_mesa']) || !isset($data['resultados'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Payload JSON inválido.']);
        return;
    }

    $id_mesa = trim($data['id_mesa']);
    if (strtoupper($_SESSION['rol'] ?? '') === 'DIGITADOR' && !empty($_SESSION['id_mesa']) && $_SESSION['id_mesa'] !== $id_mesa) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => "Acceso denegado: solo puedes registrar votos de tu mesa asignada (N° {$_SESSION['id_mesa']})."]);
        return;
    }
    $electores_habiles = (int)($data['electores_habiles'] ?? 0);
    $total_votaron = (int)($data['total_votaron'] ?? 0);
    $blancos = (int)($data['votos_blancos'] ?? 0);
    $nulos = (int)($data['votos_nulos'] ?? 0);
    $impugnados = (int)($data['votos_impugnados'] ?? 0);
    $resultados = $data['resultados'] ?? [];

    if ($total_votaron < 0 || $blancos < 0 || $nulos < 0 || $impugnados < 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Los votos no pueden ser negativos.']);
        return;
    }

    try {
        $pdo->beginTransaction();

        // Validar o crear mesa
        $stmtMesa = $pdo->prepare("SELECT id_mesa FROM mesa_sufragio WHERE id_mesa = ?");
        $stmtMesa->execute([$id_mesa]);
        if ($stmtMesa->rowCount() == 0) {
            $pdo->query("INSERT IGNORE INTO ubigeo (id_ubigeo, departamento, provincia, distrito) VALUES ('190101', 'PASCO', 'PASCO', 'CHAUPIMARCA')");
            $pdo->query("INSERT IGNORE INTO local_votacion (id_local, id_ubigeo, nombre_local, direccion) VALUES (1, '190101', 'Local Generico', 'Sin Direccion')");
            $stmtInsMesa = $pdo->prepare("INSERT INTO mesa_sufragio (id_mesa, id_local, electores_habiles) VALUES (?, 1, ?)");
            $stmtInsMesa->execute([$id_mesa, $electores_habiles]);
        } elseif ($electores_habiles > 0) {
            $stmtUpdateMesa = $pdo->prepare("UPDATE mesa_sufragio SET electores_habiles = ? WHERE id_mesa = ?");
            $stmtUpdateMesa->execute([$electores_habiles, $id_mesa]);
        }

        // Asegurar tipo_eleccion = 5
        $pdo->query("INSERT IGNORE INTO tipo_eleccion (id_tipo_eleccion, nombre) VALUES (5, 'SEGUNDA_VUELTA_REGIONAL')");

        // Validar que solo se guarden partidos permitidos en segunda vuelta
        $orgsPermitidas = obtenerOrganizacionesSegundaVuelta($pdo);
        $idsPermitidos = array_column($orgsPermitidas, 'id_partido');

        $sumaPartidos = 0;
        $resultadosLimpios = [];
        foreach ($resultados as $res) {
            $id_partido = (int)($res['id_partido'] ?? 0);
            $votos = max(0, (int)($res['votos'] ?? 0));
            if (!in_array($id_partido, $idsPermitidos, true)) {
                continue;
            }
            $sumaPartidos += $votos;
            $resultadosLimpios[] = ['id_partido' => $id_partido, 'votos' => $votos];
        }

        $sumaTotal = $sumaPartidos + $blancos + $nulos + $impugnados;

        $estado_acta = 'DIGITADA';
        $observaciones = [];

        if ($sumaTotal !== $total_votaron) {
            $estado_acta = 'OBSERVADA';
            $observaciones[] = "Inconsistencia matemática (Segunda Vuelta).";
        }
        if ($total_votaron > $electores_habiles && $electores_habiles > 0) {
            $estado_acta = 'OBSERVADA';
            $observaciones[] = "Votantes exceden el padrón.";
        }

        $tipo_eleccion = TIPO_ELECCION_SEGUNDA_VUELTA;
        $string_to_hash = $id_mesa . "_" . $tipo_eleccion . "_" . $total_votaron . "_" . $sumaTotal;
        $hash_sha256 = hash('sha256', $string_to_hash);
        $id_acta = "A-" . $id_mesa . "-" . $tipo_eleccion;

        $stmtCheck = $pdo->prepare("SELECT id_acta, estado FROM acta_electoral WHERE id_acta = ?");
        $stmtCheck->execute([$id_acta]);
        $existingActa = $stmtCheck->fetch();

        if ($existingActa) {
            if (strtoupper($_SESSION['rol'] ?? '') !== 'ADMIN') {
                $pdo->rollBack();
                http_response_code(403);
                echo json_encode(['success' => false, 'message' => 'Solo el usuario Administrador puede editar un acta ya registrada.']);
                return;
            }
            $sqlActa = "UPDATE acta_electoral SET estado=?, total_ciudadanos_votaron=?, votos_blancos=?, votos_nulos=?, votos_impugnados=?, hash_sha256=? WHERE id_acta=?";
            $stmtActa = $pdo->prepare($sqlActa);
            $stmtActa->execute([$estado_acta, $total_votaron, $blancos, $nulos, $impugnados, $hash_sha256, $id_acta]);
            $pdo->prepare("DELETE FROM voto_resultado WHERE id_acta = ?")->execute([$id_acta]);

            $obsEdit = trim($data['observacion'] ?? '') ?: 'Edición de datos por Administrador tras verificación con actas/hojas de conteo';
            $stmtAudEdit = $pdo->prepare("INSERT INTO auditoria_acta (id_acta, estado_anterior, estado_nuevo, usuario_modificacion, observacion) VALUES (?, ?, ?, ?, ?)");
            $stmtAudEdit->execute([$id_acta, $existingActa['estado'], $estado_acta, $_SESSION['username'] ?? 'admin', $obsEdit]);
        } else {
            $sqlActa = "INSERT INTO acta_electoral (id_acta, id_mesa, id_tipo_eleccion, estado, total_ciudadanos_votaron, votos_blancos, votos_nulos, votos_impugnados, hash_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
            $stmtActa = $pdo->prepare($sqlActa);
            $stmtActa->execute([$id_acta, $id_mesa, $tipo_eleccion, $estado_acta, $total_votaron, $blancos, $nulos, $impugnados, $hash_sha256]);
        }

        $stmtRes = $pdo->prepare("INSERT INTO voto_resultado (id_acta, id_partido, cantidad_votos) VALUES (?, ?, ?)");
        foreach ($resultadosLimpios as $r) {
            $stmtRes->execute([$id_acta, $r['id_partido'], $r['votos']]);
        }

        if ($estado_acta === 'OBSERVADA') {
            $msg_obs = implode(" | ", $observaciones);
            $usuario = $_SESSION['username'] ?? 'operador_web';
            $stmtAud = $pdo->prepare("INSERT INTO auditoria_acta (id_acta, estado_nuevo, usuario_modificacion, observacion) VALUES (?, ?, ?, ?)");
            $stmtAud->execute([$id_acta, $estado_acta, $usuario, $msg_obs]);
        }

        $pdo->commit();
        echo json_encode([
            'success' => true,
            'message' => 'Acta de Segunda Vuelta guardada correctamente.',
            'id_acta' => $id_acta,
            'estado'  => $estado_acta
        ]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error de Base de Datos.', 'details' => $e->getMessage()]);
    }
}

function verificarActaSegundaVuelta() {
    global $pdo;

    if (!isset($_SESSION['user_id']) || strtoupper($_SESSION['rol'] ?? '') !== 'ADMIN') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Acceso denegado. Solo el Administrador puede verificar actas.']);
        return;
    }

    $data = json_decode(file_get_contents('php://input'), true);
    $id_mesa = trim($data['id_mesa'] ?? '');
    if (empty($id_mesa)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Número de mesa requerido.']);
        return;
    }

    $id_acta = "A-" . $id_mesa . "-" . TIPO_ELECCION_SEGUNDA_VUELTA;
    try {
        $stmt = $pdo->prepare("SELECT id_acta, estado FROM acta_electoral WHERE id_acta = ?");
        $stmt->execute([$id_acta]);
        $row = $stmt->fetch();
        if (!$row) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'No existe acta de Segunda Vuelta para esta mesa.']);
            return;
        }

        $pdo->prepare("UPDATE acta_electoral SET estado = 'CONTABILIZADA' WHERE id_acta = ?")->execute([$id_acta]);
        $obs = trim($data['observacion'] ?? '') ?: 'Verificada y contabilizada por Administrador';
        $pdo->prepare("INSERT INTO auditoria_acta (id_acta, estado_anterior, estado_nuevo, usuario_modificacion, observacion) VALUES (?, ?, 'CONTABILIZADA', ?, ?)")
            ->execute([$id_acta, $row['estado'], $_SESSION['username'] ?? 'admin', $obs]);

        echo json_encode(['success' => true, 'message' => 'Acta verificada y contabilizada correctamente.']);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error de Base de Datos: ' . $e->getMessage()]);
    }
}
?>
