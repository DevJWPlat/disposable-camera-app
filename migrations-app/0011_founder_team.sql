CREATE TABLE founder_team (
 email TEXT PRIMARY KEY COLLATE NOCASE,
 display_name TEXT NOT NULL DEFAULT '',
 role TEXT NOT NULL CHECK(role IN ('manager','support','sales','custom')),
 permissions_json TEXT NOT NULL DEFAULT '[]',
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
