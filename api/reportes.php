<?php
if (session_status() === PHP_SESSION_NONE) session_start();
require_once 'db.php';
header('Content-Type: application/json');

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['error' => 'No autorizado']);
    exit;
}

$tipo = $_GET['tipo'] ?? 'mesas';
$id_tipo_eleccion = isset($_GET['id_tipo_eleccion']) ? (int)$_GET['id_tipo_eleccion'] : 1;

try {
    $resumen_sv = null;
    if ($id_tipo_eleccion === 5) {
        $sqlSv = "
            SELECT
                IFNULL(SUM(CASE WHEN UPPER(op.nombre) LIKE '%PODEMOS%' THEN vr.cantidad_votos ELSE 0 END), 0) AS votos_podemos,
                IFNULL(SUM(CASE WHEN UPPER(op.nombre) LIKE '%FRENTE DE LA ESPERANZA%' OR UPPER(op.nombre) LIKE '%ESPERANZA 2021%' THEN vr.cantidad_votos ELSE 0 END), 0) AS votos_frente
            FROM acta_electoral a
            INNER JOIN voto_resultado vr ON vr.id_acta = a.id_acta
            INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido
            WHERE a.id_tipo_eleccion = 5
        ";
        $svParties = $pdo->query($sqlSv)->fetch(PDO::FETCH_ASSOC);

        $sqlSvOtros = "
            SELECT
                IFNULL(SUM(votos_blancos), 0) AS blancos,
                IFNULL(SUM(votos_nulos), 0) AS nulos,
                IFNULL(SUM(votos_impugnados), 0) AS impugnados,
                IFNULL(SUM(total_ciudadanos_votaron), 0) AS total_votaron
            FROM acta_electoral
            WHERE id_tipo_eleccion = 5
        ";
        $svOtros = $pdo->query($sqlSvOtros)->fetch(PDO::FETCH_ASSOC);
        $resumen_sv = array_merge($svParties ?: [], $svOtros ?: []);
    }

    if ($tipo === 'mesas') {
        // Reporte por Mesas
        $sql = "
            SELECT 
                m.id_mesa, 
                IFNULL(u.distrito, 'Sin Distrito') as distrito, 
                IFNULL(l.nombre_local, '') as local_votacion,
                m.electores_habiles, 
                IFNULL(a.total_ciudadanos_votaron, 0) as votantes,
                IFNULL(a.votos_blancos, 0) as votos_blancos,
                IFNULL(a.votos_nulos, 0) as votos_nulos,
                IFNULL(a.votos_impugnados, 0) as votos_impugnados,
                IFNULL(a.estado, 'FALTA ENTREGAR') as estado
                " . ($id_tipo_eleccion === 5 ? ",
                IFNULL((SELECT SUM(vr.cantidad_votos) FROM voto_resultado vr INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido WHERE vr.id_acta = a.id_acta AND UPPER(op.nombre) LIKE '%PODEMOS%'), 0) as votos_podemos,
                IFNULL((SELECT SUM(vr.cantidad_votos) FROM voto_resultado vr INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido WHERE vr.id_acta = a.id_acta AND (UPPER(op.nombre) LIKE '%FRENTE DE LA ESPERANZA%' OR UPPER(op.nombre) LIKE '%ESPERANZA 2021%')), 0) as votos_frente" : "") . "
            FROM mesa_sufragio m
            LEFT JOIN local_votacion l ON m.id_local = l.id_local
            LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
            LEFT JOIN acta_electoral a ON m.id_mesa = a.id_mesa AND a.id_tipo_eleccion = :tipo_elec
            ORDER BY u.distrito ASC, l.nombre_local ASC, CAST(m.id_mesa AS UNSIGNED) ASC
        ";
        $stmt = $pdo->prepare($sql);
        $stmt->execute(['tipo_elec' => $id_tipo_eleccion]);
        $data = $stmt->fetchAll();

        // Calcular KPIs de resumen para el reporte de mesas
        $totalMesas = count($data);
        $contabilizadas = 0;
        $digitadas = 0;
        $observadas = 0;
        $falta = 0;
        $totalElectores = 0;
        $totalVotantes = 0;

        foreach ($data as $r) {
            $st = strtoupper(trim($r['estado'] ?? ''));
            // DIGITADA y CONTABILIZADA se consideran "procesadas"
            if ($st === 'CONTABILIZADA' || $st === 'DIGITADA') $contabilizadas++;
            elseif ($st === 'OBSERVADA') $observadas++;
            else $falta++;

            $totalElectores += (int)($r['electores_habiles'] ?? 0);
            $totalVotantes += (int)($r['votantes'] ?? 0);
        }

        $pctAvance = $totalMesas > 0 ? round(($contabilizadas / $totalMesas) * 100, 1) : 0;

        echo json_encode([
            'success' => true,
            'data' => $data,
            'resumen_sv' => $resumen_sv,
            'kpis' => [
                'total_mesas' => $totalMesas,
                'contabilizadas' => $contabilizadas,
                'digitadas' => $digitadas,
                'observadas' => $observadas,
                'falta' => $falta,
                'total_electores' => $totalElectores,
                'total_votantes' => $totalVotantes,
                'pct_avance' => $pctAvance
            ]
        ]);
        
    } else if ($tipo === 'distritos') {
        // Reporte a nivel de Distrito
        $svDistSelect = ($id_tipo_eleccion === 5) ? ",
                SUM(IFNULL(a.votos_blancos, 0)) as votos_blancos,
                SUM(IFNULL(a.votos_nulos, 0)) as votos_nulos,
                SUM(IFNULL(a.votos_impugnados, 0)) as votos_impugnados,
                SUM(IFNULL((SELECT SUM(vr.cantidad_votos) FROM voto_resultado vr INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido WHERE vr.id_acta = a.id_acta AND UPPER(op.nombre) LIKE '%PODEMOS%'), 0)) as votos_podemos,
                SUM(IFNULL((SELECT SUM(vr.cantidad_votos) FROM voto_resultado vr INNER JOIN organizacion_politica op ON vr.id_partido = op.id_partido WHERE vr.id_acta = a.id_acta AND (UPPER(op.nombre) LIKE '%FRENTE DE LA ESPERANZA%' OR UPPER(op.nombre) LIKE '%ESPERANZA 2021%')), 0)) as votos_frente" : "";

        $sql = "
            SELECT 
                IFNULL(u.distrito, 'Sin Distrito') as distrito,
                COUNT(m.id_mesa) as total_mesas,
                SUM(CASE WHEN a.estado IN ('DIGITADA', 'CONTABILIZADA', 'EN_VERIFICACION') THEN 1 ELSE 0 END) as mesas_escrutadas,
                SUM(m.electores_habiles) as electores_habiles,
                SUM(IFNULL(a.total_ciudadanos_votaron, 0)) as total_votantes
                $svDistSelect
            FROM mesa_sufragio m
            LEFT JOIN local_votacion l ON m.id_local = l.id_local
            LEFT JOIN ubigeo u ON l.id_ubigeo = u.id_ubigeo
            LEFT JOIN acta_electoral a ON m.id_mesa = a.id_mesa AND a.id_tipo_eleccion = :tipo_elec
            GROUP BY u.distrito
            ORDER BY u.distrito ASC
        ";
        $stmt = $pdo->prepare($sql);
        $stmt->execute(['tipo_elec' => $id_tipo_eleccion]);
        echo json_encode(['success' => true, 'data' => $stmt->fetchAll(), 'resumen_sv' => $resumen_sv]);
    } else {
        echo json_encode(['success' => false, 'message' => 'Tipo de reporte inválido']);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
?>
