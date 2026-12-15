import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Empty, Field, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cairoToday } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { Task, TaskDetail, TaskStatus } from '@/lib/models';

const STATUS: Record<TaskStatus, [string, string, 'plain' | 'accent' | 'warning' | 'success']> = {
  todo: ['جديد', 'New', 'plain'],
  doing: ['قيد التنفيذ', 'In progress', 'accent'],
  review: ['في المراجعة', 'In review', 'warning'],
  done: ['تم', 'Done', 'success'],
};

/** Tasks given to me: start one, comment, and hand it in for review. */
export default function TasksScreen() {
  const { t, date } = useI18n();
  const list = useLoad(() => api.get<Task[]>('/tasks'));
  const [open, setOpen] = useState<TaskDetail | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = cairoToday();
  const late = (x: Task) => x.status !== 'done' && !!x.dueDate && x.dueDate < today;
  const label = (s: TaskStatus) => t(STATUS[s][0], STATUS[s][1]);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(null);
    }
  }

  const show = (id: string) => run(id, async () => setOpen(await api.get<TaskDetail>(`/tasks/${id}`)));
  const send = (key: string, path: string, body: object) =>
    run(key, async () => {
      await api.post(`/tasks/${open!.id}/${path}`, body);
      setNote('');
      setOpen(await api.get<TaskDetail>(`/tasks/${open!.id}`));
      await list.reload();
    });
  const move = (status: TaskStatus) => send(status, 'move', note.trim() ? { status, note: note.trim() } : { status });

  if (!open) {
    const tasks = [...(list.data ?? [])].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
    return (
      <Screen onRefresh={list.reload}>
        {list.loading && !list.data ? <Loading /> : null}
        {list.error ? <Notice tone="danger" text={errorText(list.error, t)} /> : null}
        {error ? <Notice tone="danger" text={error} /> : null}
        {list.data && !tasks.length ? <Empty text={t('لا توجد مهام لديك حاليًا.', 'You have no tasks right now.')} /> : null}
        {tasks.map((x, i) => (
          <FadeIn key={x.id} delay={Math.min(i, 8) * 40}>
            <Pressable onPress={() => void show(x.id)} disabled={!!busy} accessibilityRole="button">
              <Card>
                <Row>
                  <Text v="strong" style={{ flex: 1 }}>{x.title}</Text>
                  <Badge tone={STATUS[x.status][2]} label={label(x.status)} />
                </Row>
                {x.project ? <Text v="caption">{x.project}</Text> : null}
                {x.dueDate ? <Text v="caption">{late(x) ? t('متأخر · ', 'Late · ') : t('التسليم ', 'Due ')}{date(x.dueDate)}</Text> : null}
              </Card>
            </Pressable>
          </FadeIn>
        ))}
      </Screen>
    );
  }

  const facts = [
    open.createdByName ? t('طلبها ', 'Given by ') + open.createdByName : null,
    open.dueDate ? t('التسليم ', 'Due ') + date(open.dueDate) : null,
    open.priority === 'high' ? t('عاجل', 'Urgent') : null,
  ].filter(Boolean);
  return (
    <Screen onRefresh={() => show(open.id)}>
      <Button kind="secondary" title={t('← كل المهام', '← All tasks')} onPress={() => { setOpen(null); setError(null); setNote(''); }} />
      <Card>
        <Row>
          <Text v="h3" style={{ flex: 1 }}>{open.title}</Text>
          <Badge tone={STATUS[open.status][2]} label={label(open.status)} />
        </Row>
        {open.project ? <Text v="strong">{open.project}</Text> : null}
        {facts.length ? <Text v="caption">{facts.join(' · ')}</Text> : null}
        {open.details ? <Text v="body">{open.details}</Text> : null}
        {open.link ? <Button kind="secondary" title={t('افتح الرابط', 'Open the link')} onPress={() => void Linking.openURL(open.link!)} /> : null}
      </Card>
      {error ? (
        <PopIn>
          <Notice tone="danger" text={error} />
        </PopIn>
      ) : null}
      <Card>
        <Field label={t('تعليق أو ملاحظة', 'Comment or note')} value={note} onChangeText={setNote} multiline maxLength={2000} style={{ minHeight: 70 }} />
        {open.status === 'todo' ? <Button busy={busy === 'doing'} disabled={!!busy} onPress={() => void move('doing')} title={t('ابدأ العمل', 'Start')} /> : null}
        {open.status === 'doing' && open.canManage ? <Button busy={busy === 'done'} disabled={!!busy} onPress={() => void move('done')} title={t('انتهى', 'Mark done')} /> : null}
        {open.status === 'doing' && !open.canManage ? <Button busy={busy === 'review'} disabled={!!busy} onPress={() => void move('review')} title={t('أنهيتها، سلّمها للمراجعة', 'Hand in for review')} /> : null}
        <Button kind="secondary" busy={busy === 'comment'} disabled={!!busy || !note.trim()} onPress={() => void send('comment', 'comments', { body: note.trim() })} title={t('إرسال تعليق', 'Send comment')} />
      </Card>
      <Card>
        {open.events.map((e) => (
          <View key={e.id}>
            <Text v="caption">{e.by ?? '—'}{e.kind === 'comment' ? '' : ` · ${label(e.kind)}`} · {date(e.at)}</Text>
            {e.body ? <Text v="body">{e.body}</Text> : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
