const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { logger } = require("firebase-functions");

initializeApp();

const db = getFirestore();
const messaging = getMessaging();
const timeZone = "Asia/Kolkata";
const appUrl = "https://aonesharma.vercel.app/";

async function sendToUser(uid, notificationId, title, body) {
  const noticeRef = db.doc(`users/${uid}/notifications/${notificationId}`);
  const created = await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(noticeRef);
    if (existing.exists) return !existing.data().pushSentAt;
    transaction.create(noticeRef, {
      title,
      body,
      createdAt: FieldValue.serverTimestamp(),
      pushSentAt: null,
      readAt: null
    });
    return true;
  });
  if (!created) return;

  const tokenSnapshot = await db.collection(`users/${uid}/pushTokens`).get();
  const tokenDocs = tokenSnapshot.docs.filter((item) => typeof item.data().token === "string");
  const tokens = tokenDocs.map((item) => item.data().token);
  if (!tokens.length) return;
  let successfulDeliveries = 0;
  let retryableFailures = 0;
  for (let index = 0; index < tokens.length; index += 500) {
    const tokenBatch = tokens.slice(index, index + 500);
    const tokenDocBatch = tokenDocs.slice(index, index + 500);
    const result = await messaging.sendEachForMulticast({
      tokens: tokenBatch,
      data: { title, body, url: appUrl, notificationId },
      webpush: { headers: { TTL: "86400" } }
    });
    successfulDeliveries += result.successCount;
    const staleTokens = [];
    result.responses.forEach((response, responseIndex) => {
      if (!response.success && [
        "messaging/invalid-registration-token",
        "messaging/registration-token-not-registered"
      ].includes(response.error?.code)) {
        staleTokens.push(tokenDocBatch[responseIndex].ref.delete());
      } else if (!response.success) {
        retryableFailures++;
        logger.warn("Push notification delivery failed.", {
          uid,
          errorCode: response.error?.code || "unknown"
        });
      }
    });
    await Promise.all(staleTokens);
  }
  if (!successfulDeliveries) {
    if (retryableFailures > 0) {
      throw new Error(`Push notification could not be delivered to any device for user ${uid}.`);
    }
    logger.info("All stored push tokens were stale and removed.", { uid });
    return;
  }
  await noticeRef.update({ pushSentAt: FieldValue.serverTimestamp() });
}

async function adminUids() {
  const uids = [];
  let pageToken;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    for (const user of page.users) {
      if (!user.disabled && user.customClaims?.isAdmin === true) uids.push(user.uid);
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return uids;
}

exports.notifyNewLeaveRequest = onDocumentCreated("leaveRequests/{requestId}", async (event) => {
  const leave = event.data.data();
  const recipients = await adminUids();
  await Promise.all(recipients.map((uid) => sendToUser(
    uid,
    `leave-${event.params.requestId}-submitted`,
    "New leave request",
    `${leave.employeeName} submitted a leave request for ${leave.startDate} to ${leave.endDate}.`
  )));
});

function formatRupee(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

async function activeEmployeeUids() {
  const snapshot = await db.collection("users").where("active", "==", true).get();
  return snapshot.docs.map((docSnap) => docSnap.id);
}

async function sendBatchNotifications(uids, notificationId, title, body) {
  const uniqueUids = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < uniqueUids.length; i += 25) {
    const batch = uniqueUids.slice(i, i + 25);
    const results = await Promise.allSettled(
      batch.map((uid) => sendToUser(uid, notificationId, title, body))
    );
    results.forEach((result, idx) => {
      if (result.status === "rejected") {
        logger.warn("Batch notification skipped for user.", {
          uid: batch[idx],
          error: result.reason?.message || "unknown"
        });
      }
    });
  }
}

exports.notifyNewAnnouncement = onDocumentCreated("announcements/{announcementId}", async (event) => {
  const announcement = event.data?.data();
  if (!announcement) return;
  const recipients = await activeEmployeeUids();
  const title = announcement.title ? `Announcement: ${String(announcement.title).slice(0, 70)}` : "New Factory Announcement";
  const body = String(announcement.body || "Check the latest announcement from Aone Sharma Furniture.").slice(0, 200);
  await sendBatchNotifications(recipients, `ann-${event.params.announcementId}`, title, body);
});

exports.notifySalarySlip = onDocumentWritten("salarySlips/{slipId}", async (event) => {
  if (!event.data?.after?.exists) return;
  const before = event.data.before?.exists ? event.data.before.data() : null;
  const after = event.data.after.data();
  if (!after?.uid) return;
  const beforeStamp = before?.updatedAt?.toMillis?.() || 0;
  const afterStamp = after?.updatedAt?.toMillis?.() || Date.now();
  if (before && beforeStamp === afterStamp && before.netPay === after.netPay) return;
  const action = before ? "updated" : "generated";
  await sendToUser(
    after.uid,
    `slip-${event.params.slipId}-${afterStamp}`,
    `Salary slip ${action} (${after.month || ""})`,
    `Your salary slip for ${after.month || "this month"} is ready. Net payable: ${formatRupee(after.netPay)}.`
  );
});

exports.notifyAdvanceEntry = onDocumentCreated("advances/{advanceId}", async (event) => {
  const entry = event.data?.data();
  if (!entry?.uid) return;
  const typeLabel = entry.type === "bonus" ? "Bonus / Allowance" : entry.type === "deduction" ? "Deduction" : "Advance / Kharch";
  await sendToUser(
    entry.uid,
    `adv-${event.params.advanceId}`,
    `${typeLabel} recorded`,
    `${formatRupee(entry.amount)} recorded for ${entry.month || entry.date || ""}${entry.note ? ` · ${String(entry.note).slice(0, 80)}` : ""}.`
  );
});

exports.notifyRemoteApprovalCreated = onDocumentCreated("remoteCheckInApprovals/{approvalId}", async (event) => {
  const data = event.data?.data();
  if (!data) return;
  if (data.status === "approved" && data.uid) {
    await sendToUser(
      data.uid,
      `remote-${event.params.approvalId}-approved`,
      "Remote check-in approved",
      `You can check in and check out from any location on ${data.date}.`
    );
  } else if (data.status === "pending") {
    const admins = await adminUids();
    await sendBatchNotifications(
      admins,
      `remote-${event.params.approvalId}-requested`,
      "Remote check-in request",
      `${data.employeeName || "Employee"} requested remote check-in/out for ${data.date}: ${String(data.reason || "").slice(0, 120)}.`
    );
  }
});

exports.notifyRemoteApprovalDecision = onDocumentUpdated("remoteCheckInApprovals/{approvalId}", async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!after?.uid || !["approved", "rejected"].includes(after.status)) return;
  if (before?.status === after.status && before?.reviewedAt?.toMillis?.() === after?.reviewedAt?.toMillis?.()) return;
  const decision = after.status === "approved" ? "approved" : "rejected/revoked";
  await sendToUser(
    after.uid,
    `remote-${event.params.approvalId}-${after.status}-${after.reviewedAt?.toMillis?.() || Date.now()}`,
    `Remote check-in ${decision}`,
    `Your remote check-in/out permission for ${after.date} was ${decision}.`
  );
});

exports.notifySupportMessage = onDocumentCreated("supportChats/{uid}/messages/{messageId}", async (event) => {
  const message = event.data?.data();
  if (!message) return;
  const snippet = String(message.text || "New support message.").slice(0, 140);
  if (message.senderRole === "admin") {
    await sendToUser(
      event.params.uid,
      `support-${event.params.messageId}`,
      "Reply from Aone Sharma Furniture Support",
      snippet
    );
  } else {
    const admins = await adminUids();
    await sendBatchNotifications(
      admins,
      `support-${event.params.messageId}`,
      `Support message from ${message.senderName || "Employee"}`,
      snippet
    );
  }
});

exports.notifyLeaveDecision = onDocumentUpdated("leaveRequests/{requestId}", async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  if (before.status !== "pending" || !["approved", "rejected"].includes(after.status)) return;
  const decision = after.status === "approved" ? "approved" : "rejected";
  await sendToUser(
    after.uid,
    `leave-${event.params.requestId}-${decision}`,
    `Leave request ${decision}`,
    `Your leave request for ${after.startDate} to ${after.endDate} was ${decision}.`
  );
});

function factoryClock(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: weekdays.indexOf(parts.weekday)
  };
}

function reminderDue(nowMinute, shiftTime) {
  if (!/^\d{2}:\d{2}$/.test(shiftTime || "")) return false;
  const [hours, minutes] = shiftTime.split(":").map(Number);
  const elapsed = nowMinute - (hours * 60 + minutes);
  return elapsed >= 0 && elapsed < 5;
}

function attendanceId(uid, date) {
  const localDate = factoryClock(date).date;
  const [year, month, day] = localDate.split("-").map(Number);
  return `${uid}_${year}_${month}_${day}`;
}

async function shiftAttendance(uid, shiftId, now) {
  const dates = [-1, 0, 1].map((offset) => {
    const date = new Date(new Date(`${factoryClock(now).date}T12:00:00Z`).getTime() + offset * 86400000);
    return db.doc(`attendance/${attendanceId(uid, date)}`);
  });
  const snapshots = await db.getAll(...dates);
  return snapshots
    .filter((snapshot) => snapshot.exists && snapshot.data().shiftId === shiftId && snapshot.data().checkIn)
    .map((snapshot) => snapshot.data());
}

exports.sendShiftReminders = onSchedule({
  schedule: "every 5 minutes",
  timeZone,
  region: "asia-south1"
}, async () => {
  const now = new Date();
  const clock = factoryClock(now);
  const localDay = new Date(`${clock.date}T12:00:00Z`).getUTCDay();
  const previousLocalDay = (localDay + 6) % 7;
  const [employees, shifts, settings] = await Promise.all([
    db.collection("users").where("active", "==", true).get(),
    db.collection("shifts").get(),
    db.doc("settings/factory").get()
  ]);
  const workingDays = settings.exists && Array.isArray(settings.data().workingDays)
    ? settings.data().workingDays
    : [1, 2, 3, 4, 5, 6];
  const previousDate = new Date(new Date(`${clock.date}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const shiftById = new Map(shifts.docs.map((item) => [item.id, item.data()]));

  // Resolve date-specific shift swap overrides (shiftAssignments) for today and yesterday.
  const assignmentByKey = new Map();
  if (employees.docs.length) {
    const refs = employees.docs.flatMap((employeeDoc) => [
      db.doc(`shiftAssignments/${employeeDoc.id}_${clock.date}`),
      db.doc(`shiftAssignments/${employeeDoc.id}_${previousDate}`)
    ]);
    for (let i = 0; i < refs.length; i += 200) {
      const snaps = await db.getAll(...refs.slice(i, i + 200));
      for (const snap of snaps) {
        if (snap.exists) assignmentByKey.set(snap.id, snap.data().shiftId);
      }
    }
  }

  for (const employeeDoc of employees.docs) {
    const employee = employeeDoc.data();
    const effectiveShiftId = assignmentByKey.get(`${employeeDoc.id}_${clock.date}`) || employee.shiftId || "factory-main-shift";
    const shift = shiftById.get(effectiveShiftId) || shiftById.get("factory-main-shift") || {
      name: "Factory Shift (9 AM – 7 PM)",
      startTime: "09:00",
      endTime: "19:00"
    };
    const [startHour, startMinute] = String(shift.startTime || "").split(":").map(Number);
    const [endHour, endMinute] = String(shift.endTime || "").split(":").map(Number);
    const overnight = Number.isFinite(startHour) && Number.isFinite(endHour)
      && endHour * 60 + endMinute <= startHour * 60 + startMinute;
    const startDue = workingDays.includes(localDay) && reminderDue(clock.minute, shift.startTime);
    const endDayIsWorkday = workingDays.includes(localDay)
      || (overnight && workingDays.includes(previousLocalDay));
    const endDue = endDayIsWorkday && reminderDue(clock.minute, shift.endTime);
    if (!startDue && !endDue) continue;

    const previousShiftId = assignmentByKey.get(`${employeeDoc.id}_${previousDate}`) || employee.shiftId;
    const [todayRecords, prevRecords] = await Promise.all([
      shiftAttendance(employeeDoc.id, effectiveShiftId, now),
      overnight && previousShiftId !== effectiveShiftId
        ? shiftAttendance(employeeDoc.id, previousShiftId, now)
        : Promise.resolve([])
    ]);
    const records = [...todayRecords, ...prevRecords];
    const checkedIn = records.some((record) => {
      const localDate = factoryClock(record.checkIn.toDate()).date;
      return localDate === clock.date;
    });
    if (startDue && !checkedIn) {
      await sendToUser(
        employeeDoc.id,
        `shift-${clock.date}-check-in`,
        "Shift starting",
        `Your ${shift.name} shift starts now. Remember to check in.`
      );
    }
    const needsCheckout = records.some((record) => {
      const checkInDate = factoryClock(record.checkIn.toDate()).date;
      return !record.checkOut && (checkInDate === clock.date || (overnight && checkInDate === previousDate));
    });
    if (endDue && needsCheckout) {
      await sendToUser(
        employeeDoc.id,
        `shift-${clock.date}-check-out`,
        "Shift ending",
        `Your ${shift.name} shift ends now. Remember to check out.`
      );
    }
  }
});
