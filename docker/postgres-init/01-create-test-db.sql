-- Create the fit_test database owned by the fit user (R013 test profile).
-- Idempotent: POSTGRES_DB=fit_test in docker-compose.test.yml already creates the
-- database on first boot; the \gexec guard avoids a collision when both are present.
SELECT 'CREATE DATABASE fit_test OWNER fit'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'fit_test')\gexec
GRANT ALL PRIVILEGES ON DATABASE fit_test TO fit;
