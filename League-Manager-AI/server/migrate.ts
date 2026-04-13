import pg from "pg";

export async function ensureMigrations() {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS fee_options (
        id SERIAL PRIMARY KEY,
        organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name TEXT,
        amount NUMERIC(10, 2) NOT NULL,
        frequency TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
    `);

    const attCol = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='fee_options' AND column_name='attendance'`
    );
    if (attCol.rowCount === 0) {
      await pool.query(`ALTER TABLE fee_options ADD COLUMN attendance INTEGER NOT NULL DEFAULT 0`);
      console.log("Added attendance column to fee_options");
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_member_fees (
        id SERIAL PRIMARY KEY,
        team_member_id INTEGER NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
        fee_option_id INTEGER NOT NULL REFERENCES fee_options(id) ON DELETE CASCADE,
        assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
    `);

    const addressCol = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='team_members' AND column_name='address'`
    );
    if (addressCol.rowCount === 0) {
      await pool.query(`ALTER TABLE team_members ADD COLUMN address TEXT`);
      console.log("Added address column to team_members");
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS waivers (
        id SERIAL PRIMARY KEY,
        organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS waiver_signatures (
        id SERIAL PRIMARY KEY,
        waiver_id INTEGER NOT NULL REFERENCES waivers(id) ON DELETE CASCADE,
        team_member_id INTEGER NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
        signed_name TEXT NOT NULL,
        signed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
    `);

    const lateCancelCol = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='rsvps' AND column_name='late_cancellation'`
    );
    if (lateCancelCol.rowCount === 0) {
      await pool.query(`ALTER TABLE rsvps ADD COLUMN late_cancellation BOOLEAN NOT NULL DEFAULT false`);
      console.log("Added late_cancellation column to rsvps");
    }

    const seedOrgs = await pool.query(
      `SELECT o.id FROM organizations o 
       WHERE o.name IN ('City Youth Sports League', 'Riverside Athletic Club')
       AND NOT EXISTS (SELECT 1 FROM organization_members om WHERE om.organization_id = o.id)`
    );
    if (seedOrgs.rows.length > 0) {
      const ids = seedOrgs.rows.map((r: any) => r.id);
      await pool.query(`DELETE FROM teams WHERE organization_id = ANY($1)`, [ids]);
      await pool.query(`DELETE FROM organizations WHERE id = ANY($1)`, [ids]);
      console.log(`Cleaned up ${ids.length} orphaned seed organization(s)`);
    }

    const subTierCol = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='subscription_tier'`
    );
    if (subTierCol.rowCount === 0) {
      await pool.query(`ALTER TABLE users ADD COLUMN subscription_tier TEXT`);
      console.log("Added subscription_tier column to users");
    }

    const stripeSubCol = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='stripe_subscription_id'`
    );
    if (stripeSubCol.rowCount === 0) {
      await pool.query(`ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT`);
      console.log("Added stripe_subscription_id column to users");
    }

    console.log("Database migrations complete");
  } catch (error) {
    console.error("Migration error:", error);
  } finally {
    await pool.end();
  }
}
