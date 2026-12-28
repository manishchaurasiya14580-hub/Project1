const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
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
    const effectiveShiftId = assignmentByKey.get(`${employeeDoc.id}_${clock.date}`) || employee.shiftId;
    const shift = shiftById.get(effectiveShiftId);
    if (!shift) continue;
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
