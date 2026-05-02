# منصة خدمات منزلية — Backend (Express + Supabase)

واجهة REST لمنصة حجز خدمات منزلية: تسجيل عملاء ومقدمي خدمة، قائمة خدمات، حجوزات، تقييمات.

## المتطلبات

- [Node.js](https://nodejs.org/) 18 أو أحدث
- مشروع [Supabase](https://supabase.com/) (مجاني)

## 1) إعداد Supabase

1. أنشئ مشروعًا جديدًا في لوحة Supabase.
2. من **Project Settings → API** انسخ:
   - **Project URL** → `SUPABASE_URL`
   - **anon public** → `SUPABASE_ANON_KEY`
   - **service_role** (سري، لا تضعه في الواجهة الأمامية) → `SUPABASE_SERVICE_ROLE_KEY`
3. افتح **SQL Editor** وشغّل محتوى الملف `supabase/schema.sql` كاملًا (ينشئ الجداول، التريغر، بذور الخدمات، وسياسات RLS أساسية).

## 2) تشغيل المشروع محليًا

```bash
cd home-services-backend
copy .env.example .env
```

عدّل ملف `.env` بالقيم الحقيقية من Supabase.

```bash
npm install
npm run dev
```

الخادم الافتراضي: `http://localhost:3000`

- فحص سريع: `GET http://localhost:3000/health`

## هيكل المشروع

| المسار | الوصف |
|--------|--------|
| `src/server.js` | نقطة الدخول وتجميع المسارات |
| `src/config.js` | قراءة متغيرات البيئة |
| `src/supabase/clients.js` | عميل Supabase (anon + service role) |
| `src/middleware/auth.js` | JWT + تحميل الملف الشخصي `attachProfile` + `requireRole` |
| `src/routes/*.js` | مسارات API |
| `supabase/schema.sql` | مخطط قاعدة البيانات والبذور |

## API مختصر

جميع المسارات تحت `/api` ما عدا `/health`.

### مصادقة

| الطريقة | المسار | الوصف |
|---------|--------|--------|
| POST | `/api/auth/register` | تسجيل: `email`, `password`, `full_name`, `phone?`, `role`: `customer` \| `provider` |
| POST | `/api/auth/login` | دخول: يعيد `access_token` و`refresh_token` وملخص الملف الشخصي |
| GET | `/api/auth/me` | المستخدم الحالي (رأس `Authorization: Bearer <access_token>`) |
| PATCH | `/api/auth/profile` | تحديث `full_name`, `phone`, `avatar_url` |

### خدمات

| الطريقة | المسار | الوصف |
|---------|--------|--------|
| GET | `/api/services` | قائمة الخدمات (تنظيف، سباكة، كهرباء، …) |
| GET | `/api/services/:id` | تفاصيل خدمة |

### مقدمو الخدمة

| الطريقة | المسار | الوصف |
|---------|--------|--------|
| GET | `/api/providers` | قائمة مقدمي الخدمة |
| GET | `/api/providers?service_id=<uuid>` | مقدمون يقدمون خدمة معينة |
| PUT | `/api/providers/me/services` | مقدم خدمة: جسم `{ "service_ids": ["uuid", ...] }` |
| GET | `/api/providers/me/services` | خدمات المستخدم الحالي (مقدم خدمة) |

### حجوزات

| الطريقة | المسار | الوصف |
|---------|--------|--------|
| POST | `/api/bookings` | عميل: إنشاء حجز (`provider_id`, `service_id`, `scheduled_at` ISO8601, `address`, `notes?`) |
| GET | `/api/bookings` | حجوزات العميل أو مقدم الخدمة الحالي |
| GET | `/api/bookings?status=pending` | تصفية حسب الحالة |
| GET | `/api/bookings/:id` | تفاصيل حجز (للطرفين المعنيين فقط) |
| PATCH | `/api/bookings/:id/status` | جسم `{ "status": "..." }` — انتقالات محكومة بالدور (عميل / مقدم) |

حالات الحجز: `pending`, `confirmed`, `in_progress`, `completed`, `cancelled`.

### تقييمات

| الطريقة | المسار | الوصف |
|---------|--------|--------|
| POST | `/api/reviews` | عميل: بعد اكتمال الحجز — `booking_id`, `rating` 1–5, `comment?` |
| GET | `/api/reviews/me` | تقييماتي (عميل) |
| GET | `/api/reviews/provider/:providerId` | تقييمات مقدم خدمة |
| GET | `/api/reviews/provider/:providerId/summary` | متوسط التقييم وعدد المراجعات |

## أمان الإنتاج

- لا تُعرض مفتاح **service_role** أبدًا في المتصفح أو تطبيق الجوال؛ يبقى في الخادم فقط (`.env`).
- فعّل سياسات RLS المناسبة إذا سمحت للواجهة بالاتصال المباشر بـ Supabase.
- استخدم HTTPS وحدّث CORS في `src/server.js` لنطاق الواجهة الأمامية فقط.

## التطوير

- `npm run dev` يعيد تشغيل العملية تلقائيًا عند تغيير الملفات (يتطلب Node 18+).
