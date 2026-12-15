import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Chips, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { formWith, MAX_UPLOAD_BYTES, pickDocument } from '@/lib/files';
import { useI18n } from '@/lib/i18n';
import type { DocumentKind, EmployeeDocument } from '@/lib/models';
import { radius, space, useColors } from '@/lib/theme';

const DOC_KIND: Record<DocumentKind, [string, string]> = {
  national_id: ['البطاقة', 'National ID'],
  qualification: ['المؤهل الدراسي', 'Education'],
  criminal_record: ['فيش وتشبيه', 'Criminal record'],
  military: ['شهادة التجنيد', 'Military service'],
  birth: ['شهادة الميلاد', 'Birth certificate'],
  photos: ['صور شخصية', 'Photos'],
  bank: ['الحساب البنكي', 'Bank account'],
  contract: ['العقد', 'Contract'],
  other: ['مستند آخر', 'Other'],
};

const UPLOADABLE: DocumentKind[] = ['national_id', 'qualification', 'criminal_record', 'military', 'birth', 'photos', 'bank', 'other'];

/** Screen 04-mobile-employee/12-documents: the employee's own file. */
export default function Documents() {
  const { t, lang, date } = useI18n();
  const c = useColors();
  const [kind, setKind] = useState<DocumentKind>('national_id');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const { data, loading, error, reload } = useLoad(() => api.get<EmployeeDocument[]>('/documents/me'));
  const label = (k: DocumentKind) => (lang === 'ar' ? DOC_KIND[k][0] : DOC_KIND[k][1]);

  async function upload() {
    setMessage(null);
    const file = await pickDocument().catch(() => null);
    if (!file) return;
    if (file.size && file.size > MAX_UPLOAD_BYTES) {
      setMessage({ tone: 'danger', text: t('الملف أكبر من 8 ميجابايت.', 'The file is larger than 8 MB.') });
      return;
    }
    setBusy(true);
    try {
      await api.upload('/documents/me', formWith({ kind }, 'file', file));
      setMessage({ tone: 'success', text: t('تم الرفع. ستراجعه الموارد البشرية.', 'Uploaded. HR will review it.') });
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: EmployeeDocument) {
    try {
      await api.delete(`/documents/${d.id}`);
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    }
  }

  return (
    <Screen onRefresh={reload}>
      <Card>
        <Text v="h3">{t('ارفع مستند', 'Upload a document')}</Text>
        <Chips<DocumentKind> value={kind} onChange={setKind} options={UPLOADABLE.map((k) => [k, label(k)] as [DocumentKind, string])} />
        <Button busy={busy} onPress={() => void upload()} icon={<Icon name="upload" color={c.onPrimary} size={18} />} title={t(`اختر ملف ${label(kind)}`, `Choose the ${label(kind).toLowerCase()} file`)} />
        <Text v="caption">{t('PDF أو JPG أو PNG، حتى 8 ميجابايت. الموارد البشرية فقط ترى مستنداتك.', 'PDF, JPG or PNG, up to 8 MB. Only HR sees your documents.')}</Text>
      </Card>

      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}

      <Text v="h3">{t('ملفي', 'My file')}</Text>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.length ? <Empty text={t('لم ترفع مستندات بعد.', 'No documents yet.')} /> : null}
      {data?.map((d, i) => (
        <FadeIn key={d.id} delay={Math.min(i, 8) * 40}>
          <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space[3], gap: space[2] }}>
            <Row>
              <Icon name="file" color={c.muted} size={20} />
              <View style={{ flex: 1 }}>
                <Text v="strong">{label(d.kind)}</Text>
                <Text v="caption" numberOfLines={1}>
                  {d.fileName} · {Math.max(1, Math.round(d.size / 1024))} KB · {date(d.createdAt)}
                </Text>
              </View>
              <Badge
                tone={d.status === 'approved' ? 'success' : d.status === 'rejected' ? 'danger' : 'warning'}
                label={d.status === 'approved' ? t('تمت المراجعة', 'Accepted') : d.status === 'rejected' ? t('مرفوض', 'Rejected') : t('بانتظار المراجعة', 'In review')}
              />
            </Row>
            {d.status === 'rejected' && d.reviewNote ? <Notice tone="danger" text={d.reviewNote} /> : null}
            {d.status === 'pending' ? (
              <Pressable accessibilityRole="button" onPress={() => void remove(d)} hitSlop={8}>
                <Text v="label" color="danger">
                  {t('حذف', 'Remove')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </FadeIn>
      ))}
    </Screen>
  );
}
