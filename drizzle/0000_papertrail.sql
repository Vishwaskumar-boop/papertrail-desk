CREATE TABLE IF NOT EXISTS seed_orders (
  reference TEXT PRIMARY KEY, customerName TEXT NOT NULL, email TEXT NOT NULL,
  service TEXT NOT NULL CHECK(service IN ('POLICE_CERT','APOSTILLE','FINGERPRINT')),
  receivedOn TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED','DELIVERED','ON_HOLD')),
  stageSince TEXT NOT NULL, neededBy TEXT, heldFrom TEXT, holdReason TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS demo_changes (
  session_id TEXT NOT NULL,
  reference TEXT NOT NULL REFERENCES seed_orders(reference),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
  stage TEXT NOT NULL CHECK(stage IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED','DELIVERED','ON_HOLD')),
  stageSince TEXT NOT NULL, heldFrom TEXT, holdReason TEXT,
  fromStage TEXT NOT NULL, actor TEXT NOT NULL, timestamp TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('advance','hold','resume')), reason TEXT,
  PRIMARY KEY(session_id,reference,revision),
  CHECK((stage = 'ON_HOLD' AND heldFrom IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED') AND heldFrom IS NOT NULL AND holdReason IS NOT NULL)
      OR (stage <> 'ON_HOLD' AND heldFrom IS NULL AND holdReason IS NULL))
);
