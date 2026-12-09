import { useCallback, useEffect, useRef, useState } from "react";
import { findRecovery, resolveRecovery, sameDesign } from "./studioDesign.js";

const noHistory = { past: [], future: [] };
const message = (error) => error.response?.status === 403
  ? "لم تعد باقة المتجر تتيح الاستوديو."
  : error.response?.status === 400 ? "راجع خصائص العنصر أو الوسائط المحددة."
    : "تعذّر الاتصال. تعديلاتك محفوظة على هذا الجهاز إن كانت مساحة التخزين متاحة.";

export function useStudioDraft(api, base, scope) {
  const [key] = useState(() => `${scope}:${crypto.randomUUID()}`);
  const [state, setState] = useState(null);
  const [status, setStatus] = useState("loading");
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [storageFailed, setStorageFailed] = useState(false);
  const live = useRef(null);
  const saving = useRef(null);
  const operating = useRef(false);
  const mounted = useRef(false);
  const adopted = useRef(null);

  const update = useCallback((value) => {
    live.current = value;
    if (!mounted.current) return;
    setState(value);
    if (!value) return;
    try {
      if (!value.pending && !value.conflict && sameDesign(value.design, value.serverDesign)) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify({ design: value.design, revision: value.revision, pending: value.pending, savedAt: Date.now() }));
      }
      const previous = adopted.current;
      if (previous && previous.key !== key && localStorage.getItem(previous.key) === previous.raw) localStorage.removeItem(previous.key);
      adopted.current = null;
    } catch {
      if (mounted.current) setStorageFailed(true);
    }
  }, [key]);

  const read = useCallback(async (signal) => {
    const { data } = await api.get(`${base}/draft`, { signal });
    return data;
  }, [api, base]);

  const load = useCallback(async (signal) => {
    setStatus("loading");
    try {
      const remote = await read(signal);
      if (signal?.aborted || !mounted.current) return;
      const recovery = findRecovery(localStorage, scope, key);
      adopted.current = recovery;
      update({ ...resolveRecovery(remote, recovery?.value), ...noHistory });
      setNotice("");
      setStatus("ready");
    } catch (error) {
      if (!signal?.aborted && mounted.current) {
        setNotice(message(error));
        setStatus("failed");
      }
    }
  }, [key, read, scope, update]);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void load(controller.signal);
    const onNetwork = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && live.current && !live.current.pending) setStatus("ready");
    };
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);
    return () => {
      mounted.current = false;
      controller.abort();
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
    };
  }, [load]);

  function change(transform) {
    const current = live.current;
    if (!current || current.pending || operating.current) return;
    const design = transform(current.design);
    if (sameDesign(design, current.design)) return;
    update({ ...current, design, past: [...current.past, current.design].slice(-40), future: [] });
    if (!saving.current) setStatus("ready");
  }

  function history(forward) {
    const current = live.current;
    if (!current || current.pending || operating.current) return;
    const { past, future, design } = current;
    if (forward ? !future.length : !past.length) return;
    update(forward
      ? { ...current, design: future[0], past: [...past, design], future: future.slice(1) }
      : { ...current, design: past.at(-1), past: past.slice(0, -1), future: [design, ...future] });
    if (!saving.current) setStatus("ready");
  }

  const flush = useCallback(async (firstPublish = false) => {
    if (saving.current && !await saving.current) return false;
    const current = live.current;
    if (!current || current.pending || current.conflict || !navigator.onLine) return false;
    if (sameDesign(current.design, current.serverDesign) && !(firstPublish && current.revision === 0)) return true;
    setStatus("saving");
    saving.current = (async () => {
      try {
        const { data } = await api.put(`${base}/draft`, { design: current.design, expectedRevision: current.revision });
        update({ ...live.current, revision: data.draftRevision, serverDesign: current.design, recovered: false });
        if (mounted.current) { setStatus("ready"); setNotice(""); }
        return true;
      } catch (error) {
        if (error.response?.status === 409) {
          update({ ...live.current, conflict: true });
        }
        if (mounted.current) { setStatus("failed"); setNotice(message(error)); }
        return false;
      } finally {
        saving.current = null;
      }
    })();
    return saving.current;
  }, [api, base, update]);

  const dirty = Boolean(state && !sameDesign(state.design, state.serverDesign));
  useEffect(() => {
    if (!dirty || !online || status !== "ready" || state.conflict || state.pending || operating.current) return undefined;
    const timer = window.setTimeout(() => { void flush(); }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, flush, online, state, status]);

  async function reconcile(keep) {
    try {
      const remote = await read();
      if (!mounted.current) return;
      const current = live.current;
      update({ ...resolveRecovery(remote, null), ...noHistory, design: keep ? current.design : remote.draft });
      setStatus("ready");
      setNotice("");
    } catch (error) {
      if (mounted.current) setNotice(message(error));
    }
  }

  async function publish(restoreId = null) {
    if (operating.current || !live.current || !navigator.onLine) return false;
    operating.current = true;
    let pending = live.current.pending;
    let acknowledged = false;
    try {
      if (!pending) {
        if (!await flush(true)) return false;
        const current = live.current;
        pending = { key: crypto.randomUUID(), revision: current.revision, restoreId };
        update({ ...current, pending });
      }
      setStatus("publishing");
      await api.post(pending.restoreId
        ? `${base}/releases/${encodeURIComponent(pending.restoreId)}/restore` : `${base}/publish`,
      { expectedRevision: pending.revision }, { headers: { "Idempotency-Key": pending.key } });
      acknowledged = true;
      const remote = await read();
      update({ ...live.current, ...resolveRecovery(remote, null), pending: null });
      if (mounted.current) {
        setStatus("ready");
        setNotice(pending.restoreId ? "استُعيد الإصدار ونُشر بنجاح." : "تم نشر التصميم.");
      }
      return true;
    } catch (error) {
      const code = error.response?.status;
      if (!acknowledged && code && code >= 400 && code < 500 && ![408, 429].includes(code)) {
        update({ ...live.current, pending: null, conflict: code === 409 && error.response?.data?.code === "STORE_DESIGN_REVISION_CONFLICT" });
      }
      if (mounted.current) {
        setStatus("failed");
        setNotice(live.current.pending ? "تعذّر تأكيد النشر. أعد المحاولة لإكمال العملية نفسها." : message(error));
      }
      return false;
    } finally {
      operating.current = false;
    }
  }

  return { state, status, notice, online, dirty, storageFailed, change, history,
    load, reconcile, flush, publish };
}
