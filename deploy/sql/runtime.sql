BEGIN;
SELECT pg_advisory_xact_lock(440021);
CREATE SCHEMA IF NOT EXISTS careloop;
SET search_path TO careloop,public;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE OR REPLACE FUNCTION fold(text) RETURNS text AS $$ SELECT lower(public.unaccent($1)) $$ LANGUAGE sql STABLE;
CREATE TABLE IF NOT EXISTS calls(
    id BIGSERIAL PRIMARY KEY, person BIGINT NOT NULL, created BIGINT NOT NULL, phase TEXT NOT NULL,
    failures BIGINT DEFAULT 0, turns TEXT NOT NULL, parent BIGINT);
    CREATE TABLE IF NOT EXISTS cases(
    id BIGSERIAL PRIMARY KEY, person BIGINT NOT NULL, callId BIGINT UNIQUE REFERENCES calls(id),
    issue TEXT, priority BIGINT, detail TEXT, quote TEXT, created BIGINT, deadline BIGINT,
    status TEXT DEFAULT 'new', taken BIGINT, closed BIGINT);
    CREATE TABLE IF NOT EXISTS events(
    id BIGSERIAL PRIMARY KEY,caseId BIGINT REFERENCES cases(id),at BIGINT,action TEXT,note TEXT);
    -- Ca được báo khẩn lại có thể cần báo dự phòng thêm lần nữa.
    DROP INDEX IF EXISTS once_backup;
    -- Các cuộc gọi trước của một ca được báo lại, và vấn đề mà ca đang xử lý.
    CREATE TABLE IF NOT EXISTS case_calls(callId BIGINT PRIMARY KEY,caseId BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS case_problems(caseId BIGINT NOT NULL,problem TEXT NOT NULL,PRIMARY KEY(caseId,problem));

    -- Mức nguy cơ đang áp dụng, lịch sử thay đổi kèm hành động, và việc hệ thống đề xuất
    CREATE TABLE IF NOT EXISTS risk_state(
      person BIGINT PRIMARY KEY,level TEXT NOT NULL,rank BIGINT,since BIGINT NOT NULL,checked BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS risk_checked ON risk_state(checked);
    CREATE TABLE IF NOT EXISTS risk_log(
      id BIGSERIAL PRIMARY KEY,person BIGINT NOT NULL,at BIGINT NOT NULL,before_level TEXT,
      after_level TEXT NOT NULL,action TEXT NOT NULL,caseId BIGINT,note TEXT,reason TEXT,source TEXT,version TEXT
    );
    CREATE INDEX IF NOT EXISTS risk_log_person ON risk_log(person,id DESC);
    CREATE TABLE IF NOT EXISTS risk_tasks(
      id BIGSERIAL PRIMARY KEY,person BIGINT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,due BIGINT,
      reason TEXT,created BIGINT NOT NULL,decided BIGINT,actor TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS risk_task_once ON risk_tasks(person,kind) WHERE status IN ('open','proposed','accepted');

    -- Giám sát cuộc gọi trên web: tình trạng gần nhất, nhật ký và hàng đợi gọi lại
    CREATE TABLE IF NOT EXISTS call_watch(
      callId BIGINT PRIMARY KEY,person BIGINT NOT NULL,caseId BIGINT,status TEXT NOT NULL,mic TEXT NOT NULL,reason TEXT,
      words TEXT,started BIGINT NOT NULL,seen BIGINT NOT NULL,asked BIGINT,lost BIGINT
    );
    CREATE INDEX IF NOT EXISTS call_watch_live ON call_watch(status,seen);
    CREATE INDEX IF NOT EXISTS call_watch_case ON call_watch(caseId);
    CREATE TABLE IF NOT EXISTS call_log(
      id BIGSERIAL PRIMARY KEY,callId BIGINT NOT NULL,person BIGINT NOT NULL,caseId BIGINT,at BIGINT NOT NULL,kind TEXT NOT NULL,note TEXT
    );
    CREATE INDEX IF NOT EXISTS call_log_call ON call_log(callId,id);
    CREATE TABLE IF NOT EXISTS callbacks(
      id BIGSERIAL PRIMARY KEY,person BIGINT NOT NULL,callId BIGINT NOT NULL,caseId BIGINT,ring BIGINT,reason TEXT,urgent BIGINT NOT NULL,
      status TEXT NOT NULL,attempts BIGINT NOT NULL,due BIGINT NOT NULL,created BIGINT NOT NULL,updated BIGINT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS callback_once ON callbacks(person) WHERE status IN ('queued','ringing');
    CREATE INDEX IF NOT EXISTS callback_case ON callbacks(caseId);

    -- R1 view table + full-text lookup
    CREATE TABLE IF NOT EXISTS people(
      id BIGSERIAL PRIMARY KEY,name TEXT,year BIGINT,sex TEXT,med TEXT,daily BIGINT,days BIGINT,
      relative BIGINT,lookup TEXT,pseudoId TEXT DEFAULT '',condition TEXT DEFAULT 'Tăng huyết áp',
      protocol TEXT DEFAULT 'THA-v2.1',dispensed BIGINT DEFAULT 30,elapsedDays BIGINT DEFAULT 20,
      relativeName TEXT DEFAULT '',phone TEXT DEFAULT '',relPhone TEXT DEFAULT '',
      address TEXT DEFAULT '',region TEXT DEFAULT 'north',mode TEXT DEFAULT 'basic',
      followTier TEXT DEFAULT 'stable'
    );

    -- D1: Kho danh tính tách biệt (tên thật, SĐT, địa chỉ, người thân, đồng ý)
    CREATE TABLE IF NOT EXISTS d1_identity(
      id BIGSERIAL PRIMARY KEY,pseudoId TEXT UNIQUE NOT NULL,name TEXT NOT NULL,
      phone TEXT,address TEXT,relative BIGINT,relativeName TEXT,relPhone TEXT,consentAudio BIGINT DEFAULT 1
    );

    -- D2: Kho sức khỏe ẩn danh (chỉ nối bằng pseudoId, không chứa tên/SĐT/địa chỉ)
    CREATE TABLE IF NOT EXISTS d2_clinical(
      pseudoId TEXT PRIMARY KEY,year BIGINT,sex TEXT,condition TEXT,protocol TEXT,
      med TEXT,daily BIGINT,days BIGINT,dispensed BIGINT,elapsedDays BIGINT,
      region TEXT,mode TEXT,followTier TEXT
    );

    -- D3 & C3: Siêu dữ liệu đoạn ghi âm mã hóa AES-256-GCM và kho khóa riêng mỗi đoạn
    CREATE TABLE IF NOT EXISTS d3_clips(
      clipId TEXT PRIMARY KEY,pseudoId TEXT NOT NULL,callId BIGINT,caseId BIGINT,
      turnIndex BIGINT,algorithm TEXT,sizeBytes BIGINT,encryptedBytes BIGINT,origin TEXT DEFAULT 'demo',
      createdAt BIGINT,expiresAt BIGINT
    );
    CREATE TABLE IF NOT EXISTS d3_keys(
      clipId TEXT PRIMARY KEY,keyHex TEXT,ivHex TEXT,createdAt BIGINT,
      expiresAt BIGINT,destroyedAt BIGINT
    );

    -- N1 Outbox giao dịch & S6 Nhật ký thông báo
    CREATE TABLE IF NOT EXISTS outbox(
      id BIGSERIAL PRIMARY KEY,at BIGINT NOT NULL,topic TEXT NOT NULL,refId BIGINT,
      payload TEXT,status TEXT DEFAULT 'pending',dispatchedAt BIGINT
    );
    CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(status,id);

    CREATE TABLE IF NOT EXISTS notifications(
      id BIGSERIAL PRIMARY KEY,at BIGINT NOT NULL,channel TEXT,recipient TEXT,
      caseId BIGINT,callId BIGINT,consentChecked BIGINT,message TEXT
    );

    -- G2 / R1 Nhật ký kiểm toán truy cập
    CREATE TABLE IF NOT EXISTS audit_log(
      id BIGSERIAL PRIMARY KEY,at BIGINT NOT NULL,actor TEXT,role TEXT,scope TEXT,
      action TEXT,target TEXT,detail TEXT
    );

    -- Nhật ký tích hợp hệ sinh thái VNPT (SmartReader, VNPT HIS, vnCallbot, SmartVoice, GenAI)
    CREATE TABLE IF NOT EXISTS vnpt_logs(
      id BIGSERIAL PRIMARY KEY,at BIGINT NOT NULL,service TEXT NOT NULL,action TEXT NOT NULL,
      refId TEXT,mode TEXT,detail TEXT
    );

    -- C4 / C5 Quản trị phác đồ lâm sàng và lịch trực
    CREATE TABLE IF NOT EXISTS clinical_protocols(
      code TEXT PRIMARY KEY,disease TEXT,version TEXT,approvedBy TEXT,updatedAt TEXT,
      safeSysMin BIGINT,safeSysMax BIGINT,alertSysMin BIGINT,alertSysMax BIGINT,
      urgentSysMin BIGINT,urgentSysMax BIGINT,cusumH BIGINT,questions TEXT
    );
    CREATE TABLE IF NOT EXISTS clinical_config(
      key TEXT PRIMARY KEY,value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS readings(
      id BIGSERIAL PRIMARY KEY,person BIGINT NOT NULL,at BIGINT NOT NULL,
      sys BIGINT NOT NULL,dia BIGINT NOT NULL,callId BIGINT,
      pulse BIGINT DEFAULT 74,weight REAL DEFAULT 0,source TEXT DEFAULT 'call'
    );
    CREATE INDEX IF NOT EXISTS readings_person ON readings(person,at,id);
    CREATE INDEX IF NOT EXISTS people_lookup ON people(lookup);
    CREATE INDEX IF NOT EXISTS queue_open ON cases(priority,created DESC,id DESC) WHERE status!='closed';
    CREATE INDEX IF NOT EXISTS queue_status ON cases(status,priority,created DESC,id DESC);
    CREATE INDEX IF NOT EXISTS cases_person ON cases(person,id DESC);
    CREATE INDEX IF NOT EXISTS cases_closed ON cases(closed DESC,id DESC);
    CREATE INDEX IF NOT EXISTS cases_created ON cases(created);
    CREATE INDEX IF NOT EXISTS cases_taken ON cases(taken);
    CREATE INDEX IF NOT EXISTS calls_created ON calls(created);
    CREATE INDEX IF NOT EXISTS calls_person ON calls(person,id DESC);
    CREATE INDEX IF NOT EXISTS schedule_active ON calls(person,id DESC)
      WHERE phase IN ('verify','ask','clarify','follow','count','callback');
    CREATE INDEX IF NOT EXISTS last_answer ON calls(person,id DESC) WHERE phase NOT IN ('missed','verify','ended');
    CREATE INDEX IF NOT EXISTS missed_index ON calls(person,id DESC) WHERE phase='missed';
    CREATE INDEX IF NOT EXISTS clip_case ON d3_clips(caseId);
    CREATE INDEX IF NOT EXISTS callback_latest ON calls(parent,id DESC);
    CREATE INDEX IF NOT EXISTS callback_index ON calls(parent,phase);
    CREATE INDEX IF NOT EXISTS event_log ON events(caseId,id DESC);
    CREATE TABLE IF NOT EXISTS wellness(
      person BIGINT NOT NULL REFERENCES people(id), metric TEXT NOT NULL, day BIGINT NOT NULL,
      amount DOUBLE PRECISION NOT NULL, origin TEXT NOT NULL, entered BIGINT NOT NULL,
      PRIMARY KEY(person,metric,day)
    );
    CREATE INDEX IF NOT EXISTS wellness_by_day ON wellness(person,day);
    CREATE TABLE IF NOT EXISTS wellness_reset(person BIGINT PRIMARY KEY,changed BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS baseline_resets(person BIGINT PRIMARY KEY,after_id BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS changes(id BIGSERIAL PRIMARY KEY,v BIGINT NOT NULL);
    
INSERT INTO changes VALUES(1,0) ON CONFLICT DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='calls'::regclass AND conname='call_parent') THEN
 ALTER TABLE calls ADD CONSTRAINT call_parent FOREIGN KEY(parent) REFERENCES cases(id);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN UPDATE changes SET v=v+1 WHERE id=1; RETURN NULL; END $$;
DO $$ DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['wellness','calls','cases','events','readings','d3_keys','clinical_protocols','clinical_config','vnpt_logs','people','risk_log','risk_tasks','call_log','callbacks'] LOOP
 EXECUTE format('CREATE OR REPLACE TRIGGER invalidate AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH STATEMENT EXECUTE FUNCTION notify_change()',tab);
 END LOOP;
END $$;
COMMIT;
