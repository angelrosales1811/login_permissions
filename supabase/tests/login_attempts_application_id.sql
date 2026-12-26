BEGIN;

DO $test$
DECLARE
  application_id uuid;
  missing_application_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.applications (code, name, active)
  VALUES ('LOGIN_TEST_' || substr(gen_random_uuid()::text, 1, 24), 'Login attempt test', true)
  RETURNING id INTO application_id;

  INSERT INTO security.login_attempts (application_id) VALUES (application_id);

  BEGIN
    INSERT INTO security.login_attempts (application_id) VALUES (NULL);
    RAISE EXCEPTION 'Expected missing application rejection';
  EXCEPTION
    WHEN not_null_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO security.login_attempts (application_id) VALUES (missing_application_id);
    RAISE EXCEPTION 'Expected unknown application rejection';
  EXCEPTION
    WHEN foreign_key_violation THEN NULL;
  END;

  BEGIN
    DELETE FROM public.applications WHERE id = application_id;
    RAISE EXCEPTION 'Expected referenced application deletion rejection';
  EXCEPTION
    WHEN restrict_violation THEN NULL;
  END;
END;
$test$;

ROLLBACK;
