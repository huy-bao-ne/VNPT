-- Khối 4 (D1 & D2): Tách hai schema danh tính và sức khỏe trên PostgreSQL với hai tài khoản cơ sở dữ liệu độc lập.
-- Ứng dụng gọi chỉ nhận gói dữ liệu tối thiểu qua dịch vụ R1, không có quyền SELECT trực tiếp trên d1_identity.

CREATE ROLE careloop_identity_role NOLOGIN;
CREATE ROLE careloop_clinical_role NOLOGIN;

CREATE SCHEMA IF NOT EXISTS d1_identity AUTHORIZATION careloop_admin;
CREATE SCHEMA IF NOT EXISTS d2_clinical AUTHORIZATION careloop_admin;

REVOKE ALL ON SCHEMA d1_identity FROM PUBLIC;
REVOKE ALL ON SCHEMA d2_clinical FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA d1_identity TO careloop_identity_role;
GRANT USAGE, CREATE ON SCHEMA d2_clinical TO careloop_clinical_role;

CREATE TABLE IF NOT EXISTS d1_identity.patients (
  id SERIAL PRIMARY KEY,
  pseudo_id VARCHAR(24) UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone VARCHAR(24) NOT NULL,
  address TEXT NOT NULL,
  consent_relative BOOLEAN NOT NULL DEFAULT FALSE,
  relative_name TEXT,
  relative_phone VARCHAR(24),
  consent_audio BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d2_clinical.profiles (
  pseudo_id VARCHAR(24) PRIMARY KEY,
  birth_year SMALLINT NOT NULL,
  sex VARCHAR(8) NOT NULL,
  condition TEXT NOT NULL,
  protocol_code VARCHAR(24) NOT NULL,
  medication TEXT NOT NULL,
  daily_dose SMALLINT NOT NULL,
  days_to_visit SMALLINT NOT NULL,
  dispensed_pills SMALLINT NOT NULL,
  mode VARCHAR(16) NOT NULL DEFAULT 'basic',
  follow_tier VARCHAR(16) NOT NULL DEFAULT 'stable'
);

CREATE TABLE IF NOT EXISTS d2_clinical.readings (
  id BIGSERIAL PRIMARY KEY,
  pseudo_id VARCHAR(24) NOT NULL REFERENCES d2_clinical.profiles(pseudo_id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  systolic SMALLINT NOT NULL,
  diastolic SMALLINT NOT NULL,
  pulse SMALLINT,
  weight_kg NUMERIC(5,2),
  source VARCHAR(24) NOT NULL DEFAULT 'call'
);

CREATE TABLE IF NOT EXISTS d2_clinical.outbox (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  topic VARCHAR(64) NOT NULL,
  ref_id BIGINT,
  payload JSONB NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  dispatched_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON d2_clinical.outbox(status, id) WHERE status = 'pending';
