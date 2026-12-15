import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/icon';
import { Button, Card, Chips, Empty, KV, Loading, Notice, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { Payslip } from '@/lib/models';
import { sharePayslip } from '@/lib/payslip-pdf';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/10-payslip (Egypt): approved months only. */
export default function Pay() {
  const { t, lang, date, money } = useI18n();
  const { company, employee } = useSession();
  const c = useColors();
  const { period } = useLocalSearchParams<{ period?: string }>();
  const { data, loading, error, reload } = useLoad(() => api.get<Payslip[]>('/payroll/payslips/me'));
  const [runId, setRunId] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    // A notification can ask for a given month.
    const wanted = period ? data?.find((s) => s.period === period) : undefined;
    if (wanted && wanted.runId !== runId) setRunId(wanted.runId);
    else if (data?.length && !data.some((s) => s.runId === runId)) setRunId(data[0]!.runId);
  }, [data, runId, period]);

  async function pdf(s: Payslip) {
    setPdfBusy(true);
    setPdfError(null);
    try {
      await sharePayslip(s, { lang, t, money: (n) => money(n), month: date(s.period, 'month'), company: company?.name ?? '', code: employee?.code ?? null });
    } catch (err) {
      setPdfError(errorText(err, t));
    } finally {
      setPdfBusy(false);
    }
  }

  const slip = data?.find((s) => s.runId === runId) ?? null;

  return (
    <Screen onRefresh={reload}>
      <Text v="h2">{t('راتبي', 'My pay')}</Text>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.length ? <Empty text={t('لا توجد قسائم بعد. تظهر القسيمة هنا بعد أن تعتمد الشركة كشف رواتب الشهر.', 'No payslips yet. A payslip appears here once the company approves the month.')} /> : null}
      {data && data.length > 1 ? <Chips value={runId ?? ''} onChange={setRunId} options={data.slice(0, 6).map((s) => [s.runId, date(s.period, 'month')] as [string, string])} /> : null}

      {slip ? (
        <>
          <View style={{ backgroundColor: c.brandBlock, borderRadius: radius.lg, padding: space[4], gap: 4 }}>
            <Text v="caption" style={{ color: '#C9D3E3' }}>
              {t(`صافي راتبك · ${date(slip.period, 'month')}`, `Your net pay · ${date(slip.period, 'month')}`)}
            </Text>
            <Text v="h1" style={{ color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
              {money(slip.net)} <Text v="caption" style={{ color: '#C9D3E3' }}>{t('ج.م', 'EGP')}</Text>
            </Text>
          </View>

          <Card>
            <Text v="h3">{t('المستحقات', 'Earnings')}</Text>
            <KV label={slip.unpaidLeaveDays || slip.paidDays < 30 ? t(`الأجر الشامل (${slip.paidDays} يوم)`, `Basic + allowances (${slip.paidDays} days)`) : t('الأجر الأساسي + البدلات', 'Basic + allowances')} value={money(slip.fixedPay)} />
            {slip.unpaidLeaveDeduction ? <KV label={t(`إجازة بدون راتب (${slip.unpaidLeaveDays} يوم)`, `Unpaid leave (${slip.unpaidLeaveDays} days)`)} value={`−${money(slip.unpaidLeaveDeduction)}`} color="danger" /> : null}
            {slip.overtime ? <KV label={t('ساعات إضافية', 'Overtime')} value={money(slip.overtime)} /> : null}
            {slip.bonus ? <KV label={t('مكافأة', 'Bonus')} value={money(slip.bonus)} /> : null}
            <KV strong label={t('الإجمالي', 'Gross')} value={money(slip.gross)} />
          </Card>

          <Card>
            <Text v="h3">{t('الاستقطاعات', 'Deductions')}</Text>
            <KV label={t('التأمينات الاجتماعية', 'Social insurance')} value={money(slip.employeeInsurance)} />
            <KV label={t('ضريبة كسب العمل', 'Salary tax')} value={money(slip.incomeTax)} />
            <KV label={t('صندوق الشهداء', 'Martyrs Fund')} value={money(slip.martyrsFund)} />
            {slip.loanDeduction ? <KV label={t('قسط سلفة', 'Loan instalment')} value={money(slip.loanDeduction)} /> : null}
            {slip.penaltyDeduction ? <KV label={t(`جزاءات (${slip.penaltyDays} يوم)`, `Penalties (${slip.penaltyDays} days)`)} value={money(slip.penaltyDeduction)} /> : null}
            {slip.otherDeductions ? <KV label={t('خصومات أخرى', 'Other deductions')} value={money(slip.otherDeductions)} /> : null}
            <KV strong label={t('إجمالي الاستقطاعات', 'Total deductions')} value={money(slip.totalDeductions)} />
          </Card>

          <Notice
            text={t(
              `تدفع الشركة أيضًا عنك ${money(slip.employerInsurance)} ج تأمينات على أجر اشتراك ${money(slip.insurableWage)} ج. هذا المبلغ لا يُخصم من راتبك.`,
              `Your company also pays ${money(slip.employerInsurance)} EGP social insurance for you on an insurable wage of ${money(slip.insurableWage)} EGP. This is not deducted from your pay.`,
            )}
          />
          {pdfError ? <Notice tone="danger" text={pdfError} /> : null}
          <Button kind="secondary" busy={pdfBusy} onPress={() => void pdf(slip)} icon={<Icon name="download" color={c.ink} size={18} />} title={t('تنزيل القسيمة PDF', 'Download PDF')} />
        </>
      ) : null}
    </Screen>
  );
}
