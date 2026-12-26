BEGIN;

LOCK TABLE security.login_attempts IN ACCESS EXCLUSIVE MODE;

DO $preflight$
BEGIN
  IF EXISTS (SELECT 1 FROM security.login_attempts) THEN
    RAISE EXCEPTION 'Cannot add required application_id: security.login_attempts is not empty';
  END IF;
END;
$preflight$;

ALTER TABLE security.login_attempts
  ADD COLUMN application_id uuid NOT NULL,
  ADD CONSTRAINT fk_login_attempts_application
    FOREIGN KEY (application_id) REFERENCES public.applications(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX idx_login_attempts_application_id
  ON security.login_attempts (application_id);

COMMIT;