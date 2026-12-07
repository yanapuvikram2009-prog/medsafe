USE medsafe_db;

SET @patient_id_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND COLUMN_NAME = 'patient_id'
);
SET @add_patient_id_sql = IF(
  @patient_id_column_exists = 0,
  'ALTER TABLE prescriptions ADD COLUMN patient_id BIGINT UNSIGNED NULL AFTER user_id',
  'SELECT 1'
);
PREPARE add_patient_id_statement FROM @add_patient_id_sql;
EXECUTE add_patient_id_statement;
DEALLOCATE PREPARE add_patient_id_statement;

SET @patient_id_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND INDEX_NAME = 'ix_prescriptions_patient'
);
SET @add_patient_id_index_sql = IF(
  @patient_id_index_exists = 0,
  'CREATE INDEX ix_prescriptions_patient ON prescriptions (patient_id)',
  'SELECT 1'
);
PREPARE add_patient_id_index_statement FROM @add_patient_id_index_sql;
EXECUTE add_patient_id_index_statement;
DEALLOCATE PREPARE add_patient_id_index_statement;

SET @patient_id_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescriptions'
    AND CONSTRAINT_NAME = 'fk_prescriptions_patient'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @add_patient_id_fk_sql = IF(
  @patient_id_fk_exists = 0,
  'ALTER TABLE prescriptions ADD CONSTRAINT fk_prescriptions_patient FOREIGN KEY (patient_id) REFERENCES users (id) ON DELETE CASCADE',
  'SELECT 1'
);
PREPARE add_patient_id_fk_statement FROM @add_patient_id_fk_sql;
EXECUTE add_patient_id_fk_statement;
DEALLOCATE PREPARE add_patient_id_fk_statement;

CREATE TABLE IF NOT EXISTS doctor_patient_links (
  patient_id BIGINT UNSIGNED NOT NULL,
  doctor_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (patient_id),
  KEY ix_doctor_patient_doctor_patient (doctor_id, patient_id),
  CONSTRAINT fk_doctor_patient_patient FOREIGN KEY (patient_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_doctor_patient_doctor FOREIGN KEY (doctor_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS patient_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id BIGINT UNSIGNED NOT NULL,
  doctor_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  message_type ENUM('message', 'concern') NOT NULL DEFAULT 'message',
  body VARCHAR(2000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_patient_messages_thread (patient_id, doctor_id, id),
  CONSTRAINT fk_patient_messages_patient FOREIGN KEY (patient_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_patient_messages_doctor FOREIGN KEY (doctor_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_patient_messages_sender FOREIGN KEY (sender_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
