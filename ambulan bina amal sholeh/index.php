<?php
declare(strict_types=1);

session_name('ambulans_session');
session_set_cookie_params([
    'httponly' => true,
    'samesite' => 'Lax',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
]);
session_start();
if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

define('DB_FILE', getenv('AMBULANS_DB_FILE') ?: __DIR__ . '/data/ambulans.sqlite');

function seed_demo_data(PDO $pdo): void
{
    $legacyDriver = $pdo->query("SELECT id, password_hash FROM users WHERE username='sopir' AND name='Budi Santoso' AND role='driver'")->fetch();
    if ($legacyDriver && !$pdo->query("SELECT 1 FROM users WHERE username='budi'")->fetchColumn()) {
        if (password_verify('sopir123', $legacyDriver['password_hash'])) {
            $statement = $pdo->prepare("UPDATE users SET username='budi', password_hash=? WHERE id=?");
            $statement->execute([password_hash('budi123', PASSWORD_DEFAULT), (int) $legacyDriver['id']]);
        } else {
            $statement = $pdo->prepare("UPDATE users SET username='budi' WHERE id=?");
            $statement->execute([(int) $legacyDriver['id']]);
        }
    }

    $seedUsers = [
        ['Administrator', 'admin', 'admin123', 'admin', '081200000001'],
        ['Ruslan', 'ruslan', 'ruslan123', 'driver', '081200000002'],
        ['Budi Santoso', 'budi', 'budi123', 'driver', '081200000003'],
    ];
    $findUser = $pdo->prepare('SELECT id FROM users WHERE username=?');
    $insertUser = $pdo->prepare('INSERT INTO users (name, username, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)');
    foreach ($seedUsers as [$name, $username, $password, $role, $phone]) {
        $findUser->execute([$username]);
        if (!$findUser->fetchColumn()) {
            $insertUser->execute([$name, $username, password_hash($password, PASSWORD_DEFAULT), $role, $phone]);
        }
    }

    $legacyAmbulances = [
        ['AMB-01', 'Ambulans 01', 'B 1234 AMB'],
        ['AMB-02', 'Ambulans 02', 'B 5678 AMB'],
    ];
    foreach ($legacyAmbulances as [$oldCode, $newCode, $plate]) {
        $statement = $pdo->prepare('UPDATE ambulances SET code=?, plate=? WHERE code=?');
        $statement->execute([$newCode, $plate, $oldCode]);
    }
    $ambulanceSeeds = [
        ['Ambulans 01', 'B 1234 AMB'],
        ['Ambulans 02', 'B 5678 AMB'],
        ['Ambulans 03', 'B 9012 AMB'],
    ];
    $findAmbulance = $pdo->prepare('SELECT id FROM ambulances WHERE code=?');
    $insertAmbulance = $pdo->prepare('INSERT INTO ambulances (code, plate) VALUES (?, ?)');
    foreach ($ambulanceSeeds as [$code, $plate]) {
        $findAmbulance->execute([$code]);
        if (!$findAmbulance->fetchColumn()) {
            $insertAmbulance->execute([$code, $plate]);
        }
    }

    if ((int) $pdo->query('SELECT COUNT(*) FROM loans')->fetchColumn() > 0) {
        return;
    }

    $drivers = $pdo->query("SELECT id FROM users WHERE role='driver' AND active=1 ORDER BY username LIMIT 2")->fetchAll(PDO::FETCH_COLUMN);
    $ambulances = $pdo->query('SELECT id FROM ambulances WHERE active=1 ORDER BY code LIMIT 3')->fetchAll(PDO::FETCH_COLUMN);
    $adminId = (int) $pdo->query("SELECT id FROM users WHERE username='admin'")->fetchColumn();
    if (count($drivers) < 2 || count($ambulances) < 3 || $adminId < 1) {
        return;
    }

    $base = new DateTimeImmutable('tomorrow 08:00');
    $statuses = ['requested', 'scheduled', 'ongoing', 'completed', 'cancelled', 'completed', 'scheduled', 'ongoing', 'completed', 'cancelled', 'requested', 'completed'];
    $insertLoan = $pdo->prepare("
        INSERT INTO loans (borrower_name, borrower_phone, purpose, pickup_location, destination, start_at, end_at,
                           ambulance_id, driver_id, status, notes, is_late_entry, actual_event_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $insertReport = $pdo->prepare("
        INSERT INTO reports (loan_id, driver_id, start_km, end_km, fuel, actual_start_at, actual_end_at, destination, purpose)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    for ($i = 0; $i < 12; $i++) {
        $number = $i + 1;
        $day = intdiv($i, 3);
        $unitIndex = $i % 3;
        $driverId = (int) $drivers[$i % 2];
        $start = $base->modify('+' . $day . ' days');
        $end = $start->modify('+2 hours');
        $startValue = $start->format('Y-m-d H:i');
        $endValue = $end->format('Y-m-d H:i');
        $late = $i === 10 ? 1 : 0;
        $eventAt = $late ? $start->modify('-1 hour')->format('Y-m-d H:i') : null;
        $insertLoan->execute([
            'Peminjam Contoh ' . $number, '0813000000' . str_pad((string) $number, 2, '0', STR_PAD_LEFT),
            ['Antar pasien', 'Kontrol kesehatan', 'Rujukan rumah sakit'][$i % 3], 'Kantor layanan',
            ['RSUD Kota', 'Klinik Sehat', 'Puskesmas Kecamatan'][$i % 3],
            $startValue, $endValue, (int) $ambulances[$unitIndex], $driverId, $statuses[$i],
            $late ? 'Contoh entri susulan' : '', $late, $eventAt, $adminId,
        ]);
        $loanId = (int) $pdo->lastInsertId();
        if (in_array($i, [3, 5, 8, 11], true)) {
            $insertReport->execute([
                $loanId, $driverId, 12000 + $i * 37, 12045 + $i * 37, '3/4',
                $startValue, $endValue, ['RSUD Kota', 'Klinik Sehat', 'Puskesmas Kecamatan'][$i % 3],
                ['Antar pasien', 'Kontrol kesehatan', 'Rujukan rumah sakit'][$i % 3],
            ]);
        }
    }
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $directory = dirname(DB_FILE);
    if (!is_dir($directory) && !mkdir($directory, 0775, true) && !is_dir($directory)) {
        throw new RuntimeException('Folder data tidak dapat dibuat.');
    }

    $pdo = new PDO('sqlite:' . DB_FILE, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin', 'driver')),
            phone TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS ambulances (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL,
            plate TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS loans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            borrower_name TEXT NOT NULL,
            borrower_phone TEXT NOT NULL,
            purpose TEXT NOT NULL,
            pickup_location TEXT NOT NULL,
            destination TEXT NOT NULL,
            start_at TEXT NOT NULL,
            end_at TEXT NOT NULL,
            ambulance_id INTEGER NOT NULL REFERENCES ambulances(id),
            driver_id INTEGER NOT NULL REFERENCES users(id),
            status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('requested', 'scheduled', 'ongoing', 'completed', 'cancelled')),
            notes TEXT NOT NULL DEFAULT '',
            is_late_entry INTEGER NOT NULL DEFAULT 0,
            actual_event_at TEXT,
            created_by INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            loan_id INTEGER NOT NULL UNIQUE REFERENCES loans(id),
            driver_id INTEGER NOT NULL REFERENCES users(id),
            start_km INTEGER NOT NULL,
            end_km INTEGER NOT NULL,
            fuel TEXT NOT NULL,
            actual_start_at TEXT NOT NULL DEFAULT '',
            actual_end_at TEXT NOT NULL DEFAULT '',
            destination TEXT NOT NULL DEFAULT '',
            purpose TEXT NOT NULL DEFAULT '',
            issue TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted', 'reviewed')),
            review_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            reviewed_at TEXT
        );
    ");

    $ambulanceSchema = (string) $pdo->query("SELECT sql FROM sqlite_master WHERE type='table' AND name='ambulances'")->fetchColumn();
    if (strpos($ambulanceSchema, 'UNIQUE') !== false || strpos($ambulanceSchema, 'status') !== false) {
        $pdo->exec('PRAGMA foreign_keys = OFF');
        try {
            $pdo->beginTransaction();
            $pdo->exec("
                CREATE TABLE ambulances_migration (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    code TEXT NOT NULL,
                    plate TEXT NOT NULL,
                    active INTEGER NOT NULL DEFAULT 1
                )
            ");
            $pdo->exec('INSERT INTO ambulances_migration (id, code, plate, active) SELECT id, code, plate, active FROM ambulances');
            $pdo->exec('DROP TABLE ambulances');
            $pdo->exec('ALTER TABLE ambulances_migration RENAME TO ambulances');
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $pdo->exec('PRAGMA foreign_keys = ON');
            throw $exception;
        }
        $pdo->exec('PRAGMA foreign_keys = ON');
    }

    $loanSchema = (string) $pdo->query("SELECT sql FROM sqlite_master WHERE type='table' AND name='loans'")->fetchColumn();
    if (strpos($loanSchema, "'requested'") === false) {
        $pdo->exec('PRAGMA foreign_keys = OFF');
        try {
            $pdo->beginTransaction();
            $pdo->exec("
                CREATE TABLE loans_migration (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    borrower_name TEXT NOT NULL,
                    borrower_phone TEXT NOT NULL,
                    purpose TEXT NOT NULL,
                    pickup_location TEXT NOT NULL,
                    destination TEXT NOT NULL,
                    start_at TEXT NOT NULL,
                    end_at TEXT NOT NULL,
                    ambulance_id INTEGER NOT NULL REFERENCES ambulances(id),
                    driver_id INTEGER NOT NULL REFERENCES users(id),
                    status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('requested', 'scheduled', 'ongoing', 'completed', 'cancelled')),
                    notes TEXT NOT NULL DEFAULT '',
                    created_by INTEGER NOT NULL REFERENCES users(id),
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
            ");
            $pdo->exec('INSERT INTO loans_migration (id, borrower_name, borrower_phone, purpose, pickup_location, destination, start_at, end_at, ambulance_id, driver_id, status, notes, created_by, created_at) SELECT id, borrower_name, borrower_phone, purpose, pickup_location, destination, start_at, end_at, ambulance_id, driver_id, status, notes, created_by, created_at FROM loans');
            $pdo->exec('DROP TABLE loans');
            $pdo->exec('ALTER TABLE loans_migration RENAME TO loans');
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $pdo->exec('PRAGMA foreign_keys = ON');
            throw $exception;
        }
        $pdo->exec('PRAGMA foreign_keys = ON');
    }

    $reportColumns = array_column($pdo->query('PRAGMA table_info(reports)')->fetchAll(), 'name');
    foreach (['actual_start_at', 'actual_end_at', 'destination', 'purpose'] as $column) {
        if (!in_array($column, $reportColumns, true)) {
            $pdo->exec('ALTER TABLE reports ADD COLUMN ' . $column . " TEXT NOT NULL DEFAULT ''");
        }
    }

    $loanColumns = array_column($pdo->query('PRAGMA table_info(loans)')->fetchAll(), 'name');
    if (!in_array('is_late_entry', $loanColumns, true)) {
        $pdo->exec('ALTER TABLE loans ADD COLUMN is_late_entry INTEGER NOT NULL DEFAULT 0');
    }
    if (!in_array('actual_event_at', $loanColumns, true)) {
        $pdo->exec('ALTER TABLE loans ADD COLUMN actual_event_at TEXT');
    }

    $pdo->exec("
        CREATE INDEX IF NOT EXISTS idx_loans_start_at ON loans(start_at);
        CREATE INDEX IF NOT EXISTS idx_loans_borrower_name ON loans(borrower_name);
        CREATE INDEX IF NOT EXISTS idx_loans_ambulance_id ON loans(ambulance_id);
        CREATE INDEX IF NOT EXISTS idx_loans_driver_id ON loans(driver_id);
    ");

    seed_demo_data($pdo);
    return $pdo;
}

function respond(array $body, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function request_data(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '', true);
    return is_array($data) ? $data : [];
}

function require_user(?string $role = null): array
{
    $user = $_SESSION['user'] ?? null;
    if (!is_array($user)) {
        respond(['error' => 'Silakan masuk terlebih dahulu.'], 401);
    }
    $statement = db()->prepare('SELECT id, name, username, role, phone, active FROM users WHERE id=?');
    $statement->execute([(int) $user['id']]);
    $account = $statement->fetch();
    if ($account && !(int) $account['active']) {
        unset($_SESSION['user']);
        respond(['error' => 'Akun Anda telah dinonaktifkan. Hubungi Admin untuk mengaktifkannya kembali.'], 401);
    }
    if (!$account || $account['role'] !== $user['role']) {
        unset($_SESSION['user']);
        respond(['error' => 'Hak akses akun berubah. Silakan masuk kembali.'], 401);
    }
    unset($account['active']);
    $_SESSION['user'] = $account;
    $user = $account;
    if ($role !== null && $user['role'] !== $role) {
        respond(['error' => 'Anda tidak memiliki izin untuk tindakan ini.'], 403);
    }
    return $user;
}

function require_csrf(): void
{
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($provided) || !hash_equals((string) ($_SESSION['csrf'] ?? ''), $provided)) {
        respond(['error' => 'Sesi formulir tidak berlaku. Muat ulang halaman dan coba lagi.'], 419);
    }
}

function clean_text(array $data, string $key, string $label, int $max = 180): string
{
    $value = trim((string) ($data[$key] ?? ''));
    if ($value === '' || mb_strlen($value) > $max) {
        respond(['error' => $label . ' wajib diisi (maksimal ' . $max . ' karakter).'], 422);
    }
    return $value;
}

function valid_datetime(string $value): bool
{
    $date = DateTime::createFromFormat('Y-m-d\TH:i', $value);
    return $date !== false && $date->format('Y-m-d\TH:i') === $value;
}

function loan_conflict(PDO $pdo, int $ambulanceId, string $startAt, string $endAt, int $excludeId = 0): ?array
{
    if (!valid_datetime($startAt) || !valid_datetime($endAt)) {
        return null;
    }
    $sql = "SELECT l.id, l.borrower_name, a.code AS ambulance_code, a.plate AS ambulance_plate,
                   u.name AS driver_name, l.start_at, l.end_at
            FROM loans l
            JOIN ambulances a ON a.id = l.ambulance_id
            JOIN users u ON u.id = l.driver_id
            WHERE l.status <> 'cancelled'
              AND l.id <> :exclude
              AND l.start_at < :end_at AND l.end_at > :start_at
              AND l.ambulance_id = :ambulance
            LIMIT 1";
    $statement = $pdo->prepare($sql);
    $statement->execute([
        ':exclude' => $excludeId,
        ':end_at' => str_replace('T', ' ', $endAt),
        ':start_at' => str_replace('T', ' ', $startAt),
        ':ambulance' => $ambulanceId,
    ]);
    return $statement->fetch() ?: null;
}

function available_ambulances(PDO $pdo, string $startAt, string $endAt, int $excludeId): array
{
    $statement = $pdo->prepare("
        SELECT a.id, a.code, a.plate
        FROM ambulances a
        WHERE a.active = 1
          AND NOT EXISTS (
              SELECT 1 FROM loans l
              WHERE l.ambulance_id = a.id
                AND l.status <> 'cancelled'
                AND l.id <> :exclude_unit
                AND l.start_at < :end_unit AND l.end_at > :start_unit
          )
        ORDER BY a.code
    ");
    $statement->execute([
        ':exclude_unit' => $excludeId,
        ':end_unit' => str_replace('T', ' ', $endAt),
        ':start_unit' => str_replace('T', ' ', $startAt),
    ]);
    return $statement->fetchAll();
}

function get_data(PDO $pdo, array $user): array
{
    if ($user['role'] === 'admin') {
        $users = $pdo->query("SELECT id, name, username, role, phone, active FROM users WHERE role='driver' ORDER BY name")->fetchAll();
        $drivers = $pdo->query("SELECT id, name, username, phone, active FROM users WHERE role = 'driver' ORDER BY name")->fetchAll();
        $ambulances = $pdo->query('SELECT id, code, plate, active FROM ambulances ORDER BY code')->fetchAll();
        $loans = $pdo->query("
            SELECT l.*, a.code AS ambulance_code, a.plate AS ambulance_plate, u.name AS driver_name,
                   r.id AS report_id, r.status AS report_status, r.actual_start_at AS report_actual_start_at,
                   r.actual_end_at AS report_actual_end_at, r.destination AS report_destination,
                   r.purpose AS report_purpose, r.created_at AS report_created_at
            FROM loans l JOIN ambulances a ON a.id = l.ambulance_id
            JOIN users u ON u.id = l.driver_id
            LEFT JOIN reports r ON r.loan_id = l.id
            ORDER BY l.start_at DESC
        ")->fetchAll();
        $reports = $pdo->query("
            SELECT r.*, l.borrower_name, l.purpose, l.start_at, l.end_at, a.code AS ambulance_code,
                   u.name AS driver_name
            FROM reports r JOIN loans l ON l.id = r.loan_id
            JOIN ambulances a ON a.id = l.ambulance_id JOIN users u ON u.id = r.driver_id
            ORDER BY r.created_at DESC
        ")->fetchAll();
        $counts = $pdo->query("
            SELECT
              (SELECT COUNT(*) FROM loans WHERE status IN ('scheduled', 'ongoing')) AS active_loans,
              (SELECT COUNT(*) FROM ambulances WHERE active = 1) AS available_units,
              (SELECT COUNT(*) FROM users WHERE role = 'driver' AND active = 1) AS active_drivers,
              (SELECT COUNT(*) FROM reports WHERE status = 'submitted') AS pending_reports
        ")->fetch();
    } else {
        $driverId = (int) $user['id'];
        $statement = $pdo->prepare("
            SELECT l.*, a.code AS ambulance_code, a.plate AS ambulance_plate, u.name AS driver_name,
                   r.id AS report_id, r.status AS report_status, r.actual_start_at AS report_actual_start_at,
                   r.actual_end_at AS report_actual_end_at, r.destination AS report_destination,
                   r.purpose AS report_purpose, r.created_at AS report_created_at
            FROM loans l JOIN ambulances a ON a.id = l.ambulance_id
            JOIN users u ON u.id = l.driver_id LEFT JOIN reports r ON r.loan_id = l.id
            WHERE l.driver_id = ? ORDER BY l.start_at DESC
        ");
        $statement->execute([$driverId]);
        $loans = $statement->fetchAll();
        $statement = $pdo->prepare("
            SELECT r.*, l.borrower_name, l.purpose, l.start_at, l.end_at, a.code AS ambulance_code,
                   u.name AS driver_name
            FROM reports r JOIN loans l ON l.id = r.loan_id JOIN ambulances a ON a.id = l.ambulance_id
            JOIN users u ON u.id = r.driver_id WHERE r.driver_id = ? ORDER BY r.created_at DESC
        ");
        $statement->execute([$driverId]);
        $reports = $statement->fetchAll();
        $users = [];
        $drivers = [];
        $ambulances = [];
        $counts = [
            'active_loans' => count(array_filter($loans, static fn($loan) => in_array($loan['status'], ['scheduled', 'ongoing'], true))),
            'available_units' => 0,
            'active_drivers' => 0,
            'pending_reports' => 0,
        ];
    }
    return ['users' => $users, 'drivers' => $drivers, 'ambulances' => $ambulances, 'loans' => $loans, 'reports' => $reports, 'counts' => $counts];
}

try {
    $pdo = db();
    if (isset($_GET['api'])) {
        $action = (string) $_GET['api'];
        $data = request_data();
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

        if ($action === 'login' && $method === 'POST') {
            require_csrf();
            $username = trim((string) ($data['username'] ?? ''));
            $password = (string) ($data['password'] ?? '');
            $statement = $pdo->prepare('SELECT id, name, username, password_hash, role, phone, active FROM users WHERE username = ?');
            $statement->execute([$username]);
            $account = $statement->fetch();
            if ($account && !(int) $account['active']) {
                respond(['error' => 'Akun Anda telah dinonaktifkan. Hubungi Admin untuk mengaktifkannya kembali.'], 403);
            }
            if (!$account || !password_verify($password, $account['password_hash'])) {
                respond(['error' => 'Nama pengguna atau kata sandi tidak sesuai.'], 401);
            }
            session_regenerate_id(true);
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            unset($account['password_hash'], $account['active']);
            $_SESSION['user'] = $account;
            respond(['user' => $account, 'csrf' => $_SESSION['csrf']]);
        }

        if ($action === 'logout' && $method === 'POST') {
            require_user();
            require_csrf();
            $_SESSION = [];
            session_regenerate_id(true);
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            respond(['ok' => true, 'csrf' => $_SESSION['csrf']]);
        }

        if ($action === 'me' && $method === 'GET') {
            respond(['user' => $_SESSION['user'] ?? null, 'csrf' => $_SESSION['csrf']]);
        }

        $user = require_user();
        if ($action === 'data' && $method === 'GET') {
            respond(get_data($pdo, $user));
        }

        require_csrf();
        if ($action === 'driver.save' && $method === 'POST') {
            require_user('admin');
            $id = (int) ($data['id'] ?? 0);
            $name = clean_text($data, 'name', 'Nama sopir');
            $username = clean_text($data, 'username', 'Nama pengguna', 50);
            $phone = clean_text($data, 'phone', 'Nomor telepon', 40);
            $active = !empty($data['active']) ? 1 : 0;
            if ($id > 0) {
                if (trim((string) ($data['password'] ?? '')) !== '') {
                    $statement = $pdo->prepare("UPDATE users SET name=?, username=?, phone=?, active=?, password_hash=? WHERE id=? AND role='driver'");
                    $statement->execute([$name, $username, $phone, $active, password_hash((string) $data['password'], PASSWORD_DEFAULT), $id]);
                } else {
                    $statement = $pdo->prepare("UPDATE users SET name=?, username=?, phone=?, active=? WHERE id=? AND role='driver'");
                    $statement->execute([$name, $username, $phone, $active, $id]);
                }
            } else {
                $password = (string) ($data['password'] ?? '');
                if ($password === '') {
                    respond(['error' => 'Kata sandi wajib diisi untuk akun baru.'], 422);
                }
                $statement = $pdo->prepare("INSERT INTO users (name, username, phone, active, password_hash, role) VALUES (?, ?, ?, ?, ?, 'driver')");
                $statement->execute([$name, $username, $phone, $active, password_hash($password, PASSWORD_DEFAULT)]);
            }
            respond(['ok' => true]);
        }

        if ($action === 'ambulance.save' && $method === 'POST') {
            require_user('admin');
            $id = (int) ($data['id'] ?? 0);
            $code = clean_text($data, 'code', 'Kode unit', 40);
            $plate = clean_text($data, 'plate', 'Nomor polisi', 40);
            $active = !empty($data['active']) ? 1 : 0;
            if ($id > 0) {
                $statement = $pdo->prepare('UPDATE ambulances SET code=?, plate=?, active=? WHERE id=?');
                $statement->execute([$code, $plate, $active, $id]);
            } else {
                $statement = $pdo->prepare('INSERT INTO ambulances (code, plate, active) VALUES (?, ?, ?)');
                $statement->execute([$code, $plate, $active]);
            }
            respond(['ok' => true]);
        }

        if ($action === 'loan.save' && $method === 'POST') {
            require_user('admin');
            $id = (int) ($data['id'] ?? 0);
            $borrower = clean_text($data, 'borrower_name', 'Nama peminjam');
            $phone = clean_text($data, 'borrower_phone', 'Nomor telepon peminjam', 40);
            $purpose = clean_text($data, 'purpose', 'Keperluan');
            $pickup = clean_text($data, 'pickup_location', 'Lokasi penjemputan');
            $destination = clean_text($data, 'destination', 'Tujuan');
            $start = (string) ($data['start_at'] ?? '');
            $end = (string) ($data['end_at'] ?? '');
            $ambulanceId = (int) ($data['ambulance_id'] ?? 0);
            $driverId = (int) ($data['driver_id'] ?? 0);
            $notes = trim((string) ($data['notes'] ?? ''));
            $isLateEntry = !empty($data['is_late_entry']) ? 1 : 0;
            $actualEventAt = trim((string) ($data['actual_event_at'] ?? ''));
            $status = (string) ($data['status'] ?? 'scheduled');
            if (!in_array($status, ['requested', 'scheduled', 'ongoing', 'completed', 'cancelled'], true)) {
                respond(['error' => 'Status peminjaman tidak valid.'], 422);
            }
            if (!valid_datetime($start) || !valid_datetime($end)) {
                respond(['error' => 'Waktu mulai dan selesai wajib diisi dengan format yang benar.'], 422);
            }
            if ($isLateEntry && !valid_datetime($actualEventAt)) {
                respond(['error' => 'Waktu kejadian aktual wajib diisi untuk entri susulan.'], 422);
            }
            $unit = $pdo->prepare('SELECT id FROM ambulances WHERE id=? AND active=1');
            $unit->execute([$ambulanceId]);
            $driver = $pdo->prepare("SELECT id FROM users WHERE id=? AND role='driver' AND active=1");
            $driver->execute([$driverId]);
            if (!$unit->fetch() || !$driver->fetch()) {
                respond(['error' => 'Pilih unit ambulans dan sopir aktif yang tersedia.'], 422);
            }
            $conflict = $status === 'cancelled' ? null : loan_conflict($pdo, $ambulanceId, $start, $end, $id);
            if ($conflict !== null) {
                respond([
                    'error' => 'Jadwal ambulans bertabrakan dengan peminjaman #' . $conflict['id'] . ' (' . $conflict['borrower_name'] . ').',
                    'available_ambulances' => available_ambulances($pdo, $start, $end, $id),
                ], 409);
            }
            $start = str_replace('T', ' ', $start);
            $end = str_replace('T', ' ', $end);
            if ($id > 0) {
                $statement = $pdo->prepare('UPDATE loans SET borrower_name=?, borrower_phone=?, purpose=?, pickup_location=?, destination=?, start_at=?, end_at=?, ambulance_id=?, driver_id=?, status=?, notes=?, is_late_entry=?, actual_event_at=? WHERE id=?');
                $statement->execute([$borrower, $phone, $purpose, $pickup, $destination, $start, $end, $ambulanceId, $driverId, $status, $notes, $isLateEntry, $isLateEntry ? str_replace('T', ' ', $actualEventAt) : null, $id]);
            } else {
                $statement = $pdo->prepare('INSERT INTO loans (borrower_name, borrower_phone, purpose, pickup_location, destination, start_at, end_at, ambulance_id, driver_id, status, notes, is_late_entry, actual_event_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
                $statement->execute([$borrower, $phone, $purpose, $pickup, $destination, $start, $end, $ambulanceId, $driverId, $status, $notes, $isLateEntry, $isLateEntry ? str_replace('T', ' ', $actualEventAt) : null, $user['id']]);
            }
            respond(['ok' => true]);
        }

        if ($action === 'loan.move' && $method === 'POST') {
            require_user('admin');
            $loanId = (int) ($data['id'] ?? 0);
            $ambulanceId = (int) ($data['ambulance_id'] ?? 0);
            $statement = $pdo->prepare("SELECT id, start_at, end_at, status FROM loans WHERE id=? AND status <> 'cancelled'");
            $statement->execute([$loanId]);
            $loan = $statement->fetch();
            $unit = $pdo->prepare('SELECT id FROM ambulances WHERE id=? AND active=1');
            $unit->execute([$ambulanceId]);
            if (!$loan || !$unit->fetch()) {
                respond(['error' => 'Peminjaman atau ambulans aktif tidak ditemukan.'], 404);
            }
            $conflict = loan_conflict($pdo, $ambulanceId, str_replace(' ', 'T', substr($loan['start_at'], 0, 16)), str_replace(' ', 'T', substr($loan['end_at'], 0, 16)), $loanId);
            if ($conflict !== null) {
                respond(['error' => 'Ambulans tersebut berbenturan dengan peminjaman #' . $conflict['id'] . ' (' . $conflict['borrower_name'] . ').'], 409);
            }
            $statement = $pdo->prepare('UPDATE loans SET ambulance_id=? WHERE id=?');
            $statement->execute([$ambulanceId, $loanId]);
            respond(['ok' => true]);
        }

        if ($action === 'loan.status' && $method === 'POST') {
            require_user('admin');
            $loanId = (int) ($data['id'] ?? 0);
            $status = (string) ($data['status'] ?? '');
            if (!in_array($status, ['requested', 'scheduled', 'ongoing', 'completed', 'cancelled'], true)) {
                respond(['error' => 'Perubahan status tidak valid.'], 422);
            }
            $statement = $pdo->prepare('SELECT id, ambulance_id, start_at, end_at FROM loans WHERE id=?');
            $statement->execute([$loanId]);
            $loan = $statement->fetch();
            if (!$loan) {
                respond(['error' => 'Peminjaman tidak ditemukan.'], 404);
            }
            if ($status !== 'cancelled') {
                $conflict = loan_conflict($pdo, (int) $loan['ambulance_id'], str_replace(' ', 'T', substr($loan['start_at'], 0, 16)), str_replace(' ', 'T', substr($loan['end_at'], 0, 16)), $loanId);
                if ($conflict !== null) {
                    respond(['error' => 'Jadwal ambulans bertabrakan dengan peminjaman #' . $conflict['id'] . '.'], 409);
                }
            }
            $statement = $pdo->prepare('UPDATE loans SET status=? WHERE id=?');
            $statement->execute([$status, $loanId]);
            respond(['ok' => true]);
        }

        if ($action === 'report.submit' && $method === 'POST') {
            require_user('driver');
            $loanId = (int) ($data['loan_id'] ?? 0);
            $actualStart = (string) ($data['actual_start_at'] ?? '');
            $actualEnd = (string) ($data['actual_end_at'] ?? '');
            $destination = clean_text($data, 'destination', 'Tujuan', 180);
            $purpose = clean_text($data, 'purpose', 'Keperluan', 180);
            if (!valid_datetime($actualStart) || !valid_datetime($actualEnd)) {
                respond(['error' => 'Jam keluar dan masuk aktual wajib diisi dengan format yang benar.'], 422);
            }
            $statement = $pdo->prepare('SELECT id FROM loans WHERE id=? AND driver_id=?');
            $statement->execute([$loanId, $user['id']]);
            if (!$statement->fetch()) {
                respond(['error' => 'Peminjaman tidak ditemukan atau bukan tugas Anda.'], 404);
            }
            $statement = $pdo->prepare('SELECT id FROM reports WHERE loan_id=?');
            $statement->execute([$loanId]);
            if ($statement->fetch()) {
                respond(['error' => 'Laporan untuk peminjaman ini sudah dikirim.'], 409);
            }
            $statement = $pdo->prepare('INSERT INTO reports (loan_id, driver_id, start_km, end_km, fuel, actual_start_at, actual_end_at, destination, purpose) VALUES (?, ?, 0, 0, \'\', ?, ?, ?, ?)');
            $statement->execute([
                $loanId, $user['id'],
                str_replace('T', ' ', $actualStart), str_replace('T', ' ', $actualEnd),
                $destination, $purpose,
            ]);
            respond(['ok' => true]);
        }

        respond(['error' => 'Permintaan tidak dikenali.'], 404);
    }
} catch (PDOException $exception) {
    if (isset($_GET['api'])) {
        $detail = strtolower($exception->getMessage());
        $message = strpos($detail, 'users.username') !== false
            ? 'Nama pengguna tersebut sudah digunakan.'
            : (strpos($detail, 'reports.loan_id') !== false
                ? 'Laporan untuk peminjaman ini sudah dikirim.'
                : 'Data tidak dapat disimpan. Periksa kembali isian dan coba lagi.');
        respond(['error' => $message], 422);
    }
    error_log($exception->getMessage());
    http_response_code(500);
    exit('Aplikasi tidak dapat memuat data. Periksa konfigurasi database.');
} catch (Throwable $exception) {
    if (isset($_GET['api'])) {
        error_log($exception->getMessage());
        respond(['error' => 'Terjadi kesalahan saat memproses permintaan. Silakan coba kembali.'], 500);
    }
    error_log($exception->getMessage());
    http_response_code(500);
    exit('Aplikasi tidak dapat dimulai. Periksa konfigurasi server.');
}

?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="<?= htmlspecialchars($_SESSION['csrf'], ENT_QUOTES, 'UTF-8') ?>">
    <title>Layanan Ambulans — Peminjaman Ambulans</title>
    <link rel="stylesheet" href="assets/app.css">
</head>
<body>
    <div id="app" class="app-shell">
        <main class="loading-screen" aria-live="polite">Memuat aplikasi…</main>
    </div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <script src="assets/app.js" defer></script>
</body>
</html>
