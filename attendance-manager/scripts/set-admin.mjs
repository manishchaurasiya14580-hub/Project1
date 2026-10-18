import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [emailInput, action = "grant"] = process.argv.slice(2);

if (!emailInput || !["grant", "revoke"].includes(action)) {
  console.error("Usage: npm run set-admin -- <existing-user-email> [grant|revoke]");
  process.exit(1);
}

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error("Set GOOGLE_APPLICATION_CREDENTIALS to a trusted service-account JSON file outside the website folder.");
  process.exit(1);
}

const app = initializeApp({
  credential: applicationDefault(),
  ...(process.env.FIREBASE_PROJECT_ID ? { projectId: process.env.FIREBASE_PROJECT_ID } : {})
});

try {
  const auth = getAuth(app);
  const user = await auth.getUserByEmail(emailInput.trim());
  const claims = { ...user.customClaims };
  if (action === "grant") claims.isAdmin = true;
  else delete claims.isAdmin;
  await auth.setCustomUserClaims(user.uid, claims);
  console.log(`${action === "grant" ? "Administrator access granted to" : "Administrator access revoked for"} ${user.email}.`);
  console.log("The user must sign out and sign in again for the updated role to take effect.");
} catch (error) {
  console.error(`Could not update administrator access: ${error.message}`);
  process.exitCode = 1;
} finally {
  await app.delete();
}
