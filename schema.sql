CREATE DATABASE IF NOT EXISTS medsafe_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE medsafe_db;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  category ENUM('patient', 'caregiver', 'clinician') NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS prescriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  patient_id BIGINT UNSIGNED NULL,
  name VARCHAR(180) NOT NULL,
  ingredient VARCHAR(180) NOT NULL,
  schedule VARCHAR(80) NOT NULL,
  doctor VARCHAR(180) NOT NULL DEFAULT '',
  refills_left INT UNSIGNED NOT NULL DEFAULT 0,
  instructions VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('pending', 'taken', 'missed') NOT NULL DEFAULT 'pending',
  adherence_reported_by BIGINT UNSIGNED NULL,
  adherence_reported_at TIMESTAMP NULL DEFAULT NULL,
  clinician_verified TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_prescriptions_user (user_id),
  KEY ix_prescriptions_patient (patient_id),
  KEY ix_prescriptions_adherence_reported_by (adherence_reported_by),
  CONSTRAINT fk_prescriptions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_prescriptions_patient FOREIGN KEY (patient_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_prescriptions_adherence_reporter FOREIGN KEY (adherence_reported_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  entry VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_audit_logs_user_created (user_id, created_at),
  CONSTRAINT fk_audit_logs_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
