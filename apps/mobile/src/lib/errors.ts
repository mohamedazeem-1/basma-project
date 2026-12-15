import { ApiError, OfflineError } from './api';

/** A message for the person, in their language. API messages are English; common ones get Arabic. */
export function errorText(err: unknown, t: (ar: string, en: string) => string): string {
  if (err instanceof OfflineError) return t('لا يوجد اتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.', 'Cannot reach the server. Check your connection and try again.');
  if (err instanceof Error && err.message === 'location-denied') return t('نحتاج إذن الموقع لتسجيل البصمة بالـGPS. يمكنك التسجيل بـQR بدلًا من ذلك.', 'Location permission is needed for GPS check-in. You can scan the QR instead.');
  if (err instanceof ApiError) {
    if (err.message === 'Wrong or expired code.') return t('الكود غير صحيح أو انتهت صلاحيته. اطلب كودًا جديدًا.', 'Wrong or expired code. Ask for a new one.');
    if (err.message === 'Wrong verification code.') return t('كود تطبيق المصادقة غير صحيح.', 'Wrong authenticator code.');
    if (err.status === 401) return t('البريد الإلكتروني أو كلمة المرور غير صحيحة.', 'Wrong email or password.');
    if (err.status === 429) return t('محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', 'Too many attempts. Wait a minute and try again.');
    const known: Record<string, string> = {
      'You are outside the office area.': 'أنت خارج مكان المكتب.',
      'The QR code is not valid or has expired. Scan it again.': 'الكود غير صالح أو انتهت صلاحيته. امسحه مرة أخرى.',
      'Your account is not linked to an employee record.': 'حسابك غير مرتبط بملف موظف. تواصل مع الموارد البشرية.',
      'Location is required for GPS check-in.': 'نحتاج موقعك لتسجيل البصمة بالـGPS.',
      'Agree to location and selfie at check-in first, or check in with the office QR code.': 'يجب الموافقة على الموقع والسيلفي أولًا، أو التسجيل بـQR الفرع.',
      'No recent check-in matches this photo.': 'لا توجد بصمة حضور حديثة لهذه الصورة.',
      'Too many codes for this number. Wait a few minutes.': 'طلبت أكوادًا كثيرة لهذا الرقم. انتظر بضع دقائق.',
      'This number is on more than one account. Sign in with your email.': 'هذا الرقم مرتبط بأكثر من حساب. سجّل الدخول بالبريد الإلكتروني.',
      'Sign-in by phone is not set up. Use your email.': 'الدخول بالموبايل غير متاح حاليًا. سجّل الدخول بالبريد الإلكتروني.',
      'Could not send the SMS. Try again or use your email.': 'لم تُرسل الرسالة. حاول مرة أخرى أو سجّل الدخول بالبريد الإلكتروني.',
    };
    return t(known[err.message] ?? err.message, err.message);
  }
  return t('حدثت مشكلة. حاول مرة أخرى.', 'Something went wrong. Try again.');
}
