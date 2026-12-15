import { useState } from 'react';
import { Platform, Pressable, View, Alert } from 'react-native';
import { Icon } from '@/components/icon';
import { GrowBar, PopIn } from '@/components/motion';
import { Badge, Button, Card, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cairoToday } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { formWith, MAX_UPLOAD_BYTES, pickDocument } from '@/lib/files';
import { useI18n } from '@/lib/i18n';
import type { DocumentKind, EmployeeDocument, Onboarding, OnboardingTask } from '@/lib/models';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

interface Data {
  onboarding: Onboarding | null;
  docs: EmployeeDocument[];
}

/** Screen 04-mobile-employee/06-onboarding: the new hire's own checklist. */
export default function OnboardingScreen() {
  const { company } = useSession();
  const { t, lang, date } = useI18n();
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const { data, loading, error, reload } = useLoad<Data>(async () => {
    const [onboarding, docs] = await Promise.all([
      api.get<Onboarding>('/onboarding/me').catch((e: { status?: number }) => (e.status === 404 ? null : Promise.reject(e))),
      api.get<EmployeeDocument[]>('/documents/me'),
    ]);
    return { onboarding, docs };
  });

  const o = data?.onboarding;
  // The new hire sees what involves them: documents and the first week. HR's own steps stay on the web.
  const tasks = (o?.tasks ?? []).filter((x) => x.phase !== 'before');
  const done = tasks.filter((x) => x.doneAt).length;
  const first = o?.hireDate && o.hireDate >= cairoToday() ? o.hireDate : null;
  const title = (x: OnboardingTask) => (lang === 'ar' ? x.titleAr : x.titleEn);

  function latestDoc(kind: string): EmployeeDocument | undefined {
    return data?.docs.find((d) => d.kind === kind);
  }

  async function upload(task: OnboardingTask) {
    setMessage(null);
    const file = await pickDocument().catch(() => null);
    if (!file) return;
    if (file.size && file.size > MAX_UPLOAD_BYTES) {
      setMessage({ tone: 'danger', text: t('الملف أكبر من 8 ميجابايت.', 'The file is larger than 8 MB.') });
      return;
    }
    setBusy(task.id);
    try {
      await api.upload('/documents/me', formWith({ kind: task.code.slice(4) as DocumentKind }, 'file', file));
      setMessage({ tone: 'success', text: t('تم الرفع. ستراجعه الموارد البشرية.', 'Uploaded. HR will review it.') });
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function toggle(task: OnboardingTask) {
    setBusy(task.id);
    try {
      await api.patch(`/onboarding/tasks/${task.id}`, { done: !task.doneAt });
      await reload();
    } catch (err) {
      const text = errorText(err, t);
      if (Platform.OS !== 'web') Alert.alert(t('لم يُسجَّل', 'Not saved'), text);
      setMessage({ tone: 'danger', text });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen onRefresh={reload}>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !o?.tasks.length ? <Empty text={t('لا توجد قائمة تعيين لك.', 'You have no onboarding checklist.')} /> : null}

      {o && o.tasks.length ? (
        <>
          <View style={{ backgroundColor: c.brandBlock, borderRadius: radius.lg, padding: space[4], gap: space[2] }}>
            <Text v="h3" style={{ color: '#FFFFFF' }}>
              {t(`مرحبًا بك في ${company?.name ?? ''}`, `Welcome to ${company?.nameEn || company?.name || ''}`)}
            </Text>
            <Text v="caption" style={{ color: '#C9D3E3' }}>
              {t(`أنهيت ${done} من ${tasks.length}`, `${done} of ${tasks.length} done`)}
            </Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
              <GrowBar fraction={tasks.length ? done / tasks.length : 0} color={c.brandTeal} />
            </View>
            {first ? (
              <Text v="caption" style={{ color: '#C9D3E3' }}>
                {t(`أول يوم: ${date(first, 'long')}`, `First day: ${date(first, 'long')}`)}
                {o.managerName ? t(` · مديرك: ${o.managerName}`, ` · Manager: ${o.managerName}`) : ''}
              </Text>
            ) : null}
          </View>

          {message ? (
            <PopIn>
              <Notice tone={message.tone} text={message.text} />
            </PopIn>
          ) : null}

          <Card>
            <Text v="h3">{t('ارفع مستنداتك', 'Upload your documents')}</Text>
            <Text v="caption">{t('PDF أو صورة واضحة، حتى 8 ميجابايت.', 'A PDF or a clear photo, up to 8 MB.')}</Text>
            {tasks
              .filter((x) => x.phase === 'documents')
              .map((x) => {
                const doc = latestDoc(x.code.slice(4));
                const status = x.doneAt ? 'approved' : doc?.status;
                return (
                  <View key={x.id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: space[3], gap: space[2] }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text v="strong">{title(x)}</Text>
                        {x.dueDate && !x.doneAt ? <Text v="caption">{t(`مطلوب قبل ${date(x.dueDate)}`, `Due by ${date(x.dueDate)}`)}</Text> : null}
                      </View>
                      {status === 'approved' ? (
                        <Badge tone="success" label={t('تمت المراجعة', 'Accepted')} />
                      ) : status === 'pending' ? (
                        <Badge tone="warning" label={t('بانتظار المراجعة', 'In review')} />
                      ) : status === 'rejected' ? (
                        <Badge tone="danger" label={t('يحتاج إلى إعادة رفع', 'Upload again')} />
                      ) : null}
                    </Row>
                    {status === 'rejected' && doc?.reviewNote ? <Notice tone="danger" text={doc.reviewNote} /> : null}
                    {status !== 'approved' && status !== 'pending' ? (
                      <Button kind="secondary" busy={busy === x.id} onPress={() => void upload(x)} icon={<Icon name="upload" color={c.ink} size={18} />} title={t('رفع', 'Upload')} />
                    ) : null}
                  </View>
                );
              })}
          </Card>

          <Card>
            <Text v="h3">{t('الأسبوع الأول', 'Your first week')}</Text>
            {tasks
              .filter((x) => x.phase === 'first_week')
              .map((x) => {
                const mine = x.owner === 'employee';
                return (
                  <Pressable
                    key={x.id}
                    accessibilityRole={mine ? 'checkbox' : undefined}
                    accessibilityState={mine ? { checked: !!x.doneAt } : undefined}
                    disabled={!mine || busy === x.id}
                    onPress={() => void toggle(x)}
                    style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: c.line, paddingTop: space[3] }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        borderWidth: 2,
                        borderColor: x.doneAt ? c.success : c.lineStrong,
                        backgroundColor: x.doneAt ? c.success : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: 2,
                      }}
                    >
                      {x.doneAt ? <Icon name="check" color="#FFFFFF" size={14} weight={2.5} /> : null}
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text v="body" style={x.doneAt ? { textDecorationLine: 'line-through' } : undefined}>
                        {title(x)}
                      </Text>
                      <Text v="caption">
                        {x.doneAt
                          ? t(`تم ${date(x.doneAt)}`, `Done ${date(x.doneAt)}`)
                          : x.owner === 'manager'
                            ? t(`مع مديرك${x.dueDate ? ` · ${date(x.dueDate)}` : ''}`, `With your manager${x.dueDate ? ` · ${date(x.dueDate)}` : ''}`)
                            : x.dueDate
                              ? date(x.dueDate)
                              : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
