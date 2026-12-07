USE medsafe_db;

ALTER TABLE users
  MODIFY email VARCHAR(254) NOT NULL,
  MODIFY password_hash VARCHAR(255) NOT NULL;

SET @phone_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'phone'
);
SET @drop_phone_sql = IF(
  @phone_column_exists > 0,
  'ALTER TABLE users DROP COLUMN phone',
  'SELECT 1'
);
PREPARE drop_phone_statement FROM @drop_phone_sql;
EXECUTE drop_phone_statement;
DEALLOCATE PREPARE drop_phone_statement;
