# تقرير لمحمد — اعتماد Keycloak (١٣ ديسمبر ٢٠٢٦)

**لا يوجد عنوان Keycloak عامل على TEST أو الإنتاج في هذه الجلسة.** لا تدّعِ أن التركيب يعمل من ملف compose أو من اختبارات الوحدة.

## الحالة باختصار

| بيئة | الحالة |
|---|---|
| محلي | **BUILT** (compose + عوالم). Docker غير متوفر هنا → `local-verify` **BLOCKED** |
| AWS TEST | تخطيط فقط. `deploy --env test` **BLOCKED** (لا دور نشر مُصرّح) |
| إنتاج مصر Huawei | **PACKAGED / NOT APPLIED** — `enabled: false` |
| ترحيل مستخدمين حقيقيين | **NOT RUN** |
| إيقاف Cognito | **ممنوع في هذا العمل** — الجسر باقٍ |

## الأوامر

من جذر `kiorly-account`:

```
npm run identity -- doctor
npm run identity -- local-up
npm run identity -- local-verify
npm run identity -- local-down
npm run identity -- plan --env test --market EG
npm run identity -- deploy --env test --market EG
npm run identity -- verify --env test --market EG
npm run identity -- plan --env production --market EG
npm run identity -- promote --env production --market EG --release sha256:<digest> --approval-ref <مرجع>
npm run identity -- rollback --env test --market EG --release sha256:<digest>
```

## التثبيت المُثبَّت

Keycloak **26.8.2** — المصدر https://www.keycloak.org/downloads بتاريخ ١٣ ديسمبر ٢٠٢٦. الملخص في `identity/keycloak/PIN.json`.

## الاعتمادات المتبقية على Cognito

Tofu identity module، محفزات OTP Lambda، `seed-cognito-demo`، تجمّع MFA المميّز، نطاقات `account.staging.kiorly.com` / `account.kiorly.com` في `issuer`. **لا تُحذف.**

## الخطوة التالية

١) عامل مُصرّح: نشر overlay AWS TEST دون تحويل `test.kiorly.com` إلى هواوي.  
٢) تأكيد ملكية DNS لـ `account.test.kiorly.com` دون اصطدام مع `passport.test.kiorly.com`.  
٣) تشغيل Docker محلياً لإغلاق K01.  
٤) موافقة مستقلة قبل أي `promote` لمصر.
