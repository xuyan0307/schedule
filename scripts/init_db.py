import os
import sqlite3


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(ROOT, "prisma", "dev.db")


def main():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.executescript(
        """
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS "User" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "name" TEXT NOT NULL,
            "phone" TEXT NOT NULL,
            "passwordHash" TEXT NOT NULL,
            "role" TEXT NOT NULL DEFAULT 'pending',
            "status" TEXT NOT NULL DEFAULT 'pending',
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "User_phone_key" ON "User"("phone");

        CREATE TABLE IF NOT EXISTS "VerificationCode" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "phone" TEXT NOT NULL,
            "code" TEXT NOT NULL,
            "purpose" TEXT NOT NULL,
            "expiresAt" DATETIME NOT NULL,
            "usedAt" DATETIME,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS "VerificationCode_phone_purpose_createdAt_idx" ON "VerificationCode"("phone", "purpose", "createdAt");

        CREATE TABLE IF NOT EXISTS "ProviderType" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "name" TEXT NOT NULL,
            "active" BOOLEAN NOT NULL DEFAULT 1,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "ProviderType_name_key" ON "ProviderType"("name");

        CREATE TABLE IF NOT EXISTS "StaffProfile" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "name" TEXT NOT NULL,
            "phone" TEXT NOT NULL,
            "role" TEXT NOT NULL,
            "active" BOOLEAN NOT NULL DEFAULT 1,
            "userId" TEXT,
            "providerTypeId" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL,
            CONSTRAINT "StaffProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT "StaffProfile_providerTypeId_fkey" FOREIGN KEY ("providerTypeId") REFERENCES "ProviderType" ("id") ON DELETE SET NULL ON UPDATE CASCADE
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "StaffProfile_userId_key" ON "StaffProfile"("userId");
        CREATE INDEX IF NOT EXISTS "StaffProfile_role_active_idx" ON "StaffProfile"("role", "active");

        CREATE TABLE IF NOT EXISTS "ScheduleSetting" (
            "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
            "dayStart" TEXT NOT NULL DEFAULT '09:00',
            "dayEnd" TEXT NOT NULL DEFAULT '21:00',
            "intervalMinutes" INTEGER NOT NULL DEFAULT 30,
            "updatedAt" DATETIME NOT NULL
        );

        CREATE TABLE IF NOT EXISTS "AvailabilityRange" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "providerId" TEXT NOT NULL,
            "date" TEXT NOT NULL,
            "startTime" TEXT NOT NULL,
            "endTime" TEXT NOT NULL,
            "kind" TEXT NOT NULL,
            "createdBy" TEXT NOT NULL,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "AvailabilityRange_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "StaffProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
        );
        CREATE INDEX IF NOT EXISTS "AvailabilityRange_providerId_date_idx" ON "AvailabilityRange"("providerId", "date");

        CREATE TABLE IF NOT EXISTS "AvailabilitySlot" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "providerId" TEXT NOT NULL,
            "date" TEXT NOT NULL,
            "startTime" TEXT NOT NULL,
            "endTime" TEXT NOT NULL,
            "status" TEXT NOT NULL,
            "source" TEXT NOT NULL,
            "updatedBy" TEXT NOT NULL,
            "updatedAt" DATETIME NOT NULL,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "AvailabilitySlot_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "StaffProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "AvailabilitySlot_providerId_date_startTime_endTime_key" ON "AvailabilitySlot"("providerId", "date", "startTime", "endTime");
        CREATE INDEX IF NOT EXISTS "AvailabilitySlot_providerId_date_idx" ON "AvailabilitySlot"("providerId", "date");

        CREATE TABLE IF NOT EXISTS "Assignment" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "providerId" TEXT NOT NULL,
            "advisorId" TEXT NOT NULL,
            "date" TEXT NOT NULL,
            "startTime" TEXT NOT NULL,
            "endTime" TEXT NOT NULL,
            "area" TEXT NOT NULL,
            "customerName" TEXT NOT NULL,
            "customerPhone" TEXT,
            "serviceContent" TEXT NOT NULL,
            "notes" TEXT,
            "status" TEXT NOT NULL DEFAULT 'booked',
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL,
            CONSTRAINT "Assignment_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "StaffProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
            CONSTRAINT "Assignment_advisorId_fkey" FOREIGN KEY ("advisorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
        );
        CREATE INDEX IF NOT EXISTS "Assignment_providerId_date_idx" ON "Assignment"("providerId", "date");
        CREATE INDEX IF NOT EXISTS "Assignment_advisorId_idx" ON "Assignment"("advisorId");
        """
    )
    conn.commit()
    conn.close()
    print(f"SQLite database is ready: {DB_PATH}")


if __name__ == "__main__":
    main()
