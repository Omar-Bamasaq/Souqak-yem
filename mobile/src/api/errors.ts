const messages = {
  configuration: 'عنوان الخادم غير معتمد في هذه البيئة.',
  network: 'تعذّر الوصول إلى خادم سوقك.',
  timeout: 'انتهت مهلة الاتصال بالخادم.',
  cancelled: 'أُلغي الطلب.',
  invalid: 'أرسل الخادم استجابة غير متوقعة.',
  unauthorized: 'يتطلب هذا الطلب تسجيل الدخول.',
  forbidden: 'لا تتوفر صلاحية الوصول إلى هذه البيانات.',
  missing: 'المورد المطلوب غير موجود.',
  rateLimit: 'طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة.',
  server: 'الخادم غير متاح مؤقتًا.',
  request: 'تعذّر إكمال الطلب.',
} as const;

export class ApiError extends Error {
  readonly kind: keyof typeof messages;
  readonly status?: number;
  readonly retryAt?: number;
  readonly code?: string;

  constructor(kind: keyof typeof messages, status?: number, retryAt?: number, code?: string) {
    super(messages[kind]);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.retryAt = retryAt;
    this.code = code;
  }
}

export function kindForStatus(status: number) {
  switch (status) {
    case 401: return 'unauthorized';
    case 403: return 'forbidden';
    case 404: return 'missing';
    case 429: return 'rateLimit';
    default: return status >= 500 ? 'server' : 'request';
  }
}
