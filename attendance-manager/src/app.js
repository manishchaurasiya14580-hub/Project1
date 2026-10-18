import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  startAfter,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getMessaging, getToken, isSupported, onMessage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";
import { app, auth, db, firebaseVapidKey, isFirebaseConfigured } from "./firebase.js";

const appRoot = document.querySelector("#app");
const toastRoot = document.querySelector("#toast-root");
const LANGUAGE_KEY = "forgepoint-language";
const state = {
  user: null, profile: null, admin: false, manager: false, page: "overview",
  employees: [], shifts: [], attendance: [], leaves: [], corrections: [],
  incidents: [], shiftSwaps: [], emergencyContacts: [], effectiveShiftId: "",
  shiftAssignments: [],
  notifications: [], liveNotifications: [], notificationPushEnabled: false, notificationPermission: "default",
  notificationSetupError: "",
  settings: null, auditLogs: [], busy: false, authFlow: false, workspaceRetrying: false,
  checkInPending: false, checkOutPending: false,
  language: localStorage.getItem(LANGUAGE_KEY) === "hi" ? "hi" : "en",
  authView: "login", authMessage: ""
};
let notificationsUnsubscribe = null;
let notificationsListenerUid = "";
let leaveUpdatesUnsubscribe = null;
let leaveUpdatesListenerKey = "";
let foregroundMessageUnsubscribe = null;
let appServiceWorkerRegistration = null;
let appServiceWorkerError = "";
let deferredInstallPrompt = null;
let shiftReminderTimer = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  updateInstallButton();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
    .then((registration) => { appServiceWorkerRegistration = registration; })
    .catch((error) => {
      appServiceWorkerError = errorMessage(error);
      console.error("Attendance app service worker registration failed.", error);
    });
}
const hindiTranslations = {
  "Starting Aone Sharma Furniture…": "Aone Sharma Furniture शुरू हो रहा है…",
  "Welcome to your": "आपके",
  "workplace.": "कार्यस्थल में स्वागत है।",
  "FURNITURE CRAFT · TEAM ATTENDANCE": "फर्नीचर निर्माण · टीम उपस्थिति",
  "Sign in to securely access your attendance workspace.": "अपने उपस्थिति कार्यक्षेत्र में सुरक्षित रूप से साइन इन करें।",
  "Firebase setup required.": "Firebase सेटअप आवश्यक है।",
  "Copy your Firebase web app settings into": "साइन इन करने से पहले अपनी Firebase वेब ऐप सेटिंग यहाँ डालें:",
  "Email address": "ईमेल पता",
  "Password": "पासवर्ड",
  "Enter your password": "अपना पासवर्ड दर्ज करें",
  "Sign in": "साइन इन करें",
  "OR": "या",
  "Continue with Google": "Google से जारी रखें",
  "Google sign-in was cancelled.": "Google साइन-इन रद्द कर दिया गया।",
  "Google sign-in popup was blocked. Allow popups for this site and try again.": "Google साइन-इन पॉप-अप ब्लॉक हो गया। इस साइट के लिए पॉप-अप की अनुमति देकर फिर कोशिश करें।",
  "This email already has an account with another sign-in method. Sign in using that method instead.": "इस ईमेल का खाता किसी अन्य तरीके से पहले से मौजूद है। उसी तरीके से साइन इन करें।",
  "Google sign-in is not enabled yet. Ask the administrator to enable it in Firebase Authentication.": "Google साइन-इन अभी चालू नहीं है। व्यवस्थापक से Firebase Authentication में इसे चालू करने को कहें।",
  "This website's domain is not authorized for sign-in. Ask the administrator to add it in Firebase Authentication settings.": "इस वेबसाइट का डोमेन साइन-इन के लिए अधिकृत नहीं है। व्यवस्थापक से इसे Firebase Authentication सेटिंग में जोड़ने को कहें।",
  "Google sign-in could not reach Firebase. Check your internet connection and try again.": "Google साइन-इन Firebase से संपर्क नहीं कर पाया। इंटरनेट कनेक्शन जाँचकर फिर कोशिश करें।",
  "Notifications": "सूचनाएँ",
  "Your notifications": "आपकी सूचनाएँ",
  "Enable phone notifications": "फोन सूचनाएँ चालू करें",
  "Turn off this device": "इस डिवाइस पर बंद करें",
  "Notifications are enabled on this device.": "इस डिवाइस पर सूचनाएँ चालू हैं।",
  "Notifications are blocked in browser settings.": "ब्राउज़र सेटिंग में सूचनाएँ ब्लॉक हैं।",
  "Enable notifications to receive shift reminders and leave updates.": "शिफ़्ट रिमाइंडर और छुट्टी अपडेट पाने के लिए सूचनाएँ चालू करें।",
  "No notifications yet.": "अभी कोई सूचना नहीं है।",
  "Mark read": "पढ़ लिया",
  "Enable browser notifications first.": "पहले ब्राउज़र सूचनाएँ चालू करें।",
  "Set up Firebase Web Push key before enabling notifications.": "सूचनाएँ चालू करने से पहले Firebase Web Push key सेट करें।",
  "Push notifications are not supported by this browser.": "इस ब्राउज़र में पुश सूचनाएँ समर्थित नहीं हैं।",
  "Notifications enabled on this device.": "इस डिवाइस पर सूचनाएँ चालू हो गई हैं।",
  "Notifications disabled for this device.": "इस डिवाइस के लिए सूचनाएँ बंद कर दी गई हैं।",
  "Phone notifications": "फोन सूचनाएँ",
  "Background shift reminders use the factory timezone Asia/Kolkata. Notifications require browser permission and an internet connection.": "बैकग्राउंड शिफ़्ट रिमाइंडर फैक्टरी के Asia/Kolkata समय क्षेत्र का उपयोग करते हैं। सूचनाओं के लिए ब्राउज़र अनुमति और इंटरनेट ज़रूरी है।",
  "Shift reminders work while you are signed in with the app open. Phone alerts while it is closed need the Firebase push setup shown below.": "शिफ़्ट रिमाइंडर तभी चलते हैं जब आप साइन इन हों और ऐप खुला हो। ऐप बंद होने पर फोन अलर्ट के लिए नीचे दिया Firebase push सेटअप ज़रूरी है।",
  "Push setup is not finished: the administrator must add the Firebase Web Push key in": "पुश सेटअप अधूरा है: व्यवस्थापक को Firebase Web Push key यहाँ जोड़नी होगी:",
  "then deploy Firebase Functions and Firestore rules.": "इसके बाद Firebase Functions और Firestore rules deploy करें।",
  "Leave request updates and shift start/end reminders.": "छुट्टी अनुरोध अपडेट और शिफ़्ट शुरू/समाप्ति रिमाइंडर।",
  "Recent updates": "हाल के अपडेट",
  "unread": "बिना पढ़ी",
  "Leave updates and shift reminders will appear here.": "छुट्टी अपडेट और शिफ़्ट रिमाइंडर यहाँ दिखेंगे।",
  "Install to your phone": "अपने फोन में इंस्टॉल करें",
  "To install, open your browser menu and choose Add to Home screen or Install app.": "इंस्टॉल करने के लिए ब्राउज़र मेनू खोलें और होम स्क्रीन पर जोड़ें या ऐप इंस्टॉल करें चुनें।",
  "Install app": "ऐप इंस्टॉल करें",
  "New employees can register here with their Gmail and password, or continue with Google. No invitation or email link is required.": "नए कर्मचारी यहाँ Gmail और पासवर्ड या Google से पंजीकरण कर सकते हैं। किसी निमंत्रण या ईमेल लिंक की आवश्यकता नहीं है।",
  "EMPLOYEE ACCOUNT": "कर्मचारी खाता",
  "New employee?": "नए कर्मचारी हैं?",
  "Activate your invited account": "आमंत्रित खाता सक्रिय करें",
  "Create your employee account": "अपना कर्मचारी खाता बनाएँ",
  "New employees can register here with their Gmail and password. No invitation or email link is required.": "नए कर्मचारी यहाँ अपने Gmail और पासवर्ड से पंजीकरण कर सकते हैं। किसी निमंत्रण या ईमेल लिंक की आवश्यकता नहीं है।",
  "Create your": "अपना",
  "Register with your Gmail address and password. Your account is available immediately.": "अपने Gmail पते और पासवर्ड से पंजीकरण करें। आपका खाता तुरंत इस्तेमाल के लिए तैयार हो जाएगा।",
  "Gmail address": "Gmail पता",
  "No invitation or email-verification link is required.": "किसी निमंत्रण या ईमेल सत्यापन लिंक की आवश्यकता नहीं है।",
  "Create employee account": "कर्मचारी खाता बनाएँ",
  "Employees can now create their own account from the sign-in page.": "कर्मचारी अब साइन-इन पेज से अपना खाता स्वयं बना सकते हैं।",
  "Already have an account?": "पहले से खाता है?",
  "Register & continue": "पंजीकरण करें और आगे बढ़ें",
  "Your account will be ready immediately. You can sign in with this email and password next time.": "आपका खाता तुरंत तैयार हो जाएगा। अगली बार इसी ईमेल और पासवर्ड से साइन इन करें।",
  "Account created, but setup failed:": "खाता बन गया, लेकिन सेटअप पूरा नहीं हुआ:",
  "Sign in to finish setup.": "सेटअप पूरा करने के लिए साइन इन करें।",
  "No shift is configured yet. Ask the administrator to add a shift before checking in.": "अभी कोई शिफ़्ट निर्धारित नहीं है। चेक-इन से पहले व्यवस्थापक से शिफ़्ट जोड़ने को कहें।",
  "Protected by Firebase Authentication and Firestore security rules": "Firebase Authentication और Firestore सुरक्षा नियमों द्वारा सुरक्षित",
  "AONE SHARMA FURNITURE · TEAM PORTAL": "Aone Sharma Furniture · टीम पोर्टल",
  "Crafted with care.": "सलीके से बनाया गया।",
  "Built by our people.": "हमारी टीम द्वारा बनाया गया।",
  "Every shift matters.": "हर शिफ़्ट महत्वपूर्ण है।",
  "Clear records.": "स्पष्ट रिकॉर्ड।",
  "Reliable shifts.": "भरोसेमंद शिफ़्ट।",
  "Better operations.": "बेहतर संचालन।",
  "ATTENDANCE MANAGEMENT · 01": "उपस्थिति प्रबंधन · 01",
  "EMPLOYEE ACCOUNT ACTIVATION": "कर्मचारी खाता सक्रिय करना",
  "Set up your": "अपना",
  "account.": "खाता सेट करें।",
  "Your administrator must add your email before you can register.": "पंजीकरण से पहले आपके व्यवस्थापक को आपका ईमेल जोड़ना होगा।",
  "Invited work email": "आमंत्रित कार्य ईमेल",
  "Create password": "पासवर्ड बनाएँ",
  "Activate account": "खाता सक्रिय करें",
  "Back to sign in": "साइन इन पर वापस जाएँ",
  "Only administrator-approved email addresses can activate an employee account.": "केवल व्यवस्थापक द्वारा स्वीकृत ईमेल से कर्मचारी खाता सक्रिय किया जा सकता है।",
  "YOUR WORKDAY, MADE SIMPLE": "आपका कार्यदिवस, आसान",
  "Check in.": "चेक-इन करें।",
  "Stay informed.": "जानकारी रखें।",
  "Get home on time.": "समय पर घर पहुँचें।",
  "EMPLOYEE PORTAL · 02": "कर्मचारी पोर्टल · 02",
  "Please wait…": "कृपया प्रतीक्षा करें…",
  "Loading your secure workspace…": "आपका सुरक्षित कार्यक्षेत्र लोड हो रहा है…",
  "Overview": "अवलोकन",
  "Employees": "कर्मचारी",
  "Attendance": "उपस्थिति",
  "Requests": "अनुरोध",
  "Settings": "सेटिंग्स",
  "My overview": "मेरा अवलोकन",
  "My attendance": "मेरी उपस्थिति",
  "My requests": "मेरे अनुरोध",
  "My profile": "मेरी प्रोफ़ाइल",
  "WORKSPACE": "कार्यक्षेत्र",
  "Main navigation": "मुख्य नेविगेशन",
  "Need a hand?": "मदद चाहिए?",
  "Contact your factory administrator for account or attendance help.": "खाते या उपस्थिति में मदद के लिए अपने फ़ैक्टरी व्यवस्थापक से संपर्क करें।",
  "Sign out": "साइन आउट",
  "SECURE WORKSPACE": "सुरक्षित कार्यक्षेत्र",
  "System operational": "सिस्टम चालू है",
  "Administrator": "व्यवस्थापक",
  "Employee": "कर्मचारी",
  "Built for safer, simpler shift management": "सुरक्षित और आसान शिफ़्ट प्रबंधन के लिए बनाया गया",
  "FACTORY OVERVIEW": "फ़ैक्टरी अवलोकन",
  "Good morning,": "सुप्रभात,",
  "Daily workforce snapshot": "आज की टीम का सारांश",
  "View reports": "रिपोर्ट देखें",
  "Active employees": "सक्रिय कर्मचारी",
  "On today's roster": "आज की ड्यूटी सूची में",
  "Present today": "आज उपस्थित",
  "Absent today": "आज अनुपस्थित",
  "Absence deadline not reached": "अनुपस्थिति की समय-सीमा पूरी नहीं हुई",
  "After shift attendance deadline": "शिफ़्ट की उपस्थिति समय-सीमा के बाद",
  "Late arrivals": "देर से पहुँचे",
  "Overtime": "ओवरटाइम",
  "OVERTIME": "ओवरटाइम",
  "Overtime today": "आज का ओवरटाइम",
  "Overtime recorded:": "दर्ज ओवरटाइम:",
  "After scheduled shift end": "निर्धारित शिफ़्ट समाप्ति के बाद",
  "Overtime is calculated automatically for minutes after the assigned shift's scheduled end.": "निर्धारित शिफ़्ट समाप्त होने के बाद के समय को ओवरटाइम के रूप में अपने-आप गिना जाता है।",
  "Recorded overtime:": "दर्ज ओवरटाइम:",
  "None": "कोई ओवरटाइम नहीं",
  "Your latest recorded workdays": "आपके हाल के दर्ज कार्यदिवस",
  "Full history →": "पूरा इतिहास →",
  "Your check-in time is recorded securely by Firebase.": "आपका चेक-इन समय Firebase में सुरक्षित रूप से दर्ज होता है।",
  "Beyond shift grace period": "शिफ़्ट की छूट अवधि के बाद",
  "On leave": "अवकाश पर",
  "Approved for today": "आज के लिए स्वीकृत",
  "Today's attendance": "आज की उपस्थिति",
  "Check-in status across the factory": "पूरी फ़ैक्टरी में चेक-इन स्थिति",
  "EMPLOYEE": "कर्मचारी",
  "DEPARTMENT": "विभाग",
  "CHECK IN": "चेक-इन",
  "STATUS": "स्थिति",
  "No check-ins yet": "अभी तक कोई चेक-इन नहीं",
  "Employee check-ins will appear here as they arrive.": "कर्मचारियों के आने पर उनके चेक-इन यहाँ दिखेंगे।",
  "View attendance report": "उपस्थिति रिपोर्ट देखें",
  "Shift pulse": "शिफ़्ट गतिविधि",
  "Attendance activity over the last 7 days": "पिछले 7 दिनों की उपस्थिति गतिविधि",
  "Checked in": "चेक-इन किया",
  "Daily check-in count": "दैनिक चेक-इन संख्या",
  "Active shifts": "सक्रिय शिफ़्ट",
  "Quick actions": "त्वरित कार्य",
  "Keep your team moving": "अपनी टीम का काम जारी रखें",
  "Add employee": "कर्मचारी जोड़ें",
  "Invite a team member": "टीम सदस्य को आमंत्रित करें",
  "Review requests": "अनुरोधों की समीक्षा करें",
  "pending leave requests": "लंबित अवकाश अनुरोध",
  "Factory settings": "फ़ैक्टरी सेटिंग्स",
  "Shifts and working days": "शिफ़्ट और कार्यदिवस",
  "EMPLOYEE WORKSPACE": "कर्मचारी कार्यक्षेत्र",
  "YOUR SHIFT TODAY": "आज की आपकी शिफ़्ट",
  "Shift not assigned": "शिफ़्ट निर्धारित नहीं है",
  "Contact your administrator to configure your shift.": "अपनी शिफ़्ट तय करवाने के लिए व्यवस्थापक से संपर्क करें।",
  "Attendance this month": "इस महीने की उपस्थिति",
  "Recorded work days": "दर्ज कार्यदिवस",
  "Based on your shift grace period": "आपकी शिफ़्ट की छूट अवधि के आधार पर",
  "Approved leave": "स्वीकृत अवकाश",
  "Approved requests": "स्वीकृत अनुरोध",
  "Record your arrival and departure for today's shift.": "आज की शिफ़्ट के लिए आने और जाने का समय दर्ज करें।",
  "Not checked in": "चेक-इन नहीं किया",
  "CHECK OUT": "चेक-आउट",
  "SHIFT": "शिफ़्ट",
  "Check in now": "अभी चेक-इन करें",
  "Check out": "चेक-आउट करें",
  "You have already checked in today.": "आज आपका चेक-इन पहले ही दर्ज हो चुका है।",
  "You have already checked out today.": "आज आपका चेक-आउट पहले ही दर्ज हो चुका है।",
  "Check in here with the button; no station QR scan is needed.": "यहाँ बटन दबाकर चेक-इन करें; स्टेशन QR स्कैन करने की ज़रूरत नहीं है।",
  "Late check-in recorded.": "देर से चेक-इन दर्ज हुआ।",
  "Your attendance for today is complete.": "आज की आपकी उपस्थिति पूरी हो गई है।",
  "PERSONAL RECORD": "व्यक्तिगत रिकॉर्ड",
  "A clear view of your recorded shifts and arrival times.": "आपकी दर्ज शिफ़्ट और आने के समय का स्पष्ट विवरण।",
  "MONTH": "महीना",
  "Recorded days": "दर्ज दिन",
  "This month": "इस महीने",
  "WORK DATE": "कार्य तिथि",
  "WORK DATE": "कार्य तिथि",
  "CHECK OUT": "चेक-आउट",
  "No attendance records": "उपस्थिति रिकॉर्ड उपलब्ध नहीं",
  "Attendance records will show here after a check-in.": "चेक-इन के बाद उपस्थिति रिकॉर्ड यहाँ दिखेंगे।",
  "YOUR DETAILS": "आपका विवरण",
  "Your employee information is managed by your factory administrator.": "आपके कर्मचारी विवरण का प्रबंधन फ़ैक्टरी व्यवस्थापक करते हैं।",
  "Active": "सक्रिय",
  "Inactive": "निष्क्रिय",
  "EMPLOYEE ID": "कर्मचारी आईडी",
  "WORK EMAIL": "कार्य ईमेल",
  "SHIFT": "शिफ़्ट",
  "JOINING DATE": "नियुक्ति तिथि",
  "PEOPLE DIRECTORY": "कर्मचारी सूची",
  "Manage employee records and invite factory staff.": "कर्मचारी रिकॉर्ड प्रबंधित करें और फ़ैक्टरी स्टाफ़ को आमंत्रित करें।",
  "Search name, ID, department…": "नाम, आईडी या विभाग खोजें…",
  "Employee status": "कर्मचारी स्थिति",
  "Active employees (": "सक्रिय कर्मचारी (",
  "Inactive employees": "निष्क्रिय कर्मचारी",
  "All employees": "सभी कर्मचारी",
  "DESIGNATION": "पद",
  "JOINED": "नियुक्ति",
  "Edit": "बदलें",
  "Deactivate": "निष्क्रिय करें",
  "Activate": "सक्रिय करें",
  "Invited": "आमंत्रित",
  "No employees found": "कोई कर्मचारी नहीं मिला",
  "New employees can create an account from the sign-in page.": "नए कर्मचारी साइन-इन पेज से अपना खाता बना सकते हैं।",
  "NEW TEAM MEMBER": "नया टीम सदस्य",
  "Invite employee": "कर्मचारी को आमंत्रित करें",
  "An invitation is tied to this email. The employee sets their own password during activation.": "निमंत्रण इस ईमेल से जुड़ा है। कर्मचारी सक्रिय करते समय अपना पासवर्ड बनाएँगे।",
  "Full name": "पूरा नाम",
  "Work email": "कार्य ईमेल",
  "Employee ID": "कर्मचारी आईडी",
  "Department": "विभाग",
  "Designation": "पद",
  "Shift": "शिफ़्ट",
  "Joining date": "नियुक्ति तिथि",
  "Create a shift in Settings before inviting employees.": "कर्मचारियों को आमंत्रित करने से पहले सेटिंग्स में शिफ़्ट बनाएँ।",
  "Cancel": "रद्द करें",
  "Create invitation": "निमंत्रण बनाएँ",
  "ATTENDANCE INSIGHTS": "उपस्थिति विश्लेषण",
  "Attendance reports": "उपस्थिति रिपोर्ट",
  "Review, filter and export attendance records.": "उपस्थिति रिकॉर्ड देखें, फ़िल्टर करें और निर्यात करें।",
  "Export CSV": "CSV निर्यात करें",
  "From": "से",
  "To": "तक",
  "All departments": "सभी विभाग",
  "Apply filters": "फ़िल्टर लागू करें",
  "TEAM INBOX": "टीम इनबॉक्स",
  "YOUR REQUESTS": "आपके अनुरोध",
  "Leave & corrections": "अवकाश और सुधार",
  "Review employee leave and attendance correction requests.": "कर्मचारी अवकाश और उपस्थिति सुधार अनुरोधों की समीक्षा करें।",
  "Request time off or ask for an attendance record correction.": "अवकाश का अनुरोध करें या उपस्थिति रिकॉर्ड में सुधार माँगें।",
  "Request leave": "अवकाश का अनुरोध करें",
  "Send a request to your administrator for approval.": "स्वीकृति के लिए व्यवस्थापक को अनुरोध भेजें।",
  "Leave type": "अवकाश का प्रकार",
  "Annual leave": "वार्षिक अवकाश",
  "Sick leave": "बीमारी का अवकाश",
  "Personal leave": "व्यक्तिगत अवकाश",
  "Unpaid leave": "बिना वेतन का अवकाश",
  "From": "से",
  "To": "तक",
  "Reason": "कारण",
  "Submit leave request": "अवकाश अनुरोध भेजें",
  "Correct attendance": "उपस्थिति सुधारें",
  "Submit a correction request; records are never silently overwritten.": "सुधार अनुरोध भेजें; रिकॉर्ड बिना सूचना के नहीं बदले जाते।",
  "Attendance date": "उपस्थिति तिथि",
  "Requested check-in": "अनुरोधित चेक-इन",
  "Requested check-out": "अनुरोधित चेक-आउट",
  "Submit correction": "सुधार अनुरोध भेजें",
  "Leave requests": "अवकाश अनुरोध",
  "Requests from factory employees": "फ़ैक्टरी कर्मचारियों के अनुरोध",
  "Your submitted leave requests": "आपके भेजे गए अवकाश अनुरोध",
  "No leave requests": "कोई अवकाश अनुरोध नहीं",
  "New employee requests will appear here.": "कर्मचारियों के नए अनुरोध यहाँ दिखेंगे।",
  "Your leave requests will appear here.": "आपके अवकाश अनुरोध यहाँ दिखेंगे।",
  "Attendance corrections": "उपस्थिति सुधार",
  "Review employee correction requests": "कर्मचारी सुधार अनुरोधों की समीक्षा करें",
  "Your submitted correction requests": "आपके भेजे गए सुधार अनुरोध",
  "No correction requests": "कोई सुधार अनुरोध नहीं",
  "Correction requests will appear here.": "सुधार अनुरोध यहाँ दिखेंगे।",
  "Leave request": "अवकाश अनुरोध",
  "Attendance correction": "उपस्थिति सुधार",
  "Submitted": "जमा किया",
  "just now": "अभी-अभी",
  "Reject": "अस्वीकार करें",
  "Approve": "स्वीकृत करें",
  "FACTORY CONFIGURATION": "फ़ैक्टरी कॉन्फ़िगरेशन",
  "Configure shifts and working days.": "शिफ़्ट और कार्यदिवस कॉन्फ़िगर करें।",
  "Factory working days": "फ़ैक्टरी के कार्यदिवस",
  "Select the days your factory normally operates.": "वे दिन चुनें जिनमें फ़ैक्टरी सामान्यतः चलती है।",
  "Sunday": "रविवार",
  "Monday": "सोमवार",
  "Tuesday": "मंगलवार",
  "Wednesday": "बुधवार",
  "Thursday": "गुरुवार",
  "Friday": "शुक्रवार",
  "Saturday": "शनिवार",
  "Save working days": "कार्यदिवस सहेजें",
  "Shift schedule": "शिफ़्ट समय-सारणी",
  "Grace periods and absence deadlines determine the daily status summary.": "छूट अवधि और अनुपस्थिति की समय-सीमा दैनिक स्थिति तय करती है।",
  "Add shift": "शिफ़्ट जोड़ें",
  "No shifts configured": "कोई शिफ़्ट कॉन्फ़िगर नहीं",
  "Add the factory's first shift to get started.": "शुरू करने के लिए फ़ैक्टरी की पहली शिफ़्ट जोड़ें।",
  "Absence after": "अनुपस्थिति",
  "Administrative audit log": "व्यवस्थापक गतिविधि लॉग",
  "Recent configuration and employee-management actions.": "हाल की कॉन्फ़िगरेशन और कर्मचारी प्रबंधन गतिविधियाँ।",
  "TIME": "समय",
  "ADMINISTRATOR UID": "व्यवस्थापक UID",
  "ACTION": "कार्य",
  "RECORD": "रिकॉर्ड",
  "Just now": "अभी",
  "No administrative activity": "कोई व्यवस्थापक गतिविधि नहीं",
  "Important actions will be recorded here.": "महत्वपूर्ण गतिविधियाँ यहाँ दर्ज होंगी।",
  "Attendance records": "उपस्थिति रिकॉर्ड",
  "Selected date range": "चुनी गई तारीख़ सीमा",
  "Late check-ins": "देर से चेक-इन",
  "Active workforce": "सक्रिय कर्मचारी",
  "Current active roster": "वर्तमान सक्रिय कर्मचारी सूची",
  "Attendance details": "उपस्थिति विवरण",
  "date": "तिथि",
  "employeeId": "कर्मचारी आईडी",
  "fullName": "पूरा नाम",
  "department": "विभाग",
  "designation": "पद",
  "shift": "शिफ़्ट",
  "checkIn": "चेक-इन",
  "checkOut": "चेक-आउट",
  "status": "स्थिति",
  "Present": "उपस्थित",
  "Absent": "अनुपस्थित",
  "Late": "देर से",
  "Complete": "पूर्ण",
  "Half day": "आधा दिन",
  "Pending": "लंबित",
  "Approved": "स्वीकृत",
  "Rejected": "अस्वीकृत",
  "Something went wrong. Please try again.": "कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।",
  "Email or password is incorrect.": "ईमेल या पासवर्ड गलत है।",
  "An account already exists for this email.": "इस ईमेल से खाता पहले से मौजूद है।",
  "Choose a password with at least 6 characters.": "कम से कम 6 अक्षरों का पासवर्ड चुनें।",
  "Too many attempts. Wait a little and try again.": "कई बार कोशिश की गई। थोड़ी देर बाद फिर प्रयास करें।",
  "You do not have permission to perform that action.": "आपको यह कार्य करने की अनुमति नहीं है।",
  "Verify your work email using the link we sent. Then sign in again to activate your account.": "अपने कार्य ईमेल पर भेजे गए लिंक से सत्यापन करें। फिर खाता सक्रिय करने के लिए दोबारा साइन इन करें।",
  "We sent a verification link to your email. Verify it, then sign in to activate your invited employee account.": "आपके ईमेल पर सत्यापन लिंक भेजा है। आमंत्रित कर्मचारी खाता सक्रिय करने के लिए लिंक सत्यापित करके साइन इन करें।",
  "The leave end date must be on or after the start date.": "अवकाश की अंतिम तिथि, प्रारंभ तिथि के बराबर या उसके बाद होनी चाहिए।",
  "Select at least one factory working day.": "फ़ैक्टरी का कम से कम एक कार्यदिवस चुनें।",
  "Choose a valid date range.": "तारीख़ की सही सीमा चुनें।",
  "Apply a report filter before exporting.": "निर्यात से पहले रिपोर्ट फ़िल्टर लागू करें।",
  "Check in before checking out.": "चेक-आउट से पहले चेक-इन करें।",
  "Checked out. Have a great day!": "चेक-आउट हो गया। आपका दिन शुभ हो!",
  "QR scanning is not supported in this browser. Use a recent Chrome or Edge browser.": "इस ब्राउज़र में QR स्कैन उपलब्ध नहीं है। नया Chrome या Edge ब्राउज़र इस्तेमाल करें।",
  "Camera scan failed:": "कैमरा स्कैन विफल:",
  "Camera unavailable. Allow camera access and use HTTPS.": "कैमरा उपलब्ध नहीं। कैमरा अनुमति दें और HTTPS इस्तेमाल करें।",
  "Allow camera access and use HTTPS.": "कैमरा अनुमति दें और HTTPS इस्तेमाल करें।",
  "Check-in was blocked. You may already be checked in.": "चेक-इन नहीं हो पाया। शायद आपका चेक-इन पहले ही दर्ज हो चुका है।",
  "Check-out was blocked. It may already be recorded.": "चेक-आउट नहीं हो पाया। हो सकता है यह पहले ही दर्ज हो चुका हो।",
  "The QR generator could not load. Check your network connection.": "QR जनरेटर लोड नहीं हुआ। अपना नेटवर्क कनेक्शन जाँचें।",
  "The station code? The old printed QR code will stop working.": "स्टेशन कोड बदलें? पुराना प्रिंट किया QR कोड काम करना बंद कर देगा।",
  "Rotate the station code? The old printed QR code will stop working.": "स्टेशन कोड बदलें? पुराना प्रिंट किया QR कोड काम करना बंद कर देगा।",
  "Shift saved.": "शिफ़्ट सहेजी गई।",
  "Factory working days saved.": "फ़ैक्टरी के कार्यदिवस सहेजे गए।",
  "Attendance station saved.": "उपस्थिति स्टेशन सहेजा गया।",
  "QR code rotated. Print and display the new code.": "QR कोड बदल दिया गया। नया कोड प्रिंट करके दिखाएँ।",
  "Leave request submitted.": "अवकाश अनुरोध भेज दिया गया।",
  "Correction request submitted for review.": "सुधार अनुरोध समीक्षा के लिए भेज दिया गया।",
  "Request approved.": "अनुरोध स्वीकृत।",
  "Request rejected.": "अनुरोध अस्वीकृत।",
  "Request": "अनुरोध",
  "submitted.": "भेज दिया गया।",
  "Switch language to Hindi": "भाषा हिन्दी में बदलें",
  "Switch language to English": "भाषा English में बदलें",
  "Open menu": "मेन्यू खोलें",
  "Workspace": "कार्यक्षेत्र",
  "WORKSPACE": "कार्यक्षेत्र",
  "AONE SHARMA FURNITURE · SECURE WORKSPACE": "Aone Sharma Furniture · सुरक्षित कार्यक्षेत्र",
  "Sun": "रवि",
  "Mon": "सोम",
  "Tue": "मंगल",
  "Wed": "बुध",
  "Thu": "गुरु",
  "Fri": "शुक्र",
  "Sat": "शनि",
  "Forgot": "भूल गए",
  "Company": "कंपनी",
  "Employee details": "कर्मचारी विवरण",
  "EMPLOYEE DETAILS": "कर्मचारी विवरण",
  "Edit employee": "कर्मचारी विवरण बदलें",
  "Update the employee profile and assigned shift. Their login email cannot be changed here.": "कर्मचारी प्रोफ़ाइल और निर्धारित शिफ़्ट अपडेट करें। यहाँ लॉगिन ईमेल नहीं बदला जा सकता।",
  "Save changes": "बदलाव सहेजें",
  "Deactivate ": "निष्क्रिय करें ",
  "Reactivate ": "फिर से सक्रिय करें ",
  "Choose a valid date range.": "तारीख़ की सही सीमा चुनें।",
  "Loading report…": "रिपोर्ट लोड हो रही है…",
  "Apply a report filter before exporting.": "निर्यात से पहले रिपोर्ट फ़िल्टर लागू करें।",
  "The leave end date must be on or after the start date.": "अवकाश की अंतिम तिथि, प्रारंभ तिथि के बराबर या उसके बाद होनी चाहिए।",
  "Select at least one factory working day.": "फ़ैक्टरी का कम से कम एक कार्यदिवस चुनें।",
  "Save shift": "शिफ़्ट सहेजें",
  "Edit shift": "शिफ़्ट बदलें",
  "Add a shift": "शिफ़्ट जोड़ें",
  "SHIFT CONFIGURATION": "शिफ़्ट कॉन्फ़िगरेशन",
  "Shift name": "शिफ़्ट का नाम",
  "Start time": "शुरू होने का समय",
  "End time": "समाप्ति का समय",
  "Grace period (minutes)": "छूट अवधि (मिनट)",
  "Half-day hours": "आधे दिन के घंटे",
  "Absence deadline after shift starts (minutes)": "शिफ़्ट शुरू होने के बाद अनुपस्थिति समय-सीमा (मिनट)",
  "Employees are not counted absent until this many minutes after the shift starts.": "शिफ़्ट शुरू होने के इतने मिनट बाद ही कर्मचारी को अनुपस्थित गिना जाएगा।",
  "Leave request submitted.": "अवकाश अनुरोध भेज दिया गया।",
  "Correction request submitted for review.": "सुधार अनुरोध समीक्षा के लिए भेज दिया गया।",
  "Request approved.": "अनुरोध स्वीकृत।",
  "Request rejected.": "अनुरोध अस्वीकृत।",
  "Factory working days saved.": "फ़ैक्टरी के कार्यदिवस सहेजे गए।",
  "Attendance station saved.": "उपस्थिति स्टेशन सहेजा गया।",
  "QR code rotated. Print and display the new code.": "QR कोड बदल दिया गया। नया कोड प्रिंट करके दिखाएँ।",
  "Check in before checking out.": "चेक-आउट से पहले चेक-इन करें।",
  "Checked out. Have a great day!": "चेक-आउट हो गया। आपका दिन शुभ हो!",
  "QR scanning is not supported in this browser. Use a recent Chrome or Edge browser.": "इस ब्राउज़र में QR स्कैन उपलब्ध नहीं है। नया Chrome या Edge ब्राउज़र इस्तेमाल करें।",
  "We couldn't find your invitation. Ask your administrator to invite this work email.": "आपका निमंत्रण नहीं मिला। अपने व्यवस्थापक से इस कार्य ईमेल को आमंत्रित करने के लिए कहें।",
  "Request time off": "अवकाश का अनुरोध करें",
  "Correction": "सुधार",
  "Half day": "आधा दिन",
  "Could not load attendance.": "उपस्थिति लोड नहीं हो सकी।",
  "Account": "खाता",
  "No department": "कोई विभाग नहीं",
  "—": "—",
  "Invalid": "अमान्य",
  "Language": "भाषा",
  "English": "English",
  "Hindi": "हिन्दी"
};
const translationEntries = Object.entries(hindiTranslations).sort(([left], [right]) => right.length - left.length);
const translateText = (value) => state.language === "hi"
  ? translationEntries.reduce((text, [english, hindi]) => text.replaceAll(english, hindi), value)
  : value;

function localize(root) {
  if (state.language !== "hi" || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const translated = translateText(node.nodeValue);
    if (translated !== node.nodeValue) node.nodeValue = translated;
  }

  if (root.nodeType === Node.ELEMENT_NODE) {
    for (const element of [root, ...root.querySelectorAll("*")]) {
      for (const attribute of ["placeholder", "aria-label", "title"]) {
        const value = element.getAttribute(attribute);
        if (value) {
          const translated = translateText(value);
          if (translated !== value) element.setAttribute(attribute, translated);
        }
      }
    }
  }
}

function setLanguage(language) {
  state.language = language === "hi" ? "hi" : "en";
  localStorage.setItem(LANGUAGE_KEY, state.language);
  document.documentElement.lang = state.language;
  const email = document.querySelector('input[name="email"]')?.value || "";
  const password = document.querySelector('input[name="password"]')?.value || "";
  const message = state.authMessage;
  if (state.user && appRoot.querySelector(".app-shell")) {
    renderWorkspace();
  } else if (state.authView === "signup") {
    renderSignup(message);
  } else {
    renderAuth(message);
  }
  const emailInput = document.querySelector('input[name="email"]');
  const passwordInput = document.querySelector('input[name="password"]');
  if (emailInput) emailInput.value = email;
  if (passwordInput) passwordInput.value = password;
}

function languageButton(className = "") {
  const nextLanguage = state.language === "en" ? "hi" : "en";
  const label = nextLanguage === "hi" ? "हिन्दी" : "English";
  return `<button class="language-toggle ${className}" type="button" data-language="${nextLanguage}" aria-label="${state.language === "en" ? "Switch language to Hindi" : "भाषा English में बदलें"}">${label}</button>`;
}

function bindLanguageButton() {
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.addEventListener("click", () => setLanguage(button.dataset.language));
  });
}

const localizationObserver = new MutationObserver((mutations) => {
  if (state.language !== "hi") return;
  for (const mutation of mutations) {
    if (mutation.type === "childList") {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) node.nodeValue = translateText(node.nodeValue);
        else if (node.nodeType === Node.ELEMENT_NODE) localize(node);
      });
    } else if (mutation.type === "characterData") {
      const translated = translateText(mutation.target.nodeValue);
      if (translated !== mutation.target.nodeValue) mutation.target.nodeValue = translated;
    } else if (mutation.type === "attributes") {
      const value = mutation.target.getAttribute(mutation.attributeName);
      if (value) {
        const translated = translateText(value);
        if (translated !== value) mutation.target.setAttribute(mutation.attributeName, translated);
      }
    }
  }
});
localizationObserver.observe(appRoot, {
  subtree: true, childList: true, characterData: true, attributes: true,
  attributeFilter: ["placeholder", "aria-label", "title"]
});
document.documentElement.lang = state.language;
const icons = {
  grid: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9" cy="8" r="3" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 20v-1.5a5.5 5.5 0 0 1 11 0V20h-11ZM16 5.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4V20h-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 19.5h16M6.5 16V11m5 5V5m5 11V8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="6.5" cy="8" r="1" fill="currentColor"/><circle cx="16.5" cy="5" r="1" fill="currentColor"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 3.5v3M16.5 3.5v3M4 9.5h16M8 13h2m4 0h2m-8 3h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"/><path d="m19.4 15 .1.1a1.8 1.8 0 1 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 1.3v.2a1.8 1.8 0 1 1-3.6 0v-.2a1.8 1.8 0 0 0-3-1.3l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-1.3-3H3.3a1.8 1.8 0 1 1 0-3.6h.2a1.8 1.8 0 0 0 1.3-3l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-1.3v-.2a1.8 1.8 0 1 1 3.6 0v.2a1.8 1.8 0 0 0 3 1.3l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 1.3 3h.2a1.8 1.8 0 1 1 0 3.6h-.2a1.8 1.8 0 0 0-1.3 3Z" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10m5-4 4-4-4-4m4 4H9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  building: '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M14 8v14c0 3 2 5 5 5h16M19 27l-4 13M33 27l4 13M19 8h14v14M9 40h30" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 40v-7h8v7" stroke="#ffe08a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5v5m0 4h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v3h14v-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const todayKey = (date = new Date()) => factoryLocalTime(date).date;
const isMobileBrowser = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const dateLabel = (date) => date ? new Intl.DateTimeFormat(state.language === "hi" ? "hi-IN" : undefined, { dateStyle: "medium" }).format(new Date(`${date}T12:00:00`)) : "—";
const attendanceDate = (record) => record?.workDate || (record?.checkIn?.toDate ? todayKey(record.checkIn.toDate()) : "");
const attendanceId = (uid, date = new Date()) => `${uid}_${date.getUTCFullYear()}_${date.getUTCMonth() + 1}_${date.getUTCDate()}`;
const timeLabel = (value) => value?.toDate
  ? new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(value.toDate())
  : "—";
const shiftTimeLabel = (value) => {
  if (!/^\d{2}:\d{2}$/.test(value || "")) return value || "—";
  const [hours, minutes] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", hour12: true
  });
};
const minutesOfDay = (value) => {
  const [hours, minutes] = String(value || "08:00").split(":").map(Number);
  return hours * 60 + minutes;
};
const emailKey = (email) => email.trim().toLowerCase();
const selectedShift = (shiftId) => state.shifts.find((shift) => shift.id === shiftId);
const employeeShift = (employee) => employee
  ? selectedShift(employee.id === state.profile?.id ? state.effectiveShiftId || employee.shiftId : employee.shiftId)
  : undefined;
const canReviewTeam = () => state.admin || state.manager;
const isStandaloneApp = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
const factoryTimestamp = (date, time) => {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return Timestamp.fromDate(new Date(Date.UTC(year, month - 1, day, hour, minute) - 330 * 60_000));
};
const overtimeMinutes = (record, employee) => {
  if (!record?.checkOut) return 0;
  const shift = selectedShift(record.shiftId) || employeeShift(employee);
  if (!shift?.startTime || !shift.endTime) return 0;
  const shiftStart = minutesOfDay(shift.startTime);
  const shiftEnd = minutesOfDay(shift.endTime);
  const shiftDurationMinutes = shiftEnd > shiftStart
    ? shiftEnd - shiftStart
    : shiftEnd + 24 * 60 - shiftStart;
  const checkIn = record.checkIn?.toDate?.();
  const checkOut = record.checkOut.toDate();
  if (!checkIn) return 0;

  const scheduledStart = new Date(checkIn);
  scheduledStart.setHours(Math.floor(shiftStart / 60), shiftStart % 60, 0, 0);
  const checkInMinute = checkIn.getHours() * 60 + checkIn.getMinutes();
  if (shiftEnd <= shiftStart && checkInMinute < shiftStart && checkInMinute < 720) {
    scheduledStart.setDate(scheduledStart.getDate() - 1);
  }
  const scheduledEnd = new Date(scheduledStart.getTime() + shiftDurationMinutes * 60000);
  const completedShiftEnd = new Date(checkIn.getTime() + shiftDurationMinutes * 60000);
  const overtimeStartsAt = Math.max(scheduledEnd.getTime(), completedShiftEnd.getTime());
  return Math.max(0, Math.floor((checkOut.getTime() - overtimeStartsAt) / 60000));
};
const formatOvertime = (minutes) => {
  if (!minutes) return state.language === "hi" ? "कोई ओवरटाइम नहीं" : "None";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (state.language === "hi") {
    return `${hours ? `${hours} घंटे ` : ""}${remainingMinutes ? `${remainingMinutes} मिनट` : ""}`.trim();
  }
  return `${hours ? `${hours} hr ` : ""}${remainingMinutes ? `${remainingMinutes} min` : ""}`.trim();
};
const isLate = (record, employee) => {
  const shift = selectedShift(record.shiftId) || employeeShift(employee);
  if (!record?.checkIn || !shift) return false;
  const checkIn = record.checkIn.toDate();
  const startMinute = minutesOfDay(shift.startTime);
  const scheduledStart = new Date(checkIn);
  scheduledStart.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
  const checkInMinute = checkIn.getHours() * 60 + checkIn.getMinutes();
  if (minutesOfDay(shift.endTime) <= startMinute && checkInMinute < startMinute && checkInMinute < 720) {
    scheduledStart.setDate(scheduledStart.getDate() - 1);
  }
  return checkIn.getTime() > scheduledStart.getTime() + Number(shift.graceMinutes || 0) * 60000;
};
const attendanceStatus = (record, employee) => {
  if (!record?.checkIn) return "Absent";
  const shift = selectedShift(record.shiftId) || employeeShift(employee);
  if (record.checkOut) {
    const halfDayMs = Number(shift?.halfDayHours || 4) * 60 * 60 * 1000;
    if (record.checkOut.toDate() - record.checkIn.toDate() < halfDayMs) return "Half day";
    return isLate(record, employee) ? "Late" : "Complete";
  }
  return isLate(record, employee) ? "Late" : "Present";
};
const showToast = (message, type = "success") => {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = translateText(message);
  toastRoot.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
};
const errorMessage = (error) => {
  const messages = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/email-already-in-use": "An account already exists for this email.",
    "auth/account-exists-with-different-credential": "This email already has an account with another sign-in method. Sign in using that method instead.",
    "auth/popup-closed-by-user": "Google sign-in was cancelled.",
    "auth/popup-blocked": "Google sign-in popup was blocked. Allow popups for this site and try again.",
    "auth/redirect-cancelled-by-user": "Google sign-in was cancelled.",
    "auth/web-storage-unsupported": "Google sign-in needs browser storage. Enable cookies and site data, then try again.",
    "auth/operation-not-supported-in-this-environment": "Google sign-in is not supported in this browser. Open the website in Chrome or Safari and try again.",
    "auth/operation-not-allowed": "Google sign-in is not enabled yet. Ask the administrator to enable it in Firebase Authentication.",
    "auth/unauthorized-domain": "This website's domain is not authorized for sign-in. Ask the administrator to add it in Firebase Authentication settings.",
    "auth/network-request-failed": "Google sign-in could not reach Firebase. Check your internet connection and try again.",
    "auth/weak-password": "Choose a password with at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
    "permission-denied": "You do not have permission to perform that action."
  };
  return messages[error?.code] || error?.message || "Something went wrong. Please try again.";
};
const isOfflineError = (error) => error?.code === "unavailable" || /client is offline/i.test(error?.message || "");
const setBusy = (busy) => {
  state.busy = busy;
  document.querySelectorAll('button[type="submit"], [data-auth-action]').forEach((button) => {
    button.disabled = busy;
    button.dataset.originalText ||= button.textContent;
    button.textContent = busy ? translateText("Please wait…") : button.dataset.originalText;
  });
};

function renderAuth(message = "") {
  state.authView = "login";
  state.authMessage = message;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell">
      <div class="auth-brand">
        <div class="brand-mark">${icons.building}</div>
        <span>AONE <small>SHARMA FURNITURE</small></span>
      </div>
      <div class="auth-card">
        <div class="eyebrow">FURNITURE CRAFT · TEAM ATTENDANCE</div>
        <h1 class="brand-headline">Aone Sharma<br><span>Furniture</span></h1>
        <p class="auth-subtitle">Sign in to securely access your attendance workspace.</p>
        ${!isFirebaseConfigured ? `<div class="notice error"><strong>Firebase setup required.</strong><br>Verify the public Firebase web app settings in <code>firebase-config-public.js</code> before signing in.</div>` : ""}
        ${message ? `<div class="notice error" role="alert">${escapeHtml(message)}</div>` : ""}
        <form id="login-form" class="stack-form">
          <label>Email address<input name="email" type="email" autocomplete="username" placeholder="you@factory.com" required></label>
          <label>Password<input name="password" type="password" autocomplete="current-password" placeholder="Enter your password" minlength="6" required></label>
          <button class="button primary wide" type="submit" ${!isFirebaseConfigured ? "disabled" : ""}>Sign in <span>→</span></button>
        </form>
        <div class="auth-divider"><span>OR</span></div>
        ${googleSignInButton()}
        <div class="auth-divider"><span>EMPLOYEE SIGN IN</span></div>
        <p class="auth-foot">New employee? <button id="show-signup" class="text-button" ${!isFirebaseConfigured ? "disabled" : ""}>Create your employee account</button></p>
        <p class="security-caption">New employees can register here with their Gmail and password, or continue with Google. No invitation or email link is required.</p>
        <div class="security-caption"><span>◈</span> Protected by Firebase Authentication and Firestore security rules</div>
      </div>
      <div class="auth-aside"><div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div><p>Crafted with care.<br>Built by our people.<br><b>Every shift matters.</b></p><span>ATTENDANCE MANAGEMENT · 01</span></div>
    </section>`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#login-form")?.addEventListener("submit", login);
  document.querySelector("#google-login")?.addEventListener("click", loginWithGoogle);
  document.querySelector("#show-signup")?.addEventListener("click", () => renderSignup());
}

function renderSignup(message = "") {
  state.authView = "signup";
  state.authMessage = message;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell">
      <div class="auth-brand"><div class="brand-mark">${icons.building}</div><span>AONE <small>SHARMA FURNITURE</small></span></div>
      <div class="auth-card">
        <div class="eyebrow">EMPLOYEE ACCOUNT</div><h1>Create your<br><span>account.</span></h1>
        <p class="auth-subtitle">Register with your Gmail address and password. Your account is available immediately.</p>
        ${message ? `<div class="notice error" role="alert">${escapeHtml(message)}</div>` : ""}
        <form id="signup-form" class="stack-form">
          <label>Full name<input name="fullName" type="text" autocomplete="name" maxlength="90" required></label>
          <label>Gmail address<input name="email" type="email" autocomplete="email" placeholder="you@gmail.com" required></label>
          <label>Create password<input name="password" type="password" autocomplete="new-password" minlength="6" required></label>
          <button class="button primary wide" type="submit">Register &amp; continue <span>→</span></button>
        </form>
        <div class="auth-divider"><span>OR</span></div>
        ${googleSignInButton()}
        <p class="auth-foot">Already have an account? <button id="back-login" class="text-button">Sign in</button></p>
        <div class="security-caption">No invitation or email-verification link is required.</div>
      </div>
      <div class="auth-aside"><div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div><p>Check in.<br>Stay informed.<br><b>Get home on time.</b></p><span>EMPLOYEE PORTAL · 02</span></div>
    </section>`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#signup-form")?.addEventListener("submit", signup);
  document.querySelector("#google-login")?.addEventListener("click", loginWithGoogle);
  document.querySelector("#back-login")?.addEventListener("click", () => renderAuth());
}

function googleSignInButton() {
  return `<button id="google-login" class="button google wide" type="button" data-auth-action ${!isFirebaseConfigured ? "disabled" : ""}>
    <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18l6.8-5.3Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.3C14.2 15.5 18.7 11.9 24 11.9Z"/></svg>
    Continue with Google
  </button>`;
}

function renderOfflineWorkspace(error) {
  appRoot.innerHTML = `
    <section class="offline-shell">
      <div class="offline-card">
        <div class="brand-mark">${icons.building}</div>
        <div class="eyebrow">CONNECTION INTERRUPTED</div>
        <h1>Can't reach your workspace.</h1>
        <p class="auth-subtitle">Your account is still signed in. Reconnect to the internet and retry. We'll also retry automatically when the connection returns.</p>
        <div class="notice error" role="alert">${escapeHtml(errorMessage(error))}</div>
        <button id="retry-workspace" class="button primary wide" type="button">Retry now</button>
      </div>
    </section>`;
  document.querySelector("#retry-workspace")?.addEventListener("click", retryWorkspace);
}

function renderWorkspaceLoadError(error) {
  appRoot.innerHTML = `
    <section class="offline-shell">
      <div class="offline-card">
        <div class="brand-mark">${icons.building}</div>
        <div class="eyebrow">WORKSPACE LOAD ERROR</div>
        <h1>You're signed in, but your workspace couldn't load.</h1>
        <p class="auth-subtitle">Your Google account is still signed in. Check the message below, then retry after the issue is resolved.</p>
        <div class="notice error" role="alert">${escapeHtml(errorMessage(error))}</div>
        <button id="retry-workspace" class="button primary wide" type="button">Retry now</button>
      </div>
    </section>`;
  document.querySelector("#retry-workspace")?.addEventListener("click", retryWorkspace);
}

async function retryWorkspace() {
  if (state.workspaceRetrying || !auth?.currentUser) return;
  state.workspaceRetrying = true;
  appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
  try {
    state.user = auth.currentUser;
    await loadWorkspace();
  } catch (error) {
    if (isOfflineError(error)) {
      renderOfflineWorkspace(error);
      return;
    }
    renderWorkspaceLoadError(error);
  } finally {
    state.workspaceRetrying = false;
  }
}

async function login(event) {
  event.preventDefault();
  if (!isFirebaseConfigured) return;
  const values = new FormData(event.currentTarget);
  state.authFlow = true;
  setBusy(true);
  try {
    const credentials = await signInWithEmailAndPassword(auth, values.get("email").trim(), values.get("password"));
    state.user = credentials.user;
    state.authMessage = "";
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    await loadWorkspace();
  } catch (error) {
    if (isOfflineError(error)) {
      renderOfflineWorkspace(error);
      return;
    }
    let message = errorMessage(error);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (signOutError) {
        message += ` Sign-out also failed: ${errorMessage(signOutError)}`;
      }
    }
    renderAuth(message);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function loginWithGoogle() {
  if (!isFirebaseConfigured || state.authFlow) return;
  state.authFlow = true;
  setBusy(true);
  let googleAccountSignedIn = false;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    if (isMobileBrowser()) {
      await signInWithRedirect(auth, provider);
      return;
    }
    try {
      const credentials = await signInWithPopup(auth, provider);
      googleAccountSignedIn = true;
      state.user = credentials.user;
    } catch (error) {
      if (error.code !== "auth/popup-blocked") throw error;
      await signInWithRedirect(auth, provider);
      return;
    }
    state.authMessage = "";
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    try {
      await loadWorkspace();
    } catch (error) {
      if (isOfflineError(error)) {
        renderOfflineWorkspace(error);
        return;
      }
      renderWorkspaceLoadError(error);
    }
  } catch (error) {
    if (isOfflineError(error)) {
      renderOfflineWorkspace(error);
      return;
    }
    if (googleAccountSignedIn) {
      renderWorkspaceLoadError(error);
      return;
    }
    let message = errorMessage(error);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (signOutError) {
        message += ` Sign-out also failed: ${errorMessage(signOutError)}`;
      }
    }
    if (state.authView === "signup") renderSignup(message);
    else renderAuth(message);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function signup(event) {
  event.preventDefault();
  const values = new FormData(event.currentTarget);
  const email = emailKey(values.get("email"));
  const fullName = values.get("fullName").trim();
  state.authFlow = true;
  setBusy(true);
  let accountCreated = false;
  try {
    const credentials = await createUserWithEmailAndPassword(auth, email, values.get("password"));
    accountCreated = true;
    await updateProfile(credentials.user, { displayName: fullName });
    state.user = credentials.user;
    state.authMessage = "";
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    await loadWorkspace();
  } catch (error) {
    if (isOfflineError(error)) {
      renderOfflineWorkspace(error);
      return;
    }
    let message = accountCreated
      ? `Account created, but setup failed: ${errorMessage(error)} Sign in to finish setup.`
      : errorMessage(error);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (signOutError) {
        message += ` Sign-out also failed: ${errorMessage(signOutError)}`;
      }
    }
    if (accountCreated) renderAuth(message);
    else renderSignup(message);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function loadWorkspace() {
  const token = await state.user.getIdTokenResult(true);
  state.admin = token.claims.isAdmin === true;
  state.manager = false;
  state.profile = null;
  state.effectiveShiftId = "";
  state.employees = [];
  state.shifts = [];
  state.attendance = [];
  state.leaves = [];
  state.corrections = [];
  state.incidents = [];
  state.shiftSwaps = [];
  state.emergencyContacts = [];
  state.shiftAssignments = [];
  state.auditLogs = [];
  if (state.admin) {
    const today = factoryLocalTime().date;
    const [users, shifts, settings, auditLogs, contacts, incidents, swaps, assignments] = await Promise.all([
      getDocs(query(collection(db, "users"), orderBy("fullName"))),
      getDocs(collection(db, "shifts")),
      getDoc(doc(db, "settings", "factory")),
      getDocs(query(collection(db, "auditLogs"), orderBy("createdAt", "desc"), limit(30))),
      getDocs(collection(db, "emergencyContacts")),
      getDocs(query(collection(db, "incidents"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "shiftSwaps"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "shiftAssignments"), where("date", "==", today)))
    ]);
    const contactsByUid = new Map(contacts.docs.map((item) => [item.id, item.data()]));
    state.emergencyContacts = contacts.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.employees = users.docs.map((item) => ({ id: item.id, ...item.data(), emergencyContact: contactsByUid.get(item.id) || null }));
    state.shifts = shifts.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (!settings.exists()) {
      state.settings = { workingDays: [1, 2, 3, 4, 5, 6] };
      await setDoc(doc(db, "settings", "factory"), { ...state.settings, updatedAt: serverTimestamp() });
    } else {
      state.settings = { ...settings.data(), attendanceMode: "standard", station: null };
      if (settings.data().attendanceMode === "qr" || settings.data().station) {
        await setDoc(doc(db, "settings", "factory"), {
          ...state.settings,
          updatedAt: serverTimestamp()
        });
      }
    }
    state.auditLogs = auditLogs.docs.map((item) => ({ id: item.id, ...item.data() }));
    const weekStart = Timestamp.fromDate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
    const [attendance, leaves, corrections] = await Promise.all([
      getDocs(query(collection(db, "attendance"), where("checkIn", ">=", weekStart), orderBy("checkIn", "desc"), limit(700))),
      getDocs(query(collection(db, "leaveRequests"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "corrections"), orderBy("createdAt", "desc"), limit(100)))
    ]);
    state.attendance = attendance.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.leaves = leaves.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.corrections = corrections.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.incidents = incidents.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftSwaps = swaps.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftAssignments = assignments.docs.map((item) => ({ id: item.id, ...item.data() }));
  } else {
    const profileDoc = await getDoc(doc(db, "users", state.user.uid));
    if (!profileDoc.exists()) {
      const email = emailKey(state.user.email || "");
      const availableShifts = await getDocs(collection(db, "shifts"));
      const shiftId = availableShifts.docs[0]?.id || "";
      const fullName = state.user.displayName?.trim() || email.split("@")[0];
      await setDoc(doc(db, "users", state.user.uid), {
        uid: state.user.uid, email,
        employeeId: `EMP-${state.user.uid.slice(0, 8).toUpperCase()}`,
        fullName, department: "General", designation: "Employee",
        shiftId, joiningDate: todayKey(), active: true, role: "employee",
        createdBy: state.user.uid, createdAt: serverTimestamp()
      });
    }
    const activeProfile = await getDoc(doc(db, "users", state.user.uid));
    if (!activeProfile.exists() || activeProfile.data().active !== true) throw new Error("Your employee account is not active. Contact your administrator.");
    state.profile = { id: activeProfile.id, ...activeProfile.data() };
    state.manager = state.profile.role === "manager";
    const employeeQuery = getDocs(query(collection(db, "users"), where("department", "==", state.profile.department), orderBy("fullName")));
    const assignmentId = `${state.user.uid}_${factoryLocalTime().date}`;
    const [shifts, attendance, leaves, corrections, settings, emergencyContact, assignment, employees, incidents, ownSwaps, targetSwaps] = await Promise.all([
      getDocs(collection(db, "shifts")),
      getDocs(query(collection(db, "attendance"), where("uid", "==", state.user.uid), orderBy("checkIn", "desc"), limit(180))),
      getDocs(query(collection(db, "leaveRequests"), where("uid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50))),
      getDocs(query(collection(db, "corrections"), where("uid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50))),
      getDoc(doc(db, "settings", "factory")),
      getDoc(doc(db, "emergencyContacts", state.user.uid)),
      getDoc(doc(db, "shiftAssignments", assignmentId)),
      employeeQuery,
      getDocs(query(collection(db, "incidents"), where("uid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50))),
      getDocs(query(collection(db, "shiftSwaps"), where("fromUid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50))),
      getDocs(query(collection(db, "shiftSwaps"), where("toUid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50)))
    ]);
    state.shifts = shifts.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.effectiveShiftId = assignment.exists() ? assignment.data().shiftId : state.profile.shiftId;
    state.attendance = attendance.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.leaves = leaves.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.corrections = corrections.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.emergencyContacts = emergencyContact.exists() ? [{ id: state.user.uid, ...emergencyContact.data() }] : [];
    state.incidents = incidents.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftSwaps = [...new Map([...ownSwaps.docs, ...targetSwaps.docs].map((item) => [item.id, { id: item.id, ...item.data() }])).values()];
    state.employees = employees.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (state.manager) {
      const weekStart = Timestamp.fromDate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
      const teamUids = state.employees.map((employee) => employee.id);
      const [teamAttendance, teamLeaves, teamCorrections, teamIncidents, teamSwaps, teamAssignments] = await Promise.all([
        loadManagerAttendance(teamUids, weekStart),
        loadManagerRequests("leaveRequests", teamUids),
        loadManagerRequests("corrections", teamUids),
        getDocs(query(collection(db, "incidents"), where("department", "==", state.profile.department), orderBy("createdAt", "desc"), limit(100))),
        getDocs(query(collection(db, "shiftSwaps"), where("department", "==", state.profile.department), orderBy("createdAt", "desc"), limit(100))),
        getDocs(query(collection(db, "shiftAssignments"), where("department", "==", state.profile.department), where("date", "==", factoryLocalTime().date)))
      ]);
      state.attendance = teamAttendance;
      state.leaves = teamLeaves;
      state.corrections = teamCorrections;
      state.incidents = teamIncidents.docs.map((item) => ({ id: item.id, ...item.data() }));
      state.shiftSwaps = teamSwaps.docs.map((item) => ({ id: item.id, ...item.data() }));
      state.shiftAssignments = teamAssignments.docs.map((item) => ({ id: item.id, ...item.data() }));
    }
    state.settings = settings.exists()
      ? { ...settings.data(), attendanceMode: "standard", station: null }
      : { workingDays: [1, 2, 3, 4, 5, 6] };
    if (!state.profile.shiftId) {
      showToast("No shift is configured yet. Ask the administrator to add a shift before checking in.", "error");
    }
  }
  state.notificationPermission = "Notification" in window ? Notification.permission : "unsupported";
  const pushTokens = await getDocs(collection(db, "users", state.user.uid, "pushTokens"));
  const currentTokenId = localStorage.getItem(`aone-push-token:${state.user.uid}`);
  state.notificationPushEnabled = Boolean(currentTokenId && pushTokens.docs.some((item) => item.id === currentTokenId));
  try {
    const localNotifications = JSON.parse(localStorage.getItem(`aone-notifications:${state.user.uid}`) || "[]");
    state.liveNotifications = Array.isArray(localNotifications)
      ? localNotifications.slice(0, 40).map((item) => ({ ...item, createdAt: new Date(item.createdAt) }))
      : [];
  } catch (error) {
    console.error("Could not read local notification history.", error);
    state.liveNotifications = [];
  }
  subscribeNotifications();
  subscribeLeaveUpdates();
  startShiftReminderTimer();
  renderWorkspace();
}

function chunks(items, size = 8) {
  const result = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

async function loadManagerAttendance(uids, fromTimestamp, toTimestamp = null) {
  const results = await Promise.all(chunks(uids).map(async (uidChunk) => {
    const records = [];
    let lastDocument = null;
    const pageSize = 500;
    while (true) {
      const filters = [
        collection(db, "attendance"),
        where("uid", "in", uidChunk),
        where("checkIn", ">=", fromTimestamp),
        ...(toTimestamp ? [where("checkIn", "<=", toTimestamp)] : []),
        orderBy("checkIn", "desc"),
        ...(lastDocument ? [startAfter(lastDocument)] : []),
        limit(pageSize)
      ];
      const snapshot = await getDocs(query(...filters));
      records.push(...snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
      if (snapshot.size < pageSize) break;
      lastDocument = snapshot.docs[snapshot.docs.length - 1];
    }
    return records;
  }));
  return [...new Map(results.flat().map((record) => [record.id, record])).values()]
    .sort((left, right) => (right.checkIn?.toMillis?.() || 0) - (left.checkIn?.toMillis?.() || 0));
}

async function loadManagerRequests(collectionName, uids) {
  const snapshots = await Promise.all(chunks(uids).map((uidChunk) => getDocs(query(
    collection(db, collectionName),
    where("uid", "in", uidChunk),
    orderBy("createdAt", "desc"),
    limit(100)
  ))));
  return [...new Map(snapshots.flatMap((snapshot) => snapshot.docs.map((item) => [item.id, { id: item.id, ...item.data() }]))).values()]
    .sort((left, right) => (right.createdAt?.toMillis?.() || 0) - (left.createdAt?.toMillis?.() || 0));
}

function subscribeNotifications() {
  const uid = state.user?.uid;
  if (!uid || notificationsListenerUid === uid) return;
  notificationsUnsubscribe?.();
  notificationsListenerUid = uid;
  notificationsUnsubscribe = onSnapshot(
    query(collection(db, "users", uid, "notifications"), orderBy("createdAt", "desc"), limit(40)),
    (snapshot) => {
      state.notifications = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      const serverIds = new Set(state.notifications.map((item) => item.id));
      state.liveNotifications = state.liveNotifications.filter((item) => !serverIds.has(item.id));
      saveLocalNotifications();
      if (state.page === "notifications") renderWorkspace();
      else {
        const button = document.querySelector('[data-page="notifications"]');
        if (button) {
          button.querySelector(".nav-count")?.remove();
          if (unreadNotifications()) button.insertAdjacentHTML("beforeend", `<span class="nav-count">${unreadNotifications()}</span>`);
        }
      }
    },
    (error) => {
      console.error("Live notification listener failed.", error);
      showToast(errorMessage(error), "error");
    }
  );
}

function saveLocalNotifications() {
  if (state.user) {
    localStorage.setItem(`aone-notifications:${state.user.uid}`, JSON.stringify(state.liveNotifications.slice(0, 40)));
  }
}

function addLocalNotification(id, title, body) {
  if (state.liveNotifications.some((item) => item.id === id) || state.notifications.some((item) => item.id === id)) return;
  const notification = { id, title, body, createdAt: new Date(), readAt: null };
  state.liveNotifications.unshift(notification);
  state.liveNotifications = state.liveNotifications.slice(0, 40);
  saveLocalNotifications();
  showToast(`${title}: ${body}`);
  if (state.page === "notifications") renderWorkspace();
  else {
    const button = document.querySelector('[data-page="notifications"]');
    if (button && !button.querySelector(".nav-count")) {
      button.insertAdjacentHTML("beforeend", `<span class="nav-count">${unreadNotifications()}</span>`);
    }
  }
}

function subscribeLeaveUpdates() {
  const uid = state.user?.uid;
  if (!uid) return;
  const listenerKey = `${uid}:${state.admin}`;
  if (leaveUpdatesListenerKey === listenerKey) return;
  leaveUpdatesUnsubscribe?.();
  leaveUpdatesListenerKey = listenerKey;
  const requestQuery = query(
    collection(db, "leaveRequests"),
    ...(state.admin ? [] : state.manager ? [where("department", "==", state.profile.department)] : [where("uid", "==", uid)]),
    orderBy("createdAt", "desc"),
    limit(50)
  );
  let initialSnapshot = true;
  const previousStatuses = new Map(state.leaves.map((item) => [item.id, item.status]));
  leaveUpdatesUnsubscribe = onSnapshot(requestQuery, (snapshot) => {
    for (const change of snapshot.docChanges()) {
      const request = { id: change.doc.id, ...change.doc.data() };
      const priorStatus = previousStatuses.get(request.id);
      previousStatuses.set(request.id, request.status);
      if (initialSnapshot) continue;
      if (canReviewTeam() && change.type === "added" && request.status === "pending") {
        addLocalNotification(
          `leave-${request.id}-submitted`,
          "New leave request",
          `${request.employeeName} submitted a request for ${request.startDate} to ${request.endDate}.`
        );
      } else if (!canReviewTeam() && change.type === "modified" && priorStatus === "pending" && ["approved", "rejected"].includes(request.status)) {
        addLocalNotification(
          `leave-${request.id}-${request.status}`,
          `Leave request ${request.status}`,
          `Your request for ${request.startDate} to ${request.endDate} was ${request.status}.`
        );
      }
    }
    initialSnapshot = false;
    state.leaves = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (state.page === "requests") renderWorkspace();
  }, (error) => {
    console.error("Live leave notification listener failed.", error);
    showToast(errorMessage(error), "error");
  });
}

function factoryLocalTime(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday)
  };
}

function checkShiftReminder() {
  if (!state.user || state.admin || !state.profile || !state.settings) return;
  const shift = employeeShift(state.profile);
  if (!shift || !/^\d{2}:\d{2}$/.test(shift.startTime || "")
    || !/^\d{2}:\d{2}$/.test(shift.endTime || "")
    || !Array.isArray(state.settings.workingDays)) return;
  const now = factoryLocalTime();
  const [startHour, startMinute] = shift.startTime.split(":").map(Number);
  const [endHour, endMinute] = shift.endTime.split(":").map(Number);
  const startAt = startHour * 60 + startMinute;
  const endAt = endHour * 60 + endMinute;
  const isOvernight = endAt <= startAt;
  const startDue = now.minute >= startAt && now.minute < startAt + 5;
  const todayRecord = state.attendance.find((record) => record.checkIn?.toDate && factoryLocalTime(record.checkIn.toDate()).date === now.date);
  if (state.settings.workingDays.includes(now.weekday) && startDue && !todayRecord) {
    addLocalNotification(`shift-${now.date}-check-in`, "Shift starting", `Your ${shift.name} shift starts now. Remember to check in.`);
  }
  const yesterday = new Date(new Date(`${now.date}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const yesterdayWeekday = (now.weekday + 6) % 7;
  const endDayIsWorkday = state.settings.workingDays.includes(now.weekday)
    || (isOvernight && state.settings.workingDays.includes(yesterdayWeekday));
  const openRecord = state.attendance.find((record) => {
    if (record.checkOut || !record.checkIn?.toDate) return false;
    const checkInDate = factoryLocalTime(record.checkIn.toDate()).date;
    return checkInDate === now.date || (isOvernight && checkInDate === yesterday);
  });
  const endDue = now.minute >= endAt && now.minute < endAt + 5;
  if (endDayIsWorkday && endDue && openRecord) {
    addLocalNotification(`shift-${now.date}-check-out`, "Shift ending", `Your ${shift.name} shift ends now. Remember to check out.`);
  }
}

function startShiftReminderTimer() {
  if (shiftReminderTimer) window.clearInterval(shiftReminderTimer);
  if (!state.admin) {
    checkShiftReminder();
    shiftReminderTimer = window.setInterval(checkShiftReminder, 60_000);
  }
}

function unreadNotifications() {
  return notificationsForDisplay().filter((item) => !item.readAt).length;
}

function notificationsForDisplay() {
  const serverIds = new Set(state.notifications.map((item) => item.id));
  return [...state.notifications, ...state.liveNotifications.filter((item) => !serverIds.has(item.id))]
    .sort((left, right) => {
      const leftTime = left.createdAt?.toDate ? left.createdAt.toDate().getTime() : left.createdAt?.getTime?.() || 0;
      const rightTime = right.createdAt?.toDate ? right.createdAt.toDate().getTime() : right.createdAt?.getTime?.() || 0;
      return rightTime - leftTime;
    });
}

function renderWorkspace() {
  const profile = state.admin
    ? { fullName: "Niranjan Kumar", department: "Operations" }
    : state.profile || { fullName: state.user.displayName || state.user.email, department: "Operations" };
  const firstName = profile.fullName.split(" ")[0];
  const nav = state.admin
    ? [["overview", "Overview", icons.grid], ["employees", "Employees", icons.people], ["reports", "Attendance", icons.clock], ["requests", "Requests", icons.calendar], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["settings", "Settings", icons.settings]]
    : state.manager
      ? [["overview", "Overview", icons.grid], ["team", "My department", icons.people], ["reports", "Attendance", icons.clock], ["requests", "Requests", icons.calendar], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["profile", "My profile", icons.people]]
    : [["overview", "My overview", icons.grid], ["attendance", "My attendance", icons.clock], ["requests", "Requests", icons.calendar], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["profile", "My profile", icons.people]];
  appRoot.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <a class="brand" href="#" aria-label="Aone Sharma Furniture home"><span class="brand-mark">${icons.building}</span><span>AONE<small>SHARMA FURNITURE</small></span></a>
        <div class="sidebar-label">WORKSPACE</div>
        <nav class="side-nav" aria-label="Main navigation">
          ${nav.map(([id, label, icon]) => `<button class="nav-item ${state.page === id ? "active" : ""}" data-page="${id}"><span class="nav-icon">${icon}</span>${label}${id === "requests" && state.admin && state.leaves.filter((item) => item.status === "pending").length ? `<span class="nav-count">${state.leaves.filter((item) => item.status === "pending").length}</span>` : ""}${id === "notifications" && unreadNotifications() ? `<span class="nav-count">${unreadNotifications()}</span>` : ""}</button>`).join("")}
        </nav>
        <div class="sidebar-bottom">
          <div class="help-card"><span class="help-icon">?</span><b>Need a hand?</b><p>Contact your factory administrator for account or attendance help.</p></div>
          <button id="logout" class="nav-item logout"><span class="nav-icon">${icons.logout}</span>Sign out</button>
          <div class="side-version">AONE SHARMA FURNITURE · SECURE WORKSPACE</div>
        </div>
      </aside>
      <section class="main-column">
        <header class="topbar">
          <button id="menu-toggle" class="icon-button mobile-menu" aria-label="Open menu">${icons.menu}</button>
          <div class="breadcrumb"><span>Workspace</span><i>/</i><b>${nav.find(([id]) => id === state.page)?.[1] || "Overview"}</b></div>
          <div class="topbar-right">${languageButton()}<button id="install-app" class="button outline install-shortcut">${isStandaloneApp() ? "App installed" : "Install app"}</button><span class="live-indicator"><i></i> System operational</span><span class="top-divider"></span><div class="user-chip"><div class="avatar">${escapeHtml(firstName.slice(0, 1).toUpperCase())}</div><div><b>${escapeHtml(profile.fullName)}</b><small>${state.admin ? "Administrator" : state.manager ? "Department manager" : escapeHtml(profile.designation || "Employee")}</small></div><span class="chevron">⌄</span></div></div>
        </header>
        <main class="page-content">${pageMarkup()}</main>
        <footer class="page-footer"><span>© ${new Date().getFullYear()} Aone Sharma Furniture</span><span>Built for safer, simpler shift management</span></footer>
      </section>
      <div class="sidebar-scrim" id="sidebar-scrim"></div>
    </div>`;
  localize(appRoot);
  bindLanguageButton();
  updateInstallButton();
  document.querySelectorAll("[data-page]").forEach((button) => button.addEventListener("click", () => {
    state.page = button.dataset.page;
    document.querySelector("#sidebar").classList.remove("open");
    renderWorkspace();
  }));
  document.querySelector("#logout").addEventListener("click", signOutCurrentUser);
  document.querySelector("#menu-toggle").addEventListener("click", () => document.querySelector("#sidebar").classList.toggle("open"));
  document.querySelector("#sidebar-scrim").addEventListener("click", () => document.querySelector("#sidebar").classList.remove("open"));
  bindPageActions();
}

function updateInstallButton() {
  const button = document.querySelector("#install-app");
  if (!button) return;
  const installed = isStandaloneApp();
  button.disabled = installed;
  button.textContent = installed ? "App installed" : deferredInstallPrompt ? "Install on phone" : "Install app";
}

function pageMarkup() {
  if (state.admin) {
    switch (state.page) {
      case "employees": return employeesPage();
      case "reports": return reportsPage();
      case "requests": return requestsPage();
      case "incidents": return incidentsPage();
      case "notifications": return notificationsPage();
      case "settings": return settingsPage();
      case "overview":
      default: return adminOverview();
    }
  }

  if (state.manager) {
    switch (state.page) {
      case "team": return employeesPage();
      case "reports": return reportsPage();
      case "requests": return requestsPage();
      case "incidents": return incidentsPage();
      case "notifications": return notificationsPage();
      case "profile": return profilePage();
      case "overview":
      default: return adminOverview();
    }
  }

  switch (state.page) {
    case "attendance": return attendancePage();
    case "requests": return requestsPage();
    case "notifications": return notificationsPage();
    case "profile": return profilePage();
    case "overview":
    default: return employeeOverview();
  }
}

function headerBlock(eyebrow, title, subtitle, extra = "") {
  return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div>${extra}</div>`;
}

function adminOverview() {
  const factoryTime = factoryLocalTime();
  const day = factoryTime.date;
  const assignmentByUid = new Map(state.shiftAssignments.map((assignment) => [assignment.uid, assignment.shiftId]));
  const working = state.employees.filter((employee) => employee.active && state.settings.workingDays.includes(factoryTime.weekday));
  const presentRecords = state.attendance.filter((record) => attendanceDate(record) === day && record.checkIn);
  const present = presentRecords.length;
  const late = presentRecords.filter((record) => isLate(record, state.employees.find((employee) => employee.id === record.uid))).length;
  const currentMinute = factoryTime.minute;
  const eligibleAbsent = working.filter((employee) => {
    const shift = selectedShift(assignmentByUid.get(employee.id) || employee.shiftId);
    const onApprovedLeave = state.leaves.some((leave) => leave.uid === employee.id && leave.status === "approved" && leave.startDate <= day && leave.endDate >= day);
    return shift && currentMinute >= minutesOfDay(shift.startTime) + Number(shift.absentAfterMinutes || 120) &&
      !onApprovedLeave && !presentRecords.some((record) => record.uid === employee.id);
  });
  const anyDeadlinePassed = working.some((employee) => {
    const shift = selectedShift(assignmentByUid.get(employee.id) || employee.shiftId);
    return shift && currentMinute >= minutesOfDay(shift.startTime) + Number(shift.absentAfterMinutes || 120);
  });
  const absent = anyDeadlinePassed ? eligibleAbsent.length : null;
  const onLeave = state.leaves.filter((leave) => leave.status === "approved" && leave.startDate <= day && leave.endDate >= day).length;
  const overtimeToday = presentRecords.reduce((total, record) => {
    const employee = state.employees.find((item) => item.id === record.uid);
    return total + overtimeMinutes(record, employee);
  }, 0);
  const cards = [
    ["Active employees", working.length, icons.people, "blue", "On today's roster"],
    ["Present today", present, icons.check, "green", `${working.length ? Math.round(present / working.length * 100) : 0}% of roster`],
    ["Absent today", absent === null ? "—" : absent, icons.alert, "orange", absent === null ? "Absence deadline not reached" : "After shift attendance deadline"],
    ["Late arrivals", late, icons.clock, "purple", "Beyond shift grace period"],
    ["On leave", onLeave, icons.calendar, "blue", "Approved for today"],
    ["Overtime today", formatOvertime(overtimeToday), icons.clock, "purple", "After scheduled shift end"]
  ];
  const quickActions = state.admin
    ? `<button data-goto="employees"><span class="quick-icon blue">${icons.plus}</span><span><b>Add employee</b><small>Invite a team member</small></span><i>${icons.arrow}</i></button><button data-goto="requests"><span class="quick-icon orange">${icons.calendar}</span><span><b>Review requests</b><small>${state.leaves.filter((item) => item.status === "pending").length} pending leave requests</small></span><i>${icons.arrow}</i></button><button data-goto="settings"><span class="quick-icon green">${icons.settings}</span><span><b>Factory settings</b><small>Shifts and working days</small></span><i>${icons.arrow}</i></button>`
    : `<button data-goto="team"><span class="quick-icon blue">${icons.people}</span><span><b>My department</b><small>View active team members</small></span><i>${icons.arrow}</i></button><button data-goto="requests"><span class="quick-icon orange">${icons.calendar}</span><span><b>Review requests</b><small>${state.leaves.filter((item) => item.status === "pending").length} pending leave requests</small></span><i>${icons.arrow}</i></button><button data-goto="incidents"><span class="quick-icon green">${icons.alert}</span><span><b>Incident log</b><small>Review team incident reports</small></span><i>${icons.arrow}</i></button>`;
  return `${headerBlock(state.admin ? "FACTORY OVERVIEW" : "DEPARTMENT OVERVIEW", `Good morning, ${escapeHtml(state.admin ? "Niranjan" : state.profile?.fullName?.split(" ")[0] || "Manager")}.`, `${dateLabel(day)} · Daily workforce snapshot`, `<button class="button outline" data-goto="reports">${icons.chart} View reports</button>`)}
    <div class="stat-grid">${cards.map(([label, value, icon, color, hint]) => `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon ${color}">${icon}</span></div><strong>${value}</strong><small>${hint}</small></article>`).join("")}</div>
    <div class="overview-grid">
      <section class="panel attendance-panel"><div class="panel-heading"><div><h2>Today's attendance</h2><p>Check-in status across the factory</p></div><span class="date-pill">${dateLabel(day)}</span></div>
        ${presentRecords.length ? `<div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>CHECK IN</th><th>STATUS</th></tr></thead><tbody>${presentRecords.slice(0, 7).map((record) => {
          const employee = state.employees.find((item) => item.id === record.uid);
          return `<tr><td>${employeeCell(employee)}</td><td>${escapeHtml(employee?.department || "—")}</td><td>${timeLabel(record.checkIn)}</td><td>${badge(attendanceStatus(record, employee))}</td></tr>`;
        }).join("")}</tbody></table></div>` : emptyState("No check-ins yet", "Employee check-ins will appear here as they arrive.", icons.clock)}
        <button class="link-button" data-goto="reports">View attendance report <span>→</span></button>
      </section>
      <section class="panel activity-panel"><div class="panel-heading"><div><h2>Shift pulse</h2><p>Attendance activity over the last 7 days</p></div><span class="subtle-icon">▥</span></div>${weeklyBars()}<div class="chart-legend"><span><i></i> Checked in</span><span>Daily check-in count</span></div><div class="shift-summary"><span>Active shifts</span><b>${state.shifts.length}</b></div></section>
    </div>
    <section class="panel quick-panel"><div class="panel-heading"><div><h2>Quick actions</h2><p>Keep your team moving</p></div></div><div class="quick-actions">${quickActions}</div></section>`;
}

function employeeCell(employee) {
  const name = employee?.fullName || "Former employee";
  const initials = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  return `<span class="person-cell"><span class="avatar small">${escapeHtml(initials)}</span><span><b>${escapeHtml(name)}</b><small>${escapeHtml(employee?.employeeId || "")}</small></span></span>`;
}

function badge(status) {
  const kind = status.toLowerCase().replace(/\s+/g, "-");
  return `<span class="badge ${kind}"><i></i>${escapeHtml(status)}</span>`;
}

function weeklyBars() {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = todayKey(date);
    return { label: date.toLocaleDateString(state.language === "hi" ? "hi-IN" : undefined, { weekday: "short" }), count: state.attendance.filter((record) => attendanceDate(record) === key).length };
  });
  const max = Math.max(1, ...days.map((day) => day.count));
  return `<div class="mini-chart">${days.map((day) => `<div class="bar-column"><span class="bar-value">${day.count || ""}</span><div class="bar-track"><span style="height:${Math.max(8, day.count / max * 100)}%"></span></div><small>${day.label}</small></div>`).join("")}</div>`;
}

function employeeOverview() {
  const today = todayKey();
  const todayRecord = state.attendance.find((record) => attendanceDate(record) === today);
  const shift = employeeShift(state.profile);
  const thisMonth = state.attendance.filter((record) => attendanceDate(record).startsWith(today.slice(0, 7)));
  const lateCount = state.attendance.filter((record) => isLate(record, state.profile)).length;
  const approvedLeave = state.leaves.filter((item) => item.status === "approved").length;
  return `${headerBlock("EMPLOYEE WORKSPACE", `Good morning, ${escapeHtml(state.profile.fullName.split(" ")[0])}.`, `${dateLabel(today)} · ${escapeHtml(state.profile.department)} department`)}
    <div class="employee-welcome"><div><div class="eyebrow light">YOUR SHIFT TODAY</div><h2>${escapeHtml(shift?.name || "Shift not assigned")}</h2><p>${shift ? `${escapeHtml(shiftTimeLabel(shift.startTime))} – ${escapeHtml(shiftTimeLabel(shift.endTime))} · ${Number(shift.graceMinutes || 0)} min grace period` : "Contact your administrator to configure your shift."}</p></div><div class="shift-clock">◷</div></div>
    <div class="stat-grid employee-stats"><article class="stat-card"><div class="stat-top"><span>Attendance this month</span><span class="stat-icon blue">▦</span></div><strong>${thisMonth.length}</strong><small>Recorded work days</small></article><article class="stat-card"><div class="stat-top"><span>Late arrivals</span><span class="stat-icon orange">◷</span></div><strong>${lateCount}</strong><small>Based on your shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Approved leave</span><span class="stat-icon green">✓</span></div><strong>${approvedLeave}</strong><small>Approved requests</small></article></div>
    <section class="panel checkin-panel"><div class="panel-heading"><div><h2>Today's attendance</h2><p>Record your arrival and departure for today's shift.</p></div>${todayRecord ? badge(attendanceStatus(todayRecord, state.profile)) : badge("Not checked in")}</div>
      <p class="attendance-guidance">${state.language === "hi"
        ? `शिफ़्ट शुरू होने के बाद भी चेक-इन कर सकते हैं। ${Number(shift?.graceMinutes || 0)} मिनट की छूट अवधि के बाद आने पर देर से उपस्थिति दर्ज होगी। ओवरटाइम तभी शुरू होगा जब शिफ़्ट समाप्त हो और तय शिफ़्ट के पूरे घंटे काम हो जाएँ; देर से आने का समय पहले पूरा करना होगा।`
        : `You can check in after your shift starts. Arrivals after the ${Number(shift?.graceMinutes || 0)}-minute grace period are marked late. Overtime starts after the shift ends and the full scheduled shift duration is worked; late arrival time is made up first.`}</p>
      <div class="time-cards"><div><span>CHECK IN</span><b>${todayRecord ? timeLabel(todayRecord.checkIn) : "--:--"}</b></div><div><span>CHECK OUT</span><b>${todayRecord?.checkOut ? timeLabel(todayRecord.checkOut) : "--:--"}</b></div><div><span>SHIFT</span><b>${escapeHtml(shiftTimeLabel(shift?.startTime))}${shift ? ` – ${escapeHtml(shiftTimeLabel(shift.endTime))}` : ""}</b></div><div><span>OVERTIME</span><b>${todayRecord?.checkOut ? formatOvertime(overtimeMinutes(todayRecord, state.profile)) : "—"}</b></div></div>
      <div class="checkin-actions">${!todayRecord ? `<button id="checkin" class="button primary" ${state.checkInPending ? 'disabled aria-busy="true"' : ''}>${icons.check} ${state.checkInPending ? "Please wait…" : "Check in now"}</button>` : !todayRecord.checkOut ? `<button id="checkout" class="button primary" ${state.checkOutPending ? 'disabled aria-busy="true"' : ''}>${icons.logout} ${state.checkOutPending ? "Please wait…" : "Check out"}</button>` : `<span class="success-note">✓ Your attendance for today is complete.</span>`}<span class="attendance-note">Check in here with the button; no station QR scan is needed.</span></div>
    </section>
    <section class="panel"><div class="panel-heading"><div><h2>Recent attendance</h2><p>Your latest recorded workdays</p></div><button class="link-button" data-goto="attendance">Full history →</button></div>${attendanceTable(state.attendance.slice(0, 6), state.profile)}</section>
    <div class="quick-actions employee-quick"><button data-goto="requests"><span class="quick-icon orange">＋</span><span><b>Request time off</b><small>Submit a leave request</small></span><i>→</i></button><button data-goto="requests"><span class="quick-icon blue">✎</span><span><b>Correct attendance</b><small>Request a record correction</small></span><i>→</i></button></div>`;
}

function attendanceTable(records, employee = null) {
  if (!records.length) return emptyState("No attendance records", "Attendance records will show here after a check-in.", icons.clock);
  return `<div class="table-wrap"><table><thead><tr><th>WORK DATE</th>${state.admin ? "<th>EMPLOYEE</th>" : ""}<th>CHECK IN</th><th>CHECK OUT</th><th>OVERTIME</th><th>STATUS</th></tr></thead><tbody>${records.map((record) => {
    const person = employee || state.employees.find((item) => item.id === record.uid);
    const status = attendanceStatus(record, person);
    return `<tr><td>${dateLabel(reportDate(record))}${record.corrected ? ` <small class="correction-mark">Corrected</small>` : ""}</td>${canReviewTeam() ? `<td>${employeeCell(person)}</td>` : ""}<td>${timeLabel(record.checkIn)}</td><td>${timeLabel(record.checkOut)}</td><td>${record.checkOut ? formatOvertime(overtimeMinutes(record, person)) : "—"}</td><td>${badge(status)}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function employeesPage() {
  if (!state.admin && !state.manager) return "";
  const active = directoryEmployees().filter((employee) => employee.active);
  return `${headerBlock(state.admin ? "PEOPLE DIRECTORY" : "DEPARTMENT TEAM", state.manager ? state.profile.department : "Employees", state.admin ? "Manage employee records, roles and emergency contact access." : "View active team members in your assigned department.", "")}
    <section class="panel directory-panel"><div class="directory-toolbar"><div class="search-field"><span>⌕</span><input id="employee-search" placeholder="Search name, ID, department…" aria-label="Search employees"></div><select id="employee-status" class="select-control" aria-label="Employee status"><option value="active">Active employees (${active.length})</option><option value="inactive">Inactive employees</option><option value="all">All employees</option></select></div>
      <div id="employees-table">${employeeDirectory(directoryEmployees())}</div>
    </section>
    ${state.admin ? `<section class="panel"><div class="panel-heading"><div><h2>Emergency contacts</h2><p>Restricted to administrators; employees manage their own contact details.</p></div></div>${emergencyContactsTable()}</section>
    <dialog id="employee-dialog" class="modal"><form id="employee-form" class="modal-card"><div class="modal-heading"><div><div class="eyebrow">EMPLOYEE DETAILS</div><h2>Edit employee</h2></div><button type="button" class="modal-close" data-close>×</button></div><p class="modal-copy">Update employee details, department, assigned shift and manager role. Login email cannot be changed here.</p>
      <div class="form-grid"><input type="hidden" name="uid"><label>Full name<input name="fullName" required maxlength="90"></label><label>Work email<input name="email" type="email" required readonly></label><label>Employee ID<input name="employeeId" required maxlength="30"></label><label>Department<input name="department" required maxlength="60"></label><label>Designation<input name="designation" required maxlength="60"></label><label>Role<select name="role"><option value="employee">Employee</option><option value="manager">Department manager</option></select></label><label>Default shift<select name="shiftId" required>${state.shifts.map((shift) => `<option value="${escapeHtml(shift.id)}">${escapeHtml(shift.name)}</option>`).join("")}</select></label><label>Joining date<input name="joiningDate" type="date" required></label></div>
      <div class="modal-actions"><button type="button" class="button outline" data-close>Cancel</button><button class="button primary" type="submit">Save changes</button></div></form></dialog>` : ""}`;
}

function employeeDirectory(employees) {
  if (!employees.length) return emptyState("No employees found", "New employees can create an account from the sign-in page.", icons.people);
  return `<div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th><th>ROLE</th><th>SHIFT</th><th>JOINED</th><th>STATUS</th><th></th></tr></thead><tbody>${employees.map((employee) => `<tr><td>${employeeCell(employee)}<small class="email-line">${escapeHtml(employee.email)}</small></td><td>${escapeHtml(employee.department)}</td><td>${escapeHtml(employee.designation)}</td><td>${employee.role === "manager" ? "Manager" : "Employee"}</td><td>${escapeHtml(selectedShift(employee.shiftId)?.name || "—")}</td><td>${dateLabel(employee.joiningDate)}</td><td>${badge(employee.active ? "Active" : "Inactive")}</td><td>${state.admin ? `<button class="row-action" data-edit-employee="${escapeHtml(employee.id)}">Edit</button> <button class="row-action" data-toggle-employee="${escapeHtml(employee.id)}" aria-label="${employee.active ? "Deactivate" : "Activate"} ${escapeHtml(employee.fullName)}">${employee.active ? "Deactivate" : "Activate"}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
}

function emergencyContactsTable() {
  const entries = state.emergencyContacts.filter((item) => item.name || item.phone);
  if (!entries.length) return emptyState("No emergency contacts", "Contacts employees add to their profiles will appear here.", icons.people);
  return `<div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>CONTACT NAME</th><th>RELATIONSHIP</th><th>PHONE</th></tr></thead><tbody>${entries.map((contact) => {
    const employee = state.employees.find((item) => item.id === contact.id);
    return `<tr><td>${employeeCell(employee)}</td><td>${escapeHtml(contact.name || "—")}</td><td>${escapeHtml(contact.relationship || "—")}</td><td><a href="tel:${escapeHtml(contact.phone || "")}">${escapeHtml(contact.phone || "—")}</a></td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function directoryEmployees() {
  return [...state.employees].sort((a, b) => a.fullName.localeCompare(b.fullName));
}

function reportsPage() {
  if (!canReviewTeam()) return "";
  const monthStart = `${factoryLocalTime().date.slice(0, 7)}-01`;
  const departments = state.admin
    ? `<label>Department<select id="report-department"><option value="">All departments</option>${[...new Set(state.employees.map((item) => item.department))].map((name) => `<option>${escapeHtml(name)}</option>`).join("")}</select></label>`
    : `<input id="report-department" type="hidden" value="${escapeHtml(state.profile.department)}">`;
  return `${headerBlock("ATTENDANCE INSIGHTS", "Attendance reports", "Review late arrivals, absences, overtime and monthly trends by department and shift.", `<div class="report-export-actions"><button class="button outline" id="export-csv">${icons.download} Export CSV</button></div>`) }
    <section class="panel report-filters"><label>From<input id="report-from" type="date" value="${monthStart}"></label><label>To<input id="report-to" type="date" value="${todayKey()}"></label>${departments}<label>Shift<select id="report-shift"><option value="">All shifts</option>${state.shifts.map((shift) => `<option value="${escapeHtml(shift.id)}">${escapeHtml(shift.name)}</option>`).join("")}</select></label><button class="button primary" id="apply-report">Apply filters</button></section>
    <div id="report-results"></div>`;
}

function overtimeApprovalStatus(record) {
  if (!overtimeMinutes(record, record.employee)) return "—";
  return record.overtimeApproval || "pending";
}

function overtimeApprovalTable() {
  const overtimeRows = reportRows.filter((record) => !record.id.startsWith("correction-") && record.checkOut && overtimeMinutes(record, record.employee) > 0);
  if (!overtimeRows.length) return emptyState("No overtime to review for this period.", "Calculated overtime appears after an employee completes a shift.", icons.clock);
  return `<div class="table-wrap"><table><thead><tr><th>DATE</th><th>EMPLOYEE</th><th>SHIFT OVERTIME</th><th>APPROVAL</th><th></th></tr></thead><tbody>${overtimeRows.map((record) => {
    const status = overtimeApprovalStatus(record);
    const employee = record.employee || {};
    const canReview = state.admin || (state.manager && record.uid !== state.user.uid);
    return `<tr><td>${dateLabel(attendanceDate(record))}</td><td>${employeeCell(employee)}</td><td>${formatOvertime(overtimeMinutes(record, employee))}</td><td>${badge(status)}</td><td>${!record.overtimeApproval && canReview ? `<button class="row-action" data-overtime-review="${escapeHtml(record.id)}:rejected">Reject</button> <button class="row-action" data-overtime-review="${escapeHtml(record.id)}:approved">Approve</button>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

let payrollRows = [];
let payrollFilterMonth = "";
const rupees = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format((Number(paise) || 0) / 100);
const rupeesToPaise = (value) => Math.round(Number(value) * 100);

function payrollPage() {
  if (!state.admin) return "";
  const month = factoryLocalTime().date.slice(0, 7);
  const paidTypes = state.payrollSettings?.paidLeaveTypes || ["Annual leave", "Sick leave", "Personal leave"];
  return `${headerBlock("PAY & STATEMENTS", "Payroll", "Review monthly earnings, approved overtime and deductions. This is a payroll-ready estimate, not tax or statutory advice.")}
    <section class="panel report-filters"><label>Payroll month<input id="payroll-month" type="month" value="${month}"></label><button class="button primary" id="load-payroll">Load payroll</button><button class="button outline" id="print-payroll">Print statement</button></section>
    <div class="payroll-management-grid"><section class="panel request-form-panel"><h2>Salary policy</h2><p>Monthly base pay is prorated by scheduled workdays. Approved overtime uses a flat hourly rate.</p><form id="payroll-settings-form" class="stack-form compact"><label>Approved overtime rate (₹ / hour)<input name="overtimeRate" type="number" min="0" max="100000" step="0.01" required value="${((state.payrollSettings?.overtimeRatePaise ?? 10_000) / 100).toFixed(2)}"></label><fieldset class="paid-leave-options"><legend>Leave types counted as paid</legend>${["Annual leave", "Sick leave", "Personal leave", "Unpaid leave"].map((type) => `<label><input type="checkbox" name="paidLeaveType" value="${type}" ${paidTypes.includes(type) ? "checked" : ""}>${type}</label>`).join("")}</fieldset><button class="button primary" type="submit">Save payroll policy</button></form></section>
    <section class="panel request-form-panel"><h2>Set monthly base salary</h2><p>Salary becomes effective from the selected month and remains until changed.</p><form id="salary-profile-form" class="stack-form compact"><label>Employee<select name="uid" required><option value="">Choose employee</option>${state.employees.filter((item) => item.active).map((employee) => `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.fullName)} · ${escapeHtml(employee.employeeId)}</option>`).join("")}</select></label><label>Effective from<input name="month" type="month" required value="${month}"></label><label>Monthly salary (₹)<input name="monthlySalary" type="number" min="0" max="100000000" step="0.01" required></label><button class="button primary" type="submit">Save base salary</button></form></section>
    <section class="panel request-form-panel"><h2>Add a deduction</h2><p>Only approved deductions are included in a generated statement.</p><form id="deduction-form" class="stack-form compact"><label>Employee<select name="uid" required><option value="">Choose employee</option>${state.employees.map((employee) => `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.fullName)} · ${escapeHtml(employee.employeeId)}</option>`).join("")}</select></label><label>Payroll month<input name="month" type="month" required value="${month}"></label><label>Amount (₹)<input name="amount" type="number" min="0.01" max="100000000" step="0.01" required></label><label>Reason<textarea name="reason" required maxlength="300" rows="2"></textarea></label><button class="button outline" type="submit">Create deduction for review</button></form></section></div>
    <section class="panel" id="payroll-deductions"><div class="panel-heading"><div><h2>Deductions · <span id="deduction-month-label">${dateLabel(`${month}-01`)}</span></h2><p>Approve or reject each proposed deduction before payroll generation.</p></div></div><div id="deduction-table">${deductionTable()}</div></section>
    <div id="payroll-results"></div>`;
}

function deductionTable() {
  if (!state.deductions.length) return emptyState("No deductions", "Proposed deductions will appear here for review.", icons.wallet);
  return `<div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>AMOUNT</th><th>REASON</th><th>STATUS</th><th></th></tr></thead><tbody>${state.deductions.map((item) => `<tr><td>${escapeHtml(state.employees.find((person) => person.id === item.uid)?.fullName || item.employeeName)}</td><td>${rupees(item.amountPaise)}</td><td>${escapeHtml(item.reason)}</td><td>${badge(item.status)}</td><td>${item.status === "pending" ? `<button class="row-action" data-deduction-review="${escapeHtml(item.id)}:rejected">Reject</button> <button class="row-action" data-deduction-review="${escapeHtml(item.id)}:approved">Approve</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
}

function salaryStatementCard(statement, canGenerate = false) {
  if (!statement) return emptyState("No salary statement yet", "Ask your administrator to set the salary and generate this month's statement.", icons.wallet);
  return `<section class="panel salary-statement"><div class="panel-heading"><div><div class="eyebrow">AONE SHARMA FURNITURE · SALARY STATEMENT</div><h2>${dateLabel(`${statement.month}-01`)}</h2><p>${escapeHtml(statement.employeeName)} · ${escapeHtml(statement.employeeId)}</p></div>${canGenerate ? `<button class="button primary" data-generate-statement="${escapeHtml(statement.employeeUid)}">${icons.download} Generate statement</button>` : `<button class="button outline" id="print-statement">Print</button>`}</div><div class="salary-line-items"><div><span>Monthly base pay</span><b>${rupees(statement.basePayPaise)}</b></div><div><span>Scheduled / payable days</span><b>${statement.scheduledDays} / ${statement.payableDays}</b></div><div><span>Worked days</span><b>${statement.workedDays}</b></div><div><span>Paid / unpaid leave days</span><b>${statement.paidLeaveDays} / ${statement.unpaidLeaveDays}</b></div><div><span>Approved overtime (${(statement.approvedOvertimeMinutes / 60).toFixed(2)} hr × ${rupees(statement.overtimeRatePaise)}/hr)</span><b>${rupees(statement.overtimePayPaise)}</b></div><div><span>Approved deductions</span><b>− ${rupees(statement.approvedDeductionsPaise)}</b></div></div><div class="salary-net"><span>Estimated net pay · INR</span><strong>${rupees(statement.netPayPaise)}</strong></div><p class="salary-disclaimer">Estimate from recorded attendance, approved paid/unpaid leave, approved overtime and approved deductions. Review before payroll; it does not calculate tax, statutory contributions or other employer rules.</p></section>`;
}

function salaryStatementPage() {
  const month = factoryLocalTime().date.slice(0, 7);
  const statement = state.payrollStatements.find((item) => item.month === month);
  return `${headerBlock("YOUR PAY", "Salary statement", "View your monthly statement. Only your own statement is available here.")}
    <section class="panel report-filters"><label>Month<input id="employee-payroll-month" type="month" value="${month}"></label><button class="button primary" id="load-own-statement">View statement</button></section>
    <div id="own-statement">${salaryStatementCard(statement)}</div>`;
}

function payableScheduledDays(month, employee) {
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const workingDays = state.settings?.workingDays || [1, 2, 3, 4, 5, 6];
  let count = 0;
  for (let day = 1; day <= dayCount; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay();
    if (workingDays.includes(weekday) && date >= (employee.joiningDate || `${month}-01`)) count += 1;
  }
  return count;
}

function leaveDayCounts(month, employee, attendance, leaves) {
  const paidTypes = state.payrollSettings?.paidLeaveTypes || ["Annual leave", "Sick leave", "Personal leave"];
  const [year, monthNumber] = month.split("-").map(Number);
  const workingDays = state.settings?.workingDays || [1, 2, 3, 4, 5, 6];
  const worked = new Set(attendance.filter((record) => record.uid === employee.id && record.checkIn).map(reportDate));
  const leaveDates = new Map();
  for (const leave of leaves.filter((item) => item.uid === employee.id && item.status === "approved")) {
    const cursor = new Date(`${leave.startDate}T12:00:00Z`);
    const end = new Date(`${leave.endDate}T12:00:00Z`);
    while (cursor <= end) {
      const date = cursor.toISOString().slice(0, 10);
      if (date.startsWith(month) && !worked.has(date)) {
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
        if (workingDays.includes(weekday)) {
          const leaveKind = paidTypes.includes(leave.leaveType) ? "paid" : "unpaid";
          const existingKind = leaveDates.get(date);
          if (existingKind && existingKind !== leaveKind) {
            throw new Error(`Conflicting approved paid and unpaid leave overlaps on ${date} for ${employee.fullName}. Review the leave requests before payroll.`);
          }
          leaveDates.set(date, leaveKind);
        }
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  const paid = [...leaveDates.values()].filter((type) => type === "paid").length;
  const unpaid = [...leaveDates.values()].filter((type) => type === "unpaid").length;
  return { paid, unpaid, leaveDates };
}

function computeSalaryStatement(month, employee, records, leaves, deductions, salaryProfile) {
  const scheduledDays = payableScheduledDays(month, employee);
  const employeeRecords = records.filter((record) => record.uid === employee.id && reportDate(record).startsWith(month));
  const workedDays = new Set(employeeRecords.filter((record) => record.checkIn).map(reportDate)).size;
  const leaveCounts = leaveDayCounts(month, employee, employeeRecords, leaves);
  const payableDays = Math.min(scheduledDays, workedDays + leaveCounts.paid);
  const monthlySalaryPaise = Number(salaryProfile?.monthlySalaryPaise || 0);
  const basePayPaise = scheduledDays ? Math.round(monthlySalaryPaise * payableDays / scheduledDays) : 0;
  const overtimeRatePaise = Number(state.payrollSettings?.overtimeRatePaise ?? 10_000);
  const approvedOvertimeMinutes = employeeRecords.reduce((total, record) =>
    total + (record.overtimeApproval === "approved" ? overtimeMinutes(record, employee) : 0), 0);
  const overtimePayPaise = Math.round(approvedOvertimeMinutes * overtimeRatePaise / 60);
  const approvedDeductionsPaise = deductions
    .filter((item) => item.uid === employee.id && item.status === "approved")
    .reduce((sum, item) => sum + Number(item.amountPaise || 0), 0);
  const payBeforeDeductionsPaise = basePayPaise + overtimePayPaise;
  if (approvedDeductionsPaise > payBeforeDeductionsPaise) {
    throw new Error(`Approved deductions exceed ${employee.fullName}'s calculated pay for ${month}. Review deductions before generating.`);
  }
  return {
    id: `${employee.id}_${month}`,
    employeeUid: employee.id,
    employeeName: employee.fullName,
    employeeId: employee.employeeId,
    department: employee.department,
    month,
    currency: "INR",
    monthlySalaryPaise,
    scheduledDays,
    payableDays,
    workedDays,
    paidLeaveDays: leaveCounts.paid,
    unpaidLeaveDays: leaveCounts.unpaid,
    basePayPaise,
    approvedOvertimeMinutes,
    overtimeRatePaise,
    overtimePayPaise,
    approvedDeductionsPaise,
    netPayPaise: payBeforeDeductionsPaise - approvedDeductionsPaise,
    generatedAt: serverTimestamp()
  };
}

async function loadPayroll() {
  const month = document.querySelector("#payroll-month").value;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    showToast("Choose a valid payroll month.", "error");
    return;
  }
  const results = document.querySelector("#payroll-results");
  results.innerHTML = `<section class="panel"><div class="loading-inline"><span class="spinner"></span>Calculating monthly payroll…</div></section>`;
  try {
    const from = `${month}-01`;
    const [year, monthNumber] = month.split("-").map(Number);
    const to = `${month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, "0")}`;
    const [attendanceSnapshot, correctionSnapshot, leaveSnapshot, deductionSnapshot] = await Promise.all([
      getDocs(query(collection(db, "attendance"), where("checkIn", ">=", factoryTimestamp(from, "00:00")), where("checkIn", "<=", Timestamp.fromDate(new Date(factoryTimestamp(to, "23:59").toDate().getTime() + 59_999))), orderBy("checkIn", "desc"))),
      getDocs(query(collection(db, "corrections"), where("date", ">=", from), where("date", "<=", to), where("status", "==", "approved"))),
      getDocs(query(collection(db, "leaveRequests"), where("status", "==", "approved"))),
      getDocs(query(collection(db, "deductions"), where("month", "==", month), orderBy("createdAt", "desc")))
    ]);
    const corrections = correctionSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const records = applyApprovedCorrections(
      attendanceSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
      corrections
    );
    const leaves = leaveSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const deductions = deductionSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const payrollMonthProfiles = state.payrollProfiles.filter((item) => item.month <= month);
    const latestProfileFor = (uid) => payrollMonthProfiles
      .filter((item) => item.uid === uid)
      .sort((left, right) => right.month.localeCompare(left.month))[0];
    payrollRows = state.employees.filter((item) => item.active && item.joiningDate <= to).map((employee) => ({
      statement: computeSalaryStatement(month, employee, records, leaves, deductions, latestProfileFor(employee.id)),
      employee
    }));
    state.deductions = deductions;
    document.querySelector("#deduction-month-label").textContent = dateLabel(`${month}-01`);
    document.querySelector("#deduction-table").innerHTML = deductionTable();
    bindDeductionReviewButtons(document.querySelector("#deduction-table"));
    state.payrollStatements = (await getDocs(query(collection(db, "payrollStatements"), where("month", "==", month))))
      .docs.map((item) => ({ id: item.id, ...item.data() }));
    payrollFilterMonth = month;
    const totalPay = payrollRows.reduce((sum, item) => sum + item.statement.netPayPaise, 0);
    const previewRow = payrollRows[0];
    const preview = previewRow && (state.payrollStatements.find((saved) => saved.id === previewRow.statement.id) || previewRow.statement);
    results.innerHTML = `<div class="stat-grid report-stats"><article class="stat-card"><div class="stat-top"><span>Employees</span><span class="stat-icon blue">${icons.people}</span></div><strong>${payrollRows.length}</strong><small>Active employees in period</small></article><article class="stat-card"><div class="stat-top"><span>Estimated payroll</span><span class="stat-icon green">${icons.wallet}</span></div><strong>${rupees(totalPay)}</strong><small>Excludes tax/statutory rules</small></article><article class="stat-card"><div class="stat-top"><span>Approved deductions</span><span class="stat-icon orange">${icons.alert}</span></div><strong>${rupees(payrollRows.reduce((sum, item) => sum + item.statement.approvedDeductionsPaise, 0))}</strong><small>Only reviewed deductions</small></article></div><section class="panel"><div class="panel-heading"><div><h2>Monthly salary statements</h2><p>${dateLabel(from)} – ${dateLabel(to)} · Generate a reviewed snapshot for each employee.</p></div></div><div class="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>WORKED / PAID LEAVE</th><th>BASE PAY</th><th>APPROVED OT</th><th>DEDUCTIONS</th><th>ESTIMATED NET</th><th>STATEMENT</th></tr></thead><tbody>${payrollRows.map(({ statement, employee }) => `<tr><td>${employeeCell(employee)}</td><td>${statement.workedDays} / ${statement.paidLeaveDays}</td><td>${rupees(statement.basePayPaise)}</td><td>${rupees(statement.overtimePayPaise)}</td><td>${rupees(statement.approvedDeductionsPaise)}</td><td><b>${rupees(statement.netPayPaise)}</b></td><td>${state.payrollStatements.some((saved) => saved.id === statement.id) ? `<span class="badge approved">Generated</span>` : `<button class="row-action" data-generate-statement="${escapeHtml(employee.id)}">Generate</button>`}</td></tr>`).join("")}</tbody></table></div></section>${salaryStatementCard(preview)}`;
    results.querySelectorAll("[data-generate-statement]").forEach((button) => button.addEventListener("click", () => generateSalaryStatement(button.dataset.generateStatement)));
    document.querySelector("#print-payroll")?.addEventListener("click", () => window.print());
    document.querySelector("#print-statement")?.addEventListener("click", () => window.print());
  } catch (error) {
    results.innerHTML = `<div class="notice error">${escapeHtml(errorMessage(error))}</div>`;
  }
}

async function generateSalaryStatement(uid) {
  if (payrollFilterMonth !== document.querySelector("#payroll-month")?.value) {
    showToast("Load payroll again before generating the statement.", "error");
    return;
  }
  const row = payrollRows.find((item) => item.employee.id === uid);
  if (!row) return;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "payrollStatements", row.statement.id), {
      ...row.statement,
      generatedAt: serverTimestamp(),
      generatedBy: state.user.uid
    });
    batch.set(doc(collection(db, "auditLogs")), {
      actorUid: state.user.uid,
      action: "payroll.statement.generated",
      targetType: "payrollStatement",
      targetId: row.statement.id,
      department: "",
      createdAt: serverTimestamp()
    });
    await batch.commit();
    showToast(`Salary statement generated for ${row.employee.fullName}.`);
    await loadPayroll();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function loadOwnSalaryStatement() {
  const month = document.querySelector("#employee-payroll-month").value;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    showToast("Choose a valid statement month.", "error");
    return;
  }
  try {
    const snapshot = await getDoc(doc(db, "payrollStatements", `${state.user.uid}_${month}`));
    const statement = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
    document.querySelector("#own-statement").innerHTML = salaryStatementCard(statement);
    document.querySelector("#print-statement")?.addEventListener("click", () => window.print());
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function savePayrollSettings(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const ratePaise = rupeesToPaise(data.get("overtimeRate"));
  const paidLeaveTypes = data.getAll("paidLeaveType");
  if (!Number.isSafeInteger(ratePaise) || ratePaise < 0 || ratePaise > 10_000_000
    || paidLeaveTypes.some((type) => !["Annual leave", "Sick leave", "Personal leave", "Unpaid leave"].includes(type))) {
    showToast("Check the overtime rate and paid leave types.", "error");
    return;
  }
  try {
    await setDoc(doc(db, "settings", "payroll"), {
      overtimeRatePaise: ratePaise,
      paidLeaveTypes,
      updatedBy: state.user.uid,
      updatedAt: serverTimestamp()
    });
    state.payrollSettings = { overtimeRatePaise: ratePaise, paidLeaveTypes };
    await audit("payroll.policy.updated", "settings", "payroll");
    showToast("Payroll policy saved.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function savePayrollProfile(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const salaryPaise = rupeesToPaise(values.monthlySalary);
  if (!state.employees.some((item) => item.id === values.uid) || !/^\d{4}-\d{2}$/.test(values.month)
    || !Number.isSafeInteger(salaryPaise) || salaryPaise <= 0 || salaryPaise > 100_000_000_000) {
    showToast("Enter a valid employee, effective month and monthly salary.", "error");
    return;
  }
  const id = `${values.uid}_${values.month}`;
  try {
    await setDoc(doc(db, "payrollProfiles", id), {
      uid: values.uid,
      month: values.month,
      monthlySalaryPaise: salaryPaise,
      updatedBy: state.user.uid,
      updatedAt: serverTimestamp()
    });
    await audit("payroll.salary.updated", "payrollProfile", id);
    showToast("Monthly base salary saved.");
    await loadWorkspace();
    state.page = "payroll";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function createDeduction(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const amountPaise = rupeesToPaise(values.amount);
  const employee = state.employees.find((item) => item.id === values.uid);
  if (!employee || !/^\d{4}-\d{2}$/.test(values.month) || !Number.isSafeInteger(amountPaise)
    || amountPaise <= 0 || values.reason.trim().length < 3) {
    showToast("Enter a valid employee, month, amount and deduction reason.", "error");
    return;
  }
  try {
    await addDoc(collection(db, "deductions"), {
      uid: employee.id,
      employeeName: employee.fullName,
      month: values.month,
      amountPaise,
      reason: values.reason.trim(),
      status: "pending",
      createdBy: state.user.uid,
      createdAt: serverTimestamp(),
      reviewedBy: null,
      reviewedAt: null
    });
    await audit("payroll.deduction.created", "deduction", values.uid, { month: values.month });
    showToast("Deduction created and marked pending review.");
    await loadWorkspace();
    state.page = "payroll";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function reviewDeduction(compoundKey) {
  const [deductionId, status] = compoundKey.split(":");
  if (!state.admin || !["approved", "rejected"].includes(status)) return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "deductions", deductionId), {
      status,
      reviewedBy: state.user.uid,
      reviewedAt: serverTimestamp()
    });
    const auditRef = doc(collection(db, "auditLogs"));
    batch.set(auditRef, {
      actorUid: state.user.uid,
      action: `payroll.deduction.${status}`,
      targetType: "deduction",
      targetId: deductionId,
      department: "",
      createdAt: serverTimestamp()
    });
    await batch.commit();
    showToast(`Deduction ${status}.`);
    await loadWorkspace();
    state.page = "payroll";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

function requestCard(item, type) {
  const pending = item.status === "pending";
  const employee = canReviewTeam() ? state.employees.find((person) => person.id === item.uid) : null;
  const details = type === "leave"
    ? `<div class="request-dates">${dateLabel(item.startDate)} <span>→</span> ${dateLabel(item.endDate)}${item.leaveType ? ` · ${escapeHtml(item.leaveType)}` : ""}</div>`
    : `<div class="request-dates">${dateLabel(item.date)} · Requested: ${escapeHtml(item.requestedCheckIn || "—")} / ${escapeHtml(item.requestedCheckOut || "—")}</div>`;
  const canReview = canReviewTeam() && (!state.manager || item.uid !== state.user.uid);
  return `<article class="request-card"><div class="request-main"><div class="request-symbol ${type}">${type === "leave" ? icons.calendar : icons.clock}</div><div><div class="request-title">${escapeHtml(type === "leave" ? "Leave request" : "Attendance correction")}${canReviewTeam() ? ` <span>· ${escapeHtml(employee?.fullName || item.employeeName || "Employee")}</span>` : ""}</div>${details}<p>${escapeHtml(item.reason)}</p><small>Submitted ${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleDateString() : "just now"}${item.status === "approved" && type === "correction" ? " · Applied as an audited report adjustment; original check-in record remains unchanged." : ""}</small></div></div><div class="request-side">${badge(item.status || "Pending")}${canReview && pending ? `<div class="request-actions"><button class="button small outline" data-review="${type}:${escapeHtml(item.id)}:rejected">Reject</button><button class="button small primary" data-review="${type}:${escapeHtml(item.id)}:approved">Approve</button></div>` : ""}</div></article>`;
}

function requestsPage() {
  const corrections = state.corrections;
  const canSubmit = !state.admin;
  return `${headerBlock(canReviewTeam() ? "TEAM INBOX" : "YOUR REQUESTS", "Requests", canReviewTeam() ? `Review requests for ${state.admin ? "the factory" : escapeHtml(state.profile.department)}.` : "Request time off, correct attendance or arrange a shift swap.")}
    ${canSubmit ? `<div class="request-create-grid"><section class="panel request-form-panel"><h2>Request leave</h2><p>Send a request to your department manager or administrator.</p><form id="leave-form" class="stack-form compact"><label>Leave type<select name="leaveType"><option>Annual leave</option><option>Sick leave</option><option>Personal leave</option><option>Unpaid leave</option></select></label><div class="inline-fields"><label>From<input name="startDate" type="date" required min="${todayKey()}"></label><label>To<input name="endDate" type="date" required min="${todayKey()}"></label></div><label>Reason<textarea name="reason" required maxlength="500" rows="3"></textarea></label><button class="button primary" type="submit">Submit leave request</button></form></section>
    <section class="panel request-form-panel"><h2>Correct attendance</h2><p>Approved corrections appear in reports with an audit trail; the original check-in record is preserved.</p><form id="correction-form" class="stack-form compact"><label>Attendance date<input name="date" type="date" required max="${todayKey()}"></label><div class="inline-fields"><label>Requested check-in<input name="requestedCheckIn" type="time"></label><label>Requested check-out<input name="requestedCheckOut" type="time"></label></div><label>Reason<textarea name="reason" required maxlength="500" rows="3"></textarea></label><button class="button outline" type="submit">Submit correction</button></form></section>
    <section class="panel request-form-panel"><h2>Request a shift swap</h2><p>Choose a teammate in your department. They must accept before a manager reviews it.</p><form id="shift-swap-form" class="stack-form compact"><label>Teammate<select name="toUid" required><option value="">Choose a teammate</option>${state.employees.filter((person) => person.id !== state.user.uid && person.active).map((person) => `<option value="${escapeHtml(person.id)}">${escapeHtml(person.fullName)} · ${escapeHtml(selectedShift(person.shiftId)?.name || "No shift")}</option>`).join("")}</select></label><label>Swap date<input name="date" type="date" required min="${todayKey()}"></label><button class="button outline" type="submit">Request shift swap</button></form></section></div>` : ""}
    <section class="panel requests-list"><div class="panel-heading"><div><h2>Leave requests</h2><p>${canReviewTeam() ? "Requests from your department" : "Your submitted leave requests"}</p></div></div>${state.leaves.length ? state.leaves.map((item) => requestCard(item, "leave")).join("") : emptyState("No leave requests", "Requests will appear here.", icons.calendar)}</section>
    <section class="panel requests-list"><div class="panel-heading"><div><h2>Attendance corrections</h2><p>${canReviewTeam() ? "Review requests from your department" : "Your submitted correction requests"}</p></div></div>${corrections.length ? corrections.map((item) => requestCard(item, "correction")).join("") : emptyState("No correction requests", "Correction requests will appear here.", icons.clock)}</section>
    <section class="panel requests-list"><div class="panel-heading"><div><h2>Shift swaps</h2><p>One-day shift exchanges require both employees and a manager's approval.</p></div></div>${state.shiftSwaps.length ? state.shiftSwaps.map(shiftSwapCard).join("") : emptyState("No shift swap requests", "Submitted shift swaps will appear here.", icons.clock)}</section>`;
}

function shiftSwapCard(item) {
  const pending = item.status === "pending";
  const peerCanAccept = item.toUid === state.user.uid && item.status === "pending_peer";
  const canReview = state.admin || (state.manager && item.fromUid !== state.user.uid && item.toUid !== state.user.uid);
  const canApprove = item.date >= factoryLocalTime().date;
  const fromShift = selectedShift(item.fromShiftId)?.name || "Shift";
  const toShift = selectedShift(item.toShiftId)?.name || "Shift";
  return `<article class="request-card"><div class="request-main"><div class="request-symbol">${icons.calendar}</div><div><div class="request-title">${escapeHtml(item.fromName)} ⇄ ${escapeHtml(item.toName)}</div><div class="request-dates">${dateLabel(item.date)} · ${escapeHtml(fromShift)} ↔ ${escapeHtml(toShift)}</div><small>Requested ${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleDateString() : "just now"}</small></div></div><div class="request-side">${badge(item.status.replace(/_/g, " "))}${peerCanAccept ? `<button class="button small primary" data-swap-accept="${escapeHtml(item.id)}">Accept</button> <button class="button small outline" data-swap-decline="${escapeHtml(item.id)}">Decline</button>` : ""}${canReview && pending ? `<button class="button small outline" data-swap-review="${escapeHtml(item.id)}:rejected">Reject</button>${canApprove ? ` <button class="button small primary" data-swap-review="${escapeHtml(item.id)}:approved">Approve</button>` : ""}` : ""}</div></article>`;
}

function notificationsPage() {
  const permissionText = state.notificationPermission === "granted"
    ? "Notifications are enabled on this device."
    : state.notificationPermission === "denied"
      ? "Notifications are blocked in browser settings."
      : "Enable notifications to receive shift reminders and leave updates.";
  const setupNotice = state.notificationSetupError || appServiceWorkerError;
  return `${headerBlock("UPDATES & REMINDERS", "Your notifications", "Leave request updates and shift start/end reminders.") }
    <section class="panel notification-settings">
      <div><b>Phone notifications</b><p>${escapeHtml(permissionText)}</p></div>
      <div class="notification-actions">
        <button class="button primary" id="enable-notifications" ${state.notificationPushEnabled ? "disabled" : ""}>${state.notificationPushEnabled ? "Notifications are enabled on this device." : "Enable phone notifications"}</button>
        ${state.notificationPushEnabled ? `<button class="button outline" id="disable-notifications">Turn off this device</button>` : ""}
      </div>
      ${setupNotice ? `<div class="notice ${state.notificationSetupError ? "error" : "info"}" role="status">${escapeHtml(setupNotice)}</div>` : ""}
      ${!firebaseVapidKey ? `<p class="notification-setup-note">Push setup is not finished: the administrator must add the Firebase Web Push key in <code>firebase-config-public.js</code>, then deploy Firebase Functions and Firestore rules.</p>` : ""}
      <p class="notification-setup-note">Shift reminders work while you are signed in with the app open. Phone alerts while it is closed need the Firebase push setup shown below.</p>
    </section>
    <section class="panel notification-list"><div class="panel-heading"><div><h2>Recent updates</h2><p>${unreadNotifications()} unread</p></div></div>
      ${notificationsForDisplay().length ? notificationsForDisplay().map((item) => `<article class="notification-item ${item.readAt ? "read" : "unread"}"><span class="notification-dot"></span><div><b>${escapeHtml(item.title || "Update")}</b><p>${escapeHtml(item.body || "")}</p><small>${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString() : item.createdAt?.toLocaleString?.() || "Just now"}</small></div>${!item.readAt ? `<button class="link-button" data-mark-read="${escapeHtml(item.id)}">Mark read</button>` : ""}</article>`).join("") : emptyState("No notifications yet.", "Leave updates and shift reminders will appear here.", icons.bell)}
    </section>`;
}

async function enableDeviceNotifications() {
  if (!firebaseVapidKey) {
    state.notificationSetupError = "Set up Firebase Web Push key before enabling notifications.";
    renderWorkspace();
    return;
  }
  state.notificationSetupError = "";
  try {
    if (!("Notification" in window)) {
      throw new Error("Push notifications are not supported by this browser.");
    }
    const permission = await Notification.requestPermission();
    state.notificationPermission = permission;
    if (permission !== "granted") throw new Error("Enable browser notifications first.");
    if (!(await isSupported())) {
      throw new Error("Push notifications are not supported by this browser.");
    }
    const registration = appServiceWorkerRegistration || await navigator.serviceWorker.ready;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const tokenId = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const tokenRef = doc(db, "users", state.user.uid, "pushTokens", tokenId);
    await runTransaction(db, async (transaction) => {
      if ((await transaction.get(tokenRef)).exists()) return;
      transaction.set(tokenRef, {
        token,
        userAgent: navigator.userAgent.slice(0, 250),
        createdAt: serverTimestamp()
      });
    });
    localStorage.setItem(`aone-push-token:${state.user.uid}`, tokenId);
    state.notificationPushEnabled = true;
    state.notificationSetupError = "";
    foregroundMessageUnsubscribe?.();
    foregroundMessageUnsubscribe = onMessage(messaging, (payload) => {
      const { title = "Aone Sharma Furniture", body = "You have an attendance update." } = payload.data || {};
      showToast(`${title}: ${body}`);
    });
    showToast("Notifications enabled on this device.");
    renderWorkspace();
  } catch (error) {
    state.notificationSetupError = errorMessage(error);
    showToast(state.notificationSetupError, "error");
    renderWorkspace();
  }
}

async function disableDeviceNotifications() {
  try {
    const tokenStorageKey = `aone-push-token:${state.user.uid}`;
    const tokenId = localStorage.getItem(tokenStorageKey);
    if (tokenId) await deleteDoc(doc(db, "users", state.user.uid, "pushTokens", tokenId));
    localStorage.removeItem(tokenStorageKey);
    state.notificationPushEnabled = false;
    foregroundMessageUnsubscribe?.();
    foregroundMessageUnsubscribe = null;
    showToast("Notifications disabled for this device.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function installAttendanceApp() {
  if (isStandaloneApp()) {
    showToast("Aone Attendance is already installed on this device.");
    return;
  }
  if (!deferredInstallPrompt) {
    const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent);
    showToast(isAppleMobile
      ? "On iPhone/iPad: open this page in Safari, tap Share, then Add to Home Screen."
      : "Open your browser menu and choose Install app or Add to Home screen.");
    return;
  }
  await deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  updateInstallButton();
  if (choice.outcome === "accepted") showToast("Aone Attendance is being installed.");
}

function settingsPage() {
  if (!state.admin) return "";
  const workingDays = state.settings?.workingDays || [1, 2, 3, 4, 5, 6];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return `${headerBlock("FACTORY CONFIGURATION", "Settings", "Configure shifts and working days.")}
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Factory working days</h2><p>Select the days your factory normally operates.</p></div></div><form id="working-days-form"><div class="day-options">${dayNames.map((day, index) => `<label class="day-option"><input type="checkbox" name="day" value="${index}" ${workingDays.includes(index) ? "checked" : ""}><span>${day.slice(0, 3)}</span></label>`).join("")}</div><button class="button primary" type="submit">Save working days</button></form></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Shift schedule</h2><p>Grace periods and absence deadlines determine the daily status summary.</p></div><button class="button outline" id="add-shift">${icons.plus} Add shift</button></div><div class="notice info">Overtime is calculated automatically for minutes after the assigned shift's scheduled end.</div>
      ${state.shifts.length ? `<div class="shift-list">${state.shifts.map((shift) => `<div class="shift-row"><span class="shift-symbol">◷</span><div><b>${escapeHtml(shift.name)}</b><small>${escapeHtml(shiftTimeLabel(shift.startTime))} – ${escapeHtml(shiftTimeLabel(shift.endTime))} · ${Number(shift.graceMinutes)} min grace</small></div><span class="deadline-label">Absence after ${Number(shift.absentAfterMinutes)} min</span><button class="row-action" data-edit-shift="${escapeHtml(shift.id)}">Edit</button></div>`).join("")}</div>` : emptyState("No shifts configured", "Add the factory's first shift to get started.", icons.clock)}
      <div id="shift-dialog-root"></div></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Administrative audit log</h2><p>Recent configuration and employee-management actions.</p></div></div>${state.auditLogs.length ? `<div class="table-wrap"><table><thead><tr><th>TIME</th><th>ADMINISTRATOR UID</th><th>ACTION</th><th>RECORD</th></tr></thead><tbody>${state.auditLogs.map((entry) => `<tr><td>${entry.createdAt?.toDate ? entry.createdAt.toDate().toLocaleString() : "Just now"}</td><td>${escapeHtml(entry.actorUid)}</td><td>${escapeHtml(entry.action)}</td><td>${escapeHtml(entry.targetType)} · ${escapeHtml(entry.targetId)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("No administrative activity", "Important actions will be recorded here.", icons.clock)}</section>`;
}

function attendancePage() {
  const month = todayKey().slice(0, 7);
  const records = state.attendance.filter((record) => attendanceDate(record).startsWith(month));
  return `${headerBlock("PERSONAL RECORD", "My attendance", "A clear view of your recorded shifts and arrival times.", `<label class="month-picker">MONTH<input id="attendance-month" type="month" value="${month}"></label>`)}
    <div class="stat-grid employee-stats"><article class="stat-card"><div class="stat-top"><span>Recorded days</span><span class="stat-icon blue">▦</span></div><strong id="month-count">${records.length}</strong><small>This month</small></article><article class="stat-card"><div class="stat-top"><span>Late arrivals</span><span class="stat-icon orange">◷</span></div><strong id="month-late">${records.filter((record) => isLate(record, state.profile)).length}</strong><small>Beyond shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Approved leave</span><span class="stat-icon green">✓</span></div><strong>${state.leaves.filter((leave) => leave.status === "approved").length}</strong><small>Approved requests</small></article></div>
    <section class="panel"><div id="personal-history">${attendanceTable(records, state.profile)}</div></section>`;
}

function profilePage() {
  const profile = state.profile;
  const contact = state.emergencyContacts.find((item) => item.id === state.user.uid) || {};
  return `${headerBlock("YOUR DETAILS", "My profile", "Your employee information is managed by your factory administrator.")}
    <section class="panel profile-card"><div class="profile-hero"><div class="avatar profile-avatar">${escapeHtml(profile.fullName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase())}</div><div><h2>${escapeHtml(profile.fullName)}</h2><p>${escapeHtml(profile.designation)} · ${escapeHtml(profile.department)}</p></div>${badge(profile.active ? "Active" : "Inactive")}</div>
    <div class="profile-details"><div><small>EMPLOYEE ID</small><b>${escapeHtml(profile.employeeId)}</b></div><div><small>WORK EMAIL</small><b>${escapeHtml(profile.email)}</b></div><div><small>DEPARTMENT</small><b>${escapeHtml(profile.department)}</b></div><div><small>SHIFT TODAY</small><b>${escapeHtml(selectedShift(state.effectiveShiftId || profile.shiftId)?.name || "Not assigned")}</b></div><div><small>JOINING DATE</small><b>${dateLabel(profile.joiningDate)}</b></div></div></section>
    <section class="panel request-form-panel"><h2>Emergency contact</h2><p>This information is private to you and factory administrators.</p><form id="emergency-contact-form" class="form-grid"><label>Contact name<input name="name" required maxlength="90" value="${escapeHtml(contact.name || "")}"></label><label>Relationship<input name="relationship" required maxlength="40" value="${escapeHtml(contact.relationship || "")}"></label><label>Phone number<input name="phone" type="tel" required maxlength="25" pattern="[+0-9() .-]{7,25}" value="${escapeHtml(contact.phone || "")}"></label><div class="field-full"><button class="button primary" type="submit">Save emergency contact</button></div></form></section>`;
}

function incidentsPage() {
  const createForm = !state.admin
    ? `<section class="panel request-form-panel"><h2>Report an incident</h2><p>Incident details are visible only to you, administrators and managers in your department.</p><form id="incident-form" class="stack-form compact"><label>Type<select name="category" required><option value="Safety">Safety</option><option value="Equipment">Equipment</option><option value="Injury">Injury</option><option value="Facility">Facility</option><option value="Other">Other</option></select></label><label>Date<input name="incidentDate" type="date" required max="${todayKey()}"></label><label>What happened?<textarea name="description" required maxlength="1500" rows="4"></textarea></label><button class="button primary" type="submit">Submit incident report</button></form></section>`
    : "";
  const incidents = state.incidents.length
    ? state.incidents.map((item) => {
      const employee = state.employees.find((person) => person.id === item.uid);
      const canReview = state.admin || (state.manager && item.uid !== state.user.uid);
      return `<article class="request-card"><div class="request-main"><div class="request-symbol">${icons.bell}</div><div><div class="request-title">${escapeHtml(item.category)}${canReviewTeam() ? ` · ${escapeHtml(employee?.fullName || item.employeeName)}` : ""}</div><div class="request-dates">${dateLabel(item.incidentDate)}${canReviewTeam() ? ` · ${escapeHtml(item.department)}` : ""}</div><p>${escapeHtml(item.description)}</p>${item.reviewerNote ? `<small>Review note: ${escapeHtml(item.reviewerNote)}</small>` : ""}</div></div><div class="request-side">${badge(item.status || "open")}${canReview && item.status === "open" ? `<button class="button small primary" data-incident-review="${escapeHtml(item.id)}">Mark resolved</button>` : ""}</div></article>`;
    }).join("")
    : emptyState("No incident reports", "Submitted incident reports will appear here.", icons.bell);
  return `${headerBlock("SAFETY & OPERATIONS", "Incident log", "Record and review factory incidents with department-scoped access.")}${createForm}<section class="panel requests-list"><div class="panel-heading"><div><h2>${canReviewTeam() ? "Department incident reports" : "Your incident reports"}</h2><p>Only authorized people can access incident details.</p></div></div>${incidents}</section>`;
}

function emptyState(title, copy, icon) {
  return `<div class="empty-state"><span>${icon}</span><b>${title}</b><p>${copy}</p></div>`;
}

function bindPageActions() {
  document.querySelectorAll("[data-goto]").forEach((button) => button.addEventListener("click", () => {
    state.page = button.dataset.goto;
    renderWorkspace();
  }));
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
  document.querySelector("#employee-form")?.addEventListener("submit", saveEmployee);
  document.querySelector("#employee-search")?.addEventListener("input", filterEmployees);
  document.querySelector("#employee-status")?.addEventListener("change", filterEmployees);
  document.querySelectorAll("[data-toggle-employee]").forEach((button) => button.addEventListener("click", () => toggleEmployee(button.dataset.toggleEmployee)));
  document.querySelectorAll("[data-edit-employee]").forEach((button) => button.addEventListener("click", () => editEmployee(button.dataset.editEmployee)));
  document.querySelector("#apply-report")?.addEventListener("click", loadReport);
  document.querySelector("#export-csv")?.addEventListener("click", exportReport);
  document.querySelector("#export-payroll")?.addEventListener("click", exportPayrollCsv);
  document.querySelector("#load-payroll")?.addEventListener("click", loadPayroll);
  document.querySelector("#payroll-settings-form")?.addEventListener("submit", savePayrollSettings);
  document.querySelector("#salary-profile-form")?.addEventListener("submit", savePayrollProfile);
  document.querySelector("#deduction-form")?.addEventListener("submit", createDeduction);
  bindDeductionReviewButtons();
  document.querySelector("#load-own-statement")?.addEventListener("click", loadOwnSalaryStatement);
  document.querySelector("#print-statement")?.addEventListener("click", () => window.print());
  document.querySelector("#leave-form")?.addEventListener("submit", submitLeave);
  document.querySelector("#correction-form")?.addEventListener("submit", submitCorrection);
  document.querySelector("#shift-swap-form")?.addEventListener("submit", submitShiftSwap);
  document.querySelector("#emergency-contact-form")?.addEventListener("submit", saveEmergencyContact);
  document.querySelector("#incident-form")?.addEventListener("submit", submitIncident);
  document.querySelectorAll("[data-review]").forEach((button) => button.addEventListener("click", () => reviewRequest(button.dataset.review)));
  document.querySelectorAll("[data-swap-accept]").forEach((button) => button.addEventListener("click", () => respondToShiftSwap(button.dataset.swapAccept, "pending")));
  document.querySelectorAll("[data-swap-decline]").forEach((button) => button.addEventListener("click", () => respondToShiftSwap(button.dataset.swapDecline, "declined")));
  document.querySelectorAll("[data-swap-review]").forEach((button) => button.addEventListener("click", () => reviewShiftSwap(button.dataset.swapReview)));
  document.querySelectorAll("[data-incident-review]").forEach((button) => button.addEventListener("click", () => reviewIncident(button.dataset.incidentReview)));
  document.querySelectorAll("[data-overtime-review]").forEach((button) => button.addEventListener("click", () => reviewOvertime(button)));
  document.querySelector("#working-days-form")?.addEventListener("submit", saveWorkingDays);
  document.querySelector("#add-shift")?.addEventListener("click", () => showShiftDialog());
  document.querySelectorAll("[data-edit-shift]").forEach((button) => button.addEventListener("click", () => showShiftDialog(button.dataset.editShift)));
  document.querySelector("#checkin")?.addEventListener("click", checkIn);
  document.querySelector("#checkout")?.addEventListener("click", checkOut);
  document.querySelector("#attendance-month")?.addEventListener("change", filterPersonalHistory);
  document.querySelector("#enable-notifications")?.addEventListener("click", enableDeviceNotifications);
  document.querySelector("#disable-notifications")?.addEventListener("click", disableDeviceNotifications);
  document.querySelector("#install-app")?.addEventListener("click", installAttendanceApp);
  document.querySelectorAll("[data-mark-read]").forEach((button) => button.addEventListener("click", () => markNotificationRead(button.dataset.markRead)));
}

function bindDeductionReviewButtons(root = document) {
  root.querySelectorAll("[data-deduction-review]").forEach((button) => button.addEventListener("click", () => reviewDeduction(button.dataset.deductionReview)));
}

async function markNotificationRead(notificationId) {
  const localNotice = state.liveNotifications.find((item) => item.id === notificationId);
  if (localNotice && !state.notifications.some((item) => item.id === notificationId)) {
    localNotice.readAt = new Date();
    saveLocalNotifications();
    renderWorkspace();
    return;
  }
  try {
    await updateDoc(doc(db, "users", state.user.uid, "notifications", notificationId), { readAt: serverTimestamp() });
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function signOutCurrentUser() {
  const uid = state.user?.uid;
  const tokenId = uid && localStorage.getItem(`aone-push-token:${uid}`);
  if (tokenId) {
    try {
      await deleteDoc(doc(db, "users", uid, "pushTokens", tokenId));
      localStorage.removeItem(`aone-push-token:${uid}`);
    } catch (error) {
      showToast(`Could not disable this device's push token: ${errorMessage(error)}`, "error");
    }
  }
  try {
    await signOut(auth);
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

function filterEmployees() {
  const needle = document.querySelector("#employee-search").value.trim().toLowerCase();
  const filter = document.querySelector("#employee-status").value;
  const items = directoryEmployees().filter((employee) => {
    const matchesFilter = filter === "all" || (filter === "active" ? employee.active : !employee.active);
    const matchesSearch = `${employee.fullName} ${employee.employeeId} ${employee.department} ${employee.designation} ${employee.email}`.toLowerCase().includes(needle);
    return matchesFilter && matchesSearch;
  });
  document.querySelector("#employees-table").innerHTML = employeeDirectory(items);
  document.querySelectorAll("[data-toggle-employee]").forEach((button) => button.addEventListener("click", () => toggleEmployee(button.dataset.toggleEmployee)));
  document.querySelectorAll("[data-edit-employee]").forEach((button) => button.addEventListener("click", () => editEmployee(button.dataset.editEmployee)));
}

async function audit(action, targetType, targetId, details = {}) {
  await addDoc(collection(db, "auditLogs"), {
    actorUid: state.user.uid, action, targetType, targetId, details,
    department: state.manager ? state.profile.department : "",
    createdAt: serverTimestamp()
  });
}

async function saveEmployee(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const uid = values.uid;
  if (!uid || !state.employees.some((employee) => employee.id === uid)) {
    showToast("Select an existing employee to update.", "error");
    return;
  }
  const updates = { ...values };
  delete updates.uid;
  delete updates.email;
  updates.fullName = updates.fullName.trim();
  updates.employeeId = updates.employeeId.trim();
  updates.department = updates.department.trim();
  updates.designation = updates.designation.trim();
  setBusy(true);
  try {
    await updateDoc(doc(db, "users", uid), { ...updates, updatedAt: serverTimestamp() });
    await audit("employee.updated", "user", uid, { employeeId: updates.employeeId });
    document.querySelector("#employee-dialog").close();
    showToast("Employee details updated.");
    await loadWorkspace();
    state.page = "employees";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

function editEmployee(uid) {
  const employee = state.employees.find((item) => item.id === uid);
  if (!employee) return;
  const dialog = document.querySelector("#employee-dialog");
  const form = document.querySelector("#employee-form");
  form.elements.uid.value = uid;
  for (const key of ["fullName", "email", "employeeId", "department", "designation", "role", "shiftId", "joiningDate"]) {
    form.elements[key].value = employee[key] || "";
  }
  form.elements.email.readOnly = true;
  dialog.querySelector(".eyebrow").textContent = "EMPLOYEE DETAILS";
  dialog.querySelector("h2").textContent = "Edit employee";
  dialog.querySelector(".modal-copy").textContent = "Update the employee profile and assigned shift. Their login email cannot be changed here.";
  dialog.querySelector(".modal-actions button[type=submit]").textContent = "Save changes";
  dialog.showModal();
}

async function toggleEmployee(uid) {
  const employee = state.employees.find((item) => item.id === uid);
  if (!employee || !window.confirm(`${employee.active ? "Deactivate" : "Reactivate"} ${employee.fullName}?`)) return;
  try {
    await updateDoc(doc(db, "users", uid), { active: !employee.active, updatedAt: serverTimestamp() });
    await audit(employee.active ? "employee.deactivated" : "employee.activated", "user", uid);
    showToast(`${employee.fullName} ${employee.active ? "deactivated" : "reactivated"}.`);
    await loadWorkspace();
    state.page = "employees";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

let reportRows = [];
let reportFilterKey = "";
const reportDate = (record) => record.workDate || attendanceDate(record);
const correctionTimestamp = (date, time) => time ? factoryTimestamp(date, time) : null;

function applyApprovedCorrections(records, corrections) {
  const rows = records.map((record) => ({ ...record }));
  for (const correction of corrections) {
    const index = rows.findIndex((record) => record.uid === correction.uid && reportDate(record) === correction.date);
    if (index >= 0) {
      const original = rows[index];
      rows[index] = {
        ...original,
        originalCheckIn: original.originalCheckIn || original.checkIn || null,
        originalCheckOut: original.originalCheckOut || original.checkOut || null,
        checkIn: correction.requestedCheckIn ? correctionTimestamp(correction.date, correction.requestedCheckIn) : original.checkIn,
        checkOut: correction.requestedCheckOut ? correctionTimestamp(correction.requestedCheckOutDate || correction.date, correction.requestedCheckOut) : original.checkOut,
        corrected: true
      };
    } else if (correction.requestedCheckIn) {
      rows.push({
        id: `correction-${correction.id}`,
        uid: correction.uid,
        department: correction.department,
        workDate: correction.date,
        checkIn: correctionTimestamp(correction.date, correction.requestedCheckIn),
        checkOut: correctionTimestamp(correction.requestedCheckOutDate || correction.date, correction.requestedCheckOut),
        shiftId: correction.shiftId || state.employees.find((item) => item.id === correction.uid)?.shiftId || "",
        overtimeApproval: null,
        corrected: true
      });
    }
  }
  return rows;
}

function reportAbsences(from, to, employees, records, assignments, shiftFilter) {
  const presentKeys = new Set(records.map((record) => `${record.uid}|${reportDate(record)}`));
  const assignmentByDay = new Map(assignments.map((item) => [`${item.uid}|${item.date}`, item.shiftId]));
  const approvedLeave = new Set(state.leaves
    .filter((item) => item.status === "approved")
    .flatMap((item) => {
      const dates = [];
      const cursor = new Date(`${item.startDate}T12:00:00`);
      const end = new Date(`${item.endDate}T12:00:00`);
      while (cursor <= end) {
        dates.push(`${item.uid}|${todayKey(cursor)}`);
        cursor.setDate(cursor.getDate() + 1);
      }
      return dates;
    }));
  const today = todayKey();
  const now = new Date();
  const dailyCounts = new Map();
  const cursor = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (cursor <= end) {
    const date = todayKey(cursor);
    const [year, month, day] = date.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (state.settings?.workingDays?.includes(weekday) && date <= today) {
      for (const employee of employees) {
        if (!employee.active || employee.joiningDate > date) continue;
        const key = `${employee.id}|${date}`;
        if (presentKeys.has(key) || approvedLeave.has(key)) continue;
        const shiftId = assignmentByDay.get(key) || employee.shiftId;
        if (shiftFilter && shiftId !== shiftFilter) continue;
        const shift = selectedShift(shiftId);
        if (!shift) continue;
        const deadline = factoryTimestamp(date, shift.startTime).toDate();
        deadline.setMinutes(deadline.getMinutes() + Number(shift.absentAfterMinutes || 120));
        if (deadline > now) continue;
        const month = date.slice(0, 7);
        dailyCounts.set(month, (dailyCounts.get(month) || 0) + 1);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return { total: [...dailyCounts.values()].reduce((sum, count) => sum + count, 0), monthly: dailyCounts };
}

async function loadReport() {
  const from = document.querySelector("#report-from").value;
  const to = document.querySelector("#report-to").value;
  const department = document.querySelector("#report-department").value;
  const shiftFilter = document.querySelector("#report-shift").value;
  const results = document.querySelector("#report-results");
  if (!from || !to || from > to) {
    showToast("Choose a valid date range.", "error");
    return;
  }
  reportFilterKey = "";
  results.innerHTML = `<section class="panel"><div class="loading-inline"><span class="spinner"></span>Loading report…</div></section>`;
  try {
    const reportFrom = factoryTimestamp(from, "00:00");
    const reportTo = Timestamp.fromDate(new Date(factoryTimestamp(to, "23:59").toDate().getTime() + 59_999));
    const records = [];
    if (state.manager) {
      records.push(...await loadManagerAttendance(state.employees.map((employee) => employee.id), reportFrom, reportTo));
    } else {
      let lastDocument = null;
      const pageSize = 500;
      while (true) {
        const filters = [
          collection(db, "attendance"),
          where("checkIn", ">=", reportFrom),
          where("checkIn", "<=", reportTo),
          orderBy("checkIn", "desc"),
          ...(lastDocument ? [startAfter(lastDocument)] : []),
          limit(pageSize)
        ];
        const snapshot = await getDocs(query(...filters));
        records.push(...snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
        if (snapshot.size < pageSize) break;
        lastDocument = snapshot.docs[snapshot.docs.length - 1];
      }
    }
    const correctionSnapshots = state.manager
      ? await Promise.all(chunks(state.employees.map((employee) => employee.id)).map((uidChunk) => getDocs(query(
        collection(db, "corrections"),
        where("uid", "in", uidChunk),
        where("date", ">=", from),
        where("date", "<=", to),
        where("status", "==", "approved")
      ))))
      : [await getDocs(query(collection(db, "corrections"), where("date", ">=", from), where("date", "<=", to), where("status", "==", "approved")))];
    const approvedCorrections = [...new Map(correctionSnapshots.flatMap((snapshot) =>
      snapshot.docs.map((item) => [item.id, { id: item.id, ...item.data() }]))).values()];
    const correctedRecords = applyApprovedCorrections(
      records.map((record) => ({ ...record, employee: state.employees.find((item) => item.id === record.uid) })),
      approvedCorrections
    );
    const assignmentFilters = [
      collection(db, "shiftAssignments"),
      ...(state.manager ? [where("department", "==", state.profile.department)] : []),
      where("date", ">=", from),
      where("date", "<=", to)
    ];
    const assignmentSnapshot = await getDocs(query(...assignmentFilters));
    const assignments = assignmentSnapshot.docs.map((item) => item.data());
    reportRows = correctedRecords.filter((record) => {
      const employee = state.employees.find((item) => item.id === record.uid);
      return (!department || employee?.department === department)
        && (!shiftFilter || record.shiftId === shiftFilter)
        && reportDate(record) >= from && reportDate(record) <= to;
    }).map((record) => ({ ...record, employee: state.employees.find((item) => item.id === record.uid) }));
    reportFilterKey = `${from}|${to}|${department}|${shiftFilter}`;
    const activeEmployees = state.employees.filter((item) => item.active && (!department || item.department === department));
    const activeCount = shiftFilter
      ? activeEmployees.filter((item) => item.shiftId === shiftFilter || reportRows.some((record) => record.uid === item.id && record.shiftId === shiftFilter)).length
      : activeEmployees.length;
    const lateCount = reportRows.filter((record) => isLate(record, record.employee)).length;
    const totalOvertime = reportRows.reduce((total, record) => total + overtimeMinutes(record, record.employee), 0);
    const absences = reportAbsences(from, to, activeEmployees, correctedRecords, assignments, shiftFilter);
    const trendMonths = [...new Set([...reportRows.map((record) => reportDate(record).slice(0, 7)), ...absences.monthly.keys()])].sort();
    const trendData = trendMonths.map((month) => ({
      month,
      late: reportRows.filter((record) => reportDate(record).startsWith(month) && isLate(record, record.employee)).length,
      overtime: reportRows.filter((record) => reportDate(record).startsWith(month)).reduce((sum, record) => sum + overtimeMinutes(record, record.employee), 0),
      absent: absences.monthly.get(month) || 0
    }));
    const maxTrend = Math.max(1, ...trendData.flatMap((item) => [item.late, item.absent]));
    results.innerHTML = `<div class="stat-grid report-stats"><article class="stat-card"><div class="stat-top"><span>Attendance records</span><span class="stat-icon blue">▦</span></div><strong>${reportRows.length}</strong><small>Selected date range</small></article><article class="stat-card"><div class="stat-top"><span>Late check-ins</span><span class="stat-icon orange">◷</span></div><strong>${lateCount}</strong><small>Beyond shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Absences</span><span class="stat-icon red">!</span></div><strong>${absences.total}</strong><small>After shift deadline; approved leave excluded</small></article><article class="stat-card"><div class="stat-top"><span>Overtime</span><span class="stat-icon purple">◷</span></div><strong>${formatOvertime(totalOvertime)}</strong><small>Calculated before approval</small></article></div><section class="panel"><div class="panel-heading"><div><h2>Monthly trends</h2><p>Late arrivals, absences and calculated overtime</p></div></div><div class="month-trends">${trendData.map((item) => `<article class="month-trend"><b>${dateLabel(`${item.month}-01`)}</b><span>Late ${item.late} · Absent ${item.absent} · Overtime ${formatOvertime(item.overtime)}</span><div class="trend-bars"><i class="late-trend" style="width:${item.late / maxTrend * 100}%"></i><i class="absent-trend" style="width:${item.absent / maxTrend * 100}%"></i></div></article>`).join("") || emptyState("No data for this period", "Choose a date range with attendance records.", icons.chart)}</div></section><section class="panel"><div class="panel-heading"><div><h2>Attendance details</h2><p>${dateLabel(from)} – ${dateLabel(to)} · ${reportRows.length} records</p></div></div>${attendanceTable(reportRows, null)}</section><section class="panel payroll-approval-panel"><div class="panel-heading"><div><h2>Overtime approvals</h2><p>Calculated overtime must be reviewed by an administrator or assigned department manager before it is included in approved payroll totals.</p></div></div>${overtimeApprovalTable()}</section>`;
    results.querySelectorAll("[data-overtime-review]").forEach((button) => button.addEventListener("click", () => reviewOvertime(button)));
  } catch (error) {
    results.innerHTML = `<div class="notice error">${escapeHtml(errorMessage(error))}</div>`;
  }
}

function exportReport() {
  if (!hasCurrentReport()) {
    showToast("Apply a report filter before exporting.", "error");
    return;
  }
  const columns = ["date", "employeeId", "fullName", "department", "designation", "shift", "checkIn", "checkOut", "overtime", "status", "corrected"];
  const rows = reportRows.map((record) => {
    const employee = record.employee || {};
    const status = attendanceStatus(record, employee);
    const values = [reportDate(record), employee.employeeId, employee.fullName, employee.department, employee.designation, selectedShift(record.shiftId || employee.shiftId)?.name, timeLabel(record.checkIn), timeLabel(record.checkOut), record.checkOut ? formatOvertime(overtimeMinutes(record, employee)) : "", status, record.corrected ? "Yes" : "No"];
    return values;
  });
  downloadCsv(columns, rows, `attendance-${document.querySelector("#report-from").value}-to-${document.querySelector("#report-to").value}.csv`);
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(columns, rows, filename) {
  const lines = [columns, ...rows].map((row) => row.map(csvCell).join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function hasCurrentReport() {
  const from = document.querySelector("#report-from")?.value;
  const to = document.querySelector("#report-to")?.value;
  const department = document.querySelector("#report-department")?.value;
  const shift = document.querySelector("#report-shift")?.value;
  return Boolean(from && to && reportFilterKey === `${from}|${to}|${department}|${shift}`);
}

function exportPayrollCsv() {
  if (!hasCurrentReport()) {
    showToast("Apply a report filter before exporting.", "error");
    return;
  }
  const from = document.querySelector("#report-from").value;
  const to = document.querySelector("#report-to").value;
  const department = document.querySelector("#report-department").value;
  const activeEmployees = state.employees.filter((employee) =>
    employee.active && employee.joiningDate <= to && (!department || employee.department === department));
  const employees = new Map(activeEmployees.map((employee) => [employee.id, employee]));
  reportRows.forEach((record) => {
    if (record.employee && (!department || record.employee.department === department)) employees.set(record.uid, record.employee);
  });
  const columns = [
    "periodStart", "periodEnd", "employeeId", "fullName", "department", "designation",
    "workedDays", "completedShifts", "calculatedOvertimeMinutes", "approvedOvertimeMinutes",
    "approvedOvertimeHours", "pendingOvertimeMinutes", "rejectedOvertimeMinutes"
  ];
  const rows = [...employees.entries()].sort(([, left], [, right]) => left.fullName.localeCompare(right.fullName)).map(([uid, employee]) => {
    const attendance = reportRows.filter((record) => record.uid === uid);
    const workedDays = new Set(attendance.map((record) => attendanceDate(record))).size;
    const completedShifts = attendance.filter((record) => record.checkOut).length;
    const calculatedOvertime = attendance.reduce((sum, record) => sum + overtimeMinutes(record, employee), 0);
    const approvedOvertime = attendance.reduce((sum, record) =>
      sum + (record.overtimeApproval === "approved" ? overtimeMinutes(record, employee) : 0), 0);
    const pendingOvertime = attendance.reduce((sum, record) =>
      sum + (!record.overtimeApproval && overtimeMinutes(record, employee) ? overtimeMinutes(record, employee) : 0), 0);
    const rejectedOvertime = attendance.reduce((sum, record) =>
      sum + (record.overtimeApproval === "rejected" ? overtimeMinutes(record, employee) : 0), 0);
    return [
      from, to, employee.employeeId, employee.fullName, employee.department, employee.designation,
      workedDays, completedShifts, calculatedOvertime, approvedOvertime,
      (approvedOvertime / 60).toFixed(2), pendingOvertime, rejectedOvertime
    ];
  });
  downloadCsv(columns, rows, `payroll-attendance-${from}-to-${to}.csv`);
}

async function submitLeave(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.startDate > values.endDate) {
    showToast("The leave end date must be on or after the start date.", "error");
    return;
  }
  setBusy(true);
  try {
    await addDoc(collection(db, "leaveRequests"), {
      uid: state.user.uid, employeeName: state.profile.fullName, department: state.profile.department, ...values,
      status: "pending", createdAt: serverTimestamp(), reviewedBy: null, reviewedAt: null
    });
    showToast("Leave request submitted.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function submitCorrection(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  if (!values.requestedCheckIn && !values.requestedCheckOut) {
    showToast("Enter a requested check-in or check-out time.", "error");
    return;
  }
  setBusy(true);
  try {
    const attendanceRef = doc(db, "attendance", attendanceId(state.user.uid, new Date(`${values.date}T12:00:00`)));
    const [attendanceSnapshot, assignmentSnapshot] = await Promise.all([
      getDoc(attendanceRef),
      getDoc(doc(db, "shiftAssignments", `${state.user.uid}_${values.date}`))
    ]);
    const existingRecord = attendanceSnapshot.exists() ? attendanceSnapshot.data() : null;
    if (!existingRecord && !values.requestedCheckIn) {
      throw new Error("A requested check-in time is required when no attendance record exists for that day.");
    }
    const shiftId = existingRecord?.shiftId || (assignmentSnapshot.exists() ? assignmentSnapshot.data().shiftId : state.profile.shiftId);
    const shift = selectedShift(shiftId);
    const currentCheckIn = values.requestedCheckIn || (existingRecord?.checkIn?.toDate
      ? factoryLocalTime(existingRecord.checkIn.toDate()).minute
      : null);
    const requestedInMinute = values.requestedCheckIn ? minutesOfDay(values.requestedCheckIn) : currentCheckIn;
    if (values.requestedCheckOut && requestedInMinute !== null
      && values.requestedCheckOut <= values.requestedCheckIn
      && minutesOfDay(shift?.endTime) > minutesOfDay(shift?.startTime)) {
      throw new Error("Requested check-out must be later than check-in for a non-overnight shift.");
    }
    let requestedCheckOutDate = values.date;
    if (values.requestedCheckOut && requestedInMinute !== null
      && minutesOfDay(values.requestedCheckOut) <= requestedInMinute
      && shift && minutesOfDay(shift.endTime) <= minutesOfDay(shift.startTime)) {
      const nextDate = new Date(`${values.date}T12:00:00`);
      nextDate.setDate(nextDate.getDate() + 1);
      requestedCheckOutDate = todayKey(nextDate);
    }
    await addDoc(collection(db, "corrections"), {
      uid: state.user.uid,
      employeeName: state.profile.fullName,
      department: state.profile.department,
      shiftId,
      requestedCheckOutDate: values.requestedCheckOut ? requestedCheckOutDate : "",
      ...values,
      status: "pending", createdAt: serverTimestamp(), reviewedBy: null, reviewedAt: null
    });
    showToast("Correction request submitted for review.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function submitShiftSwap(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const target = state.employees.find((item) => item.id === values.toUid);
  if (!target || !target.active || target.department !== state.profile.department) {
    showToast("Choose an active teammate in your department.", "error");
    return;
  }
  if (values.date < factoryLocalTime().date) {
    showToast("Choose today or a future date for the shift swap.", "error");
    return;
  }
  setBusy(true);
  try {
    const requesterAssignmentRef = doc(db, "shiftAssignments", `${state.user.uid}_${values.date}`);
    const targetAssignmentRef = doc(db, "shiftAssignments", `${target.id}_${values.date}`);
    const [requesterAssignment, targetAssignment] = await Promise.all([
      getDoc(requesterAssignmentRef),
      getDoc(targetAssignmentRef)
    ]);
    if (requesterAssignment.exists() || targetAssignment.exists()) {
      throw new Error("A shift swap is already assigned to one of these employees on that date.");
    }
    const fromShiftId = state.profile.shiftId;
    const toShiftId = target.shiftId;
    if (!fromShiftId || !toShiftId || fromShiftId === toShiftId) {
      throw new Error("A swap requires two employees assigned to different shifts.");
    }
    await addDoc(collection(db, "shiftSwaps"), {
      fromUid: state.user.uid,
      toUid: target.id,
      fromName: state.profile.fullName,
      toName: target.fullName,
      department: state.profile.department,
      date: values.date,
      fromShiftId,
      toShiftId,
      status: "pending_peer",
      createdAt: serverTimestamp(),
      peerAcceptedAt: null,
      reviewedBy: null,
      reviewedAt: null
    });
    showToast("Shift swap request sent to your teammate.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function respondToShiftSwap(swapId, status) {
  const swap = state.shiftSwaps.find((item) => item.id === swapId);
  if (!swap || swap.toUid !== state.user.uid || swap.status !== "pending_peer" || !["pending", "declined"].includes(status)) return;
  try {
    await updateDoc(doc(db, "shiftSwaps", swapId), {
      status,
      peerAcceptedAt: serverTimestamp()
    });
    showToast(status === "pending" ? "You accepted. The manager will review the swap." : "Shift swap declined.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function reviewShiftSwap(compoundKey) {
  const [swapId, status] = compoundKey.split(":");
  if (!["approved", "rejected"].includes(status)) return;
  const swapRef = doc(db, "shiftSwaps", swapId);
  const auditRef = doc(collection(db, "auditLogs"));
  setBusy(true);
  try {
    await runTransaction(db, async (transaction) => {
      const swapSnapshot = await transaction.get(swapRef);
      if (!swapSnapshot.exists() || swapSnapshot.data().status !== "pending") {
        throw new Error("This shift swap is no longer pending manager review.");
      }
      const swap = swapSnapshot.data();
      if (status === "approved") {
        const fromAssignmentRef = doc(db, "shiftAssignments", `${swap.fromUid}_${swap.date}`);
        const toAssignmentRef = doc(db, "shiftAssignments", `${swap.toUid}_${swap.date}`);
        const [fromAssignment, toAssignment] = await Promise.all([
          transaction.get(fromAssignmentRef),
          transaction.get(toAssignmentRef)
        ]);
        if (fromAssignment.exists() || toAssignment.exists()) {
          throw new Error("A shift assignment already exists for one employee on that date.");
        }
        transaction.set(fromAssignmentRef, {
          uid: swap.fromUid, department: swap.department, date: swap.date,
          shiftId: swap.toShiftId, requestId: swapId, updatedAt: serverTimestamp()
        });
        transaction.set(toAssignmentRef, {
          uid: swap.toUid, department: swap.department, date: swap.date,
          shiftId: swap.fromShiftId, requestId: swapId, updatedAt: serverTimestamp()
        });
      }
      transaction.update(swapRef, { status, reviewedBy: state.user.uid, reviewedAt: serverTimestamp() });
      transaction.set(auditRef, {
        actorUid: state.user.uid,
        action: `shiftSwap.${status}`,
        targetType: "shiftSwap",
        targetId: swapId,
        department: state.manager ? state.profile.department : "",
        createdAt: serverTimestamp()
      });
    });
    showToast(`Shift swap ${status}.`);
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function saveEmergencyContact(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  values.name = values.name.trim();
  values.relationship = values.relationship.trim();
  values.phone = values.phone.trim();
  setBusy(true);
  try {
    await setDoc(doc(db, "emergencyContacts", state.user.uid), { ...values, updatedAt: serverTimestamp() }, { merge: true });
    state.emergencyContacts = [{ id: state.user.uid, ...values }];
    showToast("Emergency contact saved.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function submitIncident(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  setBusy(true);
  try {
    await addDoc(collection(db, "incidents"), {
      uid: state.user.uid,
      employeeName: state.profile.fullName,
      department: state.profile.department,
      ...values,
      status: "open",
      createdAt: serverTimestamp(),
      reviewedBy: null,
      reviewedAt: null,
      reviewerNote: ""
    });
    showToast("Incident report submitted.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function reviewIncident(incidentId) {
  const incident = state.incidents.find((item) => item.id === incidentId);
  if (!incident || incident.status !== "open") return;
  const reviewerNote = window.prompt("Optional review note (leave blank if none):", "");
  if (reviewerNote === null) return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "incidents", incidentId), {
      status: "resolved",
      reviewedBy: state.user.uid,
      reviewedAt: serverTimestamp(),
      reviewerNote: reviewerNote.trim().slice(0, 500)
    });
    const auditRef = doc(collection(db, "auditLogs"));
    batch.set(auditRef, {
      actorUid: state.user.uid,
      action: "incident.resolved",
      targetType: "incident",
      targetId: incidentId,
      department: state.manager ? state.profile.department : "",
      createdAt: serverTimestamp()
    });
    await batch.commit();
    showToast("Incident marked resolved.");
    await loadWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function reviewRequest(compoundKey) {
  const [type, id, status] = compoundKey.split(":");
  if (!canReviewTeam() || !["leave", "correction"].includes(type) || !["approved", "rejected"].includes(status)) return;
  const collectionName = type === "leave" ? "leaveRequests" : "corrections";
  setBusy(true);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, collectionName, id), {
      status, reviewedBy: state.user.uid, reviewedAt: serverTimestamp()
    });
    const auditRef = doc(collection(db, "auditLogs"));
    batch.set(auditRef, {
      actorUid: state.user.uid,
      action: `${type}.${status}`,
      targetType: collectionName,
      targetId: id,
      department: state.manager ? state.profile.department : "",
      createdAt: serverTimestamp()
    });
    await batch.commit();
    showToast(`Request ${status}.`);
    await loadWorkspace();
    state.page = "requests";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function reviewOvertime(button) {
  const [recordId, status] = button.dataset.overtimeReview.split(":");
  if (!["approved", "rejected"].includes(status)) return;
  button.disabled = true;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "attendance", recordId), {
      overtimeApproval: status,
      overtimeReviewedBy: state.user.uid,
      overtimeReviewedAt: serverTimestamp()
    });
    batch.set(doc(collection(db, "auditLogs")), {
      actorUid: state.user.uid,
      action: `attendance.overtime.${status}`,
      targetType: "attendance",
      targetId: recordId,
      department: state.manager ? state.profile.department : "",
      createdAt: serverTimestamp()
    });
    await batch.commit();
    showToast(`Overtime ${status}.`);
    await loadReport();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function saveWorkingDays(event) {
  event.preventDefault();
  const workingDays = [...event.currentTarget.querySelectorAll("input[name=day]:checked")].map((input) => Number(input.value));
  if (!workingDays.length) {
    showToast("Select at least one factory working day.", "error");
    return;
  }
  setBusy(true);
  try {
    await setDoc(doc(db, "settings", "factory"), { ...state.settings, workingDays, updatedAt: serverTimestamp() });
    await audit("settings.workingDays.updated", "settings", "factory", { workingDays });
    showToast("Factory working days saved.");
    await loadWorkspace();
    state.page = "settings";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

function showShiftDialog(id = "") {
  const shift = selectedShift(id);
  const host = document.querySelector("#shift-dialog-root");
  host.innerHTML = `<dialog id="shift-dialog" class="modal"><form id="shift-form" class="modal-card"><div class="modal-heading"><div><div class="eyebrow">SHIFT CONFIGURATION</div><h2>${shift ? "Edit shift" : "Add a shift"}</h2></div><button type="button" class="modal-close" data-close>×</button></div><input type="hidden" name="id" value="${escapeHtml(id)}"><div class="form-grid"><label>Shift name<input name="name" required maxlength="50" value="${escapeHtml(shift?.name || "")}"></label><label>Start time<input name="startTime" type="time" required value="${escapeHtml(shift?.startTime || "08:00")}"></label><label>End time<input name="endTime" type="time" required value="${escapeHtml(shift?.endTime || "16:00")}"></label><label>Grace period (minutes)<input name="graceMinutes" type="number" min="0" max="180" value="${Number(shift?.graceMinutes ?? 10)}" required></label><label>Half-day hours<input name="halfDayHours" type="number" min="1" max="12" value="${Number(shift?.halfDayHours ?? 4)}" required></label><label class="field-full">Absence deadline after shift starts (minutes)<input name="absentAfterMinutes" type="number" min="1" max="720" value="${Number(shift?.absentAfterMinutes ?? 120)}" required><small>Employees are not counted absent until this many minutes after the shift starts.</small></label></div><div class="modal-actions"><button type="button" class="button outline" data-close>Cancel</button><button class="button primary" type="submit">Save shift</button></div></form></dialog>`;
  host.querySelector("#shift-dialog").showModal();
  host.querySelector("[data-close]").addEventListener("click", () => host.querySelector("#shift-dialog").close());
  host.querySelector("#shift-form").addEventListener("submit", saveShift);
}

async function saveShift(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const id = values.id || `shift-${crypto.randomUUID()}`;
  delete values.id;
  values.graceMinutes = Number(values.graceMinutes);
  values.absentAfterMinutes = Number(values.absentAfterMinutes);
  values.halfDayHours = Number(values.halfDayHours);
  setBusy(true);
  try {
    await setDoc(doc(db, "shifts", id), { ...values, updatedAt: serverTimestamp() }, { merge: true });
    await audit("shift.saved", "shift", id);
    showToast("Shift saved.");
    await loadWorkspace();
    state.page = "settings";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function checkIn() {
  if (state.checkInPending) return;
  if (state.attendance.some((item) => attendanceDate(item) === todayKey())) {
    renderWorkspace();
    showToast("You have already checked in today.", "error");
    return;
  }
  state.checkInPending = true;
  const button = document.querySelector("#checkin");
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.dataset.originalText ||= button.textContent;
    button.textContent = translateText("Please wait…");
  }
  const shift = employeeShift(state.profile);
  const now = new Date();
  const recordId = attendanceId(state.user.uid, now);
  const workDate = factoryLocalTime(now).date;
  const attendanceRef = doc(db, "attendance", recordId);
  try {
    const created = await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(attendanceRef);
      if (existing.exists()) return false;
      transaction.set(attendanceRef, {
        uid: state.user.uid, dayYear: now.getUTCFullYear(), dayMonth: now.getUTCMonth() + 1,
        dayOfMonth: now.getUTCDate(),
        workDate,
        department: state.profile.department,
        shiftId: state.effectiveShiftId || state.profile.shiftId,
        checkIn: serverTimestamp(), checkOut: null, createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return true;
    });
    if (!created) {
      await loadWorkspace();
      renderWorkspace();
      showToast("You have already checked in today.", "error");
      return;
    }
    await loadWorkspace();
    renderWorkspace();
    const record = state.attendance.find((item) => attendanceDate(item) === todayKey());
    showToast(record && isLate(record, state.profile)
      ? "Late check-in recorded."
      : `Checked in${shift ? ` for ${shift.name}` : ""}.`);
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    state.checkInPending = false;
    if (button?.isConnected) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      if (button.dataset.originalText) {
        button.textContent = button.dataset.originalText;
      }
    }
  }
}

async function checkOut() {
  if (state.checkOutPending) return;
  const record = state.attendance.find((item) => attendanceDate(item) === todayKey());
  if (!record || !record.checkIn) {
    showToast("Check in before checking out.", "error");
    return;
  }
  if (record.checkOut) {
    showToast("You have already checked out today.", "error");
    return;
  }
  state.checkOutPending = true;
  const button = document.querySelector("#checkout");
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.dataset.originalText ||= button.textContent;
    button.textContent = translateText("Please wait…");
  }
  try {
    const attendanceRef = doc(db, "attendance", record.id);
    const checkedOut = await runTransaction(db, async (transaction) => {
      const current = await transaction.get(attendanceRef);
      if (!current.exists() || !current.data().checkIn || current.data().checkOut) return false;
      transaction.update(attendanceRef, { checkOut: serverTimestamp(), updatedAt: serverTimestamp() });
      return true;
    });
    if (!checkedOut) {
      await loadWorkspace();
      showToast("You have already checked out today.", "error");
      return;
    }
    await loadWorkspace();
    const completedRecord = state.attendance.find((item) => item.id === record.id);
    const overtime = overtimeMinutes(completedRecord, state.profile);
    showToast(overtime
      ? `Checked out. Overtime recorded: ${formatOvertime(overtime)}.`
      : "Checked out. Have a great day!");
  } catch (error) {
    showToast(error.code === "permission-denied" ? "Check-out was blocked. It may already be recorded." : errorMessage(error), "error");
  } finally {
    state.checkOutPending = false;
    if (button?.isConnected) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      if (button.dataset.originalText) {
        button.textContent = button.dataset.originalText;
      }
    }
  }
}

function filterPersonalHistory() {
  const month = document.querySelector("#attendance-month").value;
  const records = state.attendance.filter((record) => attendanceDate(record).startsWith(month));
  document.querySelector("#month-count").textContent = records.length;
  document.querySelector("#month-late").textContent = records.filter((record) => isLate(record, state.profile)).length;
  document.querySelector("#personal-history").innerHTML = attendanceTable(records, state.profile);
}

if (isFirebaseConfigured) {
  let googleRedirectError = null;
  const googleRedirectResult = getRedirectResult(auth).catch((error) => {
    googleRedirectError = error;
  });
  onAuthStateChanged(auth, async (user) => {
    if (state.authFlow) return;
    state.user = user;
    if (!user) {
      notificationsUnsubscribe?.();
      notificationsUnsubscribe = null;
      notificationsListenerUid = "";
      leaveUpdatesUnsubscribe?.();
      leaveUpdatesUnsubscribe = null;
      leaveUpdatesListenerKey = "";
      foregroundMessageUnsubscribe?.();
      foregroundMessageUnsubscribe = null;
      if (shiftReminderTimer) window.clearInterval(shiftReminderTimer);
      shiftReminderTimer = null;
      state.notifications = [];
      state.liveNotifications = [];
      state.notificationPushEnabled = false;
      renderAuth(googleRedirectError ? errorMessage(googleRedirectError) : "");
      return;
    }
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    try {
      await loadWorkspace();
    } catch (error) {
      if (isOfflineError(error)) {
        renderOfflineWorkspace(error);
        return;
      }
      renderWorkspaceLoadError(error);
    }
  });
  googleRedirectResult.then(() => {
    if (!googleRedirectError) return;
    const message = errorMessage(googleRedirectError);
    if (auth.currentUser) showToast(message, "error");
    else if (state.authView === "signup") renderSignup(message);
    else renderAuth(message);
  });
}

window.addEventListener("online", () => {
  if (auth?.currentUser && document.querySelector("#retry-workspace")) retryWorkspace();
});

if (!isFirebaseConfigured) renderAuth();
