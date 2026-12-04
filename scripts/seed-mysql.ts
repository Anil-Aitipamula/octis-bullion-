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

async function main() {
  if (isPostgresUrl()) {
    // Schema comes from supabase/migrations — do not Sequelize.alter on Postgres.
    console.log("🌱 Connecting to Postgres (migrations already applied)...");
    await sequelize.authenticate();
  } else {
    console.log("🌱 Syncing Bullion MySQL database schema...");
    await syncDatabase();
  }

  console.log("🌱 Seeding App Settings...");
  const settings = [
    { key: "company.name", value: "Vibhava Gold" },
    {
      key: "company.address",
      value:
        "Shop no:3, Raja gopalachari street, opp Krishna Residency hotel, AMC complex, Governorpet, Vijayawada",
    },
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

  console.log("🌱 Seeding Users & Auth Accounts...");
  const passwordHash = await hashPassword("password123");

  const seedUsers = [
    {
      id: "usr_admin_001",
      name: "Bullion Administrator",
      email: "admin@bullion.com",
      emailVerified: true,
      role: "ADMIN" as const,
      isActive: true,
    },
    {
      id: "usr_staff_001",
      name: "Trade Desk Operator",
      email: "staff@bullion.com",
      emailVerified: true,
      role: "STAFF" as const,
      isActive: true,
    },
  ];

  for (const u of seedUsers) {
    await User.upsert(u);
    await Account.upsert({
      id: `acc_${u.id}`,
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: passwordHash,
    });
  }

  console.log("🌱 Seeding Counterparties...");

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

  console.log("\n🚀 Bullion MySQL seeding completed successfully!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Seed error:", err);
  process.exit(1);
});
