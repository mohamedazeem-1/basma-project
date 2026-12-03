import { ApiError, OfflineError } from './api';

/** A message for the person, in their language. API messages are English; common ones get Arabic. */
export function errorText(err: unknown, t: (ar: string, en: string) => string): string {
  if (err instanceof OfflineError) return t('مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.', 'Cannot reach the server. Check your connection and try again.');
  if (err instanceof Error && err.message === 'location-denied') return t('محتاجين إذن الموقع عشان البصمة بالـGPS. تقدر تبصم بـQR بداله.', 'Location permission is needed for GPS check-in. You can scan the QR instead.');
  if (err instanceof ApiError) {
    if (err.message === 'Wrong or expired code.') return t('الكود غلط أو انتهى. اطلب كود جديد.', 'Wrong or expired code. Ask for a new one.');
    if (err.message === 'Wrong verification code.') return t('كود تطبيق المصادقة غلط.', 'Wrong authenticator code.');
    if (err.status === 401) return t('الإيميل أو كلمة السر غلط.', 'Wrong email or password.');
    if (err.status === 429) return t('محاولات كتير. استنى دقيقة وجرّب تاني.', 'Too many attempts. Wait a minute and try again.');
    const known: Record<string, string> = {
      'You are outside the office area.': 'انت برّه مكان المكتب.',
      'The QR code is not valid or has expired. Scan it again.': 'الكود مش صالح أو انتهى. امسحه تاني.',
      'Your account is not linked to an employee record.': 'حسابك مش مربوط بملف موظف. كلّم الموارد البشرية.',
      'Location is required for GPS check-in.': 'محتاجين موقعك عشان البصمة بالـGPS.',
      'Agree to location and selfie at check-in first, or check in with the office QR code.': 'لازم توافق على الموقع والسيلفي الأول، أو ابصم بـQR الفرع.',
      'No recent check-in matches this photo.': 'مفيش بصمة حضور حديثة للصورة دي.',
      'Too many codes for this number. Wait a few minutes.': 'طلبت أكواد كتير للرقم ده. استنى كام دقيقة.',
      'This number is on more than one account. Sign in with your email.': 'الرقم ده مربوط بأكتر من حساب. ادخل بالإيميل.',
      'Sign-in by phone is not set up. Use your email.': 'الدخول بالموبايل مش متاح دلوقتي. ادخل بالإيميل.',
      'Could not send the SMS. Try again or use your email.': 'الرسالة ماتبعتتش. جرّب تاني أو ادخل بالإيميل.',
    };
    return t(known[err.message] ?? err.message, err.message);
  }
  return t('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.');
}
