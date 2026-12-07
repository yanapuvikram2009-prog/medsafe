USE medsafe_db;

CREATE TABLE IF NOT EXISTS prescription_doses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  prescription_id BIGINT UNSIGNED NOT NULL,
  shift ENUM('morning', 'evening') NOT NULL,
  scheduled_time TIME NOT NULL,
  pills_per_dose INT UNSIGNED NOT NULL,
  status ENUM('pending', 'taken', 'missed') NOT NULL DEFAULT 'pending',
  stock_deducted TINYINT(1) NOT NULL DEFAULT 0,
  adherence_reported_by BIGINT UNSIGNED NULL,
  adherence_reported_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_prescription_doses_shift (prescription_id, shift),
  KEY ix_prescription_doses_reported_by (adherence_reported_by),
  CONSTRAINT fk_prescription_doses_prescription FOREIGN KEY (prescription_id)
    REFERENCES prescriptions (id) ON DELETE CASCADE,
  CONSTRAINT fk_prescription_doses_reporter FOREIGN KEY (adherence_reported_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB;

SET @dose_stock_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'prescription_doses'
    AND COLUMN_NAME = 'stock_deducted'
);
SET @add_dose_stock_column_sql = IF(
  @dose_stock_column_exists = 0,
  'ALTER TABLE prescription_doses ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER status',
  'SELECT 1'
);
PREPARE add_dose_stock_column_statement FROM @add_dose_stock_column_sql;
EXECUTE add_dose_stock_column_statement;
DEALLOCATE PREPARE add_dose_stock_column_statement;
