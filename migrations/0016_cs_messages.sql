-- Messages from anyone signed in to one member of the customer success group (src/support-dm.js). One
-- conversation per account and member. The site reads and stores the words as sent (no key is shared
-- between the two people), and the app says so. Removing a member deletes their conversations, messages
-- and blocks with them (ON DELETE CASCADE). Retention: a conversation with no message for a year is
-- deleted with its messages by the daily purge (src/tickets.js maybePurge); while the member blocks its
-- writer only the messages go, and the conversation's row stays until the purge after they unblock them.
-- AUTOINCREMENT in both tables: apps poll from the last message id they saw and keep conversation ids,
-- so a deleted row's id must never be given out again.
CREATE TABLE IF NOT EXISTS cs_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issuer TEXT NOT NULL,                   -- the account that wrote first: a Clerk user id within its issuer
  user_id TEXT NOT NULL,
  member TEXT NOT NULL REFERENCES cs_members (handle) ON DELETE CASCADE,
  name TEXT NOT NULL,                     -- that account's name as Clerk gave it at its latest message
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (issuer, user_id, member)
);
CREATE INDEX IF NOT EXISTS idx_cs_conversations_member ON cs_conversations (member, updated_at);
CREATE INDEX IF NOT EXISTS idx_cs_conversations_updated ON cs_conversations (updated_at);

CREATE TABLE IF NOT EXISTS cs_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation INTEGER NOT NULL REFERENCES cs_conversations (id) ON DELETE CASCADE,
  role TEXT NOT NULL,                     -- user | member
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cs_messages_conversation ON cs_messages (conversation, id);

-- A member who blocked an account: that account's messages to them are refused until they unblock it.
CREATE TABLE IF NOT EXISTS cs_blocks (
  member TEXT NOT NULL REFERENCES cs_members (handle) ON DELETE CASCADE,
  issuer TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member, issuer, user_id)
);
