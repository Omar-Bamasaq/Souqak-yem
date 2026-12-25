import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem("cookieConsent");
      setVisible(v !== "accepted");
    } catch {
      setVisible(true);
    }
  }, []);
  if (!visible) return null;
  return (
    <aside aria-label="ملفات تعريف الارتباط" className="relative">
      <div className="mx-auto max-w-6xl px-4 pt-3">
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:flex-row sm:items-center">
          <div className="text-sm font-bold text-gray-800 leading-relaxed dark:text-slate-100">
            نستخدم ملفات تعريف الارتباط لتحسين تجربتك وتحليل الاستخدام. بالمتابعة، فإنك توافق على{" "}
            <Link to="/privacy" className="text-blue-600 underline hover:text-blue-700 dark:text-blue-300">سياسة الخصوصية</Link> و{" "}
            <Link to="/terms" className="text-blue-600 underline hover:text-blue-700 dark:text-blue-300">الشروط والأحكام</Link>.
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              className="flex-1 sm:flex-none rounded-xl bg-blue-600 px-6 py-2 text-sm font-black text-white hover:bg-blue-700 transition-all active:scale-95"
              onClick={() => {
                try { localStorage.setItem("cookieConsent", "accepted"); } catch {}
                setVisible(false);
              }}
            >
              موافق
            </button>
            <Link to="/privacy" className="flex-1 sm:flex-none text-center rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-50 transition-all dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">اعرف المزيد</Link>
          </div>
        </div>
      </div>
    </aside>
  );
}

