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
const appUrl = "https://attendance-manager-gamma-five.vercel.app/";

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
        logger.warn("Push notification delivery failed.", {
          uid,
          errorCode: response.error?.code || "unknown"
        });
      }
    });
    await Promise.all(staleTokens);
  }
  if (!successfulDeliveries) throw new Error(`Push notification could not be delivered to any device for user ${uid}.`);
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
  return `${uid}_${date.getUTCFullYear()}_${date.getUTCMonth() + 1}_${date.getUTCDate()}`;
}

async function shiftAttendance(uid, shiftId, now) {
  const dates = [-1, 0, 1].map((offset) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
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
  const shiftById = new Map(shifts.docs.map((item) => [item.id, item.data()]));

  for (const employeeDoc of employees.docs) {
    const employee = employeeDoc.data();
    const shift = shiftById.get(employee.shiftId);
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

    const records = await shiftAttendance(employeeDoc.id, employee.shiftId, now);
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
    const previousDate = new Date(new Date(`${clock.date}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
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
