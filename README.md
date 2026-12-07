<<<<<<< HEAD
# MedSafe+ on XAMPP

MedSafe+ uses PHP sessions and MySQL/MariaDB for accounts, medication plans, private patient-doctor messages, patient-approved caregiver access, and audit entries. Users register with a name, email, password, and role (Patient, Doctor, or Caregiver), then sign in with their email, password, and registered role. Passwords are stored as secure hashes; they are never emailed or stored in plain text.

Patients can select one registered doctor, view prescriptions that doctor sends, follow the entered schedule and instructions, record doses taken or missed, report a suspected disease or condition (if known) with symptoms, and exchange private messages in an automatically refreshed private chat. Twice-daily prescriptions have separate morning and evening times, pill quantities, status reports, and reporter attribution; a taken report reduces the remaining stock by the quantity prescribed for that shift. A caregiver can request access using the patient's registered email; the patient must approve before the caregiver can view the patient's medication schedule or report adherence. Patients can revoke caregiver access at any time. Doctors can review connected patients, send prescriptions with required instructions, and reply in their private conversations. Each private conversation is limited to the patient and their currently connected doctor; caregivers do not have access to those messages. Caregiver adherence reports are labeled with the reporter and timestamp for the patient and doctor. Health reports are patient-provided information for doctor review, not diagnoses or emergency services.

On this computer, `C:\xampp\htdocs\medsafe` is a directory link to this project, so edits here are served by XAMPP without a second copy.

## Local setup

1. Start **Apache** and **MySQL** in the XAMPP Control Panel.
2. Create the `medsafe_db` database by importing `backend/schema.sql` in phpMyAdmin, or run:
   `C:\xampp\mysql\bin\mysql.exe -u root < backend\schema.sql`
3. If your local MySQL credentials differ from XAMPP's defaults, update `backend/config.php`.
4. For an existing database, run `backend/migration_email_password_auth.sql` once in phpMyAdmin or the MySQL command line. It removes the previous contact field and requires account passwords; existing password hashes are preserved.
5. Run `backend/migration_patient_doctor_portal.sql` once to add patient-doctor links, private messages, and doctor-assigned prescriptions. This migration adds tables/columns and preserves existing patient records.
6. Run `backend/migration_caregiver_access.sql` once to add patient-approved caregiver links and adherence reporter details to existing medication records.
7. Run `backend/migration_twice_daily_doses.sql` once to add separate morning/evening dose schedules and per-dose adherence reporting.
8. Open `http://localhost:8081/medsafe/homepage.html` (or use port 80 if Apache is configured to use it).

Apache's standard port 80 is already occupied on this computer, so the local XAMPP Apache setup uses port 8081. Start Apache and MySQL before using the site. If either service is stopped, the app cannot authenticate or load/save database data.

The default XAMPP database configuration assumes MySQL on `127.0.0.1`, database `medsafe_db`, and user `root` with an empty password. Change it for your installation. This local development setup is not production-ready; use a restricted database account and HTTPS before deployment.

Profiles and medication records saved by the old browser-only version are not imported into MySQL. Register a profile and enter the records you want to keep; the old browser data is left untouched.
=======
# MedSafe+ on XAMPP

MedSafe+ uses PHP sessions and MySQL/MariaDB for accounts, medication plans, private patient-doctor messages, patient-approved caregiver access, and audit entries. Users register with a name, email, password, and role (Patient, Doctor, or Caregiver), then sign in with their email, password, and registered role. Passwords are stored as secure hashes; they are never emailed or stored in plain text.

Patients can select one registered doctor, view prescriptions that doctor sends, follow the entered schedule and instructions, record doses taken or missed, report a suspected disease or condition (if known) with symptoms, and exchange private messages in an automatically refreshed private chat. Twice-daily prescriptions have separate morning and evening times, pill quantities, status reports, and reporter attribution; a taken report reduces the remaining stock by the quantity prescribed for that shift. A caregiver can request access using the patient's registered email; the patient must approve before the caregiver can view the patient's medication schedule or report adherence. Patients can revoke caregiver access at any time. Doctors can review connected patients, send prescriptions with required instructions, and reply in their private conversations. Each private conversation is limited to the patient and their currently connected doctor; caregivers do not have access to those messages. Caregiver adherence reports are labeled with the reporter and timestamp for the patient and doctor. Health reports are patient-provided information for doctor review, not diagnoses or emergency services.

On this computer, `C:\xampp\htdocs\medsafe` is a directory link to this project, so edits here are served by XAMPP without a second copy.

## Local setup

1. Start **Apache** and **MySQL** in the XAMPP Control Panel.
2. Create the `medsafe_db` database by importing `backend/schema.sql` in phpMyAdmin, or run:
   `C:\xampp\mysql\bin\mysql.exe -u root < backend\schema.sql`
3. If your local MySQL credentials differ from XAMPP's defaults, update `backend/config.php`.
4. For an existing database, run `backend/migration_email_password_auth.sql` once in phpMyAdmin or the MySQL command line. It removes the previous contact field and requires account passwords; existing password hashes are preserved.
5. Run `backend/migration_patient_doctor_portal.sql` once to add patient-doctor links, private messages, and doctor-assigned prescriptions. This migration adds tables/columns and preserves existing patient records.
6. Run `backend/migration_caregiver_access.sql` once to add patient-approved caregiver links and adherence reporter details to existing medication records.
7. Run `backend/migration_twice_daily_doses.sql` once to add separate morning/evening dose schedules and per-dose adherence reporting.
8. Open `http://localhost:8081/medsafe/homepage.html` (or use port 80 if Apache is configured to use it).

Apache's standard port 80 is already occupied on this computer, so the local XAMPP Apache setup uses port 8081. Start Apache and MySQL before using the site. If either service is stopped, the app cannot authenticate or load/save database data.

The default XAMPP database configuration assumes MySQL on `127.0.0.1`, database `medsafe_db`, and user `root` with an empty password. Change it for your installation. This local development setup is not production-ready; use a restricted database account and HTTPS before deployment.

Profiles and medication records saved by the old browser-only version are not imported into MySQL. Register a profile and enter the records you want to keep; the old browser data is left untouched.
>>>>>>> 2029de0 (project update)
