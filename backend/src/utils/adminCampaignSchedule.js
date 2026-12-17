const WEEKDAY_INDEX = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
});

export function isSupportedCampaignTimezone(timezone) {
  if (typeof timezone !== "string" || timezone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function getZonedParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    weekday: WEEKDAY_INDEX[values.weekday],
    minuteOfDay: Number(values.hour) * 60 + Number(values.minute)
  };
}

function parseTime(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function validateAdministrativeCampaignSchedule(schedule = {}) {
  if (!schedule || typeof schedule !== "object" || Array.isArray(schedule)) {
    return "Campaign schedule must be an object";
  }
  if (schedule.mode !== undefined && schedule.mode !== "campaign_window" && schedule.mode !== "weekly") {
    return "Unsupported campaign schedule mode";
  }
  if (schedule.timezone !== null && schedule.timezone !== undefined
    && !isSupportedCampaignTimezone(schedule.timezone)) {
    return "Unsupported campaign schedule timezone";
  }
  const days = schedule.daysOfWeek || [];
  if (!Array.isArray(days) || days.length > 7
    || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
    || new Set(days).size !== days.length) {
    return "Campaign weekdays must be unique values from 0 to 6";
  }
  const windows = schedule.timeWindows || [];
  if (!Array.isArray(windows) || windows.length > 8) {
    return "A campaign may have at most eight weekly time windows";
  }
  for (const window of windows) {
    if (!window || typeof window !== "object" || Array.isArray(window)) {
      return "Campaign time window must be an object";
    }
    const start = parseTime(window.start);
    const end = parseTime(window.end);
    if (start === null || end === null || start === end) {
      return "Campaign time windows require different valid start and end times";
    }
  }
  if ((days.length > 0 || windows.length > 0) && schedule.mode !== "weekly") {
    return "Weekly schedule rules require weekly mode";
  }
  return null;
}

export function isWithinAdministrativeCampaignSchedule({
  schedule = {},
  campaignTimezone = "Asia/Aden",
  now = new Date()
}) {
  const timezone = schedule.timezone || campaignTimezone || "Asia/Aden";
  if (!isSupportedCampaignTimezone(timezone)) return false;
  const days = schedule.daysOfWeek || [];
  const windows = schedule.timeWindows || [];
  if (days.length === 0 && windows.length === 0) return true;

  const current = getZonedParts(now, timezone);
  const previous = getZonedParts(new Date(now.getTime() - 24 * 60 * 60 * 1000), timezone);
  const currentDayMatches = days.length === 0 || days.includes(current.weekday);
  const previousDayMatches = days.length === 0 || days.includes(previous.weekday);
  if (windows.length === 0) return currentDayMatches;

  return windows.some((window) => {
    const start = parseTime(window.start);
    const end = parseTime(window.end);
    if (start === null || end === null || start === end) return false;
    if (start < end) {
      return currentDayMatches && current.minuteOfDay >= start && current.minuteOfDay < end;
    }
    return (currentDayMatches && current.minuteOfDay >= start)
      || (previousDayMatches && current.minuteOfDay < end);
  });
}

export function getAdministrativeCampaignPeriodKey(mode, now, timezone = "Asia/Aden") {
  if (mode === "daily") {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(now);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  }
  if (mode === "weekly") {
    const weekday = getZonedParts(now, timezone).weekday;
    const localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(now);
    const [year, month, day] = localDate.split("-").map(Number);
    const mondayOffset = (weekday + 6) % 7;
    const date = new Date(Date.UTC(year, month - 1, day - mondayOffset));
    return date.toISOString().slice(0, 10);
  }
  throw new Error(`Unsupported campaign period mode: ${mode}`);
}
