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
├── service-worker.js          # PWA shell cache (v10) and Firebase background push
├── firebase-config-public.js  # Public Firebase config and optional showroom WhatsApp number
├── styles.css                 # Base responsive dashboard and portal styles
├── styles-3d.css              # Architectural 3D design system (Teal, Walnut, Brass)
├── firebase-config.js         # Firebase initialization
├── assets/                    # 3D furniture factory & showroom advertising photos
├── icons/                     # 3D logo emblem PNGs (aone-192.png, aone-512.png)
├── src/
│   ├── app.js                 # Admin, manager, and employee screens and workflows
│   ├── scene3d.js             # Zero-dependency WebGL 3D showroom, IST clock & ambient stage
│   ├── tilt3d.js              # Hardware-accelerated 3D perspective tilt & specular glare
│   ├── features.js            # Geofence, WhatsApp links, voice readout, lightbox & ID cards
│   └── firebase.js            # Firebase app, Auth and Firestore initialization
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
2. In **Authentication → Sign-in method**, enable **Google** and **Email/Password** with password sign-in. The app provides Google and Gmail/password sign-in; it does not send email verification or passwordless sign-in links. Phone OTP requires real SMS and is subject to Firebase billing, so it is not offered in this free-plan login flow. Do not enable public admin registration.
   The sign-in page's **Forgot password?** action sends Firebase's password-reset email for email/password accounts. Configure the password-reset email template and authorized domains under **Authentication**; Google-only accounts do not have an app password to reset.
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
7. In **Authentication → Settings → Authorized domains**, add `localhost` for local tests and `aonesharma.vercel.app` after deployment. If you browse locally using `127.0.0.1` instead of `localhost`, add `127.0.0.1` too. Enter hostnames only (no protocol, path or port); Firebase only accepts sign-ins from authorized domains.
8. In **Project settings → Cloud Messaging → Web configuration**, generate a Web Push key pair and copy its public key into `globalThis.aoneFirebaseVapidKey` in `firebase-config-public.js`. This VAPID public key is client configuration; never put a service-account key in the website.
9. Real phone SMS requires Firebase **Blaze** billing and is subject to project quotas and regional pricing. Background push and scheduled shift reminders also require Blaze billing and Cloud Functions APIs; scheduled work also uses Cloud Scheduler. Review current pricing and set a budget alert before enabling paid services.
10. Deploy the Firestore rules and indexes to the same Firebase project:

   ```powershell
   firebase deploy --project forgepoint-attendence --only firestore:rules,firestore:indexes
   ```

11. Deploy Cloud Functions only if you use background notifications or shift reminders:

    ```powershell
    firebase deploy --project forgepoint-attendence --only functions
    ```

### Removing non-admin accounts and linked employee data

The guarded cleanup utility at `functions/scripts/delete-non-admin-users.mjs` preserves Firebase users with the `isAdmin` custom claim and Firestore profiles with the `admin` role. It removes other login accounts and linked employee data, including attendance, leave/correction requests, incidents, shift swaps/assignments, emergency contacts, user notifications/push tokens, employee-created announcements, and audit entries directly associated with a removed account. Shared factory settings, shifts, and audit history authored by administrators are preserved. The utility refuses to continue unless it finds at least one Firebase Authentication account with the `isAdmin` custom claim.

This operation is irreversible. Use a trusted Firebase Admin credential on the local machine only; never paste or commit its JSON key. Keep the key outside the project folder, then run these commands in PowerShell:

```powershell
cd functions
$env:GOOGLE_APPLICATION_CREDENTIALS = "D:\secure\forgepoint-admin.json"
npm run delete-non-admin-users -- --dry-run
```

Review the dry-run counts. Only if they are correct, execute the deletion with both confirmations:

```powershell
npm run delete-non-admin-users -- --execute --confirm-project forgepoint-attendence --confirm-delete-non-admin-users
```

    Scheduled reminders use **Asia/Kolkata**.
12. Employee sign-in supports Google and Gmail/password without email verification links. Protect administrator access with the separate `isAdmin` custom claim.

## 2. Securely create the first administrator

Admin rights come from a Firebase Authentication **custom claim**, not a Firestore profile field or a hidden UI button. No public user can grant themself this role.

Employees can create an account from the sign-in page with Gmail/password or verify a phone number, then enter their name. They get employee access without an invitation. Phone and email sign-ins can be separate Firebase identities unless an administrator links them; employees should keep using the same method to avoid duplicate profiles. Admin privileges remain restricted to accounts with the trusted `isAdmin: true` custom claim; never grant that claim to an employee.

1. Create the administrator's user in **Firebase Console → Authentication → Users → Add user**. The console may require a bootstrap password; the app's sign-in screen does not request it.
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

   If the password is accepted but the workspace reports that no employee profile is linked, the account is not yet authorized as an administrator. Grant `isAdmin: true` to that exact Firebase Authentication email in the same project configured by `firebase-config-public.js`, then sign out and sign in again. Do not create an employee profile for the administrator account.

4. Sign in as the administrator. Open **Settings** and create at least one shift, then configure factory working days. The application creates default factory settings on the first admin sign-in.
5. Employees create their own Gmail/password accounts or verify a phone number from the sign-in page, then enter their name. Their profile is linked to their Firebase Auth UID and automatically assigned the first configured shift; admins can change employee details and assigned shifts in **Employees**.

Keep the service-account key out of source control and delete/revoke it when it is no longer needed. For a production environment, prefer short-lived Google credentials or a tightly managed bootstrap workstation over retaining a downloaded key.

## 3. Run locally

ES modules and Firebase require an HTTP origin; do not open `index.html` as a `file://` URL. Start a static server in this folder, for example:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000` (not `http://127.0.0.1:8000` unless `127.0.0.1` is also authorized in Firebase Authentication). VS Code Live Server is also suitable. The sign-in screen displays a setup notice until Firebase configuration is filled in.

Use factory-local time and timezone settings on the devices used for check-in and administrative summaries. Check-in/check-out timestamps themselves are generated by Firestore server timestamps.

## 4. Vercel deployment

1. Production site: <https://aonesharma.vercel.app/> (legacy alias: <https://attendance-manager-gamma-five.vercel.app/>). To redeploy, link this project folder to Vercel and run `vercel --prod`.
2. `vercel.json` serves the static site from this folder and applies security headers. Its Content Security Policy must allow Firebase Auth, Google's reCAPTCHA resources for phone OTP, and the Firebase Functions endpoint.
3. Add the site's `*.vercel.app` hostname to Firebase Authentication's authorized domains. Add a custom domain there too if you use one.
4. Open the deployed HTTPS URL, sign in as the administrator, create shifts, and complete the checklist below.
5. After changing Firestore rules/indexes, run the Firebase deploy command again from this directory.

Firebase client configuration is included in the static website by design. Protect your data with the deployed Firestore rules, restrict the web API key to the intended Firebase APIs and hosting domains where supported, and never deploy a service-account credential.

## Firestore data model

- `users/{authUid}` — employee profile and active state, created by the signed-in account on first login. An administrator can assign a manager role; managers can list only profiles from their assigned department. Nobody can delete a profile.
- `attendance/{uid_istYear_istMonth_istDay}` — one server-timestamped check-in/out record per account and **Asia/Kolkata (IST)** calendar day, with a factory-local `workDate` and department snapshot. Rules match the record key and day components to `request.time + 330m`, require the effective shift, and reject duplicate creation, premature/duplicate checkout, and deletion. Employees can get only their own date-shaped record IDs, including missing records needed by check-in and correction flows. For older records without a department snapshot, managers query only the UIDs in their assigned department and the rules verify each employee's current department; no attendance rewrite is needed.
- `advances/{advanceId}` — administrator-managed advance/kharch, bonus, and deduction ledger entries. Employees can read only their own entries; entries auto-fill the monthly salary slip form.
- `announcements/{announcementId}` — admin-created factory updates visible to active signed-in employees; only admins can post or delete announcements.
- `shifts/{shiftId}` — start/end, grace period, late/absence deadline and half-day hours. Authenticated users can read shifts; admins alone can edit.
- `leaveRequests/{requestId}` and `corrections/{requestId}` — employee-owned submissions; admins or managers assigned to the employee's department can review them. Managers cannot review their own requests. An approved correction is an audited overlay in reports/exports and never rewrites the original attendance document.
- `supportChats/{employeeUid}` and its `messages/{messageId}` subcollection — employee/admin support conversations. Employees can read and write only their own thread; admins can review the inbox and reply. Chat text and thread metadata are restricted by Firestore rules.
- `shiftSwaps/{requestId}` — date-specific request that must be accepted by the teammate and approved by an admin or non-participant department manager. Approval atomically creates two one-date `shiftAssignments/{uid_date}` records; conflicting assignments cannot be overwritten.
- `shiftAssignments/{uid_date}` — date-specific schedule overrides. Employees can get only their own date-shaped assignment IDs, including a missing assignment when there is no override for that date.
- `incidents/{incidentId}` — employee incident reports readable by the reporter, admins, and managers assigned to that department. Reports are append-only apart from a scoped resolution update.
- `emergencyContacts/{uid}` — private employee contact details readable by that employee and administrators, not managers or coworkers.
- `settings/factory` — working days, holiday/festival calendar, optional GPS geofence (informational Haversine distance badge), and company/WhatsApp/GST/signatory details used on salary slips and staff ID cards. Authenticated users can read it.
- `salarySlips/{uid_month}` — administrator-generated monthly salary records. Employees can read only their own slips; managers and other employees cannot access salary data.
- `auditLogs/{logId}` — append-only administrative events. Admins can read all entries; managers can create scoped department entries but cannot read the log.
- `users/{uid}/pushTokens/{tokenId}` — device push tokens owned by each signed-in account.
- `users/{uid}/notifications/{notificationId}` — server-created leave updates and shift reminders; users can mark their own notices read.

Employees can query only their own requests and records, plus the limited same-department roster needed for shift swaps. Managers' reads and reviews are restricted to their admin-assigned department. Firestore rules enforce these boundaries at the database; changing browser code or calling Firestore directly does not grant access. Administrators are authorized by the Auth custom claim `isAdmin: true`, never by a client-editable user field.

Check-in and check-out use Firestore transactions, and the security rules reject duplicate check-ins and repeated check-outs for the same daily record.

At check-in, the browser may request optional location permission. If granted, latitude, longitude and reported accuracy are saved on that attendance record; if permission is denied or unavailable, check-in still succeeds without location. Employees see their own location and authorized admins/managers can see team locations as a map link. This client-reported GPS is not proof of physical presence and can be inaccurate or spoofed. Selfie uploads are deferred; Firebase Storage requires enabling Blaze billing.

### Attendance status and deadline behavior

- Present/late is derived from the server-recorded check-in and the assigned shift's start/grace period.
- Overtime begins only after both the scheduled shift end and the full scheduled shift duration from actual check-in, so making up a late arrival is not counted as overtime.
- A completed attendance record with less than the configured shift `halfDayHours` is shown as **Half day**.
- Missing check-ins are counted absent on the admin overview only after each employee's shift-specific absence deadline has passed. Absence is a computed summary, not a fabricated or permanently written attendance event.
- An approved leave covering the day is not counted as an absence.
- Date-specific shift assignments from approved swaps are used for attendance and absence calculations.
- Date filters, reminders and attendance dates use the factory timezone, Asia/Kolkata.
- Positive overtime can be reviewed by an administrator or department manager in attendance reports. Approved overtime is included when an administrator generates a salary slip.

### Department management and corrections

- Assign a manager by editing an employee's **Role** in the administrator's Employees screen. Managers see only their assigned department's team, attendance, leave/correction inbox, incident log and shift swaps; they cannot change factory settings or access salary records or emergency contacts.
- Employees request one-day shift swaps with a teammate in the same department. The teammate accepts first; then an administrator or a different manager in that department reviews it. Existing assignments for either employee/date block a second swap.
- Approved attendance corrections are preserved as report overlays with original raw attendance unchanged. The review status, reviewer and timestamp remain on the request.

### Salary slips

- Administrators open **Salary slips**, select an employee and month, and enter basic salary, allowances, overtime rate, advance deduction and other deductions.
- Working days come from the factory setting. Present and leave days come from attendance and approved leave records.
- Paid leave remains payable. Unpaid leave and absences reduce salary at the configured per-working-day rate.
- Only overtime approved in the Attendance reports is included in the slip.
- The net payable amount is calculated by the website; no paid payroll service or external PDF provider is used.
- Every slip automatically displays the Aone Sharma Furniture name, new 3D emblem logo (`icons/aone-512.png`), configured address/phone/GSTIN, half-day/holiday counts, and signature lines. Unpaid leave, absences, and half-day differences are deducted **once** (no double deduction), and approved corrections are applied before calculation. Use **Print / PDF**, **WhatsApp** share, or **Export Payroll CSV** for Excel-ready monthly summaries.
- Printable dual-face **Employee ID Cards** (with the same 3D logo and portal QR code) are available from both **My profile** and the employee directory.
- Optional **Hindi / English voice readout** uses the browser's built-in Web Speech API on check-in and check-out (free, toggleable on the employee dashboard).
- The sign-in pages include an interactive **WebGL 3D furniture showroom** with live material finish swatches (**Teal Velvet**, **Ivory Linen**, **Royal Brass**, **Dark Walnut**) and a clickable **3D Factory & Showroom gallery** with full-screen lightbox and WhatsApp quote link.
- Employees can open only their own monthly salary slips. Managers and ordinary employees cannot read other salary records.

### Notifications and installation

- Employees and admins can enable browser push from **Notifications** on each device. Leave submissions notify admins; leave decisions notify the employee; scheduled reminders cover shift start and shift end. While the app is open, leave changes arrive in real time and employee shift reminders appear in the inbox.
- Leave and shift updates appear in a live in-app inbox and are remembered on that device. Background push needs the VAPID public key, deployed Cloud Functions/rules, and Firebase Blaze billing. Until those setup steps are complete, phone notifications while the app is closed are not active.
- Use **Install app** from the workspace header to install where the browser supports it. On iPhone/iPad, open the site in Safari and tap **Share → Add to Home Screen**. Sign-in, Firestore data and push still require an internet connection.

## Employee check-in

Employees scan the company website QR code, sign in to their account, and use **Check in now** on their dashboard. The same site QR works for every employee; a separate station QR is not required. They may allow location sharing for an optional check-in location record, or deny it and continue without location. They use **Check out** when their shift ends.

## Security rules testing

1. In Firebase Console, use **Firestore → Rules → Rules Playground** (or the Firestore Emulator in a separate test project) to simulate:
   - unauthenticated reads/writes: denied;
   - an employee reading their own profile/attendance: allowed;
   - an employee getting their own missing date-keyed attendance and shift-assignment documents: allowed; the same reads for another UID: denied;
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
- [ ] A new employee signs up with Gmail/password and enters the workspace without an email verification link.
- [ ] An existing employee signs in using Gmail/password or Google and retains their UID and admin claim.
- [ ] An employee can access only their own profile and attendance; one employee cannot read another employee's records.
- [ ] Admin edits and deactivates/reactivates an employee; a deactivated employee cannot use attendance actions.
- [ ] Employee monthly attendance calendar shows present, late, approved leave, absent, and non-working days correctly.
- [ ] Admin/manager monthly totals reflect team attendance, approved leave workdays and recorded overtime.
- [ ] Employees can read announcements; only admins can publish or delete them.
- [ ] Check-in works when location is denied and stores valid coordinates only when permission is granted.
- [ ] Dark mode remains selected after refresh; directory filters compose with search and employee status.
- [ ] Employee sees only their profile, check-in history, leave requests and correction requests.
- [ ] Employee check-in appears once; duplicate check-in is rejected.
- [ ] Check-out before check-in and a second check-out are rejected by Firestore rules.
- [ ] A late arrival follows the shift grace period; a short completed shift displays Half day.
- [ ] Admin overview does not report absence before the shift-specific deadline; approved leave is excluded.
- [ ] Admin reviews/rejects leave and correction requests; employee sees updated status.
- [ ] Admin filters a date/department report and exports the CSV.
- [ ] Admin or department manager reviews overtime in attendance reports.
- [ ] Department manager sees only assigned-team data and cannot review their own request or overtime.
- [ ] A shift swap requires teammate acceptance and manager/admin approval; assignments and check-in use the effective shift for the selected date.
- [ ] Approved attendance corrections appear in reports without changing raw attendance documents.
- [ ] Emergency contacts are visible only to the owner and administrators; incident reports are department-scoped.
- [ ] Employee/admin enables notifications and receives leave updates.
- [ ] Shift-start/end reminders arrive after Firebase billing, VAPID, rules and Functions are configured.
- [ ] Install the PWA from a supported phone browser and open it from the home screen.
- [ ] Admin checks the append-only audit log after employee/settings/review actions.
- [ ] Employee scans the website QR, signs in, and checks in directly from their dashboard.
- [ ] Test access rules directly as both roles; do not infer security from hidden navigation.

## Free-tier notes and limits

- Firebase Authentication, Firestore, and Vercel static hosting have quotas and product/region limitations that may change. Real phone SMS requires Blaze billing and may incur charges; review Firebase's current SMS quota and pricing before launch. Firebase Authentication test phone numbers can be used to test without sending real SMS. Email-link sign-in uses Firebase Auth. Firestore free quotas are finite (commonly 1 GiB stored data, daily read/write/delete quotas, and monthly outbound transfer); query pagination and avoid repeatedly loading large histories.
- Firestore rules and Auth custom claims are enforced without a paid web server. The one-time custom-claim bootstrap script uses a local Admin SDK credential, not a deployed backend.
- Vercel hosts the static app. Background push and scheduled reminders use Firebase Cloud Functions/Cloud Scheduler and require a billing-enabled project; charges depend on usage and current Google pricing.
- Trusted IP/location checks, scheduled absence writes, and server-side report generation need a trusted backend and may require a billing-enabled project. The website QR opens the sign-in page; it does not prove physical presence.
