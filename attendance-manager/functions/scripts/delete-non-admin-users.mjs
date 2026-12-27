import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const projectId = "forgepoint-attendence";
const args = new Set(process.argv.slice(2));
const execute = args.has("--execute");
const requiredConfirmation = "--confirm-delete-non-admin-users";
const supportedArgs = new Set(["--dry-run", "--execute", "--confirm-project", projectId, requiredConfirmation]);

if ([...args].some((arg) => !supportedArgs.has(arg))
  || (args.has("--dry-run") && execute)
  || (execute && (!args.has("--confirm-project") || !args.has(projectId) || !args.has(requiredConfirmation)))) {
  console.error(
    `Usage: node scripts/delete-non-admin-users.mjs --dry-run\n`
    + `   or: node scripts/delete-non-admin-users.mjs --execute --confirm-project ${projectId} ${requiredConfirmation}`
  );
  process.exit(1);
}

if (!execute && !args.has("--dry-run")) {
  console.error("Choose --dry-run first. No data was changed.");
  process.exit(1);
}

const app = initializeApp({ credential: applicationDefault(), projectId });
const auth = getAuth(app);
const db = getFirestore(app);

const linkedRecordFields = [
  ["attendance", ["uid", "overtimeReviewedBy"]],
  ["leaveRequests", ["uid", "reviewedBy"]],
  ["corrections", ["uid", "reviewedBy"]],
  ["incidents", ["uid", "reviewedBy"]],
  ["shiftSwaps", ["fromUid", "toUid", "reviewedBy"]],
  ["shiftAssignments", ["uid"]],
  ["salarySlips", ["uid"]],
  ["advances", ["uid"]],
  ["announcements", ["createdBy"]],
  ["auditLogs", ["actorUid", "targetId"]]
];

async function listAllAuthUsers() {
  const users = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    users.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

async function readDeletionPlan() {
  const [authUsers, profileSnapshot] = await Promise.all([
    listAllAuthUsers(),
    db.collection("users").get()
  ]);
  const profiles = new Map(profileSnapshot.docs.map((document) => [document.id, document]));
  const adminUids = new Set(
    profileSnapshot.docs
      .filter((document) => String(document.get("role") || "").toLowerCase() === "admin")
      .map((document) => document.id)
  );
  for (const user of authUsers) {
    if (user.customClaims?.isAdmin === true) adminUids.add(user.uid);
  }
  if (!authUsers.some((user) => user.customClaims?.isAdmin === true)) {
    throw new Error("No Firebase Auth admin account was found; refusing to delete any users.");
  }

  const targetUids = new Set([
    ...authUsers.filter((user) => !adminUids.has(user.uid)).map((user) => user.uid),
    ...[...profiles.keys()].filter((uid) => !adminUids.has(uid))
  ]);
  const linkedDocuments = new Map();
  const addDocument = (snapshot) => {
    if (snapshot.exists) linkedDocuments.set(snapshot.ref.path, snapshot.ref);
  };

  for (const uid of targetUids) {
    for (const [collectionName, fields] of linkedRecordFields) {
      for (const field of fields) {
        const snapshot = await db.collection(collectionName).where(field, "==", uid).get();
        for (const document of snapshot.docs) linkedDocuments.set(document.ref.path, document.ref);
      }
    }
    addDocument(await db.collection("emergencyContacts").doc(uid).get());
  }

  const supportChatRefs = [];
  for (const uid of targetUids) {
    const chatRef = db.collection("supportChats").doc(uid);
    const chatSnap = await chatRef.get();
    if (chatSnap.exists) supportChatRefs.push(chatRef);
  }

  const nestedDocumentCount = { pushTokens: 0, notifications: 0 };
  for (const uid of targetUids) {
    const userRef = db.collection("users").doc(uid);
    for (const collectionName of Object.keys(nestedDocumentCount)) {
      const snapshot = await userRef.collection(collectionName).get();
      nestedDocumentCount[collectionName] += snapshot.size;
    }
  }

  return {
    authUsers: authUsers.filter((user) => targetUids.has(user.uid)),
    adminCount: adminUids.size,
    linkedDocuments,
    nestedDocumentCount,
    profileCount: [...profiles.keys()].filter((uid) => targetUids.has(uid)).length,
    profileRefs: [...targetUids].map((uid) => db.collection("users").doc(uid)),
    supportChatRefs
  };
}

async function runLimited(items, concurrency, operation) {
  let nextIndex = 0;
  const failures = [];
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      try {
        await operation(items[index]);
      } catch (error) {
        failures.push(error);
      }
    }
  });
  await Promise.all(workers);
  if (failures.length) {
    const code = failures[0]?.code || failures[0]?.name || "unknown-error";
    throw new Error(`${failures.length} operation(s) failed (${code}).`);
  }
}

async function executeDeletion(plan) {
  let disabledCount = 0;
  await runLimited(plan.authUsers, 10, async (user) => {
    await auth.updateUser(user.uid, { disabled: true });
    disabledCount++;
  });
  console.log(`Disabled ${disabledCount} non-admin login accounts.`);

  await runLimited(plan.profileRefs, 5, (profileRef) => db.recursiveDelete(profileRef));
  await runLimited(plan.supportChatRefs || [], 5, (chatRef) => db.recursiveDelete(chatRef));
  const writer = db.bulkWriter();
  writer.onWriteError((error) => error.failedAttempts < 3);
  for (const reference of plan.linkedDocuments.values()) writer.delete(reference);
  await writer.close();

  const deletedAccounts = [];
  const accountFailures = [];
  for (let start = 0; start < plan.authUsers.length; start += 1000) {
    const result = await auth.deleteUsers(plan.authUsers.slice(start, start + 1000).map((user) => user.uid));
    deletedAccounts.push(result.successCount);
    accountFailures.push(...result.errors);
  }
  const deletedCount = deletedAccounts.reduce((total, count) => total + count, 0);
  console.log(`Deleted ${deletedCount} non-admin login accounts.`);
  if (accountFailures.length) {
    throw new Error(`${accountFailures.length} login account(s) could not be deleted; they remain disabled.`);
  }
}

try {
  const plan = await readDeletionPlan();
  const recordCounts = {};
  for (const reference of plan.linkedDocuments.values()) {
    const collectionName = reference.parent.parent?.id || reference.parent.id;
    recordCounts[collectionName] = (recordCounts[collectionName] || 0) + 1;
  }
  const profileCount = plan.profileCount;
  const linkedCount = plan.linkedDocuments.size;
  const nestedCount = Object.values(plan.nestedDocumentCount).reduce((total, count) => total + count, 0);

  console.log(`Project: ${projectId}`);
  console.log(`Admin accounts/profiles preserved: ${plan.adminCount}`);
  console.log(`Non-admin login accounts to delete: ${plan.authUsers.length}`);
  console.log(`Non-admin employee profiles to delete: ${profileCount}`);
  console.log(`Linked Firestore documents to delete: ${linkedCount}`);
  console.log(`User subcollection documents to delete: ${nestedCount}`);
  console.log(`Linked document counts: ${JSON.stringify(recordCounts)}`);

  if (!execute) {
    console.log("Dry run only. No Firebase data was changed.");
  } else {
    await executeDeletion(plan);
    console.log("Non-admin accounts and linked employee data were deleted. Admin accounts and shared settings/shifts were preserved.");
  }
} catch (error) {
  console.error(`Employee data cleanup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await app.delete();
}
