PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS customers (
 id TEXT PRIMARY KEY, auth_subject TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id),
 book_id INTEGER NOT NULL CHECK(book_id>=0),
 kind TEXT NOT NULL CHECK(kind IN ('rental','purchase')),
 days INTEGER, amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 currency TEXT NOT NULL CHECK(currency='EUR'),
 environment TEXT NOT NULL CHECK(environment IN ('sandbox','live')),
 paypal_order_id TEXT UNIQUE, paypal_capture_id TEXT UNIQUE,
 status TEXT NOT NULL CHECK(status IN ('pending','completed','cancelled','refunded')),
 created_at INTEGER NOT NULL, completed_at INTEGER,
 CHECK((kind='purchase' AND days IS NULL) OR (kind='rental' AND days IN (7,15,30,60)))
);
CREATE TABLE IF NOT EXISTS entitlements (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 customer_id TEXT NOT NULL REFERENCES customers(id),
 book_id INTEGER NOT NULL, starts_at INTEGER NOT NULL, expires_at INTEGER,
 revoked_at INTEGER, environment TEXT NOT NULL CHECK(environment IN ('sandbox','live')),
 CHECK(expires_at IS NULL OR expires_at>starts_at)
);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id,created_at);
CREATE INDEX IF NOT EXISTS entitlements_lookup ON entitlements(customer_id,book_id,environment,expires_at);
CREATE TABLE IF NOT EXISTS book_assets (
 book_id INTEGER PRIMARY KEY, private_object_key TEXT NOT NULL UNIQUE,
 distribution_authorized INTEGER NOT NULL DEFAULT 0 CHECK(distribution_authorized IN (0,1))
);
