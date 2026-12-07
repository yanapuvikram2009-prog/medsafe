USE medsafe_db;

SET @adherence_reporter_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND COLUMN_NAME = 'adherence_reported_by'
);
SET @add_adherence_reporter_column_sql = IF(
  @adherence_reporter_column_exists = 0,
  'ALTER TABLE prescriptions ADD COLUMN adherence_reported_by BIGINT UNSIGNED NULL AFTER status',
  'SELECT 1'
);
PREPARE add_adherence_reporter_column_statement FROM @add_adherence_reporter_column_sql;
EXECUTE add_adherence_reporter_column_statement;
DEALLOCATE PREPARE add_adherence_reporter_column_statement;

SET @adherence_reported_at_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND COLUMN_NAME = 'adherence_reported_at'
);
SET @add_adherence_reported_at_column_sql = IF(
  @adherence_reported_at_column_exists = 0,
  'ALTER TABLE prescriptions ADD COLUMN adherence_reported_at TIMESTAMP NULL DEFAULT NULL AFTER adherence_reported_by',
  'SELECT 1'
);
PREPARE add_adherence_reported_at_column_statement FROM @add_adherence_reported_at_column_sql;
EXECUTE add_adherence_reported_at_column_statement;
DEALLOCATE PREPARE add_adherence_reported_at_column_statement;

SET @adherence_reporter_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND INDEX_NAME = 'ix_prescriptions_adherence_reported_by'
);
SET @add_adherence_reporter_index_sql = IF(
  @adherence_reporter_index_exists = 0,
  'CREATE INDEX ix_prescriptions_adherence_reported_by ON prescriptions (adherence_reported_by)',
  'SELECT 1'
);
PREPARE add_adherence_reporter_index_statement FROM @add_adherence_reporter_index_sql;
EXECUTE add_adherence_reporter_index_statement;
DEALLOCATE PREPARE add_adherence_reporter_index_statement;

SET @adherence_reporter_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND CONSTRAINT_NAME = 'fk_prescriptions_adherence_reporter'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @add_adherence_reporter_fk_sql = IF(
  @adherence_reporter_fk_exists = 0,
  'ALTER TABLE prescriptions ADD CONSTRAINT fk_prescriptions_adherence_reporter FOREIGN KEY (adherence_reported_by) REFERENCES users (id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE add_adherence_reporter_fk_statement FROM @add_adherence_reporter_fk_sql;
EXECUTE add_adherence_reporter_fk_statement;
DEALLOCATE PREPARE add_adherence_reporter_fk_statement;

CREATE TABLE IF NOT EXISTS caregiver_patient_links (
  caregiver_id BIGINT UNSIGNED NOT NULL,
  patient_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending', 'approved', 'declined', 'revoked') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (caregiver_id, patient_id),
  KEY ix_caregiver_patient_patient_status (patient_id, status, caregiver_id),
  CONSTRAINT fk_caregiver_patient_caregiver FOREIGN KEY (caregiver_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_caregiver_patient_patient FOREIGN KEY (patient_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
