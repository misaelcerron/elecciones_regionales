<?php
// api/coordinadores_distritales.php — CRUD de Coordinadores Distritales y sus funciones
if (session_status() === PHP_SESSION_NONE) session_start();
require_once __DIR__ . '/db.php';
header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'No autorizado']);
    exit;
}

// Asegurar tabla coordinador_distrital
try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS coordinador_distrital (
            id_coord_distrital INT AUTO_INCREMENT PRIMARY KEY,
            nombres_apellidos VARCHAR(150) NOT NULL,
            dni VARCHAR(8) NOT NULL UNIQUE,
            celular VARCHAR(15) NULL,
            distrito VARCHAR(80) NOT NULL,
            funciones TEXT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Error creando tabla: ' . $e->getMessage()]);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'list';
        if ($action === 'distritos') {
            $distritos = $pdo->query("SELECT DISTINCT distrito FROM ubigeo WHERE distrito IS NOT NULL AND TRIM(distrito) != '' ORDER BY distrito ASC")
                ->fetchAll(PDO::FETCH_COLUMN);
            echo json_encode(['success' => true, 'data' => $distritos]);
            exit;
        }

        $sql = "
            SELECT
                cd.id_coord_distrital,
                cd.nombres_apellidos,
                cd.dni,
                cd.celular,
                cd.distrito,
                cd.funciones,
                cd.created_at,
                (
                    SELECT COUNT(DISTINCT l.id_local)
                    FROM local_votacion l
                    INNER JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
                    WHERE UPPER(u.distrito) = UPPER(cd.distrito)
                ) AS total_locales,
                (
                    SELECT COUNT(DISTINCT m.id_mesa)
                    FROM mesa_sufragio m
                    INNER JOIN local_votacion l ON m.id_local = l.id_local
                    INNER JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
                    WHERE UPPER(u.distrito) = UPPER(cd.distrito)
                ) AS total_mesas
            FROM coordinador_distrital cd
            ORDER BY cd.distrito ASC, cd.id_coord_distrital DESC
        ";
        $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode(['success' => true, 'data' => $rows]);
        exit;
    }

    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $nombres   = trim($data['nombres_apellidos'] ?? '');
        $dni       = trim($data['dni'] ?? '');
        $celular   = trim($data['celular'] ?? '');
        $distrito  = strtoupper(trim($data['distrito'] ?? ''));
        $funciones = trim($data['funciones'] ?? '');

        if (empty($nombres) || empty($dni) || empty($distrito)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Nombre, DNI y Distrito son obligatorios.']);
            exit;
        }

        $stmt = $pdo->prepare("INSERT INTO coordinador_distrital (nombres_apellidos, dni, celular, distrito, funciones) VALUES (?, ?, ?, ?, ?)");
        $stmt->execute([$nombres, $dni, $celular, $distrito, $funciones]);
        echo json_encode(['success' => true, 'id' => $pdo->lastInsertId()]);
        exit;
    }

    if ($method === 'PUT') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $id        = (int)($data['id_coord_distrital'] ?? 0);
        $nombres   = trim($data['nombres_apellidos'] ?? '');
        $dni       = trim($data['dni'] ?? '');
        $celular   = trim($data['celular'] ?? '');
        $distrito  = strtoupper(trim($data['distrito'] ?? ''));
        $funciones = trim($data['funciones'] ?? '');

        if ($id <= 0 || empty($nombres) || empty($dni) || empty($distrito)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Datos incompletos para actualizar.']);
            exit;
        }

        $stmt = $pdo->prepare("UPDATE coordinador_distrital SET nombres_apellidos=?, dni=?, celular=?, distrito=?, funciones=? WHERE id_coord_distrital=?");
        $stmt->execute([$nombres, $dni, $celular, $distrito, $funciones, $id]);
        echo json_encode(['success' => true]);
        exit;
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'ID inválido.']);
            exit;
        }
        $pdo->prepare("DELETE FROM coordinador_distrital WHERE id_coord_distrital=?")->execute([$id]);
        echo json_encode(['success' => true]);
        exit;
    }
} catch (PDOException $e) {
    if ($e->getCode() == 23000 && strpos($e->getMessage(), '1062') !== false) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'El DNI ingresado ya pertenece a otro Coordinador Distrital.']);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Error de base de datos: ' . $e->getMessage()]);
    }
}
?>
