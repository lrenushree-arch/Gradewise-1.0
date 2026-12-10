CREATE TABLE IF NOT EXISTS vtu_schemes (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  academic_years VARCHAR(80) NOT NULL,
  official_portal_url VARCHAR(512) NOT NULL
);

CREATE TABLE IF NOT EXISTS vtu_subjects (
  id VARCHAR(96) PRIMARY KEY,
  scheme_id VARCHAR(32) NOT NULL REFERENCES vtu_schemes(id),
  branch_code VARCHAR(16) NOT NULL,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  subject_code VARCHAR(24) NOT NULL,
  subject_name VARCHAR(255) NOT NULL,
  category VARCHAR(16) NOT NULL,
  credits INTEGER NOT NULL CHECK (credits >= 0),
  course_type VARCHAR(64) NOT NULL,
  cie_max INTEGER NOT NULL,
  cie_pattern VARCHAR(48) NOT NULL,
  cie1_max INTEGER NOT NULL,
  cie2_max INTEGER NOT NULL,
  assignment_max INTEGER NOT NULL,
  see_max INTEGER NOT NULL,
  see_raw_max INTEGER NOT NULL,
  min_cie_pass INTEGER NOT NULL,
  min_see_raw_pass INTEGER NOT NULL,
  min_total_pass INTEGER NOT NULL,
  source_url VARCHAR(512) NOT NULL,
  verification_status VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  usn VARCHAR(24) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(24) NOT NULL DEFAULT 'STUDENT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_semester_records (
  id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  scheme_id VARCHAR(32) NOT NULL,
  branch_code VARCHAR(16) NOT NULL,
  semester INTEGER NOT NULL,
  marks_json JSONB NOT NULL,
  sgpa NUMERIC(4,2) NOT NULL,
  total_credits INTEGER NOT NULL,
  total_weighted_points INTEGER NOT NULL,
  passed_all BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, scheme_id, branch_code, semester)
);

INSERT INTO vtu_schemes (id, name, academic_years, official_portal_url) VALUES
('VTU_2025', 'VTU 2025 Scheme (OBCS / NCrF)', '2025-26 Onwards', 'https://vtu.ac.in/en/b-e-scheme-syllabus/'),
('VTU_2022', 'VTU 2022 Scheme (CBCS / OBE)', '2022-2024', 'https://vtu.ac.in/en/ug-scheme-syllabus/'),
('VTU_2021', 'VTU 2021 Scheme (CBCS)', '2021 Batch', 'https://vtu.ac.in/en/b-e-scheme-syllabus/'),
('VTU_2018', 'VTU 2018 Scheme (CBCS)', '2018-2020', 'https://vtu.ac.in/en/b-e-scheme-syllabus/')
ON CONFLICT (id) DO NOTHING;
