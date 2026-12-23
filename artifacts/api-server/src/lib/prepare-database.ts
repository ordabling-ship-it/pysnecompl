import { eq } from "drizzle-orm";
import { db, pool, usersTable } from "@workspace/db";
import { logger } from "./logger";
import { hashPassword, isPasswordHash } from "./password";

export async function prepareDatabase(): Promise<void> {
  // Additive multi-tenant/RBAC migration. Existing maps are assigned to the
  // oldest admin so the first deployment preserves the current account's data.
  // Create core tables if missing (fresh database / new environment).
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id serial PRIMARY KEY,
    name text NOT NULL,
    slug text NOT NULL UNIQUE,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    role text NOT NULL DEFAULT 'user',
    parent_user_id integer,
    pin_balance integer NOT NULL DEFAULT 10,
    first_purchase_bonus_granted boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS markers (
    id serial PRIMARY KEY,
    owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title text NOT NULL,
    description text NOT NULL,
    category text,
    code text NOT NULL UNIQUE,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    image_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    activated_at timestamptz,
    archived_at timestamptz
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS redemptions (
    id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id),
    marker_id integer NOT NULL REFERENCES markers(id),
    redeemed_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS guest_discoveries (
    id serial PRIMARY KEY,
    marker_id integer NOT NULL,
    guest_token text NOT NULL,
    discovered_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS settings (
    id integer PRIMARY KEY DEFAULT 1,
    discoveries_reset_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS audit_logs (
    id serial PRIMARY KEY,
    actor_user_id integer,
    tenant_user_id integer,
    event_type text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS stripe_pin_purchases (
    id serial PRIMARY KEY,
    creator_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    stripe_session_id text NOT NULL,
    stripe_payment_intent_id text,
    package_id text NOT NULL,
    pins integer NOT NULL CHECK (pins > 0),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    currency text NOT NULL DEFAULT 'pln',
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS account_invites (
    id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pin_topups (
    id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    granted_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    package_id text NOT NULL,
    pins integer NOT NULL CHECK (pins > 0),
    price_pln integer NOT NULL CHECK (price_pln > 0),
    payment_reference text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS games (
    id serial PRIMARY KEY,
    owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title text NOT NULL,
    description text NOT NULL,
    join_code text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'published',
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_checkpoints (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    position integer NOT NULL,
    hint text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    answer_code text NOT NULL,
    image_url text
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_players (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    nickname text NOT NULL,
    team_name text,
    guest_hash text NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_progress (
    id serial PRIMARY KEY,
    player_id integer NOT NULL REFERENCES game_players(id) ON DELETE RESTRICT,
    checkpoint_id integer NOT NULL REFERENCES game_checkpoints(id) ON DELETE RESTRICT,
    solved_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_ratings (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    player_id integer NOT NULL REFERENCES game_players(id) ON DELETE RESTRICT,
    value integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_user_id integer");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_balance integer NOT NULL DEFAULT 10");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS first_purchase_bonus_granted boolean NOT NULL DEFAULT false");
  await pool.query("ALTER TABLE markers ADD COLUMN IF NOT EXISTS owner_user_id integer");
  await pool.query(`UPDATE users SET slug = 'konto-' || id WHERE slug IS NULL OR slug = ''`);
  await pool.query("ALTER TABLE users ALTER COLUMN slug SET NOT NULL");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS users_slug_unique ON users (slug)");
  await pool.query(`UPDATE markers SET owner_user_id = (
    SELECT id FROM users WHERE role IN ('admin', 'moderator', 'master_admin') ORDER BY id LIMIT 1
  ) WHERE owner_user_id IS NULL`);
  await pool.query("ALTER TABLE markers ALTER COLUMN owner_user_id SET NOT NULL");
  await pool.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'markers_owner_user_id_fkey') THEN
      ALTER TABLE markers ADD CONSTRAINT markers_owner_user_id_fkey
        FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_pin_balance_nonnegative') THEN
      ALTER TABLE users ADD CONSTRAINT users_pin_balance_nonnegative CHECK (pin_balance >= 0);
    END IF;
  END $$`);
  await pool.query("CREATE INDEX IF NOT EXISTS markers_owner_user_id_idx ON markers (owner_user_id)");
  await pool.query(`CREATE TABLE IF NOT EXISTS audit_logs (
    id serial PRIMARY KEY,
    actor_user_id integer,
    tenant_user_id integer,
    event_type text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS audit_logs_tenant_user_id_idx ON audit_logs (tenant_user_id)");

  await pool.query(`CREATE TABLE IF NOT EXISTS stripe_pin_purchases (
    id serial PRIMARY KEY,
    creator_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    stripe_session_id text NOT NULL,
    stripe_payment_intent_id text,
    package_id text NOT NULL,
    pins integer NOT NULL CHECK (pins > 0),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    currency text NOT NULL DEFAULT 'pln',
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
  )`);
  await pool.query("ALTER TABLE stripe_pin_purchases ADD COLUMN IF NOT EXISTS bonus_pins integer NOT NULL DEFAULT 0");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS stripe_pin_purchases_session_unique ON stripe_pin_purchases (stripe_session_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS stripe_pin_purchases_creator_created_idx ON stripe_pin_purchases (creator_user_id, created_at)");
  await pool.query(`CREATE TABLE IF NOT EXISTS account_invites (
    id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS account_invites_user_id_idx ON account_invites (user_id)");
  await pool.query(`CREATE TABLE IF NOT EXISTS pin_topups (
    id serial PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    granted_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    package_id text NOT NULL,
    pins integer NOT NULL CHECK (pins > 0),
    price_pln integer NOT NULL CHECK (price_pln > 0),
    payment_reference text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS pin_topups_user_id_idx ON pin_topups (user_id)");
  // Legacy administrator-confirmed top-ups also count as a creator's first purchase.
  await pool.query(`UPDATE users SET first_purchase_bonus_granted = true
    WHERE first_purchase_bonus_granted = false AND (
      EXISTS (SELECT 1 FROM stripe_pin_purchases p WHERE p.creator_user_id = users.id AND p.status = 'paid')
      OR EXISTS (SELECT 1 FROM pin_topups t WHERE t.user_id = users.id)
    )`);

  await pool.query(
    "ALTER TABLE markers ADD COLUMN IF NOT EXISTS archived_at timestamptz",
  );
  await pool.query("ALTER TABLE markers ADD COLUMN IF NOT EXISTS category text");
  await pool.query("ALTER TABLE stripe_pin_purchases ADD COLUMN IF NOT EXISTS refund_amount_cents integer NOT NULL DEFAULT 0");
  await pool.query("CREATE INDEX IF NOT EXISTS markers_created_at_idx ON markers (created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS markers_owner_created_idx ON markers (owner_user_id, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS markers_lat_lng_idx ON markers (lat, lng)");
  await pool.query("CREATE INDEX IF NOT EXISTS markers_category_idx ON markers (category)");
  await pool.query("CREATE INDEX IF NOT EXISTS users_created_at_idx ON users (created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS audit_logs_actor_created_idx ON audit_logs (actor_user_id, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS audit_logs_tenant_created_idx ON audit_logs (tenant_user_id, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS audit_logs_event_created_idx ON audit_logs (event_type, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS stripe_pin_purchases_created_status_idx ON stripe_pin_purchases (created_at DESC, status)");
  await pool.query("CREATE INDEX IF NOT EXISTS stripe_pin_purchases_payment_intent_idx ON stripe_pin_purchases (stripe_payment_intent_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS stripe_pin_purchases_creator_paid_idx ON stripe_pin_purchases (creator_user_id, paid_at DESC)");

  const admins = await db
    .select({ id: usersTable.id, passwordHash: usersTable.passwordHash })
    .from(usersTable)
    .where(eq(usersTable.role, "admin"));

  for (const admin of admins) {
    if (isPasswordHash(admin.passwordHash)) continue;
    await db
      .update(usersTable)
      .set({ passwordHash: await hashPassword(admin.passwordHash) })
      .where(eq(usersTable.id, admin.id));
  }

  const duplicateRedemptions = await pool.query(
    `SELECT 1
       FROM redemptions
      GROUP BY user_id, marker_id
     HAVING COUNT(*) > 1
      LIMIT 1`,
  );

  await pool.query(`CREATE TABLE IF NOT EXISTS games (
    id serial PRIMARY KEY,
    owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title text NOT NULL,
    description text NOT NULL,
    join_code text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'published',
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_checkpoints (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    position integer NOT NULL,
    hint text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    answer_code text NOT NULL,
    image_url text
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_players (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    nickname text NOT NULL,
    team_name text,
    guest_hash text NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
  )`);
  await pool.query("ALTER TABLE game_players ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now()");
  await pool.query(`CREATE TABLE IF NOT EXISTS game_progress (
    id serial PRIMARY KEY,
    player_id integer NOT NULL REFERENCES game_players(id) ON DELETE RESTRICT,
    checkpoint_id integer NOT NULL REFERENCES game_checkpoints(id) ON DELETE RESTRICT,
    solved_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_ratings (
    id serial PRIMARY KEY,
    game_id integer NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    player_id integer NOT NULL REFERENCES game_players(id) ON DELETE RESTRICT,
    value integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS game_checkpoints_game_position_unique ON game_checkpoints (game_id, position)");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS game_players_game_guest_unique ON game_players (game_id, guest_hash)");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS game_progress_player_checkpoint_unique ON game_progress (player_id, checkpoint_id)");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS game_ratings_player_unique ON game_ratings (player_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS games_owner_created_idx ON games (owner_user_id, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS game_players_guest_seen_idx ON game_players (guest_hash, last_seen_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS game_ratings_game_idx ON game_ratings (game_id)");

  if (duplicateRedemptions.rowCount === 0) {
    await pool.query(
      "CREATE UNIQUE INDEX IF NOT EXISTS redemptions_user_marker_unique ON redemptions (user_id, marker_id)",
    );
  } else {
    logger.warn(
      "Existing duplicate redemptions were preserved; new writes are serialized and protected by the application.",
    );
  }

  const userCountResult = await pool.query<{ c: string }>(
    "SELECT COUNT(*)::text AS c FROM users",
  );
  const userCount = Number(userCountResult.rows[0]?.c ?? 0);
  const bootstrapPassword = process.env["BOOTSTRAP_ADMIN_PASSWORD"];
  const bootstrapEmail = process.env["BOOTSTRAP_ADMIN_EMAIL"] || "admin@pysne.local";
  const bootstrapName = process.env["BOOTSTRAP_ADMIN_NAME"] || "Admin";
  if (userCount === 0 && bootstrapPassword) {
    await db.insert(usersTable).values({
      name: bootstrapName,
      slug: "admin",
      email: bootstrapEmail,
      passwordHash: await hashPassword(bootstrapPassword),
      role: "master_admin",
      pinBalance: 10,
      firstPurchaseBonusGranted: false,
    });
    logger.info({ email: bootstrapEmail }, "Bootstrapped master_admin user");
  }
}
