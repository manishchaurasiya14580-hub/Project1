# Aone Sharma Furniture Attendance

A responsive installable team attendance web app for Aone Sharma Furniture. It uses HTML, CSS and JavaScript ES modules, Firebase Authentication, Firestore, Firebase Cloud Functions for notifications, and Vercel static hosting.

The sign-in, employee and administrator interfaces are available in English and Hindi. Use the language button on the sign-in page or in the workspace header; the selection is saved in that browser.

Attendance timestamps and scheduled shift times are displayed in 12-hour format with AM/PM. Shift times remain stored in 24-hour `HH:mm` format for calculations.

Overtime is calculated after the assigned shift's scheduled end and after the employee has completed the full scheduled shift duration. Late arrivals therefore do not count as overtime. The result appears in employee attendance history, administrator reports, and CSV exports.

## Project structure

```text
attendance-manager/
├── index.html                 # Login and application entry point
├── manifest.webmanifest       # Installable PWA metadata
├── service-worker.js          # PWA shell cache and Firebase background push
├── firebase-config-public.js  # Public Firebase config shared with the service worker
├── styles.css                 # Responsive dashboard and portal styles
├── firebase-config.js         # Firebase initialization
├── src/
│   ├── app.js                  # Admin and employee screens and workflows
│   └── firebase.js             # Firebase app, Auth and Firestore initialization
├── firestore.rules             # Server-enforced access and write rules
├── firestore.indexes.json      # Composite indexes for history and department workflows
├── firebase.json               # Firebase CLI deployment configuration
├── functions/
│   └── index.js                # Leave notifications and scheduled shift reminders
├── vercel.json                 # Static hosting and security headers
├── package.json                # Admin bootstrap utility dependency
├── scripts/
│   └── set-admin.mjs            # Set or revoke an admin custom claim
└── sample-data.json             # Fake example records; not imported automatically
```

## 1. Create and configure Firebase

1. At [Firebase Console](https://console.firebase.google.com/), create a project. Choose a Firestore location close to the factory; Firestore's region cannot be changed after creation.
2. In **Authentication → Sign-in method**, enable **Email/Password** and **Google**, and choose a support email when prompted. Google sign-in uses a redirect on phones and a popup on desktop; first-time Google users are created as employees by the app. Existing users keep their Firebase account and admin role; if Firebase reports a provider conflict, sign in with the account's existing method. Do not enable public admin registration.
3. Create a **Cloud Firestore** database in production mode.
4. In **Project settings → General → Your apps**, register a Web app and copy its web configuration.
5. Verify the public Firebase web-app settings in `firebase-config-public.js`. This web configuration is intended to be public. Never put a service-account key, Admin SDK credential, or private key in this file or anywhere under the website folder.
6. Install Node.js 22 LTS (which includes npm), then from a terminal opened in `attendance-manager`, install the dependency used for the local admin bootstrap script:

   ```powershell
   npm install
   npm install --global firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

   `firebase use --add` asks you to select the project. Check that it selected the same project as the web configuration before deploying. The deploy command publishes the included production rules and indexes.
7. In **Authentication → Settings → Authorized domains**, add `localhost` for local tests and `attendance-manager-gamma-five.vercel.app` after deployment. If you browse locally using `127.0.0.1` instead of `localhost`, add `127.0.0.1` too. Enter hostnames only (no protocol, path or port); Firebase only accepts sign-ins from authorized domains.
8. In **Project settings → Cloud Messaging → Web configuration**, generate a Web Push key pair and copy its public key into `globalThis.aoneFirebaseVapidKey` in `firebase-config-public.js`. This VAPID public key is client configuration; never put a service-account key in the website.
9. Background push and the five-minute shift reminder schedule require the Firebase **Blaze** plan, linked billing, and Cloud Scheduler/Cloud Functions APIs. Review current pricing, set a budget alert, and link billing in Firebase Console yourself before deploying. These services can incur charges.
10. Deploy the Firestore rules and indexes to the same Firebase project:

   ```powershell
   firebase deploy --project forgepoint-attendence --only firestore:rules,firestore:indexes
   ```

11. After you enable Blaze billing, deploy the background push Functions:

    ```powershell
    firebase deploy --project forgepoint-attendence --only functions
    ```

    Firebase CLI installs the dependencies in `functions/package.json` during deployment. Scheduled reminders use the factory timezone **Asia/Kolkata**.
12. Employee self-registration supports Email/Password and Google Authentication and does not send or require an email-verification link. Protect administrator access with the separate `isAdmin` custom claim.

## 2. Securely create the first administrator

Admin rights come from a Firebase Authentication **custom claim**, not a Firestore profile field or a hidden UI button. No public user can grant themself this role.

Employees can register themselves with their name, Gmail/email address, and password from the employee sign-in page. They get immediate employee access without an invitation or verification email. Admin privileges remain restricted to accounts with the trusted `isAdmin: true` custom claim; never grant that claim to an employee.

1. Create the administrator's email/password account in **Firebase Console → Authentication → Users → Add user**. Do not put a password in this project.
2. In Google Cloud Console for this project, create a narrowly scoped service account with permission to manage Firebase Authentication users (the Firebase Authentication Admin role). Download its JSON key to a private directory **outside** the website/project folder. Treat this file like a password; do not commit or upload it.
3. From PowerShell in `attendance-manager`, point the local Admin SDK script to that private file and grant the claim to the existing Firebase Auth account:

   ```powershell
   $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\private\firebase-admin.json"
   $env:FIREBASE_PROJECT_ID = "your-firebase-project-id"
   npm run set-admin -- admin@example.com grant
   Remove-Item Env:\GOOGLE_APPLICATION_CREDENTIALS
   Remove-Item Env:\FIREBASE_PROJECT_ID
   ```

   Replace the example email/project ID. The script only changes Auth custom claims; the credential is never served to the browser. To remove administrator access, use `npm run set-admin -- admin@example.com revoke`. The user must sign out and back in to refresh a changed claim.
4. Sign in as the administrator. Open **Settings** and create at least one shift, then configure factory working days. The application creates default factory settings on the first admin sign-in.
5. Employees create their own accounts from the employee sign-in page. Their profile is linked to their Firebase Auth UID and automatically assigned the first configured shift; admins can change employee details and assigned shifts in **Employees**.

Keep the service-account key out of source control and delete/revoke it when it is no longer needed. For a production environment, prefer short-lived Google credentials or a tightly managed bootstrap workstation over retaining a downloaded key.

## 3. Run locally

ES modules and Firebase require an HTTP origin; do not open `index.html` as a `file://` URL. Start a static server in this folder, for example:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000` (not `http://127.0.0.1:8000` unless `127.0.0.1` is also authorized in Firebase Authentication). VS Code Live Server is also suitable. The sign-in screen displays a setup notice until Firebase configuration is filled in.

Use factory-local time and timezone settings on the devices used for check-in and administrative summaries. Check-in/check-out timestamps themselves are generated by Firestore server timestamps.

## 4. Vercel deployment

1. Production site: <https://attendance-manager-gamma-five.vercel.app/>. To redeploy, link this project folder to Vercel and run `vercel --prod`.
2. `vercel.json` serves the static site from this folder and applies security headers. Its Content Security Policy allows Firebase Authentication's Google API script and the Google/Firebase sign-in frames; retain those origins if you customize the policy. Phone browsers use Firebase redirect sign-in to avoid popup cancellation; desktop browsers use a popup, with redirect as a fallback if the popup is blocked.
3. Add the site's `*.vercel.app` hostname to Firebase Authentication's authorized domains. Add a custom domain there too if you use one.
4. Open the deployed HTTPS URL, sign in as the administrator, create shifts, and complete the checklist below.
5. After changing Firestore rules/indexes, run the Firebase deploy command again from this directory.

Firebase client configuration is included in the static website by design. Protect your data with the deployed Firestore rules, restrict the web API key to the intended Firebase APIs and hosting domains where supported, and never deploy a service-account credential.

## Firestore data model

- `users/{authUid}` — employee profile and active state, created by the signed-in account on first login. An administrator can assign a manager role; managers can list only profiles from their assigned department. Nobody can delete a profile.
- `attendance/{uid_utcYear_utcMonth_utcDay}` — one server-timestamped check-in/out record per account and UTC calendar day, with a factory-local `workDate` and department snapshot. Rules match the record key and day components to `request.time`, require the effective shift, and reject duplicate creation, premature/duplicate checkout, and deletion. Employees can get only their own date-shaped record IDs, including missing records needed by check-in and correction flows. For older records without a department snapshot, managers query only the UIDs in their assigned department and the rules verify each employee's current department; no attendance rewrite is needed.
- `shifts/{shiftId}` — start/end, grace period, late/absence deadline and half-day hours. Authenticated users can read shifts; admins alone can edit.
- `leaveRequests/{requestId}` and `corrections/{requestId}` — employee-owned submissions; admins or managers assigned to the employee's department can review them. Managers cannot review their own requests. An approved correction is an audited overlay in reports/exports and never rewrites the original attendance document.
- `shiftSwaps/{requestId}` — date-specific request that must be accepted by the teammate and approved by an admin or non-participant department manager. Approval atomically creates two one-date `shiftAssignments/{uid_date}` records; conflicting assignments cannot be overwritten.
- `shiftAssignments/{uid_date}` — date-specific schedule overrides. Employees can get only their own date-shaped assignment IDs, including a missing assignment when there is no override for that date.
- `incidents/{incidentId}` — employee incident reports readable by the reporter, admins, and managers assigned to that department. Reports are append-only apart from a scoped resolution update.
- `emergencyContacts/{uid}` — private employee contact details readable by that employee and administrators, not managers or coworkers.
- `settings/factory` — working days and attendance settings. Authenticated users can read it. `settings/payroll` is administrator-only.
- `payrollProfiles/{uid_month}`, `deductions/{deductionId}`, and `payrollStatements/{uid_month}` — salary data is administrator-only except that employees can get only their own date-shaped statement IDs (including a missing statement) and read their own generated statements. Managers have no payroll access. Generated statements are immutable snapshots.
- `auditLogs/{logId}` — append-only administrative events. Admins can read all entries; managers can create scoped department entries but cannot read the log.
- `users/{uid}/pushTokens/{tokenId}` — device push tokens owned by each signed-in account.
- `users/{uid}/notifications/{notificationId}` — server-created leave updates and shift reminders; users can mark their own notices read.

Employees can query only their own requests and records, plus the limited same-department roster needed for shift swaps. Managers' reads and reviews are restricted to their admin-assigned department. Firestore rules enforce these boundaries at the database; changing browser code or calling Firestore directly does not grant access. Administrators are authorized by the Auth custom claim `isAdmin: true`, never by a client-editable user field.

Check-in and check-out use Firestore transactions, and the security rules reject duplicate check-ins and repeated check-outs for the same daily record.

### Attendance status and deadline behavior

- Present/late is derived from the server-recorded check-in and the assigned shift's start/grace period.
- Overtime begins only after both the scheduled shift end and the full scheduled shift duration from actual check-in, so making up a late arrival is not counted as overtime.
- A completed attendance record with less than the configured shift `halfDayHours` is shown as **Half day**.
- Missing check-ins are counted absent on the admin overview only after each employee's shift-specific absence deadline has passed. Absence is a computed summary, not a fabricated or permanently written attendance event.
- An approved leave covering the day is not counted as an absence.
- Date-specific shift assignments from approved swaps are used for attendance and absence calculations.
- Date filters, reminders, attendance dates and payroll use the factory timezone, Asia/Kolkata.
- Payroll CSV summarizes recorded workdays and completed shifts per employee. Positive overtime must be approved/rejected by an administrator; only approved minutes count in approved payroll totals. Pending and rejected minutes stay separate. The export is not a salary calculation or payroll authorization.

### Department management, corrections and payroll

- Assign a manager by editing an employee's **Role** in the administrator's Employees screen. Managers see only their assigned department's team, attendance, leave/correction inbox, incident log and shift swaps; they cannot change factory settings or access salary records or emergency contacts.
- Employees request one-day shift swaps with a teammate in the same department. The teammate accepts first; then an administrator or a different manager in that department reviews it. Existing assignments for either employee/date block a second swap.
- Approved attendance corrections are preserved as report overlays with original raw attendance unchanged. The review status, reviewer and timestamp remain on the request.
- Salary is an estimate from a monthly base amount prorated over scheduled factory workdays. Approved paid leave counts toward payable days; unpaid leave and absences do not. Only approved overtime is included, at the configured flat hourly rate (default ₹100/hour), and only approved deductions are subtracted.
- Statements are generated snapshots. Once generated, a statement is not silently replaced; review attendance, leave, overtime and deductions before generating. The estimate does not calculate tax, statutory contributions, or other legal/employer-specific rules.

### Notifications and installation

- Employees and admins can enable browser push from **Notifications** on each device. Leave submissions notify admins; leave decisions notify the employee; scheduled reminders cover shift start and shift end. While the app is open, leave changes arrive in real time and employee shift reminders appear in the inbox.
- Leave and shift updates appear in a live in-app inbox and are remembered on that device. Background push needs the VAPID public key, deployed Cloud Functions/rules, and Firebase Blaze billing. Until those setup steps are complete, phone notifications while the app is closed are not active.
- Use **Install app** from the workspace header to install where the browser supports it. On iPhone/iPad, open the site in Safari and tap **Share → Add to Home Screen**. Sign-in, Firestore data and push still require an internet connection.

## Employee check-in

Employees scan the company website QR code, sign in to their account, and use **Check in now** on their dashboard. The same site QR works for every employee; a separate station QR or camera scan is not required. They use **Check out** when their shift ends.

## Security rules testing

1. In Firebase Console, use **Firestore → Rules → Rules Playground** (or the Firestore Emulator in a separate test project) to simulate:
   - unauthenticated reads/writes: denied;
   - an employee reading their own profile/attendance: allowed;
   - an employee getting their own missing date-keyed attendance, shift-assignment, and payroll-statement documents: allowed; the same reads for another UID: denied;
   - an employee reading another UID's profile/attendance or listing all users: denied;
   - an employee editing roles, creating an invite, modifying a check-in time, checking out twice, or deleting attendance: denied;
   - an unauthenticated client creating or reading an employee profile: denied;
   - an Auth account with `isAdmin: true` listing employees, reviewing requests, and reading audit logs: allowed;
   - an ordinary employee attempting the same admin operations: denied.
2. Test both success and denial conditions against the **deployed** rules. The UI is not the security boundary.
3. Do not use production employee personal data in a public demo. `sample-data.json` uses reserved `.invalid` fake emails and is documentation only; it is not automatically seeded.

## Admin and employee testing checklist

- [ ] First administrator signs in after the custom claim has been set.
- [ ] Admin creates a day shift, sets grace/absence/half-day thresholds, and selects working days.
- [ ] A new employee creates an account with an email and password and enters the workspace without a verification email.
- [ ] An employee can access only their own profile and attendance; one employee cannot read another employee's records.
- [ ] Admin edits and deactivates/reactivates an employee; a deactivated employee cannot use attendance actions.
- [ ] Employee sees only their profile, check-in history, leave requests and correction requests.
- [ ] Employee check-in appears once; duplicate check-in is rejected.
- [ ] Check-out before check-in and a second check-out are rejected by Firestore rules.
- [ ] A late arrival follows the shift grace period; a short completed shift displays Half day.
- [ ] Admin overview does not report absence before the shift-specific deadline; approved leave is excluded.
- [ ] Admin reviews/rejects leave and correction requests; employee sees updated status.
- [ ] Admin filters a date/department report and exports the CSV.
- [ ] Admin approves/rejects overtime; payroll CSV separates approved, pending and rejected minutes.
- [ ] Department manager sees only assigned-team data and cannot review their own request or overtime.
- [ ] A shift swap requires teammate acceptance and manager/admin approval; assignments and check-in use the effective shift for the selected date.
- [ ] Approved attendance corrections appear in reports without changing raw attendance documents.
- [ ] Emergency contacts are visible only to the owner and administrators; incident reports are department-scoped.
- [ ] Admin reviews paid/unpaid leave, approved overtime and deductions before generating an immutable salary statement; employee can read only their own statement.
- [ ] Employee/admin enables notifications and receives leave updates.
- [ ] Shift-start/end reminders arrive after Firebase billing, VAPID, rules and Functions are configured.
- [ ] Install the PWA from a supported phone browser and open it from the home screen.
- [ ] Admin checks the append-only audit log after employee/settings/review actions.
- [ ] Employee scans the website QR, signs in, and checks in directly from their dashboard.
- [ ] Test access rules directly as both roles; do not infer security from hidden navigation.

## Free-tier notes and limits

- Firebase Authentication email/password, Firestore, and Vercel static hosting have no-cost tiers, each with quotas and product/region limitations that may change. Check current Firebase and Vercel pricing before launch. Firestore free quotas are finite (commonly 1 GiB stored data, daily read/write/delete quotas, and monthly outbound transfer); query pagination and avoid repeatedly loading large histories.
- Firestore rules and Auth custom claims are enforced without a paid web server. The one-time custom-claim bootstrap script uses a local Admin SDK credential, not a deployed backend.
- Vercel hosts the static app. Background push and scheduled reminders use Firebase Cloud Functions/Cloud Scheduler and require a billing-enabled project; charges depend on usage and current Google pricing.
- Trusted IP/location checks, scheduled absence writes, and server-side report generation need a trusted backend and may require a billing-enabled project. The website QR opens the sign-in page; it does not prove physical presence.
