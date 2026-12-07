<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$isHttps = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
session_set_cookie_params([
    'httponly' => true,
    'secure' => $isHttps,
    'samesite' => 'Lax',
]);
session_start();

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function request_data(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw === false ? '' : $raw, true);
    if (!is_array($data)) {
        respond(['error' => 'Invalid JSON request.'], 400);
    }
    return $data;
}

function database(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=utf8mb4',
        $config['host'],
        $config['database']
    );
    $pdo = new PDO($dsn, $config['username'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function current_user(): ?array
{
    if (!isset($_SESSION['user']) || !is_array($_SESSION['user'])) {
        return null;
    }

    return array_intersect_key(
        $_SESSION['user'],
        array_flip(['id', 'name', 'email', 'category'])
    );
}

function require_user(): array
{
    $user = current_user();
    if ($user === null) {
        respond(['error' => 'Please log in to continue.'], 401);
    }
    return $user;
}

function require_csrf(): void
{
    $expected = $_SESSION['csrf_token'] ?? '';
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($expected) || $expected === '' || !hash_equals($expected, $provided)) {
        respond(['error' => 'Your session expired. Refresh the page and try again.'], 403);
    }
}

function new_csrf_token(): string
{
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf_token'];
}

function add_audit(PDO $pdo, int $userId, string $role, string $message): void
{
    $statement = $pdo->prepare(
        'INSERT INTO audit_logs (user_id, entry) VALUES (?, ?)'
    );
    $statement->execute([
        $userId,
        sprintf('[%s] [%s] %s', date('H:i:s'), strtoupper($role), $message),
    ]);
}

function private_messages(PDO $pdo, int $patientId, int $doctorId): array
{
    $statement = $pdo->prepare(
        'SELECT m.id, m.patient_id AS patientId, m.doctor_id AS doctorId,
                m.sender_id AS senderId, m.message_type AS type, m.body,
                m.created_at AS createdAt, sender.name AS senderName,
                sender.category AS senderCategory
         FROM patient_messages m
         JOIN users sender ON sender.id = m.sender_id
         WHERE m.patient_id = ? AND m.doctor_id = ?
         ORDER BY m.id'
    );
    $statement->execute([$patientId, $doctorId]);
    $messages = $statement->fetchAll();
    foreach ($messages as &$message) {
        $message['id'] = (int) $message['id'];
        $message['patientId'] = (int) $message['patientId'];
        $message['doctorId'] = (int) $message['doctorId'];
        $message['senderId'] = (int) $message['senderId'];
    }
    unset($message);
    return $messages;
}

try {
    $pdo = database();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = $_GET['action'] ?? '';

    if ($method === 'GET' && $action === 'session') {
        $token = $_SESSION['csrf_token'] ?? new_csrf_token();
        respond(['user' => current_user(), 'csrfToken' => $token]);
    }

    if ($method === 'GET' && $action === 'messages') {
        $user = require_user();
        $userId = (int) $user['id'];
        $role = (string) $user['category'];

        if ($role === 'patient') {
            $statement = $pdo->prepare(
                'SELECT doctor_id FROM doctor_patient_links WHERE patient_id = ?'
            );
            $statement->execute([$userId]);
            $doctorId = $statement->fetchColumn();
            if ($doctorId === false) {
                respond(['messages' => []]);
            }
            $patientId = $userId;
            $doctorId = (int) $doctorId;
        } elseif ($role === 'clinician') {
            $patientId = filter_var($_GET['patientId'] ?? null, FILTER_VALIDATE_INT);
            if ($patientId === false || $patientId === null || $patientId < 1) {
                respond(['error' => 'Select a valid patient.'], 422);
            }
            $statement = $pdo->prepare(
                'SELECT 1 FROM doctor_patient_links WHERE patient_id = ? AND doctor_id = ?'
            );
            $statement->execute([$patientId, $userId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'This patient is not connected to your account.'], 403);
            }
            $doctorId = $userId;
            $patientId = (int) $patientId;
        } else {
            respond(['error' => 'Only patients and their connected doctors can access messages.'], 403);
        }

        respond(['messages' => private_messages($pdo, $patientId, $doctorId)]);
    }

    if ($method === 'GET' && $action === 'dashboard') {
        $user = require_user();
        $userId = (int) $user['id'];
        $role = (string) $user['category'];
        $doctors = [];
        $patients = [];
        $caregivers = [];
        $caregiverRequests = [];
        $selectedDoctorId = null;
        $selectedPatientId = null;
        $messages = [];

        if ($role === 'patient') {
            $statement = $pdo->query(
                "SELECT id, name FROM users WHERE category = 'clinician' ORDER BY name, id"
            );
            $doctors = $statement->fetchAll();
            foreach ($doctors as &$doctor) {
                $doctor['id'] = (int) $doctor['id'];
            }
            unset($doctor);

            $statement = $pdo->prepare(
                'SELECT doctor_id FROM doctor_patient_links WHERE patient_id = ?'
            );
            $statement->execute([$userId]);
            $selectedDoctorId = $statement->fetchColumn();
            $selectedDoctorId = $selectedDoctorId === false ? null : (int) $selectedDoctorId;

            $statement = $pdo->prepare(
                "SELECT u.id, u.name
                 FROM caregiver_patient_links cpl
                 JOIN users u ON u.id = cpl.caregiver_id
                 WHERE cpl.patient_id = ? AND cpl.status = 'approved'
                 ORDER BY u.name, u.id"
            );
            $statement->execute([$userId]);
            $caregivers = $statement->fetchAll();

            $statement = $pdo->prepare(
                "SELECT u.id, u.name
                 FROM caregiver_patient_links cpl
                 JOIN users u ON u.id = cpl.caregiver_id
                 WHERE cpl.patient_id = ? AND cpl.status = 'pending'
                 ORDER BY cpl.created_at, u.name, u.id"
            );
            $statement->execute([$userId]);
            $caregiverRequests = $statement->fetchAll();
            foreach ($caregivers as &$caregiver) {
                $caregiver['id'] = (int) $caregiver['id'];
            }
            unset($caregiver);
            foreach ($caregiverRequests as &$caregiverRequest) {
                $caregiverRequest['id'] = (int) $caregiverRequest['id'];
            }
            unset($caregiverRequest);
        } elseif ($role === 'clinician') {
            $statement = $pdo->prepare(
                'SELECT u.id, u.name
                 FROM doctor_patient_links dpl
                 JOIN users u ON u.id = dpl.patient_id
                 WHERE dpl.doctor_id = ?
                 ORDER BY u.name, u.id'
            );
            $statement->execute([$userId]);
            $patients = $statement->fetchAll();
            foreach ($patients as &$patient) {
                $patient['id'] = (int) $patient['id'];
            }
            unset($patient);

            $requestedPatientId = $_GET['patientId'] ?? null;
            if ($requestedPatientId !== null) {
                $requestedPatientId = filter_var($requestedPatientId, FILTER_VALIDATE_INT);
                if ($requestedPatientId === false || $requestedPatientId < 1) {
                    respond(['error' => 'Select a valid patient.'], 422);
                }
                $selectedPatientId = (int) $requestedPatientId;
                $isLinkedPatient = array_filter(
                    $patients,
                    static fn(array $patient): bool => $patient['id'] === $selectedPatientId
                );
                if ($isLinkedPatient === []) {
                    respond(['error' => 'This patient is not connected to your account.'], 403);
                }
            } elseif ($patients !== []) {
                $selectedPatientId = $patients[0]['id'];
            }
        } elseif ($role === 'caregiver') {
            $statement = $pdo->prepare(
                "SELECT u.id, u.name
                 FROM caregiver_patient_links cpl
                 JOIN users u ON u.id = cpl.patient_id
                 WHERE cpl.caregiver_id = ? AND cpl.status = 'approved'
                 ORDER BY u.name, u.id"
            );
            $statement->execute([$userId]);
            $patients = $statement->fetchAll();
            foreach ($patients as &$patient) {
                $patient['id'] = (int) $patient['id'];
            }
            unset($patient);

            $requestedPatientId = $_GET['patientId'] ?? null;
            if ($requestedPatientId !== null) {
                $requestedPatientId = filter_var($requestedPatientId, FILTER_VALIDATE_INT);
                if ($requestedPatientId === false || $requestedPatientId < 1) {
                    respond(['error' => 'Select a valid patient.'], 422);
                }
                $selectedPatientId = (int) $requestedPatientId;
                $isLinkedPatient = array_filter(
                    $patients,
                    static fn(array $patient): bool => $patient['id'] === $selectedPatientId
                );
                if ($isLinkedPatient === []) {
                    respond(['error' => 'This patient has not approved your access request.'], 403);
                }
            } elseif ($patients !== []) {
                $selectedPatientId = $patients[0]['id'];
            }
        }

        $prescriptionQuery = '
            SELECT p.id, p.user_id AS createdByUserId, p.patient_id AS patientId,
                   patient.name AS patientName, prescriber.name AS prescriberName,
                   adherence_reporter.name AS adherenceReporterName,
                   p.adherence_reported_at AS adherenceReportedAt,
                   p.name, p.ingredient, p.schedule, p.doctor,
                   p.refills_left AS refillsLeft, p.instructions, p.status,
                   p.clinician_verified AS clinicianVerified
            FROM prescriptions p
            LEFT JOIN users patient ON patient.id = p.patient_id
            LEFT JOIN users adherence_reporter ON adherence_reporter.id = p.adherence_reported_by
            JOIN users prescriber ON prescriber.id = p.user_id
        ';
        if ($role === 'patient') {
            $statement = $pdo->prepare(
                $prescriptionQuery .
                ' WHERE p.patient_id = ? OR (p.user_id = ? AND p.patient_id IS NULL) ORDER BY p.id'
            );
            $statement->execute([$userId, $userId]);
        } elseif ($role === 'clinician') {
            $statement = $pdo->prepare(
                $prescriptionQuery .
                ' WHERE (p.user_id = ? AND p.patient_id IS NULL)
                    OR (p.patient_id = ? AND EXISTS (
                        SELECT 1 FROM doctor_patient_links dpl
                        WHERE dpl.doctor_id = ? AND dpl.patient_id = p.patient_id
                    ))
                 ORDER BY p.id'
            );
            $statement->execute([$userId, $selectedPatientId ?? 0, $userId]);
        } elseif ($role === 'caregiver') {
            $statement = $pdo->prepare(
                $prescriptionQuery .
                " WHERE p.patient_id = ? AND EXISTS (
                    SELECT 1 FROM caregiver_patient_links cpl
                    WHERE cpl.caregiver_id = ? AND cpl.patient_id = p.patient_id
                      AND cpl.status = 'approved'
                )
                ORDER BY p.id"
            );
            $statement->execute([$selectedPatientId ?? 0, $userId]);
        } else {
            $statement = $pdo->prepare(
                $prescriptionQuery . ' WHERE p.user_id = ? ORDER BY p.id'
            );
            $statement->execute([$userId]);
        }
        $prescriptions = $statement->fetchAll();
        foreach ($prescriptions as &$prescription) {
            $prescription['id'] = (int) $prescription['id'];
            $prescription['createdByUserId'] = (int) $prescription['createdByUserId'];
            $prescription['patientId'] = $prescription['patientId'] === null
                ? null
                : (int) $prescription['patientId'];
            $prescription['refillsLeft'] = (int) $prescription['refillsLeft'];
            $prescription['clinicianVerified'] = (bool) $prescription['clinicianVerified'];
            $prescription['doses'] = [];
        }
        unset($prescription);

        if ($prescriptions !== []) {
            $prescriptionIds = array_column($prescriptions, 'id');
            $placeholders = implode(',', array_fill(0, count($prescriptionIds), '?'));
            $statement = $pdo->prepare(
                "SELECT d.id, d.prescription_id AS prescriptionId, d.shift,
                        d.scheduled_time AS scheduledTime, d.pills_per_dose AS pillsPerDose,
                        d.status, d.adherence_reported_at AS adherenceReportedAt,
                        reporter.name AS adherenceReporterName
                 FROM prescription_doses d
                 LEFT JOIN users reporter ON reporter.id = d.adherence_reported_by
                 WHERE d.prescription_id IN ({$placeholders})
                 ORDER BY d.prescription_id, d.shift"
            );
            $statement->execute($prescriptionIds);
            $dosesByPrescription = [];
            foreach ($statement->fetchAll() as $dose) {
                $dose['id'] = (int) $dose['id'];
                $dose['prescriptionId'] = (int) $dose['prescriptionId'];
                $dose['pillsPerDose'] = (int) $dose['pillsPerDose'];
                $dosesByPrescription[$dose['prescriptionId']][] = $dose;
            }
            foreach ($prescriptions as &$prescription) {
                $prescription['doses'] = $dosesByPrescription[$prescription['id']] ?? [];
            }
            unset($prescription);
        }

        if ($role === 'patient' && $selectedDoctorId !== null) {
            $messagePatientId = $userId;
            $messageDoctorId = $selectedDoctorId;
        } elseif ($role === 'clinician' && $selectedPatientId !== null) {
            $messagePatientId = $selectedPatientId;
            $messageDoctorId = $userId;
        } else {
            $messagePatientId = null;
            $messageDoctorId = null;
        }
        if ($messagePatientId !== null && $messageDoctorId !== null) {
            $messages = private_messages($pdo, $messagePatientId, $messageDoctorId);
        }

        $statement = $pdo->prepare(
            'SELECT entry FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT 100'
        );
        $statement->execute([$user['id']]);
        respond([
            'user' => $user,
            'prescriptions' => $prescriptions,
            'doctors' => $doctors,
            'patients' => $patients,
            'caregivers' => $caregivers,
            'caregiverRequests' => $caregiverRequests,
            'selectedDoctorId' => $selectedDoctorId,
            'selectedPatientId' => $selectedPatientId,
            'messages' => $messages,
            'auditLogs' => array_column($statement->fetchAll(), 'entry'),
            'csrfToken' => $_SESSION['csrf_token'] ?? new_csrf_token(),
        ]);
    }

    if ($method !== 'POST') {
        respond(['error' => 'Unsupported request.'], 405);
    }

    $data = request_data();
    if (in_array($action, ['register', 'login'], true)) {
        require_csrf();
    }

    if ($action === 'register') {
        $name = trim((string) ($data['name'] ?? ''));
        $email = strtolower(trim((string) ($data['email'] ?? '')));
        $category = (string) ($data['category'] ?? '');
        $password = (string) ($data['password'] ?? '');
        if ($name === '' || mb_strlen($name) > 120 || !filter_var($email, FILTER_VALIDATE_EMAIL)
            || strlen($email) > 254 || strlen($password) < 8
            || !in_array($category, ['patient', 'clinician', 'caregiver'], true)) {
            respond(['error' => 'Enter a valid name and email, a password of at least 8 characters, and a valid role.'], 422);
        }
        try {
            $statement = $pdo->prepare(
                'INSERT INTO users (name, email, category, password_hash) VALUES (?, ?, ?, ?)'
            );
            $statement->execute([$name, $email, $category, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') {
                respond(['error' => 'This email is already registered. Please log in instead.'], 409);
            }
            throw $error;
        }

        session_regenerate_id(true);
        $user = [
            'id' => (int) $pdo->lastInsertId(),
            'name' => $name,
            'email' => $email,
            'category' => $category,
        ];
        $_SESSION['user'] = $user;
        $token = new_csrf_token();
        add_audit($pdo, $user['id'], $category, 'Created a MedSafe+ profile.');
        respond(['user' => $user, 'csrfToken' => $token], 201);
    }

    if ($action === 'login') {
        $email = strtolower(trim((string) ($data['email'] ?? '')));
        $password = (string) ($data['password'] ?? '');
        $category = (string) ($data['category'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254 || $password === '') {
            respond(['error' => 'Enter a valid email address and password.'], 422);
        }
        $roleLabels = [
            'patient' => 'Patient',
            'clinician' => 'Doctor',
            'caregiver' => 'Caregiver',
        ];
        if (!isset($roleLabels[$category])) {
            respond(['error' => 'Select the role you registered with.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT id, name, email, category, password_hash FROM users WHERE email = ?'
        );
        $statement->execute([$email]);
        $record = $statement->fetch();
        if (!$record || !is_string($record['password_hash'])
            || !password_verify($password, $record['password_hash'])) {
            respond(['error' => 'Email or password is incorrect.'], 401);
        }
        if ($record['category'] !== $category) {
            $registeredRole = $roleLabels[$record['category']] ?? 'another role';
            respond([
                'error' => sprintf(
                    'This account is registered as %s, not %s. Please choose %s and try again.',
                    $registeredRole,
                    $roleLabels[$category],
                    $registeredRole
                ),
            ], 403);
        }
        session_regenerate_id(true);
        $user = [
            'id' => (int) $record['id'],
            'name' => $record['name'],
            'email' => $record['email'],
            'category' => $record['category'],
        ];
        $_SESSION['user'] = $user;
        $token = new_csrf_token();
        add_audit($pdo, $user['id'], $user['category'], 'Logged in.');
        respond(['user' => $user, 'csrfToken' => $token]);
    }

    require_csrf();
    $user = require_user();
    $userId = (int) $user['id'];
    $role = (string) $user['category'];

    if ($action === 'logout') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 42000,
                'path' => $params['path'],
                'domain' => $params['domain'],
                'secure' => $params['secure'],
                'httponly' => $params['httponly'],
                'samesite' => 'Lax',
            ]);
        }
        session_destroy();
        respond(['ok' => true]);
    }

    if ($action === 'request-caregiver-access') {
        if ($role !== 'caregiver') {
            respond(['error' => 'Only caregiver accounts can request patient access.'], 403);
        }
        $patientEmail = strtolower(trim((string) ($data['patientEmail'] ?? '')));
        if (!filter_var($patientEmail, FILTER_VALIDATE_EMAIL) || strlen($patientEmail) > 254) {
            respond(['error' => 'Enter a valid patient account email address.'], 422);
        }

        $statement = $pdo->prepare(
            "SELECT id FROM users WHERE email = ? AND category = 'patient'"
        );
        $statement->execute([$patientEmail]);
        $patientId = $statement->fetchColumn();
        if ($patientId !== false) {
            $patientId = (int) $patientId;
            $statement = $pdo->prepare(
                'SELECT status FROM caregiver_patient_links WHERE caregiver_id = ? AND patient_id = ?'
            );
            $statement->execute([$userId, $patientId]);
            $existingStatus = $statement->fetchColumn();
            if ($existingStatus === false) {
                $statement = $pdo->prepare(
                    "INSERT INTO caregiver_patient_links (caregiver_id, patient_id, status)
                     VALUES (?, ?, 'pending')"
                );
                $statement->execute([$userId, $patientId]);
                add_audit($pdo, $userId, $role, sprintf('Requested access to patient account %d.', $patientId));
            } elseif ($existingStatus === 'revoked') {
                $statement = $pdo->prepare(
                    "UPDATE caregiver_patient_links SET status = 'pending'
                     WHERE caregiver_id = ? AND patient_id = ? AND status = 'revoked'"
                );
                $statement->execute([$userId, $patientId]);
                add_audit($pdo, $userId, $role, sprintf('Renewed a request for patient account %d.', $patientId));
            }
        }
        respond([
            'ok' => true,
            'message' => 'If that patient account can receive a new caregiver request, it has been submitted for approval.',
        ]);
    }

    if ($action === 'respond-caregiver-access') {
        if ($role !== 'patient') {
            respond(['error' => 'Only patients can approve or decline caregiver access.'], 403);
        }
        $caregiverId = filter_var($data['caregiverId'] ?? null, FILTER_VALIDATE_INT);
        $decision = (string) ($data['decision'] ?? '');
        $transitions = [
            'approve' => ['approved', 'pending'],
            'decline' => ['declined', 'pending'],
            'revoke' => ['revoked', 'approved'],
        ];
        if ($caregiverId === false || $caregiverId < 1 || !isset($transitions[$decision])) {
            respond(['error' => 'Choose a valid caregiver access decision.'], 422);
        }
        [$newStatus, $requiredStatus] = $transitions[$decision];
        $statement = $pdo->prepare(
            'UPDATE caregiver_patient_links
             SET status = ?
             WHERE caregiver_id = ? AND patient_id = ? AND status = ?'
        );
        $statement->execute([$newStatus, $caregiverId, $userId, $requiredStatus]);
        if ($statement->rowCount() !== 1) {
            respond(['error' => 'That caregiver request is no longer available. Refresh and try again.'], 409);
        }
        $actionLabel = [
            'approve' => 'Approved',
            'decline' => 'Declined',
            'revoke' => 'Revoked',
        ][$decision];
        add_audit($pdo, $userId, $role, sprintf('%s caregiver access for account %d.', $actionLabel, $caregiverId));
        respond(['ok' => true]);
    }

    if ($action === 'link-doctor') {
        if ($role !== 'patient') {
            respond(['error' => 'Only patient accounts can select their doctor.'], 403);
        }
        $doctorId = filter_var($data['doctorId'] ?? null, FILTER_VALIDATE_INT);
        if ($doctorId === false || $doctorId < 1) {
            respond(['error' => 'Select a valid doctor.'], 422);
        }
        $statement = $pdo->prepare(
            "SELECT id FROM users WHERE id = ? AND category = 'clinician'"
        );
        $statement->execute([$doctorId]);
        if (!$statement->fetchColumn()) {
            respond(['error' => 'That doctor account could not be found.'], 404);
        }
        $statement = $pdo->prepare(
            'INSERT INTO doctor_patient_links (patient_id, doctor_id)
             VALUES (?, ?)
             ON DUPLICATE KEY UPDATE doctor_id = VALUES(doctor_id)'
        );
        $statement->execute([$userId, $doctorId]);
        add_audit($pdo, $userId, $role, sprintf('Selected doctor account %d.', $doctorId));
        respond(['ok' => true, 'doctorId' => (int) $doctorId]);
    }

    if ($action === 'send-message') {
        if (!in_array($role, ['patient', 'clinician'], true)) {
            respond(['error' => 'Only patients and doctors can use this conversation.'], 403);
        }
        $patientId = $role === 'patient'
            ? $userId
            : filter_var($data['patientId'] ?? null, FILTER_VALIDATE_INT);
        if ($patientId === false || $patientId < 1) {
            respond(['error' => 'Select a valid patient.'], 422);
        }
        $messageType = (string) ($data['type'] ?? 'message');
        if (!in_array($messageType, ['message', 'concern'], true)
            || ($role === 'clinician' && $messageType !== 'message')) {
            respond(['error' => 'Invalid message type.'], 422);
        }
        $body = trim((string) ($data['body'] ?? ''));
        if ($body === '' || mb_strlen($body) > 2000) {
            respond(['error' => 'Enter a message of 1 to 2000 characters.'], 422);
        }

        $statement = $pdo->prepare(
            'SELECT doctor_id FROM doctor_patient_links WHERE patient_id = ?'
        );
        $statement->execute([$patientId]);
        $doctorId = $statement->fetchColumn();
        if ($doctorId === false) {
            respond(['error' => 'Select a doctor before sending a message.'], 409);
        }
        $doctorId = (int) $doctorId;
        if ($role === 'clinician' && $doctorId !== $userId) {
            respond(['error' => 'This patient is not connected to your account.'], 403);
        }

        $statement = $pdo->prepare(
            'INSERT INTO patient_messages (patient_id, doctor_id, sender_id, message_type, body)
             VALUES (?, ?, ?, ?, ?)'
        );
        $statement->execute([$patientId, $doctorId, $userId, $messageType, $body]);
        add_audit(
            $pdo,
            $userId,
            $role,
            $messageType === 'concern' ? 'Sent a health concern to their doctor.' : 'Sent a private care message.'
        );
        respond(['ok' => true]);
    }

    if ($action === 'add-prescription') {
        if ($role !== 'clinician') {
            respond(['error' => 'Only doctors can send prescriptions to patients.'], 403);
        }
        $patientId = filter_var($data['patientId'] ?? null, FILTER_VALIDATE_INT);
        if ($patientId === false || $patientId < 1) {
            respond(['error' => 'Select a connected patient before sending a prescription.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT patient_id FROM doctor_patient_links WHERE patient_id = ? AND doctor_id = ?'
        );
        $statement->execute([$patientId, $userId]);
        if (!$statement->fetchColumn()) {
            respond(['error' => 'This patient is not connected to your account.'], 403);
        }
        $name = trim((string) ($data['name'] ?? ''));
        $ingredient = trim((string) ($data['ingredient'] ?? ''));
        $morningTime = (string) ($data['morningTime'] ?? '');
        $eveningTime = (string) ($data['eveningTime'] ?? '');
        $pillsPerMorning = filter_var($data['pillsPerMorning'] ?? null, FILTER_VALIDATE_INT);
        $pillsPerEvening = filter_var($data['pillsPerEvening'] ?? null, FILTER_VALIDATE_INT);
        $doctor = (string) $user['name'];
        $instructions = trim((string) ($data['instructions'] ?? ''));
        $refills = filter_var($data['refillsLeft'] ?? null, FILTER_VALIDATE_INT);
        $validMorningTime = preg_match('/^(?:0[5-9]|1[01]):(?:00|15|30|45)$/D', $morningTime) === 1;
        $validEveningTime = preg_match('/^(?:1[7-9]|2[0-3]):(?:00|15|30|45)$/D', $eveningTime) === 1;
        if ($name === '' || mb_strlen($name) > 180 || $ingredient === ''
            || mb_strlen($ingredient) > 180 || !$validMorningTime || !$validEveningTime
            || mb_strlen($doctor) > 180 || $instructions === '' || mb_strlen($instructions) > 500
            || $refills === false || $refills < 0
            || $pillsPerMorning === false || $pillsPerMorning < 1 || $pillsPerMorning > 99
            || $pillsPerEvening === false || $pillsPerEvening < 1 || $pillsPerEvening > 99) {
            respond(['error' => 'Enter valid medication details, AM and PM times, pill quantities, remaining stock, and doctor instructions.'], 422);
        }
        $pdo->beginTransaction();
        $statement = $pdo->prepare(
            'INSERT INTO prescriptions
             (user_id, patient_id, name, ingredient, schedule, doctor, refills_left, instructions, clinician_verified)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
        );
        $statement->execute([
            $userId, $patientId, $name, $ingredient, 'Twice daily', $doctor, $refills, $instructions,
        ]);
        $prescriptionId = (int) $pdo->lastInsertId();
        $doseStatement = $pdo->prepare(
            'INSERT INTO prescription_doses (prescription_id, shift, scheduled_time, pills_per_dose)
             VALUES (?, ?, ?, ?)'
        );
        $doseStatement->execute([$prescriptionId, 'morning', $morningTime, $pillsPerMorning]);
        $doseStatement->execute([$prescriptionId, 'evening', $eveningTime, $pillsPerEvening]);
        add_audit(
            $pdo,
            $userId,
            $role,
            sprintf('Sent twice-daily medication "%s" to patient %d.', $name, $patientId)
        );
        $pdo->commit();
    } elseif ($action === 'dose-status') {
        if (!in_array($role, ['patient', 'caregiver'], true)) {
            respond(['error' => 'Only patients and caregivers can update dose status.'], 403);
        }
        $status = (string) ($data['status'] ?? '');
        if (!in_array($status, ['taken', 'missed'], true)) {
            respond(['error' => 'Invalid medication status request.'], 422);
        }
        if (array_key_exists('doseId', $data)) {
            $doseId = filter_var($data['doseId'], FILTER_VALIDATE_INT);
            if ($doseId === false || $doseId < 1) {
                respond(['error' => 'Select a valid scheduled dose.'], 422);
            }

            $pdo->beginTransaction();
            if ($role === 'patient') {
                $doseScope = 'd.id = ? AND (p.patient_id = ? OR (p.user_id = ? AND p.patient_id IS NULL))';
                $doseParams = [$doseId, $userId, $userId];
            } else {
                $patientId = filter_var($data['patientId'] ?? null, FILTER_VALIDATE_INT);
                if ($patientId === false || $patientId === null || $patientId < 1) {
                    $pdo->rollBack();
                    respond(['error' => 'Select a patient with approved caregiver access.'], 422);
                }
                $statement = $pdo->prepare(
                    'SELECT status FROM caregiver_patient_links
                     WHERE caregiver_id = ? AND patient_id = ? FOR UPDATE'
                );
                $statement->execute([$userId, $patientId]);
                if ($statement->fetchColumn() !== 'approved') {
                    $pdo->rollBack();
                    respond(['error' => 'This patient has not approved your access request.'], 403);
                }
                $doseScope = "d.id = ? AND p.patient_id = ? AND EXISTS (
                    SELECT 1 FROM caregiver_patient_links cpl
                    WHERE cpl.caregiver_id = ? AND cpl.patient_id = ? AND cpl.status = 'approved'
                )";
                $doseParams = [$doseId, $patientId, $userId, $patientId];
            }
            $statement = $pdo->prepare(
                "SELECT d.status, d.shift, d.pills_per_dose AS pillsPerDose,
                        d.stock_deducted AS stockDeducted,
                        p.id AS prescriptionId, p.name, p.refills_left AS refillsLeft
                 FROM prescription_doses d
                 JOIN prescriptions p ON p.id = d.prescription_id
                 WHERE {$doseScope}
                 FOR UPDATE"
            );
            $statement->execute($doseParams);
            $dose = $statement->fetch();
            if (!$dose) {
                $pdo->rollBack();
                respond(['error' => 'Scheduled dose not found.'], 404);
            }
            $stockDeducted = (bool) $dose['stockDeducted'];
            if ($status === 'taken' && !$stockDeducted) {
                $remaining = max(0, (int) $dose['refillsLeft'] - (int) $dose['pillsPerDose']);
                $statement = $pdo->prepare('UPDATE prescriptions SET refills_left = ? WHERE id = ?');
                $statement->execute([$remaining, $dose['prescriptionId']]);
                $stockDeducted = true;
            }
            $statement = $pdo->prepare(
                'UPDATE prescription_doses
                 SET status = ?, stock_deducted = ?, adherence_reported_by = ?,
                     adherence_reported_at = CURRENT_TIMESTAMP
                 WHERE id = ?'
            );
            $statement->execute([$status, $stockDeducted ? 1 : 0, $userId, $doseId]);
            add_audit(
                $pdo,
                $userId,
                $role,
                sprintf(
                    'Reported the %s dose of "%s" as %s.',
                    $dose['shift'],
                    $dose['name'],
                    strtoupper($status)
                )
            );
            $pdo->commit();
        } else {
            $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
            if ($id === false || $id < 1) {
                respond(['error' => 'Invalid medication status request.'], 422);
            }
            $pdo->beginTransaction();
            if ($role === 'patient') {
                $prescriptionScope = 'id = ? AND (patient_id = ? OR (user_id = ? AND patient_id IS NULL))';
                $prescriptionParams = [$id, $userId, $userId];
            } else {
                $patientId = filter_var($data['patientId'] ?? null, FILTER_VALIDATE_INT);
                if ($patientId === false || $patientId === null || $patientId < 1) {
                    $pdo->rollBack();
                    respond(['error' => 'Select a patient with approved caregiver access.'], 422);
                }
                $statement = $pdo->prepare(
                    'SELECT status FROM caregiver_patient_links
                     WHERE caregiver_id = ? AND patient_id = ? FOR UPDATE'
                );
                $statement->execute([$userId, $patientId]);
                if ($statement->fetchColumn() !== 'approved') {
                    $pdo->rollBack();
                    respond(['error' => 'This patient has not approved your access request.'], 403);
                }
                $prescriptionScope = "id = ? AND patient_id = ? AND EXISTS (
                    SELECT 1 FROM caregiver_patient_links cpl
                    WHERE cpl.caregiver_id = ? AND cpl.patient_id = ?
                      AND cpl.status = 'approved'
                )";
                $prescriptionParams = [$id, $patientId, $userId, $patientId];
            }
            $statement = $pdo->prepare(
                "SELECT name, status, refills_left FROM prescriptions WHERE {$prescriptionScope} FOR UPDATE"
            );
            $statement->execute($prescriptionParams);
            $prescription = $statement->fetch();
            if (!$prescription) {
                $pdo->rollBack();
                respond(['error' => 'Medication record not found.'], 404);
            }
            $statement = $pdo->prepare(
                'SELECT COUNT(*) FROM prescription_doses WHERE prescription_id = ?'
            );
            $statement->execute([$id]);
            if ((int) $statement->fetchColumn() > 0) {
                $pdo->rollBack();
                respond(['error' => 'Choose a specific morning or evening dose to report.'], 422);
            }
            $refills = (int) $prescription['refills_left'];
            if ($status === 'taken' && $prescription['status'] !== 'taken' && $refills > 0) {
                $refills--;
            }
            $statement = $pdo->prepare(
                "UPDATE prescriptions
                 SET status = ?, refills_left = ?, adherence_reported_by = ?, adherence_reported_at = CURRENT_TIMESTAMP
                 WHERE {$prescriptionScope}"
            );
            $statement->execute(array_merge([$status, $refills, $userId], $prescriptionParams));
            add_audit($pdo, $userId, $role, sprintf('Marked "%s" as %s.', $prescription['name'], strtoupper($status)));
            $pdo->commit();
        }
    } elseif ($action === 'verify-prescription') {
        if ($role !== 'clinician') {
            respond(['error' => 'Only clinician accounts can verify medication plans.'], 403);
        }
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        if ($id === false || $id < 1) {
            respond(['error' => 'Invalid medication record.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT name FROM prescriptions WHERE id = ? AND user_id = ?'
        );
        $statement->execute([$id, $userId]);
        $prescription = $statement->fetch();
        if (!$prescription) {
            respond(['error' => 'Medication record not found.'], 404);
        }
        $statement = $pdo->prepare(
            'UPDATE prescriptions SET clinician_verified = 1 WHERE id = ? AND user_id = ?'
        );
        $statement->execute([$id, $userId]);
        add_audit($pdo, $userId, $role, sprintf('Clinician verified prescription "%s".', $prescription['name']));
    } elseif ($action === 'reset-day') {
        if ($role === 'caregiver') {
            respond(['error' => 'Caregivers report doses for the selected patient; only the patient can reset the day.'], 403);
        }
        $pdo->beginTransaction();
        if ($role === 'patient') {
            $statement = $pdo->prepare(
                "UPDATE prescriptions
                 SET status = 'pending', adherence_reported_by = NULL, adherence_reported_at = NULL
                 WHERE patient_id = ? OR (user_id = ? AND patient_id IS NULL)"
            );
            $statement->execute([$userId, $userId]);
            $statement = $pdo->prepare(
                "UPDATE prescription_doses d
                 JOIN prescriptions p ON p.id = d.prescription_id
                 SET d.status = 'pending', d.stock_deducted = 0,
                     d.adherence_reported_by = NULL, d.adherence_reported_at = NULL
                 WHERE p.patient_id = ? OR (p.user_id = ? AND p.patient_id IS NULL)"
            );
            $statement->execute([$userId, $userId]);
        } else {
            $statement = $pdo->prepare(
                "UPDATE prescriptions
                 SET status = 'pending', adherence_reported_by = NULL, adherence_reported_at = NULL
                 WHERE user_id = ?"
            );
            $statement->execute([$userId]);
            $statement = $pdo->prepare(
                 "UPDATE prescription_doses d
                  JOIN prescriptions p ON p.id = d.prescription_id
                  SET d.status = 'pending', d.stock_deducted = 0,
                      d.adherence_reported_by = NULL, d.adherence_reported_at = NULL
                  WHERE p.user_id = ?"
            );
            $statement->execute([$userId]);
        }
        add_audit($pdo, $userId, $role, 'Reset daily medication schedule for a new day cycle.');
        $pdo->commit();
    } else {
        respond(['error' => 'Unknown request.'], 404);
    }

    respond(['ok' => true]);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('MedSafe API error: ' . $error->getMessage());
    respond(['error' => 'The server could not complete the request. Check the XAMPP database configuration.'], 500);
}
