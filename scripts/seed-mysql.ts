import "dotenv/config";
import {
  sequelize,
  syncDatabase,
  User,
  Account,
  Metal,
  Purity,
  Counterparty,
  AppSetting,
} from "../src/backend/db";
import { isPostgresUrl } from "../src/backend/db/connection";
import { hashPassword } from "better-auth/crypto";

/** Client shop identity — used for company settings and login emails. */
const SHOP = {
  name: "Vibhava Gold",
  slug: "vibhavagold",
  address:
    "Shop no:3, Raja gopalachari street, opp Krishna Residency hotel, AMC complex, Governorpet, Vijayawada",
};

const ADMIN = {
  id: "usr_admin_vibhava",
  name: `${SHOP.name} Admin`,
  email: `admin@${SHOP.slug}.com`,
  password: "VibhavaGold@Admin1",
  role: "ADMIN" as const,
};

const STAFF = {
  id: "usr_staff_vibhava",
  name: `${SHOP.name} Staff`,
  email: `staff@${SHOP.slug}.com`,
  password: "VibhavaGold@Staff1",
  role: "STAFF" as const,
};

/** Local MySQL only. These accounts are not created on the client Postgres database. */
const LOCAL_ADMIN = {
  id: "usr_admin_local",
  name: "Local Admin",
  email: "admin@bullion.local",
  password: "LocalBullion@Admin1",
  role: "ADMIN" as const,
};

const LOCAL_STAFF = {
  id: "usr_staff_local",
  name: "Local Staff",
  email: "staff@bullion.local",
  password: "LocalBullion@Staff1",
  role: "STAFF" as const,
};

async function main() {
  const postgres = isPostgresUrl();
  if (postgres) {
    // Schema comes from supabase/migrations — do not Sequelize.alter on Postgres.
    console.log("🌱 Connecting to Postgres (migrations already applied)...");
    await sequelize.authenticate();
  } else {
    console.log("🌱 Syncing Bullion MySQL database schema...");
    await syncDatabase();
  }

  console.log(`🌱 Seeding App Settings for ${SHOP.name}...`);
  const settings = [
    { key: "company.name", value: SHOP.name },
    { key: "company.address", value: SHOP.address },
    { key: "system.currency", value: "INR" },
    { key: "system.timezone", value: "Asia/Kolkata" },
  ];

  for (const s of settings) {
    await AppSetting.upsert(s);
  }

  console.log("🌱 Seeding Metals...");
  let gold = await Metal.findOne({ where: { code: "GOLD" } });
  if (!gold) {
    gold = await Metal.create({
      code: "GOLD",
      name: "Gold",
      type: "GOLD",
      isActive: true,
    });
  }

  let silver = await Metal.findOne({ where: { code: "SILVER" } });
  if (!silver) {
    silver = await Metal.create({
      code: "SILVER",
      name: "Silver",
      type: "SILVER",
      isActive: true,
    });
  }

  console.log("🌱 Seeding Purities (Gold Shop standard lists)...");
  const { ensureStandardPurities } = await import("../src/backend/services/ensure-standard-purities");
  await ensureStandardPurities();

  const accounts = postgres ? [ADMIN, STAFF] : [LOCAL_ADMIN, LOCAL_STAFF];
  console.log(postgres
    ? "🌱 Seeding client users & auth accounts..."
    : "🌱 Seeding local-only users & auth accounts...");
  for (const u of accounts) {
    const passwordHash = await hashPassword(u.password);
    await User.upsert({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: true,
      role: u.role,
      isActive: true,
    });
    await Account.upsert({
      id: `acc_${u.id}`,
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: passwordHash,
    });
  }

  // Demo counterparties only for local MySQL playground — keep client Postgres empty of sample parties.
  if (!postgres) {
    console.log("🌱 Seeding sample counterparties (local MySQL only)...");

    async function nextPartySerial(): Promise<string> {
      const rows = await Counterparty.findAll({ attributes: ["serialNumber"] });
      let max = 0;
      for (const row of rows) {
        const match = String(row.serialNumber ?? "").match(/^P-(\d+)$/);
        if (match) max = Math.max(max, Number(match[1]));
      }
      return `P-${String(max + 1).padStart(5, "0")}`;
    }

    const counterparties = [
      {
        name: "Apex Bullion Refiners",
        type: "SUPPLIER" as const,
        phone: "9876543210",
        email: "info@apexrefiners.com",
        address: "Zaveri Bazaar, Mumbai",
        notes: "Primary refinery partner for fine gold bars",
        isActive: true,
      },
      {
        name: "Royal Jewelers & Bullion",
        type: "CUSTOMER" as const,
        phone: "9876543211",
        email: "orders@royaljewelers.com",
        address: "MG Road, Bengaluru",
        notes: "Institutional buyer for casting grain and bars",
        isActive: true,
      },
      {
        name: "MMTC-PAMP India",
        type: "BOTH" as const,
        phone: "9876543212",
        email: "trading@mmtcpamp.com",
        address: "Connaught Place, New Delhi",
        notes: "Accredited mint & precious metals trading desk",
        isActive: true,
      },
    ];

    for (const c of counterparties) {
      const existing = await Counterparty.findOne({ where: { name: c.name } });
      if (!existing) {
        await Counterparty.create({ ...c, serialNumber: await nextPartySerial() });
      } else if (!existing.serialNumber) {
        existing.serialNumber = await nextPartySerial();
        await existing.save();
      }
    }
  } else {
    console.log("🌱 Skipping sample counterparties (empty client Postgres).");
  }

  console.log("\n🚀 Seed completed successfully!");
  console.log("────────────────────────────────────────");
  const printed = postgres ? [ADMIN, STAFF] : [LOCAL_ADMIN, LOCAL_STAFF];
  console.log(` Shop   : ${postgres ? SHOP.name : "Local MySQL"}`);
  console.log(` Admin  : ${printed[0].email}`);
  console.log(` Pass   : ${printed[0].password}`);
  console.log(` Staff  : ${printed[1].email}`);
  console.log(` Pass   : ${printed[1].password}`);
  console.log("────────────────────────────────────────");
  console.log(" Change these passwords after first client login.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Seed error:", err);
  process.exit(1);
});
