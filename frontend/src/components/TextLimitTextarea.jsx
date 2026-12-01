import React, { useState } from "react";
import { isTextInsertionWithinLimit } from "../utils/textLength.js";

export default function TextLimitTextarea({
  id,
  name,
  value,
  onChange,
  maxLength,
  maximumMessage,
  rows = 4,
  className = "",
  placeholder,
  required = false
}) {
  const [notice, setNotice] = useState("");
  const valueLength = String(value ?? "").length;
  const atLimitMessage = maximumMessage || `وصلت إلى الحد الأقصى (${maxLength} حرف)`;
  const pasteRejectedMessage = `لا يمكن لصق النص؛ سيتجاوز الحد الأقصى (${maxLength} حرف). لم يتغير النص الحالي.`;

  const rejectInsertion = (event, insertedText) => {
    const textarea = event.currentTarget;
    if (event.nativeEvent?.isComposing) return;
    if (!isTextInsertionWithinLimit(
      textarea.value,
      textarea.selectionStart,
      textarea.selectionEnd,
      insertedText,
      maxLength
    )) {
      event.preventDefault();
      setNotice(pasteRejectedMessage);
    }
  };

  const handleBeforeInput = (event) => {
    const inputType = event.nativeEvent?.inputType || "";
    if (!inputType.startsWith("insert") || event.nativeEvent?.data === null) return;
    rejectInsertion(event, event.nativeEvent.data);
  };

  const handlePaste = (event) => {
    rejectInsertion(event, event.clipboardData.getData("text/plain"));
  };

  const handleChange = (event) => {
    const nextValue = event.target.value;
    if (nextValue.length > maxLength) {
      setNotice(pasteRejectedMessage);
      return;
    }
    setNotice(nextValue.length === maxLength ? atLimitMessage : "");
    onChange(event);
  };

  const message = notice || (valueLength === maxLength ? atLimitMessage : "");

  return (
    <div>
      <textarea
        id={id}
        name={name}
        value={value}
        onChange={handleChange}
        onBeforeInput={handleBeforeInput}
        onPaste={handlePaste}
        maxLength={maxLength}
        rows={rows}
        className={className}
        placeholder={placeholder}
        required={required}
        aria-describedby={`${id}-limit`}
        dir="auto"
      />
      <div id={`${id}-limit`} className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs">
        <span aria-live="polite" role={message ? "status" : undefined} className={message ? "font-bold text-amber-700" : "text-slate-500"}>
          {message}
        </span>
        <span className="mr-auto text-slate-500" aria-label={`${valueLength} من ${maxLength} حرف`}>
          {valueLength} / {maxLength}
        </span>
      </div>
    </div>
  );
}
