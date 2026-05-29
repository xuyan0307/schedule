import { ApiError } from "./auth";

export type ScheduleSettingInput = {
  dayStart: string;
  dayEnd: string;
  intervalMinutes: number;
};

export const DEFAULT_SETTING: ScheduleSettingInput = {
  dayStart: "09:00",
  dayEnd: "21:00",
  intervalMinutes: 30,
};

export function timeToMinutes(time: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) throw new ApiError("时间格式必须是 HH:mm");
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new ApiError("时间超出有效范围");
  }
  return hours * 60 + minutes;
}

export function minutesToTime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function validateSetting(setting: ScheduleSettingInput) {
  const start = timeToMinutes(setting.dayStart);
  const end = timeToMinutes(setting.dayEnd);
  if (start >= end) throw new ApiError("服务结束时间必须晚于开始时间");
  if (![15, 30, 45, 60, 90, 120].includes(setting.intervalMinutes)) {
    throw new ApiError("最小间隔只支持 15、30、45、60、90、120 分钟");
  }
  if ((end - start) % setting.intervalMinutes !== 0) {
    throw new ApiError("服务时长需要能被最小间隔整除");
  }
}

export function assertAlignedRange(
  startTime: string,
  endTime: string,
  setting: ScheduleSettingInput,
) {
  validateSetting(setting);
  const dayStart = timeToMinutes(setting.dayStart);
  const dayEnd = timeToMinutes(setting.dayEnd);
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start >= end) throw new ApiError("结束时间必须晚于开始时间");
  if (start < dayStart || end > dayEnd) throw new ApiError("时间段超出服务时间范围");
  if ((start - dayStart) % setting.intervalMinutes !== 0) {
    throw new ApiError("开始时间没有按最小间隔对齐");
  }
  if ((end - dayStart) % setting.intervalMinutes !== 0) {
    throw new ApiError("结束时间没有按最小间隔对齐");
  }
}

export function splitRange(startTime: string, endTime: string, intervalMinutes: number) {
  const slots = [];
  for (let cursor = timeToMinutes(startTime); cursor < timeToMinutes(endTime); cursor += intervalMinutes) {
    slots.push({
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(cursor + intervalMinutes),
    });
  }
  return slots;
}

export function getMonday(dateInput?: string) {
  const date = dateInput ? new Date(`${dateInput}T00:00:00`) : new Date();
  date.setHours(0, 0, 0, 0);
  const day = date.getDay() || 7;
  date.setDate(date.getDate() - day + 1);
  return date;
}

export function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function weekDates(week?: string) {
  const monday = getMonday(week);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return formatDate(date);
  });
}

export function timeGrid(setting: ScheduleSettingInput) {
  validateSetting(setting);
  return splitRange(setting.dayStart, setting.dayEnd, setting.intervalMinutes);
}

export function presetRange(kind: string, date: string, setting: ScheduleSettingInput) {
  const start = timeToMinutes(setting.dayStart);
  const end = timeToMinutes(setting.dayEnd);
  const clamp = (from: number, to: number) => ({
    date,
    startTime: minutesToTime(Math.max(start, from)),
    endTime: minutesToTime(Math.min(end, to)),
  });
  if (kind === "day") return clamp(0, 24 * 60);
  if (kind === "morning") return clamp(9 * 60, 12 * 60);
  if (kind === "afternoon") return clamp(12 * 60, 18 * 60);
  if (kind === "evening") return clamp(18 * 60, 21 * 60);
  throw new ApiError("未知快捷时间段");
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(aEnd) > timeToMinutes(bStart);
}
