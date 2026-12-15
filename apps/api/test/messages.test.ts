import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { arabic, errorText } from '../../web/src/app/core/error-text.ts';

const src = fileURLToPath(new URL('../src/', import.meta.url));

/** Every message the API throws, with a value in place of each template part. */
function messages(): string[] {
  const found = new Set<string>();
  for (const f of readdirSync(src, { recursive: true }) as string[]) {
    if (!f.endsWith('.ts')) continue;
    const code = readFileSync(src + f, 'utf8');
    for (const m of code.matchAll(/Exception\(\s*(?:'((?:[^'\\]|\\.)*)'|`([^`]*)`)/g)) {
      found.add((m[1] ?? m[2]!).replace('${kind}.${field}', 'rule.field').replace(/\$\{[^}]*\}/g, '7').replace(/7\)\.join\(.*\)\}/, '7'));
    }
  }
  return [...found];
}

test('every message the API can give has an Arabic version on the website', () => {
  const all = messages();
  assert.ok(all.length > 150, `only ${all.length} messages found`);
  const missing = all.filter((m) => !/[؀-ۿ]/.test(arabic(m) ?? ''));
  assert.deepEqual(missing, [], 'add these to apps/web/src/app/core/error-text.ts');
});

test('field checks, duplicates and unknown answers read well', () => {
  assert.equal(errorText(400, ['login.password must be longer than or equal to 10 characters'], 'ar'), 'كلمة المرور: 10 حروف على الأقل.');
  assert.equal(errorText(409, ['Already exists (employees_company_id_code_key).'], 'ar'), 'كود الموظف هذا مستخدم من قبل.');
  assert.equal(errorText(422, ['Not enough leave balance: 21 day(s) available.'], 'ar'), 'الرصيد غير كافٍ. المتاح 21 يوم.');
  assert.match(errorText(0, [], 'ar'), /الإنترنت/);
  assert.match(errorText(502, [], 'ar'), /الخادم/);
  assert.equal(errorText(401, ['Wrong email or password.'], 'en'), 'Wrong email or password.');
});
