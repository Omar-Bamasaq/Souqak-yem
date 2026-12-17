import React from "react";

const WEEKDAYS = [
  ["الأحد", 0],
  ["الإثنين", 1],
  ["الثلاثاء", 2],
  ["الأربعاء", 3],
  ["الخميس", 4],
  ["الجمعة", 5],
  ["السبت", 6]
];

const FREQUENCY_OPTIONS = [
  ["always", "في كل طلب مؤهل"],
  ["once", "مرة واحدة لكل مستخدم أو زائر"],
  ["once_per_revision", "مرة لكل نسخة منشورة"],
  ["once_per_app_version", "مرة لكل إصدار تطبيق"],
  ["per_session", "عدد محدد في كل جلسة"],
  ["daily", "عدد محدد يوميًا"],
  ["weekly", "عدد محدد أسبوعيًا"],
  ["custom_window", "عدد محدد ضمن نافذة زمنية"],
  ["cooldown", "بعد مرور فترة تهدئة"]
];

export default function CampaignScheduleFrequencyEditor({
  schedule,
  frequency,
  timezone,
  onScheduleChange,
  onFrequencyChange
}) {
  const daysOfWeek = schedule.daysOfWeek || [];
  const timeWindows = schedule.timeWindows || [];
  const mode = frequency.mode || "always";

  const toggleDay = (day) => {
    onScheduleChange({
      ...schedule,
      mode: "weekly",
      daysOfWeek: daysOfWeek.includes(day)
        ? daysOfWeek.filter((value) => value !== day)
        : [...daysOfWeek, day].sort((a, b) => a - b)
    });
  };

  const updateWindow = (index, key, value) => {
    const next = timeWindows.map((window, current) => current === index
      ? { ...window, [key]: value }
      : window);
    onScheduleChange({ ...schedule, mode: "weekly", timeWindows: next });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-white">جدول العرض الأسبوعي</h3>
          <p className="mt-1 text-xs font-medium leading-5 text-slate-500 dark:text-slate-400">
            نافذة بداية ونهاية الحملة تبقى الحد الخارجي. هذه الخيارات تضيق العرض بحسب أيام الأسبوع وساعاته بالتوقيت {timezone || "Asia/Aden"}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map(([label, day]) => (
            <button
              key={day}
              type="button"
              aria-pressed={daysOfWeek.includes(day)}
              onClick={() => toggleDay(day)}
              className={`min-h-10 rounded-xl border px-3 text-xs font-black ${
                daysOfWeek.includes(day)
                  ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200"
                  : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {timeWindows.map((window, index) => (
            <div key={`${index}-${window.start}`} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                من
                <input type="time" value={window.start} onChange={(event) => updateWindow(index, "start", event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                إلى
                <input type="time" value={window.end} onChange={(event) => updateWindow(index, "end", event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <button type="button" aria-label="حذف الفترة" onClick={() => onScheduleChange({ ...schedule, timeWindows: timeWindows.filter((_, current) => current !== index) })} className="mt-5 min-h-11 rounded-xl border border-red-200 px-3 text-xs font-black text-red-600 dark:border-red-900">
                حذف
              </button>
            </div>
          ))}
          {timeWindows.length < 8 && (
            <button
              type="button"
              onClick={() => onScheduleChange({
                ...schedule,
                mode: "weekly",
                timeWindows: [...timeWindows, { start: "09:00", end: "17:00" }]
              })}
              className="min-h-10 rounded-xl border border-dashed border-slate-300 px-4 text-xs font-black text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              إضافة فترة زمنية
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => onScheduleChange({ mode: "campaign_window", timezone: schedule.timezone || timezone || "Asia/Aden", daysOfWeek: [], timeWindows: [] })}
          className="text-xs font-black text-blue-600"
        >
          إلغاء الجدول الأسبوعي واستخدام نافذة الحملة فقط
        </button>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-white">تكرار الظهور</h3>
          <p className="mt-1 text-xs font-medium leading-5 text-slate-500 dark:text-slate-400">
            تُحسب الحدود لكل مستخدم مسجل أو متصفح زائر. مسح بيانات المتصفح يعيد هوية الزائر؛ لا تُستخدم بصمة جهاز.
          </p>
        </div>
        <label className="block text-xs font-black text-slate-600 dark:text-slate-300">
          سياسة التكرار
          <select
            value={mode}
            onChange={(event) => onFrequencyChange({ ...frequency, mode: event.target.value })}
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            {FREQUENCY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {["daily", "weekly", "per_session", "custom_window"].includes(mode) && (
          <label className="block text-xs font-black text-slate-600 dark:text-slate-300">
            الحد الأقصى للمرات
            <input type="number" min="1" max="50" value={frequency.maxCount || 1} onChange={(event) => onFrequencyChange({ ...frequency, maxCount: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
          </label>
        )}
        {mode === "custom_window" && (
          <label className="block text-xs font-black text-slate-600 dark:text-slate-300">
            طول النافذة بالدقائق
            <input type="number" min="5" max="525600" value={frequency.windowMinutes || 60} onChange={(event) => onFrequencyChange({ ...frequency, windowMinutes: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
          </label>
        )}
        {mode === "cooldown" && (
          <label className="block text-xs font-black text-slate-600 dark:text-slate-300">
            مدة التهدئة بالدقائق
            <input type="number" min="5" max="525600" value={frequency.cooldownMinutes || 60} onChange={(event) => onFrequencyChange({ ...frequency, cooldownMinutes: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
          </label>
        )}
        <label className="flex min-h-11 items-center gap-3 text-xs font-bold text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={frequency.hideAfterDismissal === true} onChange={(event) => onFrequencyChange({ ...frequency, hideAfterDismissal: event.target.checked })} className="h-5 w-5 accent-blue-600" />
          لا تعرض مجددًا بعد إغلاق المستخدم للحملة
        </label>
      </section>
    </div>
  );
}
