import cron from 'node-cron';
import prisma from '../utils/prisma';
import { createNotifications } from './notification.service';
import { sendEmail } from './external/email.service';

const ALERT_DAYS = [90, 60, 30, 15, 7];

async function checkVisaExpiry() {
  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + Math.max(...ALERT_DAYS));

  const activeVisas = await prisma.visa.findMany({
    where: { status: 'ACTIVE', dependentId: null, expiryDate: { lte: maxDate } },
    include: {
      student: {
        select: {
          id: true, userId: true, advisorId: true,
          firstNameEn: true, lastNameEn: true, email: true,
          user: { select: { email: true } },
          advisor: { select: { userId: true, user: { select: { email: true } } } },
        },
      },
    },
  });

  for (const visa of activeVisas) {
    const days = Math.ceil((visa.expiryDate.getTime() - today.getTime()) / 86_400_000);
    if (!ALERT_DAYS.includes(days)) continue;

    const name = `${visa.student.firstNameEn ?? ''} ${visa.student.lastNameEn ?? ''}`.trim();

    // Student and advisor use different route prefixes, so each gets a link
    // that is actually reachable for their own role rather than one shared
    // staff-only URL neither of them may have access to.
    await createNotifications([visa.student.userId], {
      type: 'VISA_ALERT',
      title: `Visa Expiring in ${days} Day(s)`,
      message: `Your ${visa.visaType} visa expires on ${visa.expiryDate.toDateString()}.`,
      link: `/student/profile`,
    });

    if (visa.student.advisor?.userId) {
      await createNotifications([visa.student.advisor.userId], {
        type: 'VISA_ALERT',
        title: `Visa Expiring in ${days} Day(s)`,
        message: `Student ${name}'s ${visa.visaType} visa expires on ${visa.expiryDate.toDateString()}.`,
        link: `/advisor/students/${visa.student.id}`,
      });
    }

    // ส่ง email แจ้งเตือนนักศึกษา
    const studentEmail = visa.student.email || visa.student.user.email;
    if (studentEmail) {
      await sendEmail(
        studentEmail,
        `[IST] Visa Expiring in ${days} Day(s) — Action Required`,
        `<p>Dear ${name},</p>
         <p>Your <strong>${visa.visaType}</strong> visa will expire on <strong>${visa.expiryDate.toDateString()}</strong> (${days} day(s) remaining).</p>
         <p>Please contact your advisor or the international student office to start the visa renewal process.</p>`
      );
    }

    // ส่ง email แจ้ง advisor ด้วย
    const advisorEmail = visa.student.advisor?.user?.email;
    if (advisorEmail) {
      await sendEmail(
        advisorEmail,
        `[IST] Student Visa Alert — ${name} (${days} days)`,
        `<p>Dear Advisor,</p>
         <p>Student <strong>${name}</strong>'s <strong>${visa.visaType}</strong> visa will expire on <strong>${visa.expiryDate.toDateString()}</strong> (${days} day(s) remaining).</p>
         <p>Please advise the student to initiate the renewal process promptly.</p>`
      );
    }

    // Upsert VisaRenewal record
    await prisma.visaRenewal.upsert({
      where: { studentId: visa.studentId } as { studentId: number },
      update: { daysRemaining: days, notifiedAt: today, isResolved: false },
      create: { studentId: visa.studentId, daysRemaining: days, notifiedAt: today },
    });
  }

  console.log(`[Scheduler] Visa check done. ${activeVisas.length} visa(s) checked.`);
}

async function checkPassportExpiry() {
  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + Math.max(...ALERT_DAYS));

  const passports = await prisma.passport.findMany({
    where: { isCurrent: true, dependentId: null, expiryDate: { lte: maxDate } },
    include: {
      student: { select: { id: true, userId: true, firstNameEn: true, lastNameEn: true } },
    },
  });

  for (const pp of passports) {
    const days = Math.ceil((pp.expiryDate.getTime() - today.getTime()) / 86_400_000);
    if (!ALERT_DAYS.includes(days)) continue;

    const name = `${pp.student.firstNameEn ?? ''} ${pp.student.lastNameEn ?? ''}`.trim();
    await createNotifications([pp.student.userId], {
      type: 'VISA_ALERT',
      title: `Passport Expiring in ${days} Day(s)`,
      message: `Your passport (${pp.passportNumber}) expires on ${pp.expiryDate.toDateString()}.`,
      link: `/student/profile`,
    });
  }

  console.log(`[Scheduler] Passport check done. ${passports.length} passport(s) checked.`);
}

async function checkHealthInsuranceExpiry() {
  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + Math.max(...ALERT_DAYS));

  const insurances = await prisma.healthInsurance.findMany({
    where: { isCurrent: true, expiryDate: { lte: maxDate } },
    include: { student: { select: { userId: true } } },
  });

  for (const ins of insurances) {
    const days = Math.ceil((ins.expiryDate.getTime() - today.getTime()) / 86_400_000);
    if (!ALERT_DAYS.includes(days)) continue;

    await createNotifications([ins.student.userId], {
      type: 'VISA_ALERT',
      title: `Health Insurance Expiring in ${days} Day(s)`,
      message: `Your health insurance (${ins.provider}) expires on ${ins.expiryDate.toDateString()}. Please renew it.`,
      link: `/student/profile`,
    });
  }

  console.log(`[Scheduler] Health insurance check done. ${insurances.length} insurance(s) checked.`);
}

export async function checkDependentExpiry() {
  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + Math.max(...ALERT_DAYS));

  // Dependents' passports and visas are rows in passports / visas held by the dependent
  const holder = { select: { firstName: true, student: { select: { userId: true } } } } as const;
  const [passports, visas] = await Promise.all([
    prisma.passport.findMany({ where: { dependentId: { not: null }, isCurrent: true, expiryDate: { lte: maxDate } }, include: { dependent: holder } }),
    prisma.visa.findMany({ where: { dependentId: { not: null }, status: 'ACTIVE', expiryDate: { lte: maxDate } }, include: { dependent: holder } }),
  ]);

  const items = [
    ...passports.map(p => ({ dep: p.dependent, expiry: p.expiryDate, label: 'passport' })),
    ...visas.map(v => ({ dep: v.dependent, expiry: v.expiryDate, label: 'visa' })),
  ];
  for (const { dep, expiry, label } of items) {
    if (!dep) continue;
    const days = Math.ceil((expiry.getTime() - today.getTime()) / 86_400_000);
    if (!ALERT_DAYS.includes(days)) continue;

    await createNotifications([dep.student.userId], {
      type: 'VISA_ALERT',
      title: `Dependent ${label.charAt(0).toUpperCase() + label.slice(1)} Expiring in ${days} Day(s)`,
      message: `${dep.firstName}'s ${label} expires on ${expiry.toDateString()}.`,
      link: `/student/profile`,
    });
  }

  console.log(`[Scheduler] Dependent check done. ${passports.length} passport(s), ${visas.length} visa(s) checked.`);
}

export function startScheduler() {
  // Run every day at 08:00
  cron.schedule('0 8 * * *', async () => {
    console.log('[Scheduler] Running daily expiry checks...');
    await Promise.allSettled([
      checkVisaExpiry(),
      checkPassportExpiry(),
      checkHealthInsuranceExpiry(),
      checkDependentExpiry(),
    ]);
  }, { timezone: 'Asia/Bangkok' });

  console.log('✅ Scheduler started — daily expiry checks at 08:00 Asia/Bangkok');
}
