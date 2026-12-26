// Seed the local dev database with the 6 primary personas from
// docs/01_PERSONAS.md, plus a handful of family relationships and a few
// medications/conditions, so the app boots into a useful state.
//
// SAFE BY DESIGN: refuses to run against production. The default check is
// name-based (the URL must contain 'familia_dev' or 'familia_test').
// For cloud dev DBs that don't follow that naming convention (e.g., Neon's
// default 'neondb'), the user must opt in by setting FAMILIA_SEED_OK=1.
// Never set this in CI for a production environment.

import { personaUsers } from "@familia/testing";
import { PrismaClient } from "@prisma/client";

// Host and database only: the URL holds the owner's password. A password with an
// unescaped "/", "?" or "#" ends the host too early, which leaves the "@" and the
// rest of the password after it. Such a URL is not printed at all.
function describeTarget(value: string): string {
  if (!value) return "<unset>";
  const url = URL.canParse(value) ? new URL(value) : null;
  const isPostgres = url?.protocol === "postgres:" || url?.protocol === "postgresql:";
  if (!url || !isPostgres || `${url.pathname}${url.search}${url.hash}`.includes("@")) {
    return "<not a valid URL>";
  }
  return `${url.host}${url.pathname}`;
}

// Seeding writes rows for several users, so it connects as the owner.
const DB_URL = process.env.MIGRATION_DATABASE_URL ?? "";
const NAME_OK = /familia_(dev|test)/.test(DB_URL);
const EXPLICIT_OK = process.env.FAMILIA_SEED_OK === "1" || process.env.FAMILIA_SEED_OK === "true";
if (!NAME_OK && !EXPLICIT_OK) {
  console.error(
    "Refusing to seed: MIGRATION_DATABASE_URL does not match the dev/test naming convention.\n" +
      `  Got: ${describeTarget(DB_URL)}\n` +
      "  To opt in (e.g. Neon's default 'neondb'), set FAMILIA_SEED_OK=1.\n" +
      "  Do NOT set this in production.",
  );
  process.exit(2);
}

const prisma = new PrismaClient({ datasourceUrl: DB_URL });

async function main() {
  console.log("Seeding personas…");

  // Create users + a self profile each.
  const created: Record<string, { userId: string; profileId: string }> = {};

  for (const [key, base] of Object.entries(personaUsers)) {
    const existing = await prisma.user.findFirst({
      where: { firstName: base.firstName, lastName: base.lastName },
    });

    const user =
      existing ??
      (await prisma.user.create({
        data: {
          email: `${(base.firstName ?? key).toLowerCase()}@familia-dev.example.com`,
          firstName: base.firstName ?? "User",
          lastName: base.lastName ?? null,
          dateOfBirth: base.dateOfBirth ? new Date(base.dateOfBirth) : null,
          sexAtBirth: base.sexAtBirth ?? null,
          genderIdentity: base.genderIdentity ?? null,
          timezone: base.timezone ?? "UTC",
          primaryLanguage: base.primaryLanguage ?? "en",
        },
      }));

    let profile = await prisma.profile.findFirst({
      where: { ownerUserId: user.id, kind: "self" },
    });
    if (!profile) {
      profile = await prisma.profile.create({
        data: {
          kind: "self",
          ownerUserId: user.id,
          displayName: `${base.firstName} ${base.lastName ?? ""}`.trim(),
          dateOfBirth: base.dateOfBirth ? new Date(base.dateOfBirth) : null,
        },
      });
    }
    created[key] = { userId: user.id, profileId: profile.id };
    console.log(`  ✓ ${key} → user ${user.id}, profile ${profile.id}`);
  }

  // Maya's medication (Hashimoto's, levothyroxine) — concrete persona detail.
  const maya = created.maya;
  if (maya) {
    const exists = await prisma.medication.findFirst({
      where: { userId: maya.userId, name: "Levothyroxine" },
    });
    if (!exists) {
      await prisma.medication.create({
        data: {
          userId: maya.userId,
          profileId: maya.profileId,
          name: "Levothyroxine",
          genericName: "levothyroxine",
          doseValue: 50,
          doseUnit: "mcg",
          doseText: "50 mcg",
          route: "oral",
          frequencyText: "once daily",
          status: "active",
          reason: "Hashimoto's thyroiditis",
          source: "manual",
          sensitivity: "standard",
        },
      });
      console.log("  ✓ Maya: Levothyroxine 50mcg added");
    }
  }

  // David's mom Adaeze — sample managed profile.
  const david = created.david;
  if (david) {
    const adaezeProfile = await prisma.profile.findFirst({
      where: { displayName: "Adaeze Okafor", kind: "managed_adult" },
    });
    if (!adaezeProfile) {
      await prisma.profile.create({
        data: {
          kind: "managed_adult",
          displayName: "Adaeze Okafor",
          dateOfBirth: new Date("1948-02-19"),
          coManagers: {
            create: {
              userId: david.userId,
              role: "caregiver_co_manager",
              status: "active",
            },
          },
        },
      });
      console.log("  ✓ Adaeze (David's mom) created with David as co-manager");
    }
  }

  console.log("Seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
