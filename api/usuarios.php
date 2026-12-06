<?php
// api/usuarios.php
session_start();
header('Content-Type: application/json; charset=utf-8');
require_once 'db.php';

// Verificar que esté autenticado y sea ADMIN
if (!isset($_SESSION['user_id']) || empty($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Sesión no iniciada.']);
    exit;
}

if (($_SESSION['rol'] ?? '') !== 'ADMIN') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Acceso denegado: se requieren permisos de Administrador.']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

// Asegurar columnas id_mesa e id_personero en usuarios
function asegurarColumnasMesaUsuario(PDO $pdo) {
    foreach (['id_mesa VARCHAR(10) NULL', 'id_personero INT NULL'] as $def) {
        $col = explode(' ', $def)[0];
        try {
            $chk = $pdo->query("SHOW COLUMNS FROM usuarios LIKE '$col'");
            if ($chk->rowCount() === 0) {
                $pdo->exec("ALTER TABLE usuarios ADD COLUMN $def");
            }
        } catch (PDOException $e) {}
    }
}
asegurarColumnasMesaUsuario($pdo);

// ── GET: LISTAR USUARIOS O REPORTE CREDENCIALES ──
if ($method === 'GET') {
    if (($_GET['action'] ?? '') === 'reporte_credenciales') {
        try {
            $sql = "
                SELECT
                    u.id,
                    u.username,
                    u.rol,
                    u.id_mesa,
                    u.id_personero,
                    p.nombres_apellidos AS personero_nombre,
                    p.dni AS personero_dni,
                    p.celular AS personero_celular,
                    p.tipo AS personero_tipo,
                    IFNULL(ub.distrito, '') AS distrito,
                    IFNULL(lv.nombre_local, '') AS local_votacion
                FROM usuarios u
                LEFT JOIN personero p ON u.id_personero = p.id_personero
                LEFT JOIN mesa_sufragio m ON u.id_mesa = m.id_mesa
                LEFT JOIN local_votacion lv ON m.id_local = lv.id_local
                LEFT JOIN ubigeo ub ON lv.id_ubigeo = ub.id_ubigeo
                ORDER BY ub.distrito ASC, lv.nombre_local ASC, CAST(IFNULL(u.id_mesa, '999999') AS UNSIGNED) ASC, u.id ASC
            ";
            $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as &$r) {
                if ($r['rol'] === 'DIGITADOR' && !empty($r['id_mesa'])) {
                    $r['password_texto'] = $r['username'] . '@';
                } elseif ($r['rol'] === 'DIGITADOR' && $r['username'] === 'digitador_general') {
                    $r['password_texto'] = 'digitador@';
                } else {
                    $r['password_texto'] = '(Personalizada)';
                }
            }
            echo json_encode(['success' => true, 'data' => $rows]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al generar reporte: ' . $e->getMessage()]);
        }
        exit;
    }

    try {
        $stmt = $pdo->query("SELECT id, username, rol, id_mesa, created_at FROM usuarios ORDER BY id ASC");
        $usuarios = $stmt->fetchAll(PDO::FETCH_ASSOC);

        // Resumen de conteos
        $total = count($usuarios);
        $digitadores = 0;
        $invitados = 0;
        $admins = 0;

        foreach ($usuarios as $u) {
            if ($u['rol'] === 'ADMIN') $admins++;
            elseif ($u['rol'] === 'DIGITADOR') $digitadores++;
            elseif ($u['rol'] === 'INVITADO') $invitados++;
        }

        echo json_encode([
            'success' => true,
            'usuarios' => $usuarios,
            'stats' => [
                'total' => $total,
                'digitadores' => $digitadores,
                'invitados' => $invitados,
                'admins' => $admins
            ],
            'current_user_id' => (int)$_SESSION['user_id']
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error al obtener usuarios: ' . $e->getMessage()]);
    }
    exit;
}

// ── POST / ACCIONES (CREAR, EDITAR, ELIMINAR) ──
if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        $input = $_POST;
    }

    $action = $input['action'] ?? '';

    // 1. CREAR USUARIO
    if ($action === 'crear') {
        $username = trim($input['username'] ?? '');
        $password = trim($input['password'] ?? '');
        $rol = strtoupper(trim($input['rol'] ?? 'DIGITADOR'));
        $id_mesa = trim($input['id_mesa'] ?? '') ?: null;

        if (empty($username)) {
            echo json_encode(['success' => false, 'message' => 'El nombre de usuario es obligatorio.']);
            exit;
        }

        if (strlen($password) < 4) {
            echo json_encode(['success' => false, 'message' => 'La contraseña debe tener al menos 4 caracteres.']);
            exit;
        }

        if (!in_array($rol, ['ADMIN', 'DIGITADOR', 'INVITADO'])) {
            echo json_encode(['success' => false, 'message' => 'Rol no válido. Elija ADMIN, DIGITADOR o INVITADO.']);
            exit;
        }

        try {
            // Verificar si ya existe
            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE username = ?");
            $stmt->execute([$username]);
            if ($stmt->fetch()) {
                echo json_encode(['success' => false, 'message' => 'El nombre de usuario "' . htmlspecialchars($username) . '" ya está registrado.']);
                exit;
            }

            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("INSERT INTO usuarios (username, password_hash, rol, id_mesa) VALUES (?, ?, ?, ?)");
            $stmt->execute([$username, $hash, $rol, $id_mesa]);

            echo json_encode([
                'success' => true,
                'message' => "Usuario '$username' con rol '$rol' creado correctamente.",
                'id' => $pdo->lastInsertId()
            ]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al crear usuario: ' . $e->getMessage()]);
        }
        exit;
    }

    // 2. EDITAR USUARIO
    if ($action === 'editar') {
        $id = (int)($input['id'] ?? 0);
        $username = trim($input['username'] ?? '');
        $password = trim($input['password'] ?? '');
        $rol = strtoupper(trim($input['rol'] ?? ''));

        if ($id <= 0 || empty($username)) {
            echo json_encode(['success' => false, 'message' => 'Datos insuficientes para editar usuario.']);
            exit;
        }

        if (!in_array($rol, ['ADMIN', 'DIGITADOR', 'INVITADO'])) {
            echo json_encode(['success' => false, 'message' => 'Rol no válido. Elija ADMIN, DIGITADOR o INVITADO.']);
            exit;
        }

        // Si el usuario edita su propia cuenta y no es más ADMIN, validar que haya otro ADMIN
        if ($id === (int)$_SESSION['user_id'] && $rol !== 'ADMIN') {
            echo json_encode(['success' => false, 'message' => 'No puedes remover tu propio rol de Administrador.']);
            exit;
        }

        try {
            // Verificar duplicado de username en otro ID
            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE username = ? AND id != ?");
            $stmt->execute([$username, $id]);
            if ($stmt->fetch()) {
                echo json_encode(['success' => false, 'message' => 'El nombre de usuario ya pertenece a otra cuenta.']);
                exit;
            }

            if (!empty($password)) {
                if (strlen($password) < 4) {
                    echo json_encode(['success' => false, 'message' => 'La nueva contraseña debe tener al menos 4 caracteres.']);
                    exit;
                }
                $hash = password_hash($password, PASSWORD_DEFAULT);
                $stmt = $pdo->prepare("UPDATE usuarios SET username = ?, password_hash = ?, rol = ? WHERE id = ?");
                $stmt->execute([$username, $hash, $rol, $id]);
            } else {
                $stmt = $pdo->prepare("UPDATE usuarios SET username = ?, rol = ? WHERE id = ?");
                $stmt->execute([$username, $rol, $id]);
            }

            echo json_encode(['success' => true, 'message' => "Usuario '$username' actualizado correctamente."]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al editar usuario: ' . $e->getMessage()]);
        }
        exit;
    }

    // 3. ELIMINAR USUARIO
    if ($action === 'eliminar') {
        $id = (int)($input['id'] ?? 0);

        if ($id <= 0) {
            echo json_encode(['success' => false, 'message' => 'ID de usuario inválido.']);
            exit;
        }

        // No permitir auto-eliminarse
        if ($id === (int)$_SESSION['user_id']) {
            echo json_encode(['success' => false, 'message' => 'No puedes eliminar tu propia cuenta en sesión activa.']);
            exit;
        }

        try {
            // Verificar si es el último admin
            $stmt = $pdo->prepare("SELECT rol FROM usuarios WHERE id = ?");
            $stmt->execute([$id]);
            $u = $stmt->fetch();

            if (!$u) {
                echo json_encode(['success' => false, 'message' => 'El usuario no existe.']);
                exit;
            }

            if ($u['rol'] === 'ADMIN') {
                $countAdmins = (int)$pdo->query("SELECT COUNT(*) FROM usuarios WHERE rol = 'ADMIN'")->fetchColumn();
                if ($countAdmins <= 1) {
                    echo json_encode(['success' => false, 'message' => 'No puedes eliminar al único Administrador del sistema.']);
                    exit;
                }
            }

            $stmt = $pdo->prepare("DELETE FROM usuarios WHERE id = ?");
            $stmt->execute([$id]);

            echo json_encode(['success' => true, 'message' => 'Usuario eliminado exitosamente.']);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al eliminar usuario: ' . $e->getMessage()]);
        }
        exit;
    }

    // 4. GENERAR USUARIOS DESDE PERSONEROS
    if ($action === 'generar_personeros') {
        try {
            // Eliminar cuentas de personeros que ya no existen en la tabla personero
            $pdo->exec("DELETE FROM usuarios WHERE rol = 'DIGITADOR' AND id_personero IS NOT NULL AND id_personero NOT IN (SELECT id_personero FROM personero)");

            $stmtPers = $pdo->query("SELECT id_personero, nombres_apellidos, id_mesa, tipo FROM personero ORDER BY id_mesa ASC, id_personero ASC");
            $personeros = $stmtPers->fetchAll(PDO::FETCH_ASSOC);

            if (empty($personeros)) {
                echo json_encode(['success' => false, 'message' => 'No hay personeros registrados en la base de datos.']);
                exit;
            }

            $creados = 0;
            $actualizados = 0;
            $lista = [];

            foreach ($personeros as $p) {
                $nombreCompleto = trim($p['nombres_apellidos'] ?? '');
                if (empty($nombreCompleto)) continue;

                // Normalizar tildes y ñ
                $norm = strtr($nombreCompleto, [
                    'Á'=>'A','É'=>'E','Í'=>'I','Ó'=>'O','Ú'=>'U','Ñ'=>'N','Ü'=>'U',
                    'á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ñ'=>'n','ü'=>'u'
                ]);
                $norm = strtolower($norm);
                $norm = preg_replace('/[^a-z\s]/', '', $norm);
                $palabras = array_values(array_filter(preg_split('/\s+/', trim($norm))));

                if (count($palabras) === 0) continue;
                if (count($palabras) === 1) {
                    $baseUser = $palabras[0];
                } elseif (count($palabras) === 2 || count($palabras) === 3) {
                    $baseUser = $palabras[0] . $palabras[1];
                } else {
                    // 4 o más palabras: primer nombre + primer apellido (índice 2)
                    $baseUser = $palabras[0] . $palabras[2];
                }

                $username = substr($baseUser, 0, 40);
                // Evitar colisión si otro personero distinto ya usa ese username
                $stmtChk = $pdo->prepare("SELECT id, id_personero, id_mesa FROM usuarios WHERE username = ?");
                $stmtChk->execute([$username]);
                $existe = $stmtChk->fetch();

                if ($existe && (int)$existe['id_personero'] !== (int)$p['id_personero'] && $existe['id_mesa'] !== $p['id_mesa']) {
                    $username = substr($baseUser, 0, 32) . '_' . $p['id_mesa'];
                }

                $passwordPlano = $username . '@';
                $hash = password_hash($passwordPlano, PASSWORD_DEFAULT);

                // Buscar si ya existe usuario por username O por id_personero
                $stmtByPers = $pdo->prepare("SELECT id FROM usuarios WHERE id_personero = ? ORDER BY id ASC");
                $stmtByPers->execute([$p['id_personero']]);
                $rowsByPers = $stmtByPers->fetchAll(PDO::FETCH_COLUMN);

                $stmtByUser = $pdo->prepare("SELECT id FROM usuarios WHERE username = ?");
                $stmtByUser->execute([$username]);
                $idByUser = $stmtByUser->fetchColumn();

                if ($idByUser) {
                    // Actualizar el usuario con ese username y eliminar duplicados antiguos del mismo id_personero
                    $pdo->prepare("UPDATE usuarios SET password_hash = ?, rol = 'DIGITADOR', id_mesa = ?, id_personero = ? WHERE id = ?")
                        ->execute([$hash, $p['id_mesa'], $p['id_personero'], $idByUser]);
                    foreach ($rowsByPers as $oldId) {
                        if ((int)$oldId !== (int)$idByUser) {
                            $pdo->prepare("DELETE FROM usuarios WHERE id = ?")->execute([$oldId]);
                        }
                    }
                    $actualizados++;
                } elseif (!empty($rowsByPers)) {
                    // El personero cambió de nombre: actualizar su usuario existente con el nuevo username
                    $keepId = (int)$rowsByPers[0];
                    $pdo->prepare("UPDATE usuarios SET username = ?, password_hash = ?, rol = 'DIGITADOR', id_mesa = ? WHERE id = ?")
                        ->execute([$username, $hash, $p['id_mesa'], $keepId]);
                    for ($i = 1; $i < count($rowsByPers); $i++) {
                        $pdo->prepare("DELETE FROM usuarios WHERE id = ?")->execute([$rowsByPers[$i]]);
                    }
                    $actualizados++;
                } else {
                    $pdo->prepare("INSERT INTO usuarios (username, password_hash, rol, id_mesa, id_personero) VALUES (?, ?, 'DIGITADOR', ?, ?)")
                        ->execute([$username, $hash, $p['id_mesa'], $p['id_personero']]);
                    $creados++;
                }

                $lista[] = [
                    'id_mesa' => $p['id_mesa'],
                    'nombres_apellidos' => $p['nombres_apellidos'],
                    'tipo' => $p['tipo'],
                    'username' => $username,
                    'password' => $passwordPlano
                ];
            }

            echo json_encode([
                'success' => true,
                'message' => "Proceso completado: $creados creados, $actualizados actualizados.",
                'creados' => $creados,
                'actualizados' => $actualizados,
                'credenciales' => $lista
            ]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al generar usuarios: ' . $e->getMessage()]);
        }
        exit;
    }

    // 5. CREAR DIGITADOR GENERAL (ACCESO A TODAS LAS MESAS)
    if ($action === 'crear_digitador_general') {
        $username = trim($input['username'] ?? 'digitador_general') ?: 'digitador_general';
        $password = trim($input['password'] ?? 'digitador@') ?: 'digitador@';
        try {
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE username = ?");
            $stmt->execute([$username]);
            $row = $stmt->fetch();
            if ($row) {
                $pdo->prepare("UPDATE usuarios SET password_hash = ?, rol = 'DIGITADOR', id_mesa = NULL, id_personero = NULL WHERE id = ?")
                    ->execute([$hash, $row['id']]);
            } else {
                $pdo->prepare("INSERT INTO usuarios (username, password_hash, rol, id_mesa, id_personero) VALUES (?, ?, 'DIGITADOR', NULL, NULL)")
                    ->execute([$username, $hash]);
            }
            echo json_encode([
                'success' => true,
                'message' => "Usuario Digitador General listo (acceso a cualquier mesa). Usuario: $username | Contraseña: $password",
                'username' => $username,
                'password' => $password
            ]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error: ' . $e->getMessage()]);
        }
        exit;
    }

    echo json_encode(['success' => false, 'message' => 'Acción no reconocida.']);
    exit;
}
