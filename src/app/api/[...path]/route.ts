import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { ApiError, clearSession, getCurrentUser, requireRole, setSession } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_SETTING,
  assertAlignedRange,
  overlaps,
  presetRange,
  splitRange,
  timeGrid,
  validateSetting,
  weekDates,
} from "@/lib/schedule";

type Params = { params: Promise<{ path?: string[] }> };
type UserShape = {
  id: string;
  name: string;
  phone: string;
  role: string;
  status: string;
  staffProfile?: unknown;
};

const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

async function body<T>(request: NextRequest): Promise<T> {
  return (await request.json().catch(() => ({}))) as T;
}

async function setting() {
  return prisma.scheduleSetting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, ...DEFAULT_SETTING },
  });
}

function publicUser(user: UserShape | null) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    status: user.status,
    staffProfile: user.staffProfile,
  };
}

async function handler(request: NextRequest, params: Params, method: string) {
  const path = (await params.params).path ?? [];
  const route = path.join("/");

  if (route === "auth/sms/send" && method === "POST") return sendSms(request);
  if (route === "auth/register" && method === "POST") return register(request);
  if (route === "auth/login/password" && method === "POST") return loginPassword(request);
  if (route === "auth/login/sms" && method === "POST") return loginSms(request);
  if (route === "auth/me" && method === "GET") return me();
  if (route === "auth/logout" && method === "POST") return logout();

  if (route === "settings/schedule") {
    if (method === "GET") return getScheduleSetting();
    if (method === "PUT") return updateScheduleSetting(request);
  }

  if (route === "admin/provider-types") {
    if (method === "GET") return listProviderTypes();
    if (method === "POST") return createProviderType(request);
  }
  if (path[0] === "admin" && path[1] === "provider-types" && path[2]) {
    if (method === "PUT") return updateProviderType(path[2], request);
    if (method === "DELETE") return deactivateProviderType(path[2]);
  }

  if (route === "admin/staff") {
    if (method === "GET") return listStaff();
    if (method === "POST") return createStaff(request);
  }
  if (path[0] === "admin" && path[1] === "staff" && path[2]) {
    if (method === "PUT") return updateStaff(path[2], request);
    if (method === "DELETE") return deactivateStaff(path[2]);
  }

  if (route === "availability") {
    if (method === "GET") return getAvailability(request);
    if (method === "PUT") return putAvailability(request);
  }
  if (route === "availability/ranges" && method === "POST") return createAvailabilityRange(request);
  if (path[0] === "availability" && path[1] === "ranges" && path[2] && method === "DELETE") {
    return deleteAvailabilityRange(path[2]);
  }

  if (route === "assignments") {
    if (method === "GET") return listAssignments(request);
    if (method === "POST") return createAssignment(request);
  }
  if (path[0] === "assignments" && path[1]) {
    if (method === "PUT") return updateAssignment(path[1], request);
    if (method === "DELETE") return deleteAssignment(path[1]);
  }

  if (route === "schedule/week" && method === "GET") return getWeekSchedule(request);

  throw new ApiError("接口不存在", 404);
}

async function sendSms(request: NextRequest) {
  const data = await body<{ phone?: string; purpose?: string }>(request);
  const phone = String(data.phone || "").trim();
  if (!/^1\d{10}$/.test(phone)) throw new ApiError("请输入有效手机号");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await prisma.verificationCode.create({
    data: {
      phone,
      code,
      purpose: data.purpose || "login",
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });
  console.log(`[模拟短信] ${phone} 验证码：${code}`);
  return json({ ok: true, devCode: code });
}

async function assertCode(phone: string, code: string, purpose: string) {
  const row = await prisma.verificationCode.findFirst({
    where: { phone, code, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row) throw new ApiError("验证码无效或已过期");
  await prisma.verificationCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
}

async function register(request: NextRequest) {
  const data = await body<{ name?: string; phone?: string; password?: string; code?: string }>(request);
  const name = String(data.name || "").trim();
  const phone = String(data.phone || "").trim();
  const password = String(data.password || "");
  if (!name) throw new ApiError("请输入姓名");
  if (!/^1\d{10}$/.test(phone)) throw new ApiError("请输入有效手机号");
  if (password.length < 8) throw new ApiError("密码至少 8 位");
  await assertCode(phone, String(data.code || ""), "register");
  const user = await prisma.user.create({
    data: { name, phone, passwordHash: hashPassword(password), role: "pending", status: "pending" },
  });
  await setSession(user.id);
  return json({ user: publicUser({ ...user, staffProfile: null }) });
}

async function loginPassword(request: NextRequest) {
  const data = await body<{ phone?: string; password?: string }>(request);
  const user = await prisma.user.findUnique({
    where: { phone: String(data.phone || "").trim() },
    include: { staffProfile: { include: { providerType: true } } },
  });
  if (!user || !verifyPassword(String(data.password || ""), user.passwordHash)) {
    throw new ApiError("手机号或密码错误", 401);
  }
  await setSession(user.id);
  return json({ user: publicUser(user) });
}

async function loginSms(request: NextRequest) {
  const data = await body<{ phone?: string; code?: string }>(request);
  const phone = String(data.phone || "").trim();
  await assertCode(phone, String(data.code || ""), "login");
  const user = await prisma.user.findUnique({
    where: { phone },
    include: { staffProfile: { include: { providerType: true } } },
  });
  if (!user) throw new ApiError("该手机号尚未注册", 404);
  await setSession(user.id);
  return json({ user: publicUser(user) });
}

async function me() {
  return json({ user: publicUser(await getCurrentUser()) });
}

async function logout() {
  await clearSession();
  return json({ ok: true });
}

async function getScheduleSetting() {
  return json({ setting: await setting() });
}

async function updateScheduleSetting(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const data = await body<{ dayStart: string; dayEnd: string; intervalMinutes: number }>(request);
  validateSetting(data);
  return json({
    setting: await prisma.scheduleSetting.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    }),
  });
}

async function listProviderTypes() {
  return json({ items: await prisma.providerType.findMany({ orderBy: { createdAt: "asc" } }) });
}

async function createProviderType(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const data = await body<{ name?: string }>(request);
  return json({ item: await prisma.providerType.create({ data: { name: String(data.name || "").trim() } }) });
}

async function updateProviderType(id: string, request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const data = await body<{ name?: string; active?: boolean }>(request);
  return json({
    item: await prisma.providerType.update({
      where: { id },
      data: { name: data.name?.trim(), active: data.active },
    }),
  });
}

async function deactivateProviderType(id: string) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  return json({ item: await prisma.providerType.update({ where: { id }, data: { active: false } }) });
}

async function listStaff() {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const [staff, users, providerTypes] = await Promise.all([
    prisma.staffProfile.findMany({ include: { user: true, providerType: true }, orderBy: { createdAt: "desc" } }),
    prisma.user.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.providerType.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return json({ staff, users: users.map((item) => publicUser({ ...(item as unknown as UserShape), staffProfile: null })), providerTypes });
}

async function createStaff(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const data = await body<{ name?: string; phone?: string; role?: string; userId?: string; providerTypeId?: string }>(request);
  const role = data.role === "provider" ? "provider" : "advisor";
  const staff = await prisma.staffProfile.create({
    data: {
      name: String(data.name || "").trim(),
      phone: String(data.phone || "").trim(),
      role,
      userId: data.userId || null,
      providerTypeId: role === "provider" ? data.providerTypeId || null : null,
    },
  });
  if (data.userId) {
    await prisma.user.update({ where: { id: data.userId }, data: { role, status: "active" } });
  }
  return json({ item: staff });
}

async function updateStaff(id: string, request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  const data = await body<{ name?: string; phone?: string; role?: string; active?: boolean; userId?: string | null; providerTypeId?: string | null }>(request);
  const existing = await prisma.staffProfile.findUnique({ where: { id } });
  if (!existing) throw new ApiError("人员不存在", 404);
  const role = data.role || existing.role;
  const staff = await prisma.staffProfile.update({
    where: { id },
    data: {
      name: data.name?.trim(),
      phone: data.phone?.trim(),
      role,
      active: data.active,
      userId: data.userId === undefined ? undefined : data.userId || null,
      providerTypeId: role === "provider" ? data.providerTypeId || null : null,
    },
  });
  if (data.userId) await prisma.user.update({ where: { id: data.userId }, data: { role, status: "active" } });
  return json({ item: staff });
}

async function deactivateStaff(id: string) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor"]);
  return json({ item: await prisma.staffProfile.update({ where: { id }, data: { active: false } }) });
}

async function visibleProviderId(user: Awaited<ReturnType<typeof getCurrentUser>>, requested?: string | null) {
  if (!user) throw new ApiError("请先登录", 401);
  if (user.role === "provider") {
    if (!user.staffProfile) throw new ApiError("当前账号未绑定服务人员资料", 403);
    return user.staffProfile.id;
  }
  if (!requested) throw new ApiError("请选择服务人员");
  return requested;
}

async function getAvailability(request: NextRequest) {
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const providerId = await visibleProviderId(user, url.searchParams.get("providerId"));
  const dates = weekDates(url.searchParams.get("week") || undefined);
  const [slots, ranges] = await Promise.all([
    prisma.availabilitySlot.findMany({ where: { providerId, date: { in: dates } } }),
    prisma.availabilityRange.findMany({ where: { providerId, date: { in: dates } }, orderBy: { createdAt: "desc" } }),
  ]);
  return json({ slots, ranges });
}

async function putAvailability(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "provider"]);
  const data = await body<{ providerId?: string; date: string; startTime: string; endTime: string; status: string }>(request);
  const providerId = await visibleProviderId(user, data.providerId);
  const cfg = await setting();
  assertAlignedRange(data.startTime, data.endTime, cfg);
  if (data.status === "unavailable") {
    await assertNoAssignment(providerId, data.date, data.startTime, data.endTime);
  }
  const slot = await prisma.availabilitySlot.upsert({
    where: {
      providerId_date_startTime_endTime: {
        providerId,
        date: data.date,
        startTime: data.startTime,
        endTime: data.endTime,
      },
    },
    update: { status: data.status, source: "manual", updatedBy: user!.id },
    create: {
      providerId,
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      status: data.status,
      source: "manual",
      updatedBy: user!.id,
    },
  });
  return json({ item: slot });
}

async function createAvailabilityRange(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "provider"]);
  const data = await body<{ providerId?: string; date: string; startTime?: string; endTime?: string; kind?: string }>(request);
  const providerId = await visibleProviderId(user, data.providerId);
  const cfg = await setting();
  const range =
    data.kind && data.kind !== "custom"
      ? presetRange(data.kind, data.date, cfg)
      : { date: data.date, startTime: String(data.startTime || ""), endTime: String(data.endTime || "") };
  assertAlignedRange(range.startTime, range.endTime, cfg);
  const slots = splitRange(range.startTime, range.endTime, cfg.intervalMinutes);
  const saved = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const availabilityRange = await tx.availabilityRange.create({
      data: {
        providerId,
        date: data.date,
        startTime: range.startTime,
        endTime: range.endTime,
        kind: data.kind || "custom",
        createdBy: user!.id,
      },
    });
    for (const slot of slots) {
      await tx.availabilitySlot.upsert({
        where: {
          providerId_date_startTime_endTime: { providerId, date: data.date, ...slot },
        },
        update: { status: "available", source: data.kind || "custom", updatedBy: user!.id },
        create: { providerId, date: data.date, ...slot, status: "available", source: data.kind || "custom", updatedBy: user!.id },
      });
    }
    return availabilityRange;
  });
  return json({ item: saved });
}

async function deleteAvailabilityRange(id: string) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "provider"]);
  const range = await prisma.availabilityRange.findUnique({ where: { id } });
  if (!range) throw new ApiError("时间段不存在", 404);
  if (user!.role === "provider" && user!.staffProfile?.id !== range.providerId) throw new ApiError("不能删除他人的时间段", 403);
  await assertNoAssignment(range.providerId, range.date, range.startTime, range.endTime);
  await prisma.availabilityRange.delete({ where: { id } });
  return json({ ok: true });
}

async function assertNoAssignment(providerId: string, date: string, startTime: string, endTime: string) {
  const assignments = await prisma.assignment.findMany({ where: { providerId, date, status: "booked" } });
  if (assignments.some((item: { startTime: string; endTime: string }) => overlaps(startTime, endTime, item.startTime, item.endTime))) {
    throw new ApiError("该时间段已有派单，不能改为不可用");
  }
}

async function listAssignments(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "advisor", "provider"]);
  const url = new URL(request.url);
  const dates = weekDates(url.searchParams.get("week") || undefined);
  const providerId = user!.role === "provider" ? user!.staffProfile?.id : url.searchParams.get("providerId") || undefined;
  const where = {
    date: { in: dates },
    ...(providerId ? { providerId } : {}),
    ...(user!.role === "advisor" ? { advisorId: user!.id } : {}),
  };
  return json({
    items: await prisma.assignment.findMany({
      where,
      include: { provider: { include: { providerType: true } }, advisor: true },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
  });
}

async function createAssignment(request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "advisor"]);
  const data = await body<{ providerId: string; date: string; startTime: string; endTime: string; area: string; customerName: string; customerPhone?: string; serviceContent: string; notes?: string }>(request);
  const cfg = await setting();
  assertAlignedRange(data.startTime, data.endTime, cfg);
  await assertAssignable(user!, data.providerId, data.date, data.startTime, data.endTime);
  const item = await prisma.assignment.create({
    data: {
      providerId: data.providerId,
      advisorId: user!.id,
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      area: data.area,
      customerName: data.customerName,
      customerPhone: data.customerPhone || "",
      serviceContent: data.serviceContent,
      notes: data.notes || "",
    },
  });
  return json({ item });
}

async function assertAssignable(user: { role: string }, providerId: string, date: string, startTime: string, endTime: string, assignmentId?: string) {
  const existing = await prisma.assignment.findMany({ where: { providerId, date, status: "booked", NOT: assignmentId ? { id: assignmentId } : undefined } });
  if (existing.some((item: { startTime: string; endTime: string }) => overlaps(startTime, endTime, item.startTime, item.endTime))) {
    throw new ApiError("该时间段已被占用");
  }
  const slots = await prisma.availabilitySlot.findMany({ where: { providerId, date } });
  const blocks = slots.filter((slot: { status: string }) => slot.status === "unavailable");
  if (user.role !== "supervisor" && blocks.some((slot: { startTime: string; endTime: string }) => overlaps(startTime, endTime, slot.startTime, slot.endTime))) {
    throw new ApiError("服务人员已标记该时间不可用");
  }
}

async function updateAssignment(id: string, request: NextRequest) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "advisor"]);
  const existing = await prisma.assignment.findUnique({ where: { id } });
  if (!existing) throw new ApiError("派单不存在", 404);
  if (user!.role === "advisor" && existing.advisorId !== user!.id) throw new ApiError("只能修改自己创建的派单", 403);
  const data = await body<Partial<typeof existing>>(request);
  const startTime = data.startTime || existing.startTime;
  const endTime = data.endTime || existing.endTime;
  const date = data.date || existing.date;
  const providerId = data.providerId || existing.providerId;
  assertAlignedRange(startTime, endTime, await setting());
  await assertAssignable(user!, providerId, date, startTime, endTime, id);
  return json({
    item: await prisma.assignment.update({
      where: { id },
      data: {
        providerId,
        date,
        startTime,
        endTime,
        area: data.area,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        serviceContent: data.serviceContent,
        notes: data.notes,
      },
    }),
  });
}

async function deleteAssignment(id: string) {
  const user = await getCurrentUser();
  requireRole(user, ["supervisor", "advisor"]);
  const existing = await prisma.assignment.findUnique({ where: { id } });
  if (!existing) throw new ApiError("派单不存在", 404);
  if (user!.role === "advisor" && existing.advisorId !== user!.id) throw new ApiError("只能删除自己创建的派单", 403);
  return json({ item: await prisma.assignment.update({ where: { id }, data: { status: "cancelled" } }) });
}

async function getWeekSchedule(request: NextRequest) {
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const dates = weekDates(url.searchParams.get("week") || undefined);
  const cfg = await setting();
  const providerTypeId = url.searchParams.get("providerTypeId") || undefined;
  const providerId = url.searchParams.get("providerId") || undefined;
  const canView = user && user.status === "active" && user.role !== "pending";
  const providers = canView
    ? await prisma.staffProfile.findMany({
        where: {
          role: "provider",
          active: true,
          ...(providerTypeId ? { providerTypeId } : {}),
          ...(providerId ? { id: providerId } : {}),
          ...(user!.role === "provider" ? { id: user!.staffProfile?.id } : {}),
        },
        include: { providerType: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const ids = providers.map((item: { id: string }) => item.id);
  const [slots, assignments, types] = await Promise.all([
    prisma.availabilitySlot.findMany({ where: { providerId: { in: ids }, date: { in: dates } } }),
    prisma.assignment.findMany({ where: { providerId: { in: ids }, date: { in: dates }, status: "booked" }, include: { advisor: true } }),
    prisma.providerType.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return json({ dates, timeSlots: timeGrid(cfg), providers, slots, assignments, providerTypes: types, setting: cfg });
}

export async function GET(request: NextRequest, params: Params) {
  return run(request, params, "GET");
}

export async function POST(request: NextRequest, params: Params) {
  return run(request, params, "POST");
}

export async function PUT(request: NextRequest, params: Params) {
  return run(request, params, "PUT");
}

export async function DELETE(request: NextRequest, params: Params) {
  return run(request, params, "DELETE");
}

async function run(request: NextRequest, params: Params, method: string) {
  try {
    return await handler(request, params, method);
  } catch (error) {
    const apiError = error instanceof ApiError ? error : new ApiError("服务器错误", 500);
    if (!(error instanceof ApiError)) console.error(error);
    return json({ error: apiError.message }, apiError.status);
  }
}
