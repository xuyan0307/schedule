import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

async function main() {
  await prisma.scheduleSetting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, dayStart: "09:00", dayEnd: "21:00", intervalMinutes: 30 },
  });

  for (const name of ["产康师", "运动康复师"]) {
    await prisma.providerType.upsert({
      where: { name },
      update: { active: true },
      create: { name, active: true },
    });
  }

  const supervisorName = process.env.SEED_SUPERVISOR_NAME || "主管";
  const supervisorPhone = process.env.SEED_SUPERVISOR_PHONE || "13800000000";
  const supervisorPassword = process.env.SEED_SUPERVISOR_PASSWORD || "Admin123456";

  await prisma.user.upsert({
    where: { phone: supervisorPhone },
    update: { role: "supervisor", status: "active" },
    create: {
      name: supervisorName,
      phone: supervisorPhone,
      passwordHash: hashPassword(supervisorPassword),
      role: "supervisor",
      status: "active",
    },
  });

  console.log("Seed complete");
  console.log(`主管账号：${supervisorPhone}`);
  console.log(`主管密码：${supervisorPassword}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
