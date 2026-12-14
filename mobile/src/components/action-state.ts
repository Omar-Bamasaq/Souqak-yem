export function actionState(disabled = false, loading = false) {
  return { disabled: disabled || loading, busy: loading };
}
