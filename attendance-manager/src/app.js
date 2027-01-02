import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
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
import {
  mountAuthScene,
  mountHeroShowcase,
  setAmbientTheme,
  setAuthCameraView,
  setAuthRoomFinish,
  unmountAuthScene,
  unmountHeroShowcase
} from "./scene3d.js";
import { initTilt3d, refreshTilt3d } from "./tilt3d.js";
import {
  evaluateGeofence,
  formatDurationHms,
  getHolidayMap,
  getWorkAnniversaries,
  openPhotoLightbox,
  openPrintableIdCard,
  speakAttendance,
  whatsAppUrl
} from "./features.js";

const appRoot = document.querySelector("#app");
if (typeof window !== "undefined" && [
  "attendance-manager-gamma-five.vercel.app",
  "attendance-manager-manish-5e4b.vercel.app"
].includes(window.location?.hostname)) {
  window.location.replace(`https://aonesharma.vercel.app${window.location.pathname}${window.location.search}${window.location.hash}`);
}
const toastRoot = document.querySelector("#toast-root");
const LANGUAGE_KEY = "forgepoint-language";
const THEME_KEY = "aone-theme";
const FACTORY_DEFAULT_SHIFT = Object.freeze({
  id: "factory-main-shift",
  name: "Factory Shift (9 AM – 7 PM)",
  startTime: "09:00",
  endTime: "19:00",
  graceMinutes: 10,
  absentAfterMinutes: 120,
  halfDayHours: 6
});
const state = {
  user: null, profile: null, admin: false, manager: false, page: "overview",
  employees: [], shifts: [], attendance: [], monthAttendance: [], leaves: [], corrections: [], announcements: [],
  supportChats: [], supportMessages: [], activeSupportChatId: "",
  incidents: [], shiftSwaps: [], emergencyContacts: [], effectiveShiftId: "", salarySlips: [], advances: [],
  shiftAssignments: [], remoteApprovals: [], quickAdvanceUid: "",
  notifications: [], liveNotifications: [], notificationPushEnabled: false, notificationPermission: "default",
  notificationSetupError: "",
  settings: null, auditLogs: [], busy: false, authFlow: false, workspaceRetrying: false,
  checkInPending: false, checkOutPending: false, lastCheckError: null,
  language: localStorage.getItem(LANGUAGE_KEY) === "hi" ? "hi" : "en",
  theme: localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light",
  voiceEnabled: localStorage.getItem("aone-voice-enabled") !== "false",
  roomFinish: "teal",
  roomCameraView: "suite",
  authView: "home", authMessage: "", authSuccess: false, phoneNumber: "+91 ", phoneCode: "",
  emailAddress: "", employeeProfileName: ""
};
document.documentElement.classList.toggle("theme-dark", state.theme === "dark");
const DEFAULT_DISPLAY_PHONE = "+91 85272 60291";
const activeDisplayPhone = () => state.settings?.company?.phone || DEFAULT_DISPLAY_PHONE;
const DEFAULT_WHATSAPP_NUMBER = "917050007624";
const activeWhatsAppNumber = () => state.settings?.company?.whatsapp || globalThis.aoneFactoryWhatsApp || DEFAULT_WHATSAPP_NUMBER;
const activeFactoryAddress = () => {
  const saved = String(state.settings?.company?.address || "").trim();
  if (saved) return saved;
  const pub = String(globalThis.aoneFactoryAddress || "").trim();
  if (pub) return pub;
  return state.language === "hi"
    ? "एवन शर्मा फर्नीचर फ़ैक्टरी (Google Maps में लोकेशन खोलें)"
    : "Aone Sharma Furniture Factory (Tap to view on Google Maps)";
};
const activeFactoryMapUrl = () => {
  const geo = state.settings?.geofence;
  if (geo && Number.isFinite(Number(geo.latitude)) && Number.isFinite(Number(geo.longitude)) && geo.latitude != null && geo.longitude != null) {
    return `https://maps.google.com/?q=${Number(geo.latitude)},${Number(geo.longitude)}`;
  }
  const pubUrl = String(globalThis.aoneFactoryMapUrl || "").trim();
  if (/^https:\/\//i.test(pubUrl)) return pubUrl;
  const addr = String(state.settings?.company?.address || globalThis.aoneFactoryAddress || "Aone Sharma Furniture Factory").trim();
  return `https://maps.google.com/?q=${encodeURIComponent(addr)}`;
};
const activeFactoryHours = () => String(globalThis.aoneFactoryHours || "Open All Days (Mon – Sun) · 9:00 AM – 9:00 PM");

const validPhotoUrl = (url = "") => {
  const s = String(url || "").trim();
  return (/^https:\/\//i.test(s) && s.length <= 600) || /^data:image\/(jpeg|png|webp);base64,/.test(s) ? s : "";
};
const currentAdminPhotoUrl = () => validPhotoUrl(state.settings?.adminPhotoURL || (state.admin ? state.user?.photoURL : "") || "");
function avatarMarkup(name = "", photoUrl = "", extraClass = "") {
  const safeName = String(name || "User");
  const initials = safeName.split(/\s+/).map((part) => part[0] || "").slice(0, 2).join("").toUpperCase() || "U";
  const src = validPhotoUrl(photoUrl);
  if (src) {
    return `<span class="avatar ${extraClass} has-photo" data-initials="${escapeHtml(initials)}"><img src="${escapeHtml(src)}" alt="${escapeHtml(safeName)}" referrerpolicy="no-referrer" loading="lazy"></span>`;
  }
  return `<span class="avatar ${extraClass}">${escapeHtml(initials)}</span>`;
}
document.addEventListener("error", (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement)) return;
  const host = img.closest(".avatar.has-photo");
  if (!host) return;
  host.classList.remove("has-photo");
  host.textContent = host.dataset.initials || "U";
}, true);

function ensureWhatsAppSupportFab() {
  try {
    let fab = document.querySelector("#wa-support-fab");
    const waNumber = activeWhatsAppNumber();
    const who = state.profile ? `${state.profile.fullName} (${state.profile.employeeId})` : "Visitor";
    const href = whatsAppUrl(waNumber, `Hello Aone Sharma Furniture Support,\nFrom: ${who}\nI need help with attendance / furniture inquiry.`);
    if (!fab) {
      fab = document.createElement("a");
      fab.id = "wa-support-fab";
      fab.className = "wa-support-fab";
      fab.target = "_blank";
      fab.rel = "noopener noreferrer";
      fab.setAttribute("aria-label", "WhatsApp Support +91 70500 07624");
      fab.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.46 15.05L2 22l5.1-1.52A9.9 9.9 0 1 0 12.04 2Zm0 18.08a8.18 8.18 0 0 1-4.17-1.14l-.3-.18-3.03.9.91-2.95-.2-.31a8.18 8.18 0 1 1 6.8 3.68Zm4.48-6.13c-.24-.12-1.45-.72-1.67-.8s-.39-.12-.55.12-.64.8-.78.97-.29.18-.53.06a6.7 6.7 0 0 1-1.97-1.22 7.36 7.36 0 0 1-1.36-1.7c-.14-.24-.01-.37.1-.49.11-.11.25-.29.37-.43s.16-.25.24-.41.04-.31-.02-.43-.55-1.33-.76-1.82c-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.31 2.74 2.74 0 0 0-.86 2.04 4.78 4.78 0 0 0 1 2.53 10.95 10.95 0 0 0 4.19 3.7 14 14 0 0 0 1.4.52 3.38 3.38 0 0 0 1.54.1 2.52 2.52 0 0 0 1.65-1.17 2.05 2.05 0 0 0 .14-1.17c-.06-.11-.22-.17-.47-.29Z"/></svg><span>WhatsApp</span>`;
      document.body.append(fab);
    }
    fab.href = href;
  } catch (error) {
    console.error("WhatsApp support button failed to initialize.", error);
  }
}

try {
  ensureWhatsAppSupportFab();
  initTilt3d();
  setAmbientTheme(state.theme === "dark");
} catch (error) {
  console.error("Optional UI enhancement failed to initialize.", error);
}

let shiftTimerInterval = null;

function showroomControls() {
  const views = [
    ["suite", "Suite View"],
    ["bedroom", "Bedroom"],
    ["kitchen", "Kitchen & Almirah"]
  ];
  const presets = [
    ["teal", "Teal Suite", "#1b7e88"],
    ["ivory", "Ivory Luxe", "#e4ddd0"],
    ["brass", "Royal Brass", "#c99a4a"],
    ["walnut", "Walnut Heritage", "#61361f"]
  ];
  return `<div class="showroom-controls">
    <div class="showroom-cam-pills" role="group" aria-label="3D Room Camera Angle">
      ${views.map(([key, label]) => `<button type="button" class="cam-btn ${state.roomCameraView === key ? "active" : ""}" data-cam-view="${key}" aria-pressed="${state.roomCameraView === key}">${label}</button>`).join("")}
    </div>
    <div class="showroom-swatches" role="group" aria-label="3D Room Finish">
      ${presets.map(([key, label, swatch]) => `<button type="button" class="swatch-btn ${state.roomFinish === key ? "active" : ""}" data-room-finish="${key}" aria-pressed="${state.roomFinish === key}"><i style="background:${swatch}"></i><span>${label}</span></button>`).join("")}
    </div>
  </div>`;
}

function bindShowcaseInteractions(root = document) {
  root.querySelectorAll("[data-cam-view]").forEach((btn) => {
    if (btn.dataset.camBound) return;
    btn.dataset.camBound = "1";
    btn.addEventListener("click", () => {
      state.roomCameraView = btn.dataset.camView;
      setAuthCameraView(state.roomCameraView);
      root.querySelectorAll("[data-cam-view]").forEach((other) => {
        const active = other === btn;
        other.classList.toggle("active", active);
        other.setAttribute("aria-pressed", String(active));
      });
    });
  });
  root.querySelectorAll("[data-room-finish]").forEach((btn) => {
    if (btn.dataset.finishBound) return;
    btn.dataset.finishBound = "1";
    btn.addEventListener("click", () => {
      state.roomFinish = btn.dataset.roomFinish;
      setAuthRoomFinish(state.roomFinish);
      root.querySelectorAll("[data-room-finish]").forEach((other) => {
        const active = other === btn;
        other.classList.toggle("active", active);
        other.setAttribute("aria-pressed", String(active));
      });
    });
  });
  root.querySelectorAll("[data-lightbox-src]").forEach((card) => {
    if (card.dataset.lbBound) return;
    card.dataset.lbBound = "1";
    const open = () => {
      const waNumber = activeWhatsAppNumber();
      openPhotoLightbox({
        src: card.dataset.lightboxSrc,
        title: card.dataset.lightboxTitle,
        copy: card.dataset.lightboxCopy,
        waHref: whatsAppUrl(waNumber, `Hello Aone Sharma Furniture, I am interested in "${card.dataset.lightboxTitle}". Please share details and pricing.`)
      });
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  });
  const visitForm = root.querySelector("#home-visit-form");
  if (visitForm && !visitForm.dataset.bound) {
    visitForm.dataset.bound = "1";
    visitForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = new FormData(visitForm);
      const name = String(values.get("customerName") || "").trim();
      const phone = String(values.get("customerPhone") || "").trim();
      const service = String(values.get("serviceType") || "Modular Kitchen / Custom Furniture");
      const address = String(values.get("address") || "").trim();
      const msg = `Hello Aone Sharma Furniture,\nI want to book a Home Visit / Custom Furniture Quote.\nName: ${name}\nPhone: ${phone}\nService: ${service}\nLocation / Address: ${address}`;
      window.open(whatsAppUrl(activeWhatsAppNumber(), msg), "_blank", "noopener,noreferrer");
      showToast("Opening WhatsApp to confirm your home visit booking.");
    });
  }
}

function enhanceAuth3d() {
  unmountHeroShowcase();
  if (shiftTimerInterval) {
    window.clearInterval(shiftTimerInterval);
    shiftTimerInterval = null;
  }
  const aside = document.querySelector(".auth-aside");
  if (aside && !aside.querySelector(".showroom-controls")) {
    aside.insertAdjacentHTML("beforeend", showroomControls());
  }
  mountAuthScene(aside);
  bindShowcaseInteractions(appRoot);
  refreshTilt3d(appRoot);
}
let notificationsUnsubscribe = null;
let notificationsListenerUid = "";
let leaveUpdatesUnsubscribe = null;
let leaveUpdatesListenerKey = "";
let broadcastUnsubscribes = [];
let broadcastListenerKey = "";
let supportChatsUnsubscribe = null;
let supportMessagesUnsubscribe = null;
let supportMessagesListenerChatId = "";
let supportChatsListenerUid = "";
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
  "Starting Aone Sharma Furniture…": "एवन शर्मा फर्नीचर शुरू हो रहा है…",
  "Welcome to your": "आपके",
  "workplace.": "कार्यस्थल में स्वागत है।",
  "FURNITURE CRAFT · TEAM ATTENDANCE": "फर्नीचर निर्माण · टीम उपस्थिति",
  "Sign in to securely access your attendance workspace.": "अपने उपस्थिति कार्यक्षेत्र में सुरक्षित रूप से साइन इन करें।",
  "Firebase setup required.": "Firebase सेटअप आवश्यक है।",
  "Copy your Firebase web app settings into": "साइन इन करने से पहले अपनी Firebase वेब ऐप सेटिंग यहाँ डालें:",
  "Email address": "ईमेल पता",
  "Phone number": "फोन नंबर",
  "Phone number with country code": "देश कोड सहित फोन नंबर",
  "Send SMS code": "SMS कोड भेजें",
  "Enter the SMS verification code": "SMS सत्यापन कोड दर्ज करें",
  "Verify code and continue": "कोड सत्यापित करके आगे बढ़ें",
  "Use phone OTP instead": "इसके बजाय फोन OTP इस्तेमाल करें",
  "Change phone number": "फोन नंबर बदलें",
  "Change email address": "ईमेल पता बदलें",
  "Enter your full name": "अपना पूरा नाम दर्ज करें",
  "Finish account setup": "खाता सेटअप पूरा करें",
  "This sign-in method is not enabled in Firebase Authentication. Ask the administrator to enable it.": "Firebase Authentication में यह साइन-इन तरीका चालू नहीं है। व्यवस्थापक से इसे चालू करने को कहें।",
  "Gmail address": "Gmail पता",
  "PHONE VERIFICATION": "फोन सत्यापन",
  "Create an account with your Gmail address and password. No email link is required.": "अपने Gmail पते और पासवर्ड से खाता बनाएँ। ईमेल लिंक की ज़रूरत नहीं है।",
  "Enter exactly 10 mobile digits after +91. Do not add another country code.": "+91 के बाद ठीक 10 मोबाइल अंक दर्ज करें। देश कोड दोबारा न लिखें।",
  "Announcements": "घोषणाएँ",
  "Dark mode": "डार्क मोड",
  "Light mode": "लाइट मोड",
  "This month's attendance": "इस महीने की उपस्थिति",
  "Present": "उपस्थित",
  "Late": "देर से",
  "Leave": "अवकाश",
  "Absent": "अनुपस्थित",
  "Overtime": "ओवरटाइम",
  "Optional location": "वैकल्पिक लोकेशन",
  "Location is optional. If allowed, your check-in location is saved for attendance review.": "लोकेशन वैकल्पिक है। अनुमति देने पर चेक-इन लोकेशन उपस्थिति समीक्षा के लिए सहेजी जाएगी।",
  "Use email and password instead": "इसके बजाय ईमेल और पासवर्ड इस्तेमाल करें",
  "Continue with Google": "Google के साथ जारी रखें",
  "Create your employee account": "कर्मचारी खाता बनाएँ",
  "Password": "पासवर्ड",
  "Forgot password?": "पासवर्ड भूल गए?",
  "Reset your password": "अपना पासवर्ड रीसेट करें",
  "Reset your": "अपना",
  "password.": "पासवर्ड रीसेट करें।",
  "ACCOUNT RECOVERY": "खाता पुनर्प्राप्ति",
  "EMPLOYEE SUPPORT": "कर्मचारी सहायता",
  "GET HELP": "सहायता प्राप्त करें",
  "Enter your email and we'll send you a password reset link.": "अपना ईमेल दर्ज करें, हम पासवर्ड रीसेट लिंक भेजेंगे।",
  "Send reset link": "रीसेट लिंक भेजें",
  "Back to sign in": "साइन इन पर वापस जाएँ",
  "If an account exists for this email, a password reset link has been sent.": "यदि इस ईमेल का खाता मौजूद है, तो पासवर्ड रीसेट लिंक भेज दिया गया है।",
  "Password reset email sent.": "पासवर्ड रीसेट ईमेल भेज दिया गया है।",
  "Could not send the password reset email. Check the email and try again.": "पासवर्ड रीसेट ईमेल नहीं भेजा जा सका। ईमेल जाँचकर फिर कोशिश करें।",
  "Could not send the password reset email. Check your connection and try again.": "पासवर्ड रीसेट ईमेल नहीं भेजा जा सका। इंटरनेट जाँचकर फिर कोशिश करें।",
  "Support chat": "सहायता चैट",
  "Support": "सहायता",
  "Employee support": "कर्मचारी सहायता",
  "Conversations": "बातचीत",
  "Your messages are visible to the administrator.": "आपके संदेश व्यवस्थापक को दिखाई देंगे।",
  "Choose an employee from the inbox to read and reply.": "पढ़ने और जवाब देने के लिए इनबॉक्स से कर्मचारी चुनें।",
  "Send a message to start the conversation.": "बातचीत शुरू करने के लिए संदेश भेजें।",
  "Chat with your administrator about attendance or account issues.": "उपस्थिति या खाते की समस्या के लिए व्यवस्थापक से चैट करें।",
  "Employee support inbox": "कर्मचारी सहायता इनबॉक्स",
  "Review and reply to employee questions.": "कर्मचारियों के सवाल देखें और जवाब दें।",
  "Select an employee conversation": "कर्मचारी की बातचीत चुनें",
  "No support messages yet": "अभी तक कोई सहायता संदेश नहीं",
  "Send a message": "संदेश भेजें",
  "Type your message…": "अपना संदेश लिखें…",
  "Send": "भेजें",
  "No support conversations yet": "अभी कोई सहायता बातचीत नहीं है",
  "Messages from employees will appear here.": "कर्मचारियों के संदेश यहाँ दिखाई देंगे।",
  "Open": "खुला",
  "Answered": "जवाब दिया गया",
  "Support message sent.": "सहायता संदेश भेज दिया गया।",
  "Could not send your message. Please try again.": "आपका संदेश नहीं भेजा जा सका। कृपया फिर कोशिश करें।",
  "Enter a message (up to 2000 characters).": "संदेश लिखें (अधिकतम 2000 अक्षर)।",
  "Enter a valid email address.": "सही ईमेल पता दर्ज करें।",
  "An employee message": "कर्मचारी का संदेश",
  "A reply from your administrator": "आपके व्यवस्थापक का जवाब",
  "Attendance or account support": "उपस्थिति या खाते में सहायता",
  "Show password": "पासवर्ड दिखाएँ",
  "Hide password": "पासवर्ड छिपाएँ",
  "Show": "दिखाएँ",
  "Hide": "छिपाएँ",
  "Register & continue": "रजिस्टर करें और आगे बढ़ें",
  "The verification code is invalid. Check the SMS and try again.": "सत्यापन कोड गलत है। SMS देखकर फिर कोशिश करें।",
  "The verification code expired. Send a new code and try again.": "सत्यापन कोड की समय-सीमा समाप्त हो गई। नया कोड भेजकर फिर कोशिश करें।",
  "Phone verification could not be completed. Check the number and try again.": "फोन सत्यापन पूरा नहीं हो सका। नंबर जाँचकर फिर कोशिश करें।",
  "Could not send the SMS code. Check your connection and try again.": "SMS कोड नहीं भेजा जा सका। इंटरनेट जाँचकर फिर कोशिश करें।",
  "This phone number has sent too many verification requests. Try again later.": "इस फोन नंबर से बहुत अधिक सत्यापन अनुरोध हुए हैं। बाद में फिर कोशिश करें।",
  "Sign in": "साइन इन करें",
  "Open the sign-in link from the same device, or enter the same email address below if you opened it elsewhere.": "उसी डिवाइस से साइन-इन लिंक खोलें, या दूसरे डिवाइस पर खोलने पर नीचे वही ईमेल पता दर्ज करें।",
  "Email link sent.": "ईमेल लिंक भेज दिया गया।",
  "The sign-in link is invalid or expired. Request a new link and try again.": "साइन-इन लिंक गलत है या उसकी समय-सीमा समाप्त हो गई। नया लिंक माँगकर फिर कोशिश करें।",
  "Could not send the sign-in link. Check the address and try again.": "साइन-इन लिंक नहीं भेजा जा सका। ईमेल पता जाँचकर फिर कोशिश करें।",
  "This website's domain is not authorized for sign-in. Ask the administrator to add it in Firebase Authentication settings.": "इस वेबसाइट का डोमेन साइन-इन के लिए अधिकृत नहीं है। व्यवस्थापक से इसे Firebase Authentication सेटिंग में जोड़ने को कहें।",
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
  "EMPLOYEE ACCOUNT": "कर्मचारी खाता",
  "No shift is configured yet. Ask the administrator to add a shift before checking in.": "अभी कोई शिफ़्ट निर्धारित नहीं है। चेक-इन से पहले व्यवस्थापक से शिफ़्ट जोड़ने को कहें।",
  "Protected by Firebase Authentication and Firestore security rules": "Firebase Authentication और Firestore सुरक्षा नियमों द्वारा सुरक्षित",
  "Protected by Firebase Authentication.": "Firebase Authentication द्वारा सुरक्षित।",
  "AONE SHARMA FURNITURE · TEAM PORTAL": "एवन शर्मा फर्नीचर · टीम पोर्टल",
  "Crafted with care.": "सलीके से बनाया गया।",
  "Built by our people.": "हमारी टीम द्वारा बनाया गया।",
  "Every shift matters.": "हर शिफ़्ट महत्वपूर्ण है।",
  "Clear records.": "स्पष्ट रिकॉर्ड।",
  "Reliable shifts.": "भरोसेमंद शिफ़्ट।",
  "Better operations.": "बेहतर संचालन।",
  "ATTENDANCE MANAGEMENT · 01": "उपस्थिति प्रबंधन · 01",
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
  "No attendance records": "उपस्थिति रिकॉर्ड उपलब्ध नहीं",
  "Attendance records will show here after a check-in.": "चेक-इन के बाद उपस्थिति रिकॉर्ड यहाँ दिखेंगे।",
  "YOUR DETAILS": "आपका विवरण",
  "Your employee information is managed by your factory administrator.": "आपके कर्मचारी विवरण का प्रबंधन फ़ैक्टरी व्यवस्थापक करते हैं।",
  "Active": "सक्रिय",
  "Inactive": "निष्क्रिय",
  "EMPLOYEE ID": "कर्मचारी आईडी",
  "WORK EMAIL": "कार्य ईमेल",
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
  "Complete": "पूर्ण",
  "Half day": "आधा दिन",
  "Pending": "लंबित",
  "Approved": "स्वीकृत",
  "Rejected": "अस्वीकृत",
  "Something went wrong. Please try again.": "कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।",
  "Too many attempts. Wait a little and try again.": "कई बार कोशिश की गई। थोड़ी देर बाद फिर प्रयास करें।",
  "You do not have permission to perform that action.": "आपको यह कार्य करने की अनुमति नहीं है।",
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
  "AONE SHARMA FURNITURE · SECURE WORKSPACE": "एवन शर्मा फर्नीचर · सुरक्षित कार्यक्षेत्र",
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
  "Loading report…": "रिपोर्ट लोड हो रही है…",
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
  "We couldn't find your invitation. Ask your administrator to invite this work email.": "आपका निमंत्रण नहीं मिला। अपने व्यवस्थापक से इस कार्य ईमेल को आमंत्रित करने के लिए कहें।",
  "Request time off": "अवकाश का अनुरोध करें",
  "Correction": "सुधार",
  "Could not load attendance.": "उपस्थिति लोड नहीं हो सकी।",
  "Account": "खाता",
  "No department": "कोई विभाग नहीं",
  "—": "—",
  "Invalid": "अमान्य",
  "Language": "भाषा",
  "English": "English",
  "Hindi": "हिन्दी",
  "MANUFACTURING & SHOWROOM": "निर्माण और शोरूम",
  "Crafted inside Aone Sharma Furniture": "एवन शर्मा फर्नीचर के अंदर निर्मित",
  "Precision 3D woodworking, heritage joinery, and bespoke furniture built by our people.": "सटीक 3D वुडवर्किंग, बेहतरीन जॉइनरी और हमारी टीम द्वारा निर्मित कस्टम फर्नीचर।",
  "Precision CNC Production": "सटीक CNC उत्पादन",
  "Automated solid walnut and teak shaping lines delivering consistent finish.": "सॉलिड वॉलनट और सागवान पर उच्च-सटीकता वाली CNC कटिंग और फिनिश।",
  "Master Timber Joinery": "उत्कृष्ट टिम्बर जॉइनरी",
  "Hand-fitted dovetail joints paired with brushed brass inlay hardware.": "हाथ से बनी डवटेल जॉइनरी और ब्रश्ड ब्रास इनले की बारीक कारीगरी।",
  "Bespoke Showroom Collection": "लक्ज़री शोरूम कलेक्शन",
  "Signature architectural sofas, dining tables, and custom interiors.": "सिग्नेचर सोफ़ा, डाइनिंग टेबल और आधुनिक कस्टम इंटीरियर कलेक्शन।",
  "CNC LINE": "CNC लाइन",
  "CRAFTSMANSHIP": "कारीगरी",
  "SHOWROOM": "शोरूम",
  "Order Custom Furniture on WhatsApp": "WhatsApp पर कस्टम फर्नीचर ऑर्डर करें",
  "Teal Velvet": "टील वेलवेट",
  "Ivory Linen": "आइवरी लिनन",
  "Royal Brass": "रॉयल ब्रास",
  "Dark Walnut": "डार्क वॉलनट",
  "Holiday": "अवकाश (छुट्टी)",
  "Voice alerts ON": "आवाज़ सूचना चालू",
  "Voice alerts OFF": "आवाज़ सूचना बंद",
  "Today's absences": "आज अनुपस्थित कर्मचारी",
  "Work anniversaries": "कार्य वर्षगाँठ",
  "ID Card": "आईडी कार्ड",
  "Print ID Card": "आईडी कार्ड प्रिंट करें",
  "Export Payroll CSV": "पेरोल CSV निर्यात करें",
  "Approve all pending": "सभी लंबित स्वीकृत करें",
  "Share on WhatsApp": "WhatsApp पर भेजें",
  "WhatsApp Support Bot": "WhatsApp सहायता बॉट",
  "Chat on WhatsApp": "WhatsApp पर चैट करें",
  "Download PNG": "PNG डाउनलोड करें",
  "Print / Save PDF": "प्रिंट / PDF सेव करें",
  "Attendance / Check-in help": "उपस्थिति / चेक-इन सहायता",
  "Salary / Advance query": "वेतन / एडवांस पूछताछ",
  "Leave / Shift swap help": "छुट्टी / शिफ़्ट बदलाव सहायता",
  "Login / Password issue": "लॉगिन / पासवर्ड समस्या",
  "Create account": "खाता बनाएँ",
  "IST Sync": "IST समय सिंक",
  "Encrypted": "सुरक्षित एन्क्रिप्टेड",
  "GPS Ready": "GPS तैयार",
  "3D ROOM STUDIO": "3D रूम स्टूडियो",
  "Kitchen · Bed · Almirah": "किचन · बेड · अलमारी",
  "Suite View": "पूरा रूम व्यू",
  "Bedroom": "बेडरूम",
  "Kitchen & Almirah": "किचन और अलमारी",
  "Teal Suite": "टील सुइट",
  "Ivory Luxe": "आइवरी लक्स",
  "Walnut Heritage": "वॉलनट हेरिटेज",
  "ALL FURNITURE & HOME SERVICE": "सभी फर्नीचर और होम सर्विस",
  "Custom Furniture & On-Site Home Service": "कस्टम फर्नीचर और घर पर जाकर सेवा",
  "Modular kitchens built in your room, custom beds, bedside tables, almirahs, and doorstep home visits.": "आपके कमरे में जाकर मॉड्यूलर किचन, बेड, बेडसाइड टेबल, अलमारी और होम विज़िट की संपूर्ण सेवा।",
  "Modular Kitchen (On-Site)": "मॉड्यूलर किचन (घर पर फिटिंग)",
  "Complete room-site measurement, custom cabinets, brass hardware & fitting.": "कमरे पर जाकर माप, कस्टम कैबिनेट, ब्रास हार्डवेयर और पूरी फिटिंग।",
  "Beds & Bedside Tables": "बेड और बेडसाइड टेबल",
  "Solid walnut & teak king/queen beds with matching side tables and storage.": "सॉलिड वॉलनट व सागवान के बेड और मैचिंग साइड टेबल।",
  "Almirah & Wardrobes": "अलमारी और वार्डरोब",
  "Floor-to-ceiling sliding & hinged almirahs with warm LED & brass frames.": "फ्लोर-टू-सीलिंग स्लाइडिंग व हिंग्ड अलमारी, ब्रास फ्रेम और LED लाइट के साथ।",
  "Home Visit & Fitting Service": "होम विज़िट और फिटिंग सेवा",
  "Doorstep measurement, material swatches, custom design, repair & installation.": "घर आकर माप, सैंपल दिखाना, कस्टम डिज़ाइन, रिपेयर और इंस्टॉलेशन।",
  "Book a Free Home Visit": "घर पर विज़िट बुक करें",
  "Share your room location and service needed — we confirm directly on WhatsApp.": "अपना पता और काम चुनें — हम सीधे WhatsApp पर समय कन्फ़र्म करेंगे।",
  "Book Home Visit on WhatsApp": "WhatsApp पर होम विज़िट बुक करें",
  "FACTORY & CRAFTSMANSHIP": "फ़ैक्टरी और कारीगरी",
  "Complete furniture work under one roof — tap any item to inquire on WhatsApp": "एक ही छत के नीचे फर्नीचर का पूरा काम — किसी भी आइटम पर क्लिक करके WhatsApp पर पूछें",
  "Remote / Off-site Check-in Approvals": "रिमोट / बाहर से चेक-इन मंज़ूरी",
  "Request Remote Approval": "रिमोट मंज़ूरी मांगें",
  "Allow Remote Today": "आज के लिए रिमोट अनुमति दें",
  "Allow Remote Check-in/Out": "रिमोट चेक-इन/आउट की अनुमति दें",
  "Capture & Save Current Location (300m)": "अभी का लोकेशन सेव करें (300m)",
  "Strict 300m geofence active": "300m फ़ैक्टरी सीमा लागू है",
  "Remote check-in & check-out approved by Admin today": "आज के लिए एडमिन द्वारा रिमोट चेक-इन/आउट स्वीकृत है",
  "Remote approval requested — waiting for Admin": "रिमोट मंज़ूरी भेजी गई — एडमिन की पुष्टि का इंतज़ार",
  "Factory location not set yet": "फ़ैक्टरी लोकेशन अभी सेट नहीं है",
  "Remote Approved": "रिमोट स्वीकृत",
  "Revoke": "रद्द करें",
  "Turn on phone alerts": "फ़ोन अलर्ट चालू करें",
  "Get instant notifications for announcements, salary slips, advances & remote approvals.": "घोषणाएँ, सैलरी स्लिप, एडवांस और रिमोट मंज़ूरी के तुरंत नोटिफिकेशन पाएँ।",
  "Enable alerts": "अलर्ट चालू करें",
  "Open reports": "रिपोर्ट खोलें",
  "Full attendance": "पूरी उपस्थिति",
  "Full history": "पूरा इतिहास",
  "View all": "सभी देखें",
  "Not now": "अभी नहीं",
  "Factory Shift (9 AM – 7 PM)": "फ़ैक्टरी शिफ़्ट (सुबह 9 – शाम 7)",
  "Permanent Factory Shift": "स्थायी फ़ैक्टरी शिफ़्ट",
  "ACTIVE FOR ALL STAFF": "सभी कर्मचारियों के लिए लागू",
  "Edit shift rules": "शिफ़्ट नियम बदलें",
  "10 hr duty": "10 घंटे ड्यूटी",
  "One permanent shift for every employee — 9:00 AM to 7:00 PM (10 hours).": "सभी कर्मचारियों के लिए एक ही स्थायी शिफ़्ट — सुबह 9:00 से शाम 7:00 बजे (10 घंटे)।",
  "AONE": "एवन",
  "Aone": "एवन",
  "SHARMA FURNITURE": "शर्मा फर्नीचर",
  "Aone Sharma": "एवन शर्मा",
  "Furniture": "फर्नीचर",
  "Aone Sharma Furniture": "एवन शर्मा फर्नीचर",
  "AONE SHARMA FURNITURE": "एवन शर्मा फर्नीचर",
  "Aone Attendance": "एवन अटेंडेंस",
  "Aone Sharma Furniture Attendance": "एवन शर्मा फर्नीचर अटेंडेंस",
  "Aone Sharma Furniture Support": "एवन शर्मा फर्नीचर सपोर्ट",
  "Aone Sharma Furniture home": "एवन शर्मा फर्नीचर होम",
  "Aone Sharma Furniture logo": "एवन शर्मा फर्नीचर लोगो",
  "Aone Sharma Furniture services, home visits, and manufacturing showcase": "एवन शर्मा फर्नीचर सेवाएँ, होम विज़िट और फैक्टरी शोकेस",
  "Tap any topic below to instantly message Aone Sharma Furniture Support on WhatsApp.": "व्हाट्सऐप पर एवन शर्मा फर्नीचर सपोर्ट को तुरंत संदेश भेजने के लिए नीचे कोई भी विषय चुनें।",
  "Notifications enabled! You'll get announcements, salary slips & updates.": "सूचनाएँ चालू हो गईं! आपको घोषणाएँ, सैलरी स्लिप और अपडेट मिलेंगे।",
  "Phone push notifications are now active on this device.": "इस डिवाइस पर फ़ोन पुश सूचनाएँ अब चालू हैं।",
  "New update from Aone Sharma Furniture.": "एवन शर्मा फर्नीचर की ओर से नया अपडेट।",
  "Aone Attendance is already installed on this device.": "एवन अटेंडेंस इस डिवाइस में पहले से इंस्टॉल है।",
  "Aone Attendance is being installed.": "एवन अटेंडेंस इंस्टॉल हो रहा है।",
  "OFFICIAL STAFF ID CARD": "आधिकारिक कर्मचारी पहचान पत्र",
  "Official Staff Identity Card": "आधिकारिक कर्मचारी पहचान पत्र",
  "Scan For Attendance Portal": "अटेंडेंस पोर्टल के लिए स्कैन करें",
  "Scan this QR code to open the Aone Sharma Furniture Attendance Portal and sign in securely.": "एवन शर्मा फर्नीचर अटेंडेंस पोर्टल खोलने और सुरक्षित साइन इन करने के लिए यह QR कोड स्कैन करें।",
  "Emergency & Support Contact": "आपातकालीन और सपोर्ट संपर्क",
  "Factory & WhatsApp": "फ़ैक्टरी और व्हाट्सऐप",
  "Factory Contact": "फ़ैक्टरी संपर्क",
  "Pay type": "वेतन प्रकार",
  "Monthly (Fixed Salary)": "मासिक (फ़िक्स सैलरी)",
  "Daily Wage (Per Day / Dihadi)": "दैनिक मज़दूरी (रोज़ / दिहाड़ी)",
  "Daily wage rate (INR/day)": "दैनिक दर (₹/दिन)",
  "Monthly salary (INR)": "मासिक सैलरी (₹)",
  "Default pay rate (INR)": "डिफ़ॉल्ट वेतन / दैनिक दर (₹)",
  "Add Advance / Kharch": "एडवांस / खर्चा जोड़ें",
  "+ Add Advance / Kharch": "+ एडवांस / खर्चा जोड़ें",
  "+ Advance": "+ एडवांस",
  "Total Advance This Month": "इस महीने कुल एडवांस",
  "Monthly staff": "मासिक कर्मचारी",
  "Daily-wage staff": "दिहाड़ी कर्मचारी",
  "Daily Wage": "दैनिक (दिहाड़ी)",
  "Monthly Fixed": "मासिक फ़िक्स",
  "Daily Wage Slip": "दैनिक मज़दूरी स्लिप",
  "Pay Rate": "वेतन दर",
  "Days Paid": "भुगतान दिन",
  "PAY TYPE": "वेतन प्रकार",
  "Quickly record cash advance / kharch, bonus, or deduction. Totals auto-fill in salary slips.": "नगद एडवांस / खर्चा, बोनस या कटौती तुरंत दर्ज करें। सैलरी स्लिप में अपने-आप जुड़ जाएगा।",
  "Supports both Fixed Monthly Salary and Daily Wage (per day / dihadi) employees. Advances & overtime auto-sync.": "फ़िक्स मासिक सैलरी और रोज़ / दिहाड़ी — दोनों तरह के कर्मचारियों की स्लिप बनाएँ। एडवांस और ओवरटाइम अपने-आप जुड़ते हैं।",
  "Advance recorded.": "एडवांस दर्ज हो गया।",
  "Employee Login": "कर्मचारी लॉगिन",
  "Admin Login": "एडमिन लॉगिन",
  "Admin": "एडमिन",
  "Login": "लॉगिन",
  "Back to Website": "वेबसाइट पर वापस",
  "Services": "सेवाएँ",
  "Home Visit": "होम विज़िट",
  "Factory": "फ़ैक्टरी",
  "Contact": "संपर्क",
  "CUSTOM FURNITURE & ON-SITE FITTING": "कस्टम फर्नीचर और घर पर फिटिंग",
  "Modular kitchens built on-site, solid walnut beds, bedside tables, floor-to-ceiling almirahs & doorstep home visits — factory direct.": "कमरे पर जाकर मॉड्यूलर किचन, सॉलिड वॉलनट बेड, बेडसाइड टेबल, अलमारी और घर पर विज़िट सेवा — सीधे फ़ैक्टरी से।",
  "Factory Direct": "सीधे फ़ैक्टरी से",
  "On-Site Fitting": "साइट पर फिटिंग",
  "Custom 3D Craft": "कस्टम 3D डिज़ाइन",
  "Order on WhatsApp": "WhatsApp पर ऑर्डर करें",
  "ADMIN PORTAL · RESTRICTED ACCESS": "एडमिन पोर्टल · सुरक्षित प्रवेश",
  "EMPLOYEE PORTAL": "कर्मचारी पोर्टल",
  "Sign in with your administrator credentials to manage staff, payroll & factory settings.": "कर्मचारी, सैलरी और फ़ैक्टरी सेटिंग्स मैनेज करने के लिए एडमिन लॉगिन करें।",
  "Use Employee Login": "कर्मचारी लॉगिन खोलें",
  "Use Admin Login": "एडमिन लॉगिन खोलें",
  "SUPPORT & ORDERS": "सहायता और ऑर्डर",
  "PORTAL ACCESS": "पोर्टल लॉगिन",
  "FACTORY CONTACT": "फ़ैक्टरी संपर्क",
  "This account does not have Administrator access. Please use Employee Login.": "इस खाते में एडमिन अनुमति नहीं है। कृपया कर्मचारी लॉगिन का उपयोग करें।",
  "This Google account is not an Administrator account. Please use Employee Login.": "इस Google खाते में एडमिन अनुमति नहीं है। कृपया कर्मचारी लॉगिन का उपयोग करें।",
  "Are you an employee?": "क्या आप कर्मचारी हैं?",
  "Are you the administrator?": "क्या आप एडमिन हैं?",
  "FACTORY LOCATION": "फ़ैक्टरी लोकेशन",
  "Open in Google Maps": "Google Maps में खोलें",
  "WORKING HOURS": "कार्य समय",
  "Open All Days (Mon – Sun) · 9:00 AM – 9:00 PM": "सभी दिन खुला (सोम – रवि) · सुबह 9:00 – रात 9:00",
  "Modular Kitchen · Beds · Bedside Tables · Almirah · Home Visit Service": "मॉड्यूलर किचन · बेड · बेडसाइड टेबल · अलमारी · होम विज़िट सेवा",
  "Factory Location": "फ़ैक्टरी लोकेशन",
  "View location": "लोकेशन देखें",
  "Check-out locked": "चेक-आउट बंद है",
  "Check-out open": "चेक-आउट खुला है",
  "Check-out window: 1:00 PM – 2:15 PM & 7:00 PM+": "चेक-आउट समय: दोपहर 1:00 – 2:15 बजे (लंच/हाफ़-डे) और शाम 7:00 बजे के बाद",
  "Half-day check-out open (1:00 PM – 2:15 PM)": "लंच / हाफ़-डे चेक-आउट खुला है (1:00 – 2:15 PM)",
  "Evening check-out open (after 7:00 PM)": "शाम का चेक-आउट खुला है (7:00 PM के बाद)",
  "Authorized Signatory": "अधिकृत हस्ताक्षरकर्ता",
  "MONTHLY SALARY SLIP": "मासिक सैलरी स्लिप",
  "Salary Slip": "सैलरी स्लिप",
  "Employee Signature": "कर्मचारी हस्ताक्षर",
  "Basic salary": "मूल वेतन",
  "Allowances / Bonus": "भत्ते / बोनस",
  "Earned salary": "अर्जित वेतन",
  "Unpaid leave deduction": "बिना वेतन छुट्टी कटौती",
  "Absent deduction": "अनुपस्थिति कटौती",
  "Half-day deduction": "हाफ़-डे कटौती",
  "Advance deduction": "एडवांस कटौती",
  "Other deductions": "अन्य कटौती",
  "Net payable": "शुद्ध देय राशि",
  "Payment note:": "भुगतान नोट:",
  "All Shifts": "सभी शिफ़्ट",
  "Aone Sharma Furniture | Team Attendance": "एवन शर्मा फर्नीचर | टीम उपस्थिति"
};
const translationMap = new Map(Object.entries(hindiTranslations));
const phraseTranslationEntries = Object.entries(hindiTranslations)
  .filter(([english]) => english.includes(" ") && english.length >= 10)
  .sort(([left], [right]) => right.length - left.length);
const brandNameFallback = (text) => text
  .replace(/Aone Sharma Furniture/gi, "एवन शर्मा फर्नीचर")
  .replace(/Aone Sharma/gi, "एवन शर्मा")
  .replace(/Aone Attendance/gi, "एवन अटेंडेंस")
  .replace(/(?<![./@_-])\bAone\b(?![./@_-])/gi, "एवन");
const translateText = (value) => {
  if (state.language !== "hi" || !value) return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  const exact = translationMap.get(trimmed);
  if (exact !== undefined) return value.replace(trimmed, exact);
  const phrased = phraseTranslationEntries.reduce(
    (text, [english, hindi]) => (text.includes(english) ? text.replaceAll(english, hindi) : text),
    value
  );
  return brandNameFallback(phrased);
};
const brandLabel = () => state.language === "hi" ? "एवन शर्मा फर्नीचर" : "Aone Sharma Furniture";
const syncDocumentTitle = () => {
  document.title = state.language === "hi"
    ? "एवन शर्मा फर्नीचर | टीम उपस्थिति"
    : "Aone Sharma Furniture | Team Attendance";
};

function isUserContentNode(node) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return Boolean(element?.closest?.(".support-message p, .announcement-item p, [data-no-translate]"));
}

function localize(root) {
  if (state.language !== "hi" || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (isUserContentNode(node)) continue;
    const translated = translateText(node.nodeValue);
    if (translated !== node.nodeValue) node.nodeValue = translated;
  }

  if (root.nodeType === Node.ELEMENT_NODE) {
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (isUserContentNode(element)) continue;
      for (const attribute of ["placeholder", "aria-label", "title", "alt"]) {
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
  syncDocumentTitle();
  const email = document.querySelector('input[name="emailAddress"]')?.value || state.emailAddress;
  const message = state.authMessage;
  if (state.user && appRoot.querySelector(".app-shell")) {
    renderWorkspace();
  } else if (state.authView === "home") {
    renderHome();
  } else if (state.authView === "admin-login") {
    renderAuth(message, "admin");
  } else if (state.authView === "employee-profile") {
    renderEmployeeProfileSetup(state.authMessage);
  } else if (state.authView === "password-reset") {
    renderPasswordReset(state.authMessage, state.authSuccess);
  } else if (state.authView === "signup") {
    renderSignup(state.authMessage);
  } else {
    renderAuth(message, "employee");
  }
  const emailInput = document.querySelector('input[name="emailAddress"]');
  if (emailInput) emailInput.value = email;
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
        if (isUserContentNode(node)) return;
        if (node.nodeType === Node.TEXT_NODE) node.nodeValue = translateText(node.nodeValue);
        else if (node.nodeType === Node.ELEMENT_NODE) localize(node);
      });
    } else if (mutation.type === "characterData") {
      if (isUserContentNode(mutation.target)) continue;
      const translated = translateText(mutation.target.nodeValue);
      if (translated !== mutation.target.nodeValue) mutation.target.nodeValue = translated;
    } else if (mutation.type === "attributes") {
      if (isUserContentNode(mutation.target)) continue;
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
  attributeFilter: ["placeholder", "aria-label", "title", "alt"]
});
syncDocumentTitle();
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
  arrow: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowRight: '<svg class="ui-icon btn-arrow-right" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-5.5-5.5L19 12l-5.5 5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowLeft: '<svg class="ui-icon btn-arrow-left" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5m5.5-5.5L5 12l5.5 5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevronDown: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  swap: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 7h12m0 0-3-3m3 3-3 3M17 17H5m0 0 3-3m-3 3 3 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  expand: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 4h5v5m0-5-6 6M9 20H4v-5m0 5 6-6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  search: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.8"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  edit: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="m13.5 6.5 4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  shield: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m9.2 12.2 2 2 3.8-4.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  target: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  building: '<img class="brand-logo-img" src="./icons/aone-192.png?v=20261227-2" alt="Aone Sharma Furniture logo" decoding="async">',
  alert: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5v5m0 4h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  support: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5a7.5 7.5 0 1 1 15 0Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 11h.01M12 11h.01M16 11h.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v3h14v-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5m9.5-5.5A7 7 0 0 0 6 8l-2 4m16 0-2 4a7 7 0 0 1-12.5 1.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const todayKey = (date = new Date()) => factoryLocalTime(date).date;

function monthStartDate(dateKey) {
  return new Date(`${dateKey.slice(0, 7)}-01T00:00:00+05:30`);
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_KEY, state.theme);
  document.documentElement.classList.toggle("theme-dark", state.theme === "dark");
  setAmbientTheme(state.theme === "dark");
  if (state.user && appRoot.querySelector(".app-shell")) renderWorkspace();
  else enhanceAuth3d();
}
const dateLabel = (date) => date ? new Intl.DateTimeFormat(state.language === "hi" ? "hi-IN" : undefined, { dateStyle: "medium" }).format(new Date(`${date}T12:00:00`)) : "—";
const attendanceDate = (record) => record?.workDate || (record?.checkIn?.toDate ? todayKey(record.checkIn.toDate()) : "");
const attendanceId = (uid, date = new Date()) => {
  const localDate = factoryLocalTime(date).date;
  const [year, month, day] = localDate.split("-").map(Number);
  return `${uid}_${year}_${month}_${day}`;
};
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
  const [hours, minutes] = String(value || FACTORY_DEFAULT_SHIFT.startTime).split(":").map(Number);
  return hours * 60 + minutes;
};
const emailKey = (email) => email.trim().toLowerCase();
const getDefaultFactoryShift = () => state.shifts.find((shift) => shift.id === FACTORY_DEFAULT_SHIFT.id) || FACTORY_DEFAULT_SHIFT;
const availableShiftOptions = () => {
  const primary = getDefaultFactoryShift();
  const others = state.shifts.filter((shift) => shift.id !== FACTORY_DEFAULT_SHIFT.id);
  return [primary, ...others];
};
const selectedShift = (shiftId) => shiftId ? state.shifts.find((shift) => shift.id === shiftId) : undefined;
const employeeShift = (employee) => {
  if (!employee) return getDefaultFactoryShift();
  if (employee.id === state.profile?.id) {
    return selectedShift(state.effectiveShiftId)
      || selectedShift(employee.shiftId)
      || getDefaultFactoryShift();
  }
  return selectedShift(employee.shiftId) || getDefaultFactoryShift();
};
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

  // Evaluate explicitly in Asia/Kolkata (IST) regardless of device timezone
  const localIn = factoryLocalTime(checkIn);
  const checkInMinute = localIn.minute;
  let startDateKey = localIn.date;
  if (shiftEnd <= shiftStart && checkInMinute < shiftStart && checkInMinute < 720) {
    startDateKey = new Date(new Date(`${startDateKey}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  }
  const scheduledStartMs = factoryTimestamp(startDateKey, shift.startTime).toDate().getTime();
  const scheduledEndMs = scheduledStartMs + shiftDurationMinutes * 60_000;
  const completedShiftEndMs = checkIn.getTime() + shiftDurationMinutes * 60_000;
  const overtimeStartsAt = Math.max(scheduledEndMs, completedShiftEndMs);
  return Math.max(0, Math.floor((checkOut.getTime() - overtimeStartsAt) / 60_000));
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
  const localIn = factoryLocalTime(checkIn);
  const checkInMinute = localIn.minute;
  let startDateKey = localIn.date;
  if (minutesOfDay(shift.endTime) <= startMinute && checkInMinute < startMinute && checkInMinute < 720) {
    startDateKey = new Date(new Date(`${startDateKey}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  }
  const scheduledStartMs = factoryTimestamp(startDateKey, shift.startTime).toDate().getTime();
  return checkIn.getTime() > scheduledStartMs + Number(shift.graceMinutes || 0) * 60_000;
};
const CHECKOUT_COOLDOWN_MINUTES = 15;
const getCheckOutWindowStatus = (record, nowDate = new Date(), remoteApproved = false) => {
  if (remoteApproved) {
    return {
      allowed: true,
      shortLabel: state.language === "hi" ? "रिमोट मंज़ूरी सक्रिय — चेक-आउट खुला है" : "Remote approved — check-out open",
      reason: ""
    };
  }
  const checkInDate = record?.checkIn?.toDate?.();
  if (checkInDate) {
    const unlockAtMs = checkInDate.getTime() + CHECKOUT_COOLDOWN_MINUTES * 60_000;
    if (nowDate.getTime() < unlockAtMs) {
      const unlockStr = timeLabel(Timestamp.fromDate(new Date(unlockAtMs)));
      const msg = state.language === "hi"
        ? `चेक-इन के तुरंत बाद चेक-आउट नहीं हो सकता। ${CHECKOUT_COOLDOWN_MINUTES} मिनट बाद (${unlockStr}) कोशिश करें।`
        : `You cannot check out right after check-in. Wait ${CHECKOUT_COOLDOWN_MINUTES} min (unlocks at ${unlockStr}).`;
      return { allowed: false, shortLabel: msg, reason: msg };
    }
  }
  const nowLocal = factoryLocalTime(nowDate);
  const workDate = attendanceDate(record);
  if (workDate && nowLocal.date !== workDate) {
    return {
      allowed: true,
      shortLabel: state.language === "hi" ? "चेक-आउट खुला है" : "Check-out open",
      reason: ""
    };
  }
  const minute = nowLocal.minute;
  if (minute >= 780 && minute < 855) {
    return {
      allowed: true,
      shortLabel: state.language === "hi" ? "लंच / हाफ़-डे चेक-आउट खुला है (1:00 – 2:15 PM)" : "Half-day check-out open (1:00 PM – 2:15 PM)",
      reason: ""
    };
  }
  if (minute >= 1140) {
    return {
      allowed: true,
      shortLabel: state.language === "hi" ? "शाम का चेक-आउट खुला है (7:00 PM के बाद)" : "Evening check-out open (after 7:00 PM)",
      reason: ""
    };
  }
  if (minute < 780) {
    const msg = state.language === "hi"
      ? "चेक-आउट लंच के समय (1:00 – 2:15 PM) या शाम 7:00 बजे के बाद ही होगा।"
      : "Check-out opens during lunch (1:00 PM – 2:15 PM, half-day) or after 7:00 PM.";
    return { allowed: false, shortLabel: msg, reason: msg };
  }
  const msg = state.language === "hi"
    ? "चेक-आउट अभी बंद है — अब शाम 7:00 बजे के बाद ही चेक-आउट होगा (या एडमिन से रिमोट मंज़ूरी लें)।"
    : "Check-out is closed until 7:00 PM (allowed: 1:00 PM – 2:15 PM & after 7:00 PM, or with Admin approval).";
  return { allowed: false, shortLabel: msg, reason: msg };
};
const attendanceStatus = (record, employee) => {
  if (!record?.checkIn) return "Absent";
  const shift = selectedShift(record.shiftId) || employeeShift(employee);
  if (record.checkOut) {
    const halfDayMs = Number(shift?.halfDayHours || FACTORY_DEFAULT_SHIFT.halfDayHours) * 60 * 60 * 1000;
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
    "auth/operation-not-allowed": "This sign-in method is not enabled in Firebase Authentication. Ask the administrator to enable it.",
    "auth/billing-not-enabled": "Firebase requires the Blaze (pay-as-you-go) plan to send real phone verification SMS. Use Gmail and password or Google sign-in instead.",
    "auth/invalid-credential": "The Gmail address or password is incorrect.",
    "auth/user-not-found": "No account was found for that Gmail address.",
    "auth/wrong-password": "The Gmail address or password is incorrect.",
    "auth/email-already-in-use": "An account already exists for this Gmail address. Sign in or use password recovery.",
    "auth/weak-password": "Choose a password with at least 6 characters.",
    "auth/unauthorized-domain": `This website's domain (${window.location.hostname}) is not authorized for sign-in. Open https://aonesharma.vercel.app or add this domain in Firebase Authentication settings.`,
    "auth/network-request-failed": "Could not send the SMS code. Check your connection and try again.",
    "auth/invalid-phone-number": "Enter exactly 10 mobile digits after +91. Do not add another country code.",
    "auth/invalid-verification-code": "The verification code is invalid. Check the SMS and try again.",
    "auth/code-expired": "The verification code expired. Send a new code and try again.",
    "auth/captcha-check-failed": "Phone verification could not be completed. Check the number and try again.",
    "auth/quota-exceeded": "This phone number has sent too many verification requests. Try again later.",
    "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
    "auth/popup-blocked": "Google sign-in was blocked by your browser. Allow pop-ups for this website, then try again.",
    "auth/popup-closed-by-user": "Google sign-in was cancelled before it finished. Try again and keep the Google window open.",
    "auth/cancelled-popup-request": "Another Google sign-in window is already open. Finish that sign-in or close it and try again.",
    "auth/web-storage-unsupported": "Google sign-in needs browser storage. Enable cookies and site data for this website, then try again.",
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

const BRAND_LOGO_3D_PRINT = `${window.location.origin}/icons/aone-512.png?v=20261227-2`;

function factoryShowcaseSection(compact = false) {
  const waNumber = activeWhatsAppNumber();
  const quoteHref = whatsAppUrl(waNumber, "Hello Aone Sharma Furniture, I would like a quote for custom furniture / home visit.");
  const serviceCards = [
    {
      tag: "MODULAR KITCHEN",
      title: "Modular Kitchen (On-Site)",
      copy: "Complete room-site measurement, custom cabinets, brass hardware & fitting.",
      src: "./assets/service-kitchen.jpg"
    },
    {
      tag: "BEDROOM",
      title: "Beds & Bedside Tables",
      copy: "Solid walnut & teak king/queen beds with matching side tables and storage.",
      src: "./assets/service-bedroom.jpg"
    },
    {
      tag: "ALMIRAH",
      title: "Almirah & Wardrobes",
      copy: "Floor-to-ceiling sliding & hinged almirahs with warm LED & brass frames.",
      src: "./assets/service-almirah.jpg"
    },
    {
      tag: "HOME SERVICE",
      title: "Home Visit & Fitting Service",
      copy: "Doorstep measurement, material swatches, custom design, repair & installation.",
      src: "./assets/service-home-visit.jpg"
    }
  ];
  const allWorkItems = [
    "Modular Kitchen",
    "King & Queen Beds",
    "Bedside Tables",
    "Almirah / Wardrobe",
    "Sofa Sets",
    "Dining Tables",
    "TV Units",
    "Study & Office Tables",
    "Doors & Frames",
    "Custom Room Interiors",
    "Repair & Polish",
    "On-Site Home Visit"
  ];
  const factoryCards = [
    {
      tag: "CNC LINE",
      title: "Precision CNC Production",
      copy: "Automated solid walnut and teak shaping lines delivering consistent finish.",
      src: "./assets/factory-cnc.jpg"
    },
    {
      tag: "CRAFTSMANSHIP",
      title: "Master Timber Joinery",
      copy: "Hand-fitted dovetail joints paired with brushed brass inlay hardware.",
      src: "./assets/factory-joinery.jpg"
    },
    {
      tag: "SHOWROOM",
      title: "Bespoke Showroom Collection",
      copy: "Signature architectural sofas, dining tables, and custom interiors.",
      src: "./assets/factory-showroom.jpg"
    }
  ];
  const renderCard = (card) => `<article class="showcase-card" role="button" tabindex="0" data-lightbox-src="${card.src}" data-lightbox-title="${escapeHtml(card.title)}" data-lightbox-copy="${escapeHtml(card.copy)}" aria-label="Preview ${escapeHtml(card.title)}">
    <div class="showcase-media">
      <img src="${card.src}" alt="${escapeHtml(card.title)}" loading="lazy" decoding="async">
      <span class="showcase-tag">${escapeHtml(card.tag)}</span>
      <span class="showcase-zoom-hint" aria-hidden="true">${icons.expand}</span>
    </div>
    <div class="showcase-body">
      <h3>${escapeHtml(card.title)}</h3>
      <p>${escapeHtml(card.copy)}</p>
    </div>
  </article>`;

  const homeVisitBooking = compact ? "" : `
    <div class="home-visit-banner">
      <div class="home-visit-copy">
        <div class="eyebrow">DOORSTEP HOME SERVICE · ${escapeHtml(activeDisplayPhone())}</div>
        <h3>Book a Free Home Visit</h3>
        <p>Share your room location and service needed — we confirm directly on WhatsApp.</p>
      </div>
      <form id="home-visit-form" class="home-visit-form">
        <input name="customerName" type="text" maxlength="80" placeholder="Your name" autocomplete="name" required>
        <input name="customerPhone" type="tel" maxlength="20" placeholder="Mobile number" autocomplete="tel" required>
        <select name="serviceType" aria-label="Select furniture service">
          <option value="Modular Kitchen (On-Site)">Modular Kitchen (On-Site)</option>
          <option value="Bed & Bedside Tables">Bed &amp; Bedside Tables</option>
          <option value="Almirah & Wardrobe">Almirah &amp; Wardrobe</option>
          <option value="Full Room / Home Furniture">Full Room / Home Furniture</option>
          <option value="Repair, Polish & Home Service">Repair, Polish &amp; Home Service</option>
        </select>
        <input name="address" type="text" maxlength="160" placeholder="City / Area / Room details" autocomplete="street-address" required>
        <button type="submit" class="button primary wa-bot-btn">Book Home Visit on WhatsApp</button>
      </form>
    </div>`;

  return `<section class="factory-showcase ${compact ? "is-compact" : ""}" aria-label="Aone Sharma Furniture services, home visits, and manufacturing showcase">
    <div class="showcase-header">
      <div>
        <div class="eyebrow">ALL FURNITURE &amp; HOME SERVICE</div>
        <h2>Custom Furniture &amp; On-Site Home Service</h2>
        <p>Modular kitchens built in your room, custom beds, bedside tables, almirahs, and doorstep home visits.</p>
      </div>
      <a class="button primary showcase-wa-cta" href="${escapeHtml(quoteHref)}" target="_blank" rel="noopener noreferrer">Order Custom Furniture on WhatsApp</a>
    </div>
    <div class="showcase-grid service-grid-4">
      ${serviceCards.map(renderCard).join("")}
    </div>
    <div class="all-work-strip">
      <p class="all-work-label">Complete furniture work under one roof — tap any item to inquire on WhatsApp</p>
      <div class="all-work-chips">
        ${allWorkItems.map((item) => `<a class="work-chip" href="${escapeHtml(whatsAppUrl(waNumber, `Hello Aone Sharma Furniture, I want details & pricing for: ${item}.`))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item)}</a>`).join("")}
      </div>
    </div>
    ${homeVisitBooking}
    <div class="showcase-subhead">
      <div class="eyebrow">FACTORY &amp; CRAFTSMANSHIP</div>
      <h3>Crafted inside Aone Sharma Furniture</h3>
    </div>
    <div class="showcase-grid">
      ${factoryCards.map(renderCard).join("")}
    </div>
  </section>`;
}

function authCardCrest() {
  return `<div class="auth-card-crest" aria-hidden="true">
    <span class="crest-halo"></span>
    <img src="./icons/aone-192.png?v=20261227-2" alt="Aone Sharma Furniture">
  </div>`;
}

function authModeTabs(activeView) {
  return `<div class="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
    <button type="button" role="tab" aria-selected="${activeView === "login"}" class="auth-tab ${activeView === "login" ? "active" : ""}" data-auth-switch="login">Sign in</button>
    <button type="button" role="tab" aria-selected="${activeView === "signup"}" class="auth-tab ${activeView === "signup" ? "active" : ""}" data-auth-switch="signup">Create account</button>
  </div>`;
}

function authStageBackdrop() {
  return `<div class="auth-stage-fx" aria-hidden="true">
    <div class="auth-orb auth-orb-teal"></div>
    <div class="auth-orb auth-orb-brass"></div>
    <div class="auth-grid-floor"></div>
  </div>`;
}

function authTrustRow() {
  return `<div class="auth-trust-row" aria-hidden="true">
    <span class="trust-pill"><i></i>IST Sync</span>
    <span class="trust-pill"><i></i>Encrypted</span>
    <span class="trust-pill"><i></i>GPS Ready</span>
  </div>`;
}

function bindAuthModeTabs() {
  document.querySelectorAll("[data-auth-switch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.authSwitch === "signup" && state.authView !== "signup") renderSignup();
      else if (btn.dataset.authSwitch === "login" && state.authView !== "login") renderAuth();
    });
  });
}

function siteNavbar() {
  return `<header class="site-nav">
    <a class="site-brand" href="#top" data-go-home aria-label="Aone Sharma Furniture home">
      <div class="brand-mark">${icons.building}</div>
      <span>AONE <small>SHARMA FURNITURE</small></span>
    </a>
    <nav class="site-nav-links" aria-label="Website navigation">
      <a href="#site-services">Services</a>
      <a href="#site-home-visit">Home Visit</a>
      <a href="#site-factory">Factory</a>
      <a href="#site-contact">Contact</a>
    </nav>
    <div class="site-nav-actions">
      ${languageButton("site-lang-btn")}
      <button type="button" class="site-btn-emp" id="nav-employee-login"><span>Employee</span><span class="nav-login-word">&nbsp;Login</span></button>
      <button type="button" class="site-btn-admin" id="nav-admin-login">${icons.shield}<span>Admin</span><span class="nav-login-word">&nbsp;Login</span></button>
    </div>
  </header>`;
}

function renderHome() {
  state.authView = "home";
  state.authMessage = "";
  state.authSuccess = false;
  const waHref = whatsAppUrl(activeWhatsAppNumber(), "Hello Aone Sharma Furniture, I would like a quote for custom furniture / home visit.");
  appRoot.innerHTML = `
    <div class="public-site" id="top">
      ${siteNavbar()}
      <section class="site-hero" id="site-services">
        ${authStageBackdrop()}
        <div class="site-hero-copy">
          <div class="eyebrow">CUSTOM FURNITURE &amp; ON-SITE FITTING</div>
          <h1 class="site-hero-title">Aone Sharma<br><span>Furniture</span></h1>
          <p class="site-hero-lead">Modular kitchens built on-site, solid walnut beds, bedside tables, floor-to-ceiling almirahs &amp; doorstep home visits — factory direct.</p>
          <div class="site-hero-stats">
            <span class="hero-stat-chip"><i></i>Factory Direct</span>
            <span class="hero-stat-chip"><i></i>On-Site Fitting</span>
            <span class="hero-stat-chip"><i></i>Custom 3D Craft</span>
          </div>
          <div class="site-hero-ctas">
            <a class="button primary" href="#site-home-visit">Book a Free Home Visit</a>
            <a class="button outline" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">Order on WhatsApp</a>
          </div>
        </div>
        <div class="auth-aside site-hero-stage">
          <div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div>
          <div class="showroom-float-badge" aria-hidden="true">
            <span class="float-badge-dot"></span>
            <div><b>3D ROOM STUDIO</b><small>Kitchen · Bed · Almirah</small></div>
          </div>
          <p>Crafted with care.<br>Built by our people.<br><b>Every shift matters.</b></p>
          <span>ATTENDANCE MANAGEMENT · 01</span>
        </div>
      </section>
      <div id="site-factory">
        ${factoryShowcaseSection(false).replace('class="home-visit-banner"', 'id="site-home-visit" class="home-visit-banner"')}
      </div>
      <footer class="site-footer" id="site-contact">
        <div class="site-footer-grid">
          <div class="site-footer-brand">
            <div class="site-brand">
              <div class="brand-mark">${icons.building}</div>
              <span>AONE <small>SHARMA FURNITURE</small></span>
            </div>
            <p class="site-footer-tagline">Modular Kitchen · Beds · Bedside Tables · Almirah · Home Visit Service</p>
            <div class="site-footer-hours">
              <small>WORKING HOURS</small>
              <span>${escapeHtml(activeFactoryHours())}</span>
            </div>
          </div>
          <div class="site-footer-col">
            <small>FACTORY LOCATION</small>
            <a class="site-footer-location" href="${escapeHtml(activeFactoryMapUrl())}" target="_blank" rel="noopener noreferrer">
              <span class="loc-pin-ico" aria-hidden="true">${icons.target}</span>
              <span>
                <b>${escapeHtml(activeFactoryAddress())}</b>
                <em>Open in Google Maps ${icons.arrowRight}</em>
              </span>
            </a>
          </div>
          <div class="site-footer-col">
            <small>FACTORY CONTACT</small>
            <a href="tel:${escapeHtml(DEFAULT_DISPLAY_PHONE.replace(/\s+/g, ""))}">${escapeHtml(activeDisplayPhone())}</a>
            <small class="footer-sub-label">SUPPORT &amp; ORDERS</small>
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp · +91 70500 07624</a>
          </div>
          <div class="site-footer-col site-footer-portals">
            <small>PORTAL ACCESS</small>
            <div class="site-footer-btns">
              <button type="button" class="site-btn-emp" id="footer-employee-login">Employee Login</button>
              <button type="button" class="site-btn-admin" id="footer-admin-login">${icons.shield}<span>Admin Login</span></button>
            </div>
          </div>
        </div>
        <div class="site-footer-bottom">
          <span>© ${new Date().getFullYear()} Aone Sharma Furniture</span>
          <a href="${escapeHtml(activeFactoryMapUrl())}" target="_blank" rel="noopener noreferrer">Factory Location · Open in Google Maps</a>
        </div>
      </footer>
    </div>`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#nav-employee-login")?.addEventListener("click", () => renderAuth("", "employee"));
  document.querySelector("#nav-admin-login")?.addEventListener("click", () => renderAuth("", "admin"));
  document.querySelector("#footer-employee-login")?.addEventListener("click", () => renderAuth("", "employee"));
  document.querySelector("#footer-admin-login")?.addEventListener("click", () => renderAuth("", "admin"));
  document.querySelectorAll("[data-go-home]").forEach((el) => el.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  enhanceAuth3d();
  window.scrollTo?.(0, 0);
}

function renderAuth(message = "", portal = "employee") {
  const isAdminPortal = portal === "admin";
  state.authView = isAdminPortal ? "admin-login" : "login";
  state.authMessage = message;
  state.authSuccess = false;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell ${isAdminPortal ? "is-admin-portal" : "is-employee-portal"}">
      ${authStageBackdrop()}
      <div class="auth-brand">
        <button type="button" class="back-btn auth-back-home" id="back-to-home">${icons.arrowLeft}<span>Back to Website</span></button>
        <div class="brand-mark">${icons.building}</div>
        <span>AONE <small>SHARMA FURNITURE</small></span>
      </div>
      <div class="auth-card-wrap">
        <div class="auth-card auth-card-3d ${isAdminPortal ? "admin-portal-card" : ""}">
          ${authCardCrest()}
          ${isAdminPortal ? `<div class="portal-badge-admin">${icons.shield}<span>ADMIN PORTAL · RESTRICTED ACCESS</span></div>` : authModeTabs("login")}
          <div class="eyebrow">${isAdminPortal ? "ADMIN LOGIN" : "EMPLOYEE PORTAL"}</div>
          <h1 class="brand-headline">${isAdminPortal ? `Admin Login` : `Aone Sharma<br><span>Furniture</span>`}</h1>
          <p class="auth-subtitle">${isAdminPortal ? "Sign in with your administrator credentials to manage staff, payroll & factory settings." : "Sign in to securely access your attendance workspace."}</p>
          ${!isFirebaseConfigured ? `<div class="notice error"><strong>Firebase setup required.</strong><br>Verify the public Firebase web app settings in <code>firebase-config-public.js</code> before signing in.</div>` : ""}
          ${message ? `<div class="notice error" role="alert">${escapeHtml(message)}</div>` : ""}
          <form id="login-form" class="stack-form">
            <label>Gmail address<input name="email" type="email" autocomplete="username" placeholder="you@gmail.com" value="${escapeHtml(state.emailAddress)}" required></label>
            <label>Password<span class="password-field"><input name="password" type="password" autocomplete="current-password" placeholder="Enter your password" minlength="6" required><button class="password-visibility" type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>
            <button class="button primary wide" type="submit" ${!isFirebaseConfigured ? "disabled" : ""}><span>${isAdminPortal ? "Admin Login" : "Sign in"}</span>${icons.arrowRight}</button>
          </form>
          <p class="auth-foot auth-reset-link"><button id="forgot-password" class="text-button" type="button" ${!isFirebaseConfigured ? "disabled" : ""}>Forgot password?</button></p>
          <div class="auth-divider"><span>OR</span></div>
          ${googleSignInButton()}
          ${isAdminPortal
            ? `<p class="auth-foot">Are you an employee? <button id="switch-to-employee" class="text-button" type="button">Use Employee Login</button></p>`
            : `<p class="auth-foot">New employee? <button id="show-signup" class="text-button" type="button" ${!isFirebaseConfigured ? "disabled" : ""}>Create your employee account</button></p><p class="auth-foot">Are you the administrator? <button id="switch-to-admin" class="text-button" type="button">Use Admin Login</button></p>`}
          ${authTrustRow()}
          <div class="security-caption">${icons.shield}<span>Protected by Firebase Authentication and Firestore security rules</span></div>
        </div>
      </div>
      <div class="auth-aside">
        <div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div>
        <div class="showroom-float-badge" aria-hidden="true">
          <span class="float-badge-dot"></span>
          <div><b>3D ROOM STUDIO</b><small>Kitchen · Bed · Almirah</small></div>
        </div>
        <p>Crafted with care.<br>Built by our people.<br><b>Every shift matters.</b></p>
        <span>ATTENDANCE MANAGEMENT · 01</span>
      </div>
    </section>`;
  localize(appRoot);
  bindLanguageButton();
  bindPasswordVisibility();
  bindAuthModeTabs();
  document.querySelector("#back-to-home")?.addEventListener("click", () => renderHome());
  document.querySelector("#login-form")?.addEventListener("submit", loginWithPassword);
  document.querySelector("#forgot-password")?.addEventListener("click", () => renderPasswordReset());
  document.querySelector("#google-login")?.addEventListener("click", loginWithGoogle);
  document.querySelector("#show-signup")?.addEventListener("click", () => renderSignup());
  document.querySelector("#switch-to-admin")?.addEventListener("click", () => renderAuth("", "admin"));
  document.querySelector("#switch-to-employee")?.addEventListener("click", () => renderAuth("", "employee"));
  enhanceAuth3d();
  window.scrollTo?.(0, 0);
}

function renderPasswordReset(message = "", success = false) {
  state.authView = "password-reset";
  state.authMessage = message;
  state.authSuccess = success;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell">
      ${authStageBackdrop()}
      <div class="auth-brand"><div class="brand-mark">${icons.building}</div><span>AONE <small>SHARMA FURNITURE</small></span></div>
      <div class="auth-card-wrap">
        <div class="auth-card auth-card-3d">
          ${authCardCrest()}
          <div class="eyebrow">ACCOUNT RECOVERY</div><h1>Reset your<br><span>password.</span></h1>
          <p class="auth-subtitle">Enter your email and we'll send you a password reset link.</p>
          ${message ? `<div class="notice ${success ? "info" : "error"}" role="${success ? "status" : "alert"}">${escapeHtml(message)}</div>` : ""}
          <form id="password-reset-form" class="stack-form">
            <label>Email address<input name="email" type="email" autocomplete="email" placeholder="you@gmail.com" value="${escapeHtml(state.emailAddress)}" required></label>
            <button class="button primary wide" type="submit" ${!isFirebaseConfigured ? "disabled" : ""}><span>Send reset link</span>${icons.arrowRight}</button>
          </form>
          <p class="auth-foot"><button id="back-to-login" class="back-btn" type="button">${icons.arrowLeft}<span>Back to sign in</span></button></p>
          ${authTrustRow()}
          <div class="security-caption">Protected by Firebase Authentication.</div>
        </div>
      </div>
      <div class="auth-aside">
        <div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div>
        <div class="showroom-float-badge" aria-hidden="true">
          <span class="float-badge-dot"></span>
          <div><b>3D ROOM STUDIO</b><small>Kitchen · Bed · Almirah</small></div>
        </div>
        <p>Crafted with care.<br>Built by our people.<br><b>Every shift matters.</b></p>
        <span>ATTENDANCE MANAGEMENT · 01</span>
      </div>
    </section>
    ${factoryShowcaseSection(false)}`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#password-reset-form")?.addEventListener("submit", requestPasswordReset);
  document.querySelector("#back-to-login")?.addEventListener("click", () => renderAuth());
  enhanceAuth3d();
}

async function requestPasswordReset(event) {
  event.preventDefault();
  if (!isFirebaseConfigured || state.authFlow) return;
  const email = emailKey(new FormData(event.currentTarget).get("email"));
  state.emailAddress = email;
  state.authFlow = true;
  setBusy(true);
  try {
    auth.languageCode = state.language === "hi" ? "hi" : "en";
    await sendPasswordResetEmail(auth, email);
    renderPasswordReset("If an account exists for this email, a password reset link has been sent.", true);
  } catch (error) {
    if (error?.code === "auth/user-not-found") {
      renderPasswordReset("If an account exists for this email, a password reset link has been sent.", true);
    } else {
      console.error("Password reset email could not be sent.", error);
      const message = error?.code === "auth/invalid-email"
        ? "Enter a valid email address."
        : error?.code === "auth/network-request-failed"
          ? "Could not send the password reset email. Check your connection and try again."
          : errorMessage(error);
      renderPasswordReset(message);
    }
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

function renderSignup(message = "") {
  state.authView = "signup";
  state.authMessage = message;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell">
      ${authStageBackdrop()}
      <div class="auth-brand"><div class="brand-mark">${icons.building}</div><span>AONE <small>SHARMA FURNITURE</small></span></div>
      <div class="auth-card-wrap">
        <div class="auth-card auth-card-3d">
          ${authCardCrest()}
          ${authModeTabs("signup")}
          <div class="eyebrow">EMPLOYEE ACCOUNT</div><h1>Create your<br><span>account.</span></h1>
          <p class="auth-subtitle">Register with your Gmail address and password to access your attendance workspace.</p>
          ${message ? `<div class="notice error" role="alert">${escapeHtml(message)}</div>` : ""}
          <form id="signup-form" class="stack-form">
            <label>Full name<input name="fullName" type="text" autocomplete="name" maxlength="90" required></label>
            <label>Gmail address<input name="email" type="email" autocomplete="email" placeholder="you@gmail.com" required></label>
            <label>Create password<span class="password-field"><input name="password" type="password" autocomplete="new-password" minlength="6" required><button class="password-visibility" type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>
            <button class="button primary wide" type="submit" ${!isFirebaseConfigured ? "disabled" : ""}><span>Register &amp; continue</span>${icons.arrowRight}</button>
          </form>
          <div class="auth-divider"><span>OR</span></div>
          ${googleSignInButton()}
          <p class="auth-foot">Already have an account? <button id="back-login" class="back-btn inline-back" type="button">${icons.arrowLeft}<span>Sign in</span></button></p>
          ${authTrustRow()}
          <div class="security-caption">Create an account with your Gmail address and password. No email link is required.</div>
        </div>
      </div>
      <div class="auth-aside">
        <div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div>
        <div class="showroom-float-badge" aria-hidden="true">
          <span class="float-badge-dot"></span>
          <div><b>3D ROOM STUDIO</b><small>Kitchen · Bed · Almirah</small></div>
        </div>
        <p>Check in.<br>Stay informed.<br><b>Get home on time.</b></p>
        <span>EMPLOYEE PORTAL · 02</span>
      </div>
    </section>
    ${factoryShowcaseSection(false)}`;
  localize(appRoot);
  bindLanguageButton();
  bindPasswordVisibility();
  bindAuthModeTabs();
  document.querySelector("#signup-form")?.addEventListener("submit", signup);
  document.querySelector("#google-login")?.addEventListener("click", loginWithGoogle);
  document.querySelector("#back-login")?.addEventListener("click", () => renderAuth());
  enhanceAuth3d();
}

function googleSignInButton() {
  return `<button id="google-login" class="button google wide" type="button" data-auth-action ${!isFirebaseConfigured ? "disabled" : ""}>
    <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18l6.8-5.3Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.3C14.2 15.5 18.7 11.9 24 11.9Z"/></svg>
    Continue with Google
  </button>`;
}

function bindPasswordVisibility() {
  document.querySelectorAll(".password-visibility").forEach((button) => {
    button.addEventListener("click", () => {
      const input = button.closest(".password-field")?.querySelector("input");
      if (!input) return;
      const isVisible = input.type === "password";
      input.type = isVisible ? "text" : "password";
      button.setAttribute("aria-pressed", String(isVisible));
      button.setAttribute("aria-label", translateText(isVisible ? "Hide password" : "Show password"));
      button.textContent = translateText(isVisible ? "Hide" : "Show");
    });
  });
}

async function loginWithPassword(event) {
  event.preventDefault();
  if (!isFirebaseConfigured || state.authFlow) return;
  const portal = state.authView === "admin-login" ? "admin" : "employee";
  const values = new FormData(event.currentTarget);
  const email = emailKey(values.get("email"));
  state.emailAddress = email;
  state.authFlow = true;
  setBusy(true);
  try {
    const credentials = await signInWithEmailAndPassword(auth, email, values.get("password"));
    if (portal === "admin") {
      const token = await credentials.user.getIdTokenResult(true);
      if (token.claims.isAdmin !== true) {
        await signOut(auth).catch(() => {});
        renderAuth("This account does not have Administrator access. Please use Employee Login.", "admin");
        return;
      }
    }
    state.user = credentials.user;
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    try {
      await loadWorkspace();
    } catch (error) {
      if (isOfflineError(error)) renderOfflineWorkspace(error);
      else renderWorkspaceLoadError(error);
    }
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
    renderAuth(message, portal);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function loginWithGoogle() {
  if (!isFirebaseConfigured || state.authFlow) return;
  const portal = state.authView === "admin-login" ? "admin" : "employee";
  state.authFlow = true;
  setBusy(true);
  let googleAccountSignedIn = false;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credentials = await signInWithPopup(auth, provider);
    if (portal === "admin") {
      const token = await credentials.user.getIdTokenResult(true);
      if (token.claims.isAdmin !== true) {
        await signOut(auth).catch(() => {});
        renderAuth("This Google account is not an Administrator account. Please use Employee Login.", "admin");
        return;
      }
    }
    googleAccountSignedIn = true;
    state.user = credentials.user;
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    try {
      await completeVerifiedSignIn(credentials.user, { allowEmployeeSetup: portal !== "admin" });
    } catch (error) {
      if (isOfflineError(error)) renderOfflineWorkspace(error);
      else renderWorkspaceLoadError(error);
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
    else renderAuth(message, portal);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function signup(event) {
  event.preventDefault();
  if (!isFirebaseConfigured || state.authFlow) return;
  const values = new FormData(event.currentTarget);
  const email = emailKey(values.get("email"));
  const fullName = values.get("fullName").trim();
  if (!fullName) {
    renderSignup("Enter your full name.");
    return;
  }
  state.emailAddress = email;
  state.authFlow = true;
  setBusy(true);
  let accountCreated = false;
  try {
    const credentials = await createUserWithEmailAndPassword(auth, email, values.get("password"));
    accountCreated = true;
    await updateProfile(credentials.user, { displayName: fullName });
    state.user = credentials.user;
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    await loadWorkspace({ createEmployeeProfile: true });
  } catch (error) {
    if (accountCreated) {
      renderWorkspaceLoadError(error, { createEmployeeProfile: true });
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
    renderSignup(message);
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

function renderEmployeeProfileSetup(message = "") {
  state.authView = "employee-profile";
  state.authMessage = message;
  appRoot.innerHTML = `
    ${languageButton("auth-language")}
    <section class="auth-shell">
      ${authStageBackdrop()}
      <div class="auth-brand"><div class="brand-mark">${icons.building}</div><span>AONE <small>SHARMA FURNITURE</small></span></div>
      <div class="auth-card-wrap">
        <div class="auth-card auth-card-3d">
          ${authCardCrest()}
          <div class="eyebrow">EMPLOYEE ACCOUNT</div><h1>Complete your<br><span>profile.</span></h1>
          <p class="auth-subtitle">Enter your name to finish setting up your employee account. Administrator accounts must be configured by the Firebase project owner.</p>
          ${message ? `<div class="notice error" role="alert">${escapeHtml(message)}</div>` : ""}
          <form id="employee-profile-form" class="stack-form">
            <label>Enter your full name<input name="fullName" type="text" autocomplete="name" maxlength="90" value="${escapeHtml(state.employeeProfileName)}" required></label>
            <button class="button primary wide" type="submit"><span>Finish account setup</span>${icons.arrowRight}</button>
          </form>
          ${authTrustRow()}
          <div class="security-caption">${escapeHtml(state.user?.phoneNumber || state.user?.email || "")}</div>
        </div>
      </div>
      <div class="auth-aside">
        <div class="aside-label">AONE SHARMA FURNITURE · TEAM PORTAL</div>
        <div class="showroom-float-badge" aria-hidden="true">
          <span class="float-badge-dot"></span>
          <div><b>3D ROOM STUDIO</b><small>Kitchen · Bed · Almirah</small></div>
        </div>
        <p>Check in.<br>Stay informed.<br><b>Get home on time.</b></p>
        <span>EMPLOYEE PORTAL · 02</span>
      </div>
    </section>
    ${factoryShowcaseSection(false)}`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#employee-profile-form")?.addEventListener("submit", finishEmployeeProfile);
  document.querySelector("#employee-profile-form [name='fullName']")?.addEventListener("input", (event) => {
    state.employeeProfileName = event.currentTarget.value;
  });
  enhanceAuth3d();
}

function renderOfflineWorkspace(error, { createEmployeeProfile = false } = {}) {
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
  document.querySelector("#retry-workspace")?.addEventListener("click", () => retryWorkspace({ createEmployeeProfile }));
  unmountAuthScene();
  unmountHeroShowcase();
  refreshTilt3d(appRoot);
}

function renderWorkspaceLoadError(error, { createEmployeeProfile = false } = {}) {
  const missingProfile = /no employee profile/i.test(error?.message || "");
  const signedInEmail = state.user?.email || auth?.currentUser?.email || "";
  appRoot.innerHTML = `
    <section class="offline-shell">
      <div class="offline-card">
        <div class="brand-mark">${icons.building}</div>
        <div class="eyebrow">WORKSPACE LOAD ERROR</div>
        <h1>You're signed in, but your workspace couldn't load.</h1>
        <p class="auth-subtitle">${signedInEmail ? `Signed in as <b>${escapeHtml(signedInEmail)}</b>. ` : ""}Check the message below, then choose an option to continue.</p>
        <div class="notice error" role="alert">${escapeHtml(errorMessage(error))}</div>
        ${missingProfile ? `<button id="continue-as-employee" class="button primary wide" type="button"><span>Continue as Employee</span>${icons.arrowRight}</button>` : ""}
        <button id="retry-workspace" class="button ${missingProfile ? "outline" : "primary"} wide" type="button">Retry now</button>
        <button id="workspace-sign-out" class="button outline wide" type="button">Sign out</button>
      </div>
    </section>`;
  document.querySelector("#continue-as-employee")?.addEventListener("click", () => retryWorkspace({ createEmployeeProfile: true }));
  document.querySelector("#retry-workspace")?.addEventListener("click", () => retryWorkspace({ createEmployeeProfile }));
  document.querySelector("#workspace-sign-out")?.addEventListener("click", async () => {
    try {
      await signOut(auth);
    } catch (signOutError) {
      showToast(errorMessage(signOutError), "error");
    }
  });
  unmountAuthScene();
  unmountHeroShowcase();
  refreshTilt3d(appRoot);
}

async function retryWorkspace({ createEmployeeProfile = false } = {}) {
  if (state.workspaceRetrying || !auth?.currentUser) return;
  state.workspaceRetrying = true;
  appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
  try {
    state.user = auth.currentUser;
    await loadWorkspace({ createEmployeeProfile });
  } catch (error) {
    if (isOfflineError(error)) {
      renderOfflineWorkspace(error);
      return;
    }
    renderWorkspaceLoadError(error, { createEmployeeProfile });
  } finally {
    state.workspaceRetrying = false;
  }
}

function readPositionOnce(options) {
  return new Promise((resolve, reject) => {
    try {
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    } catch (error) {
      reject(error);
    }
  });
}

function toLocationObj(coords) {
  return {
    latitude: Number(coords.latitude.toFixed(5)),
    longitude: Number(coords.longitude.toFixed(5)),
    accuracyMeters: Math.min(10000, Math.max(0, Number((coords.accuracy || 0).toFixed(1))))
  };
}

async function getOptionalCheckinLocation() {
  if (!navigator.geolocation) {
    return { location: null, message: "This device does not support location." };
  }
  try {
    // Stage 1: Prefer high-accuracy GPS (allow short 15s cache to avoid indoor cold-lock hangs)
    const pos = await readPositionOnce({ enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 });
    return { location: toLocationObj(pos.coords), message: "" };
  } catch (error) {
    if (error?.code === 1) {
      return { location: null, message: "Location permission was denied. Allow Location in browser/site settings and retry." };
    }
    // Stage 2: Indoor fallback to fast network / Wi-Fi / cell location
    try {
      const fallback = await readPositionOnce({ enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 });
      return { location: toLocationObj(fallback.coords), message: "" };
    } catch (fallbackErr) {
      if (fallbackErr?.code === 1) {
        return { location: null, message: "Location permission was denied. Allow Location in browser/site settings and retry." };
      }
      return { location: null, message: "Could not get GPS signal indoors. Move closer to an open door/window, turn ON Phone Location, or request Admin remote approval." };
    }
  }
}

function isStrictGeofenceActive(geofence = state.settings?.geofence) {
  return Boolean(
    geofence?.enabled
    && geofence?.enforceStrict
    && Number.isFinite(Number(geofence?.latitude))
    && Number.isFinite(Number(geofence?.longitude))
    && geofence?.latitude !== null
    && geofence?.longitude !== null
  );
}

function remoteApprovalFor(uid, date) {
  return state.remoteApprovals.find((item) => item.uid === uid && item.date === date) || null;
}

function hasRemoteApprovalFor(uid, date) {
  return remoteApprovalFor(uid, date)?.status === "approved";
}

async function liveCheckGeofenceContext(uid, workDate, altDate = "") {
  const approvalRefs = [getDoc(doc(db, "remoteCheckInApprovals", `${uid}_${workDate}`)).catch(() => null)];
  if (altDate && altDate !== workDate) {
    approvalRefs.push(getDoc(doc(db, "remoteCheckInApprovals", `${uid}_${altDate}`)).catch(() => null));
  }
  const [settingsSnap, ...approvalSnaps] = await Promise.all([
    getDoc(doc(db, "settings", "factory")).catch(() => null),
    ...approvalRefs
  ]);
  const geofence = settingsSnap?.exists?.() ? (settingsSnap.data().geofence || null) : (state.settings?.geofence || null);
  const remoteApproved = approvalSnaps.some((snap) => snap?.exists?.() && snap.data().status === "approved");
  return { geofence, remoteApproved, strict: isStrictGeofenceActive(geofence) };
}

async function completeVerifiedSignIn(user, { allowEmployeeSetup = false } = {}) {
  state.user = user;
  const token = await user.getIdTokenResult(true);
  if (token.claims.isAdmin !== true) {
    const profile = await getDoc(doc(db, "users", user.uid));
    if (!profile.exists()) {
      if (allowEmployeeSetup) {
        if (!user.displayName?.trim()) {
          renderEmployeeProfileSetup();
          return;
        }
        // User has a verified Google display name: create employee profile seamlessly.
        appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
        localize(appRoot);
        await loadWorkspace({ createEmployeeProfile: true });
        return;
      }
      throw new Error("This account has no employee profile. If this should be the administrator account, ask the Firebase project owner to grant the isAdmin: true custom claim to this exact account. To create a new employee account, return to sign-in and choose Create your employee account.");
    }
  }
  appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
  localize(appRoot);
  await loadWorkspace({ createEmployeeProfile: true });
}

async function finishEmployeeProfile(event) {
  event.preventDefault();
  if (!auth.currentUser || state.authFlow) return;
  const fullName = new FormData(event.currentTarget).get("fullName").trim();
  if (!fullName) return;
  state.employeeProfileName = fullName;
  state.authFlow = true;
  setBusy(true);
  try {
    await updateProfile(auth.currentUser, { displayName: fullName });
    state.user = auth.currentUser;
    appRoot.innerHTML = `<div class="boot"><span class="spinner"></span><p>Loading your secure workspace…</p></div>`;
    localize(appRoot);
    await loadWorkspace({ createEmployeeProfile: true });
  } catch (error) {
    if (isOfflineError(error)) renderOfflineWorkspace(error, { createEmployeeProfile: true });
    else renderEmployeeProfileSetup(errorMessage(error));
  } finally {
    state.authFlow = false;
    setBusy(false);
  }
}

async function loadWorkspace({ createEmployeeProfile = false } = {}) {
  const token = await state.user.getIdTokenResult(true);
  state.admin = token.claims.isAdmin === true;
  state.manager = false;
  state.profile = null;
  state.effectiveShiftId = "";
  state.employees = [];
  state.shifts = [];
  state.attendance = [];
  state.monthAttendance = [];
  state.leaves = [];
  state.corrections = [];
  state.announcements = [];
  state.incidents = [];
  state.shiftSwaps = [];
  state.emergencyContacts = [];
  state.shiftAssignments = [];
  state.auditLogs = [];
  state.salarySlips = [];
  state.advances = [];
  state.remoteApprovals = [];
  if (state.admin) {
    const today = factoryLocalTime().date;
    const [users, shifts, settings, auditLogs, contacts, incidents, swaps, assignments, salarySlips, advances, remoteApprovals] = await Promise.all([
      getDocs(query(collection(db, "users"), orderBy("fullName"))),
      getDocs(collection(db, "shifts")),
      getDoc(doc(db, "settings", "factory")),
      getDocs(query(collection(db, "auditLogs"), orderBy("createdAt", "desc"), limit(30))),
      getDocs(collection(db, "emergencyContacts")),
      getDocs(query(collection(db, "incidents"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "shiftSwaps"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "shiftAssignments"), where("date", "==", today))),
      getDocs(query(collection(db, "salarySlips"), orderBy("month", "desc"), limit(300))),
      getDocs(query(collection(db, "advances"), orderBy("createdAt", "desc"), limit(300))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "remoteCheckInApprovals"), orderBy("date", "desc"), limit(100))).catch(() => ({ docs: [] }))
    ]);
    state.advances = advances.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.remoteApprovals = remoteApprovals.docs.map((item) => ({ id: item.id, ...item.data() }));
    const contactsByUid = new Map(contacts.docs.map((item) => [item.id, item.data()]));
    state.emergencyContacts = contacts.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.employees = users.docs.map((item) => ({ id: item.id, ...item.data(), emergencyContact: contactsByUid.get(item.id) || null }));
    state.shifts = shifts.docs.map((item) => ({ id: item.id, ...item.data() }));
    // Permanently ensure one factory shift (9:00 AM – 7:00 PM) exists and applies to every employee.
    let permanentShift = state.shifts.find((item) => item.id === FACTORY_DEFAULT_SHIFT.id);
    if (!permanentShift) {
      try {
        await setDoc(doc(db, "shifts", FACTORY_DEFAULT_SHIFT.id), {
          name: FACTORY_DEFAULT_SHIFT.name,
          startTime: FACTORY_DEFAULT_SHIFT.startTime,
          endTime: FACTORY_DEFAULT_SHIFT.endTime,
          graceMinutes: FACTORY_DEFAULT_SHIFT.graceMinutes,
          absentAfterMinutes: FACTORY_DEFAULT_SHIFT.absentAfterMinutes,
          halfDayHours: FACTORY_DEFAULT_SHIFT.halfDayHours,
          updatedAt: serverTimestamp()
        }, { merge: true });
        permanentShift = { ...FACTORY_DEFAULT_SHIFT };
        state.shifts = [permanentShift, ...state.shifts.filter((item) => item.id !== FACTORY_DEFAULT_SHIFT.id)];
        await audit("shift.seeded", "shift", FACTORY_DEFAULT_SHIFT.id, { schedule: "09:00-19:00" }).catch(() => {});
      } catch (error) {
        console.warn("Could not seed permanent factory shift.", error);
      }
    }
    const employeesToUnify = state.employees.filter((emp) => emp.shiftId !== FACTORY_DEFAULT_SHIFT.id);
    if (permanentShift && employeesToUnify.length) {
      try {
        for (const chunk of chunks(employeesToUnify, 150)) {
          const batch = writeBatch(db);
          for (const emp of chunk) {
            batch.update(doc(db, "users", emp.id), { shiftId: FACTORY_DEFAULT_SHIFT.id, updatedAt: serverTimestamp() });
          }
          await batch.commit();
        }
        state.employees = state.employees.map((emp) => ({ ...emp, shiftId: FACTORY_DEFAULT_SHIFT.id }));
        await audit("shift.permanentUnified", "shift", FACTORY_DEFAULT_SHIFT.id, { count: employeesToUnify.length }).catch(() => {});
        showToast(`Permanent 9 AM – 7 PM shift applied to ${employeesToUnify.length} employee(s).`);
      } catch (error) {
        console.warn("Could not unify employee shifts.", error);
      }
    }
    if (!settings.exists()) {
      state.settings = { workingDays: [0, 1, 2, 3, 4, 5, 6] };
      await setDoc(doc(db, "settings", "factory"), { workingDays: [0, 1, 2, 3, 4, 5, 6], updatedAt: serverTimestamp() }, { merge: true });
    } else {
      state.settings = { ...settings.data(), attendanceMode: "standard", station: null };
      if (settings.data().attendanceMode === "qr" || settings.data().station) {
        await setDoc(doc(db, "settings", "factory"), {
          attendanceMode: "standard",
          station: null,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
    }
    state.auditLogs = auditLogs.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.salarySlips = salarySlips.docs.map((item) => ({ id: item.id, ...item.data() }));
    const weekStart = Timestamp.fromDate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
    const currentMonthStart = monthStartDate(today);
    const [attendance, monthAttendance, leaves, corrections, announcements] = await Promise.all([
      getDocs(query(collection(db, "attendance"), where("checkIn", ">=", weekStart), orderBy("checkIn", "desc"), limit(700))),
      loadAttendanceForRange(Timestamp.fromDate(currentMonthStart), Timestamp.fromDate(new Date())),
      getDocs(query(collection(db, "leaveRequests"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "corrections"), orderBy("createdAt", "desc"), limit(100))),
      getDocs(query(collection(db, "announcements"), orderBy("createdAt", "desc"), limit(30)))
    ]);
    state.attendance = attendance.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.monthAttendance = monthAttendance;
    state.leaves = leaves.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.corrections = corrections.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.announcements = announcements.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.incidents = incidents.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftSwaps = swaps.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftAssignments = assignments.docs.map((item) => ({ id: item.id, ...item.data() }));
  } else {
    const profileDoc = await getDoc(doc(db, "users", state.user.uid));
    if (!profileDoc.exists()) {
      if (!createEmployeeProfile) {
        throw new Error("This account has no employee profile. If this should be the administrator account, ask the Firebase project owner to grant the isAdmin: true custom claim to this exact account. Employees should create their account from the sign-up screen.");
      }
      const email = emailKey(state.user.email || "");
      const phoneNumber = state.user.phoneNumber || "";
      if (!state.user.displayName?.trim()) {
        renderEmployeeProfileSetup();
        return;
      }
      const shiftId = FACTORY_DEFAULT_SHIFT.id;
      const fullName = state.user.displayName?.trim() || email.split("@")[0] || phoneNumber;
      const authPhoto = validPhotoUrl(state.user.photoURL || "");
      await setDoc(doc(db, "users", state.user.uid), {
        uid: state.user.uid, email, ...(phoneNumber ? { phoneNumber } : {}),
        ...(authPhoto && /^https:\/\//i.test(authPhoto) ? { photoURL: authPhoto } : {}),
        employeeId: `EMP-${state.user.uid.slice(0, 8).toUpperCase()}`,
        fullName, department: "General", designation: "Employee",
        shiftId, joiningDate: todayKey(), active: true, role: "employee",
        createdBy: state.user.uid, createdAt: serverTimestamp()
      });
    }
    const activeProfile = await getDoc(doc(db, "users", state.user.uid));
    if (!activeProfile.exists() || activeProfile.data().active !== true) throw new Error("Your employee account is not active. Contact your administrator.");
    const latestAuthPhoto = validPhotoUrl(state.user.photoURL || "");
    const syncedProfile = { id: activeProfile.id, ...activeProfile.data() };
    if (latestAuthPhoto && /^https:\/\//i.test(latestAuthPhoto) && syncedProfile.photoURL !== latestAuthPhoto) {
      syncedProfile.photoURL = latestAuthPhoto;
      updateDoc(doc(db, "users", state.user.uid), {
        photoURL: latestAuthPhoto,
        updatedAt: serverTimestamp()
      }).catch((err) => console.warn("Could not sync Google profile photo.", err));
    }
    state.profile = syncedProfile;
    state.manager = state.profile.role === "manager";
    const employeeQuery = getDocs(query(collection(db, "users"), where("department", "==", state.profile.department), orderBy("fullName")));
    const assignmentId = `${state.user.uid}_${factoryLocalTime().date}`;
    const [shifts, attendance, leaves, corrections, settings, emergencyContact, assignment, employees, incidents, ownSwaps, targetSwaps, announcements, salarySlips, advances, remoteApprovals] = await Promise.all([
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
      getDocs(query(collection(db, "shiftSwaps"), where("toUid", "==", state.user.uid), orderBy("createdAt", "desc"), limit(50))),
      getDocs(query(collection(db, "announcements"), orderBy("createdAt", "desc"), limit(30))),
      getDocs(query(collection(db, "salarySlips"), where("uid", "==", state.user.uid), orderBy("month", "desc"), limit(24))),
      getDocs(query(collection(db, "advances"), where("uid", "==", state.user.uid))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "remoteCheckInApprovals"), where("uid", "==", state.user.uid))).catch(() => ({ docs: [] }))
    ]);
    state.advances = advances.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    state.remoteApprovals = remoteApprovals.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    state.shifts = shifts.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.effectiveShiftId = FACTORY_DEFAULT_SHIFT.id;
    state.attendance = attendance.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.monthAttendance = state.attendance;
    state.leaves = leaves.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.corrections = corrections.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.emergencyContacts = emergencyContact.exists() ? [{ id: state.user.uid, ...emergencyContact.data() }] : [];
    state.incidents = incidents.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.shiftSwaps = [...new Map([...ownSwaps.docs, ...targetSwaps.docs].map((item) => [item.id, { id: item.id, ...item.data() }])).values()];
    state.announcements = announcements.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.salarySlips = salarySlips.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.employees = employees.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (state.manager) {
      const weekStart = Timestamp.fromDate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
      const teamUids = state.employees.map((employee) => employee.id);
      const monthStart = Timestamp.fromDate(monthStartDate(factoryLocalTime().date));
      const [teamAttendance, teamMonthAttendance, teamLeaves, teamCorrections, teamIncidents, teamSwaps, teamAssignments] = await Promise.all([
        loadManagerAttendance(teamUids, weekStart),
        loadManagerAttendance(teamUids, monthStart, Timestamp.fromDate(new Date())),
        loadManagerRequests("leaveRequests", teamUids),
        loadManagerRequests("corrections", teamUids),
        getDocs(query(collection(db, "incidents"), where("department", "==", state.profile.department), orderBy("createdAt", "desc"), limit(100))),
        getDocs(query(collection(db, "shiftSwaps"), where("department", "==", state.profile.department), orderBy("createdAt", "desc"), limit(100))),
        getDocs(query(collection(db, "shiftAssignments"), where("department", "==", state.profile.department), where("date", "==", factoryLocalTime().date)))
      ]);
      state.attendance = teamAttendance;
      state.monthAttendance = teamMonthAttendance;
      state.leaves = teamLeaves;
      state.corrections = teamCorrections;
      state.incidents = teamIncidents.docs.map((item) => ({ id: item.id, ...item.data() }));
      state.shiftSwaps = teamSwaps.docs.map((item) => ({ id: item.id, ...item.data() }));
      state.shiftAssignments = teamAssignments.docs.map((item) => ({ id: item.id, ...item.data() }));
    }
    state.settings = settings.exists()
      ? { ...settings.data(), attendanceMode: "standard", station: null }
      : { workingDays: [0, 1, 2, 3, 4, 5, 6] };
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
  subscribeBroadcastAndPayrollUpdates();
  subscribeSupportChats();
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

async function loadAttendanceForRange(fromTimestamp, toTimestamp) {
  const records = [];
  let lastDocument = null;
  const pageSize = 500;
  while (true) {
    const filters = [
      collection(db, "attendance"),
      where("checkIn", ">=", fromTimestamp),
      where("checkIn", "<=", toTimestamp),
      orderBy("checkIn", "desc"),
      ...(lastDocument ? [startAfter(lastDocument)] : []),
      limit(pageSize)
    ];
    const snapshot = await getDocs(query(...filters));
    records.push(...snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    if (snapshot.size < pageSize) return records;
    lastDocument = snapshot.docs[snapshot.docs.length - 1];
  }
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

async function showDeviceNotification(id, title, body) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    title = translateText(title);
    body = translateText(body);
    const options = {
      body,
      icon: "/icons/aone-192.png",
      badge: "/icons/aone-192.png",
      tag: id || "aone-update",
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: "/" }
    };
    if (appServiceWorkerRegistration?.showNotification) {
      await appServiceWorkerRegistration.showNotification(title, options);
    } else if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.showNotification) {
        await reg.showNotification(title, options);
        return;
      }
      new Notification(title, { body, icon: "/icons/aone-192.png", tag: options.tag });
    } else {
      new Notification(title, { body, icon: "/icons/aone-192.png", tag: options.tag });
    }
  } catch (error) {
    console.warn("Native notification could not be shown.", error);
  }
}

function addLocalNotification(id, title, body) {
  if (state.liveNotifications.some((item) => item.id === id) || state.notifications.some((item) => item.id === id)) return;
  const notification = { id, title, body, createdAt: new Date(), readAt: null };
  state.liveNotifications.unshift(notification);
  state.liveNotifications = state.liveNotifications.slice(0, 40);
  saveLocalNotifications();
  showToast(`${title}: ${body}`);
  showDeviceNotification(id, title, body);
  if (state.page === "notifications") renderWorkspace();
  else {
    const button = document.querySelector('[data-page="notifications"]');
    if (button) {
      const count = unreadNotifications();
      const existingBadge = button.querySelector(".nav-count");
      if (existingBadge) existingBadge.textContent = String(count);
      else if (count > 0) button.insertAdjacentHTML("beforeend", `<span class="nav-count">${count}</span>`);
    }
  }
}

function stopBroadcastListeners() {
  for (const unsub of broadcastUnsubscribes) {
    try { unsub(); } catch {}
  }
  broadcastUnsubscribes = [];
  broadcastListenerKey = "";
}

function subscribeBroadcastAndPayrollUpdates() {
  const uid = state.user?.uid;
  if (!uid) return;
  const listenerKey = `${uid}:${state.admin}`;
  if (broadcastListenerKey === listenerKey) return;
  stopBroadcastListeners();
  broadcastListenerKey = listenerKey;

  if (!state.admin) {
    // 0. Live own profile & shifts -> instant update when Admin assigns a shift!
    let profileInit = true;
    broadcastUnsubscribes.push(onSnapshot(doc(db, "users", uid), (snap) => {
      if (!snap.exists()) return;
      const prevShiftId = state.profile?.shiftId || "";
      const prevActive = state.profile?.active;
      const nextProfile = { id: snap.id, ...snap.data() };
      state.profile = nextProfile;
      state.manager = nextProfile.role === "manager";
      if (nextProfile.shiftId !== prevShiftId) {
        state.effectiveShiftId = FACTORY_DEFAULT_SHIFT.id;
      }
      if (!profileInit && (nextProfile.shiftId !== prevShiftId || nextProfile.active !== prevActive)) {
        renderWorkspace();
      }
      profileInit = false;
    }, (error) => console.warn("Live profile listener failed.", error)));

    let shiftsInit = true;
    broadcastUnsubscribes.push(onSnapshot(collection(db, "shifts"), (snapshot) => {
      const nextShifts = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      const changed = nextShifts.length !== state.shifts.length
        || nextShifts.some((s, idx) => s.id !== state.shifts[idx]?.id || s.name !== state.shifts[idx]?.name || s.startTime !== state.shifts[idx]?.startTime || s.endTime !== state.shifts[idx]?.endTime);
      state.shifts = nextShifts;
      if (!shiftsInit && changed && (state.page === "overview" || state.page === "profile")) {
        renderWorkspace();
      }
      shiftsInit = false;
    }, (error) => console.warn("Live shifts listener failed.", error)));

    // 1. Live Announcements -> all active employees
    let annInit = true;
    const annQ = query(collection(db, "announcements"), orderBy("createdAt", "desc"), limit(15));
    broadcastUnsubscribes.push(onSnapshot(annQ, (snapshot) => {
      if (!annInit) {
        for (const change of snapshot.docChanges()) {
          if (change.type !== "added") continue;
          const item = { id: change.doc.id, ...change.doc.data() };
          addLocalNotification(
            `ann-${item.id}`,
            item.title ? `Announcement: ${String(item.title).slice(0, 60)}` : "New Factory Announcement",
            String(item.body || "New update from Aone Sharma Furniture.").slice(0, 180)
          );
        }
      }
      const wasInit = annInit;
      annInit = false;
      state.announcements = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      if (!wasInit && (state.page === "announcements" || state.page === "overview")) renderWorkspace();
    }, (error) => console.warn("Live announcement listener failed.", error)));

    // 2. Live Salary Slips -> specific employee
    let slipInit = true;
    const slipStamps = new Map(state.salarySlips.map((s) => [s.id, s.updatedAt?.toMillis?.() || 0]));
    const slipQ = query(collection(db, "salarySlips"), where("uid", "==", uid));
    broadcastUnsubscribes.push(onSnapshot(slipQ, (snapshot) => {
      if (!slipInit) {
        for (const change of snapshot.docChanges()) {
          if (change.type === "removed") continue;
          const slip = { id: change.doc.id, ...change.doc.data() };
          const stamp = slip.updatedAt?.toMillis?.() || Date.now();
          if (slipStamps.get(slip.id) === stamp) continue;
          slipStamps.set(slip.id, stamp);
          addLocalNotification(
            `slip-${slip.id}-${stamp}`,
            `Salary slip ${change.type === "added" ? "generated" : "updated"} (${slip.month || ""})`,
            `Net payable: ${rupee(slip.netPay)}. Open Salary slips to view or print.`
          );
        }
      }
      const wasInit = slipInit;
      slipInit = false;
      state.salarySlips = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => String(b.month || "").localeCompare(String(a.month || "")));
      if (!wasInit && state.page === "salary") renderWorkspace();
    }, (error) => console.warn("Live salary slip listener failed.", error)));

    // 3. Live Advances / Bonus / Deductions -> specific employee
    let advInit = true;
    const advQ = query(collection(db, "advances"), where("uid", "==", uid));
    broadcastUnsubscribes.push(onSnapshot(advQ, (snapshot) => {
      if (!advInit) {
        for (const change of snapshot.docChanges()) {
          if (change.type !== "added") continue;
          const entry = { id: change.doc.id, ...change.doc.data() };
          const label = entry.type === "bonus" ? "Bonus / Allowance" : entry.type === "deduction" ? "Deduction" : "Advance / Kharch";
          addLocalNotification(
            `adv-${entry.id}`,
            `${label} recorded`,
            `${rupee(entry.amount)} for ${entry.month || entry.date || ""}${entry.note ? ` · ${entry.note}` : ""}`
          );
        }
      }
      const wasInit = advInit;
      advInit = false;
      state.advances = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      if (!wasInit && state.page === "salary") renderWorkspace();
    }, (error) => console.warn("Live advance listener failed.", error)));
  }

  // 4. Live Remote Check-in/Out Approvals -> employee & admin
  let remInit = true;
  const remStatuses = new Map(state.remoteApprovals.map((item) => [item.id, item.status]));
  const remQ = state.admin
    ? query(collection(db, "remoteCheckInApprovals"), orderBy("date", "desc"), limit(100))
    : query(collection(db, "remoteCheckInApprovals"), where("uid", "==", uid));
  broadcastUnsubscribes.push(onSnapshot(remQ, (snapshot) => {
    if (!remInit) {
      for (const change of snapshot.docChanges()) {
        if (change.type === "removed") continue;
        const item = { id: change.doc.id, ...change.doc.data() };
        const prevStatus = remStatuses.get(item.id);
        remStatuses.set(item.id, item.status);
        if (state.admin && change.type === "added" && item.status === "pending") {
          addLocalNotification(
            `remote-${item.id}-requested`,
            "Remote check-in request",
            `${item.employeeName || "Employee"} requested remote check-in/out for ${item.date}.`
          );
        } else if (!state.admin && item.status !== prevStatus && ["approved", "rejected"].includes(item.status)) {
          const decision = item.status === "approved" ? "approved" : "rejected/revoked";
          addLocalNotification(
            `remote-${item.id}-${item.status}-${item.reviewedAt?.toMillis?.() || Date.now()}`,
            `Remote check-in ${decision}`,
            `Your remote check-in/out permission for ${item.date} was ${decision}.`
          );
        }
      }
    }
    const wasInit = remInit;
    remInit = false;
    state.remoteApprovals = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    if (!wasInit && (state.page === "requests" || state.page === "overview")) renderWorkspace();
  }, (error) => console.warn("Live remote approval listener failed.", error)));
}

function subscribeLeaveUpdates() {
  const uid = state.user?.uid;
  if (!uid) return;
  const listenerKey = `${uid}:${state.admin}:${state.manager}:${state.profile?.department || ""}`;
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

function stopSupportListeners() {
  supportChatsUnsubscribe?.();
  supportMessagesUnsubscribe?.();
  supportChatsUnsubscribe = null;
  supportMessagesUnsubscribe = null;
  supportChatsListenerUid = "";
  supportMessagesListenerChatId = "";
}

function subscribeSupportChats() {
  const uid = state.user?.uid;
  if (!uid) return;
  const listenerKey = `${uid}:${state.admin}:${state.manager}:${state.profile?.department || ""}`;
  if (supportChatsListenerUid === listenerKey) return;
  supportChatsUnsubscribe?.();
  supportMessagesUnsubscribe?.();
  supportMessagesUnsubscribe = null;
  supportMessagesListenerChatId = "";
  supportChatsListenerUid = listenerKey;
  state.supportChats = [];
  state.supportMessages = [];
  state.activeSupportChatId = "";
  const chatQuery = state.admin
    ? query(collection(db, "supportChats"), orderBy("updatedAt", "desc"), limit(100))
    : doc(db, "supportChats", uid);
  supportChatsUnsubscribe = onSnapshot(chatQuery, (snapshot) => {
    state.supportChats = state.admin
      ? snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
      : snapshot.exists() ? [{ id: snapshot.id, ...snapshot.data() }] : [];
    if (state.admin && !state.supportChats.some((item) => item.id === state.activeSupportChatId)) {
      state.activeSupportChatId = "";
    }
    if (state.page === "support") renderWorkspace();
  }, (error) => {
    console.error("Live support inbox listener failed.", error);
    showToast(errorMessage(error), "error");
  });
}

function subscribeSupportMessages(chatId) {
  if (!chatId || supportMessagesListenerChatId === chatId) return;
  supportMessagesUnsubscribe?.();
  supportMessagesUnsubscribe = null;
  supportMessagesListenerChatId = chatId;
  state.supportMessages = [];
  supportMessagesUnsubscribe = onSnapshot(
    query(collection(db, "supportChats", chatId, "messages"), orderBy("createdAt", "asc"), limit(200)),
    (snapshot) => {
      state.supportMessages = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      if (state.page === "support") renderWorkspace();
    },
    (error) => {
      console.error("Live support messages listener failed.", error);
      showToast(errorMessage(error), "error");
    }
  );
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
  for (const key of [
    "employees", "shifts", "attendance", "monthAttendance", "leaves", "corrections",
    "announcements", "incidents", "shiftSwaps", "emergencyContacts", "shiftAssignments",
    "notifications", "liveNotifications", "auditLogs", "supportChats", "supportMessages", "advances"
  ]) {
    if (!Array.isArray(state[key])) {
      console.error(`Workspace data "${key}" was not an array; rendering with an empty collection.`);
      state[key] = [];
    }
  }
  const profile = state.admin
    ? {
      fullName: state.user?.displayName || state.user?.email?.split("@")[0] || "Administrator",
      department: "Operations"
    }
    : state.profile || { fullName: state.user.displayName || state.user.email, department: "Operations" };
  const firstName = profile.fullName.split(" ")[0];
  const nav = state.admin
    ? [["overview", "Overview", icons.grid], ["employees", "Employees", icons.people], ["reports", "Attendance", icons.clock], ["salary", "Salary slips", icons.download], ["requests", "Requests", icons.calendar], ["support", "Support", icons.support], ["announcements", "Announcements", icons.bell], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["settings", "Settings", icons.settings]]
    : state.manager
      ? [["overview", "Overview", icons.grid], ["team", "My department", icons.people], ["reports", "Attendance", icons.clock], ["requests", "Requests", icons.calendar], ["support", "Support", icons.support], ["announcements", "Announcements", icons.bell], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["profile", "My profile", icons.people]]
      : [["overview", "My overview", icons.grid], ["attendance", "My attendance", icons.clock], ["salary", "Salary slips", icons.download], ["requests", "Requests", icons.calendar], ["support", "Support", icons.support], ["announcements", "Announcements", icons.bell], ["incidents", "Incidents", icons.bell], ["notifications", "Notifications", icons.bell], ["profile", "My profile", icons.people]];
  if (state.page === "support") {
    const activeChat = state.admin
      ? state.supportChats.find((item) => item.id === state.activeSupportChatId) || state.supportChats[0]
      : state.supportChats[0];
    state.activeSupportChatId = activeChat?.id || "";
    subscribeSupportMessages(activeChat?.id || "");
  }
  appRoot.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <a class="brand" href="#" aria-label="Aone Sharma Furniture home"><span class="brand-mark">${icons.building}</span><span>AONE<small>SHARMA FURNITURE</small></span></a>
        <div class="sidebar-label">WORKSPACE</div>
        <nav class="side-nav" aria-label="Main navigation">
          ${nav.map(([id, label, icon]) => `<button class="nav-item ${state.page === id ? "active" : ""}" data-page="${id}"><span class="nav-icon">${icon}</span>${label}${id === "requests" && state.admin && (state.leaves.filter((item) => item.status === "pending").length + state.remoteApprovals.filter((item) => item.status === "pending").length) ? `<span class="nav-count">${state.leaves.filter((item) => item.status === "pending").length + state.remoteApprovals.filter((item) => item.status === "pending").length}</span>` : ""}${id === "support" && state.admin && state.supportChats.filter((item) => item.status === "open").length ? `<span class="nav-count">${state.supportChats.filter((item) => item.status === "open").length}</span>` : ""}${id === "notifications" && unreadNotifications() ? `<span class="nav-count">${unreadNotifications()}</span>` : ""}</button>`).join("")}
        </nav>
        <div class="sidebar-bottom">
          <button id="logout" class="nav-item logout"><span class="nav-icon">${icons.logout}</span>Sign out</button>
          <div class="side-version">AONE SHARMA FURNITURE · SECURE WORKSPACE</div>
        </div>
      </aside>
      <section class="main-column">
        <header class="topbar">
          <button id="menu-toggle" class="icon-button mobile-menu" aria-label="Open menu">${icons.menu}</button>
          <div class="breadcrumb"><span>Workspace</span><i>/</i><b>${nav.find(([id]) => id === state.page)?.[1] || "Overview"}</b></div>
          <div class="topbar-right">${languageButton()}<button id="theme-toggle" class="button outline theme-toggle" type="button">${state.theme === "dark" ? "Light mode" : "Dark mode"}</button><button id="install-app" class="button outline install-shortcut">${isStandaloneApp() ? "App installed" : "Install app"}</button><span class="live-indicator"><i></i> System operational</span><span class="top-divider"></span><div class="user-chip">${avatarMarkup(profile.fullName, state.admin ? currentAdminPhotoUrl() : (state.profile?.photoURL || state.user?.photoURL || ""))}<div><b>${escapeHtml(profile.fullName)}</b><small>${state.admin ? "Administrator" : state.manager ? "Department manager" : escapeHtml(profile.designation || "Employee")}</small></div><span class="chevron" aria-hidden="true">${icons.chevronDown}</span></div></div>
        </header>
        <main class="page-content">${pageMarkup()}</main>
        <footer class="page-footer"><span>© ${new Date().getFullYear()} Aone Sharma Furniture · ${escapeHtml(activeDisplayPhone())}</span><a class="footer-loc-link" href="${escapeHtml(activeFactoryMapUrl())}" target="_blank" rel="noopener noreferrer">${icons.target}<span>${escapeHtml(activeFactoryAddress())}</span></a></footer>
      </section>
      <div class="sidebar-scrim" id="sidebar-scrim"></div>
    </div>`;
  localize(appRoot);
  bindLanguageButton();
  document.querySelector("#theme-toggle")?.addEventListener("click", toggleTheme);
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
  bindShowcaseInteractions(appRoot);
  ensureWhatsAppSupportFab();
  startLiveShiftTimer();
  unmountAuthScene();
  setAmbientTheme(state.theme === "dark");
  const heroCanvas = document.querySelector("#hero-3d-canvas");
  if (heroCanvas) mountHeroShowcase(heroCanvas);
  else unmountHeroShowcase();
  refreshTilt3d(appRoot);
  const supportMessages = document.querySelector(".support-messages");
  if (supportMessages) supportMessages.scrollTop = supportMessages.scrollHeight;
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
      case "salary": return salarySlipsPage();
      case "requests": return requestsPage();
      case "support": return supportPage();
      case "announcements": return announcementsPage();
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
      case "support": return supportPage();
      case "announcements": return announcementsPage();
      case "incidents": return incidentsPage();
      case "notifications": return notificationsPage();
      case "profile": return profilePage();
      case "overview":
      default: return adminOverview();
    }
  }

  switch (state.page) {
    case "attendance": return attendancePage();
    case "salary": return salarySlipsPage();
    case "requests": return requestsPage();
    case "support": return supportPage();
    case "announcements": return announcementsPage();
    case "notifications": return notificationsPage();
    case "profile": return profilePage();
    case "overview":
    default: return employeeOverview();
  }
}

function headerBlock(eyebrow, title, subtitle, extra = "") {
  const backButton = state.page !== "overview"
    ? `<button type="button" class="back-btn page-back-btn" data-goto="overview" aria-label="Back to Overview">${icons.arrowLeft}<span>Overview</span></button>`
    : "";
  return `<div class="page-heading"><div class="page-heading-copy">${backButton}<div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div>${extra}</div>`;
}

function monthDayKeys(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: days }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

function monthlyAttendanceSummary(records, leaves, month, employee) {
  const today = todayKey();
  const workingDays = state.settings?.workingDays || [0, 1, 2, 3, 4, 5, 6];
  const holidays = getHolidayMap(state.settings);
  let leaveDays = 0;
  for (const leave of leaves) {
    if (leave.status !== "approved" || (employee && leave.uid !== employee.id)) continue;
    for (const date of monthDayKeys(month)) {
      if (date > today || date < leave.startDate || date > leave.endDate) continue;
      const weekday = new Date(`${date}T12:00:00+05:30`).getUTCDay();
      if (workingDays.includes(weekday) && !holidays.has(date)) leaveDays += 1;
    }
  }
  const monthRecords = records.filter((record) => attendanceDate(record).startsWith(month));
  const late = monthRecords.filter((record) => isLate(record, employee)).length;
  return {
    records: monthRecords,
    present: Math.max(0, monthRecords.length - late),
    late,
    leaveDays,
    overtime: monthRecords.reduce((total, record) => total + (record.checkOut ? overtimeMinutes(record, employee) : 0), 0)
  };
}

function attendanceCalendar(month, records, employee, leaves) {
  const days = monthDayKeys(month);
  const firstWeekday = new Date(`${days[0]}T12:00:00+05:30`).getUTCDay();
  const today = todayKey();
  const workingDays = state.settings?.workingDays || [0, 1, 2, 3, 4, 5, 6];
  const holidays = getHolidayMap(state.settings);
  const cells = Array.from({ length: firstWeekday }, () => `<span class="calendar-day calendar-empty" aria-hidden="true"></span>`);
  for (const date of days) {
    const day = Number(date.slice(-2));
    const record = records.find((item) => attendanceDate(item) === date);
    const weekday = new Date(`${date}T12:00:00+05:30`).getUTCDay();
    const holidayName = holidays.get(date);
    const leave = leaves.some((item) => item.status === "approved" && item.startDate <= date && item.endDate >= date);
    let status = "calendar-off";
    let label = "Non-working day";
    if (record) {
      status = isLate(record, employee) ? "calendar-late" : "calendar-present";
      label = isLate(record, employee) ? "Late" : "Present";
    } else if (holidayName) {
      status = "calendar-holiday";
      label = `Holiday: ${holidayName}`;
    } else if (leave && workingDays.includes(weekday)) {
      status = "calendar-leave";
      label = "Leave";
    } else if (date > today) {
      status = "calendar-future";
      label = "Upcoming";
    } else if (date < today && workingDays.includes(weekday)) {
      status = "calendar-absent";
      label = "Absent";
    } else if (date === today) {
      status = "calendar-today";
      label = "Today";
    }
    const companyCount = employee ? "" : records.filter((item) => attendanceDate(item) === date).length;
    const tooltip = employee ? `${date}: ${label}` : holidayName ? `${date}: Holiday (${holidayName})` : `${date}: ${companyCount} check-ins`;
    cells.push(`<span class="calendar-day ${status}" title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(tooltip)}"><b>${day}</b>${employee ? "" : `<small>${holidayName ? "★" : (companyCount || "—")}</small>`}</span>`);
  }
  return `<div class="attendance-calendar"><div class="calendar-weekdays">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => `<span>${day}</span>`).join("")}</div><div class="calendar-grid">${cells.join("")}</div><div class="calendar-legend"><span class="legend-present">Present</span><span class="legend-late">Late</span><span class="legend-leave">Leave</span><span class="legend-absent">Absent</span><span class="legend-holiday">Holiday</span></div></div>`;
}

function adminOverview() {
  const factoryTime = factoryLocalTime();
  const day = factoryTime.date;
  const month = day.slice(0, 7);
  const monthlySummary = monthlyAttendanceSummary(state.monthAttendance, state.leaves, month, null);
  const assignmentByUid = new Map(state.shiftAssignments.map((assignment) => [assignment.uid, assignment.shiftId]));
  const presentRecords = state.attendance.filter((record) => attendanceDate(record) === day && record.checkIn);
  const present = presentRecords.length;
  const late = presentRecords.filter((record) => isLate(record, state.employees.find((employee) => employee.id === record.uid))).length;
  const activeEmployees = state.employees.filter((employee) => employee.active);
  const checkInMinutes = presentRecords.map((record) => factoryLocalTime(record.checkIn.toDate()).minute);
  const averageCheckInMinutes = checkInMinutes.length
    ? Math.round(checkInMinutes.reduce((sum, minute) => sum + minute, 0) / checkInMinutes.length)
    : null;
  const averageCheckIn = averageCheckInMinutes === null
    ? "—"
    : `${String(Math.floor(averageCheckInMinutes / 60)).padStart(2, "0")}:${String(averageCheckInMinutes % 60).padStart(2, "0")}`;
  const earlyCheckIns = presentRecords.filter((record) => {
    const employee = state.employees.find((item) => item.id === record.uid);
    const shift = selectedShift(assignmentByUid.get(record.uid) || employee?.shiftId) || getDefaultFactoryShift();
    return shift && factoryLocalTime(record.checkIn.toDate()).minute < minutesOfDay(shift.startTime);
  }).length;
  const earlyPercentage = presentRecords.length ? Math.round(earlyCheckIns / presentRecords.length * 100) : 0;
  const completedRecords = state.attendance.filter((record) => record.checkIn?.toDate && record.checkOut?.toDate);
  const averageHours = completedRecords.length
    ? (completedRecords.reduce((sum, record) => sum + (record.checkOut.toDate() - record.checkIn.toDate()) / 3_600_000, 0) / completedRecords.length).toFixed(1)
    : "—";
  const departmentCounts = new Map();
  for (const employee of activeEmployees) {
    const department = employee.department || "Unassigned";
    const row = departmentCounts.get(department) || { headcount: 0, present: 0 };
    row.headcount += 1;
    if (presentRecords.some((record) => record.uid === employee.id)) row.present += 1;
    departmentCounts.set(department, row);
  }
  const departments = [...departmentCounts.entries()].sort(([left], [right]) => left.localeCompare(right));
  const hourCounts = Array.from({ length: 10 }, (_, index) => ({
    hour: index + 8,
    count: state.attendance.filter((record) => {
      if (!record.checkIn?.toDate) return false;
      const recordTime = factoryLocalTime(record.checkIn.toDate());
      return attendanceDate(record) === day
        && recordTime.minute >= (index + 8) * 60 && recordTime.minute < (index + 9) * 60;
    }).length
  }));
  const maxHourCount = Math.max(1, ...hourCounts.map(({ count }) => count));
  const activityEvents = state.attendance.flatMap((record) => {
    const employee = state.employees.find((item) => item.id === record.uid);
    if (!employee) return [];
    const events = [];
    if (record.checkIn?.toDate) events.push({ employee, action: "Checked in", at: record.checkIn.toDate(), status: attendanceStatus(record, employee) });
    if (record.checkOut?.toDate) events.push({ employee, action: "Checked out", at: record.checkOut.toDate(), status: "" });
    return events;
  }).sort((left, right) => right.at - left.at).slice(0, 6);
  const nowLabel = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
  }).format(new Date()).replace(/\b(am|pm)\b/gi, (period) => period.toUpperCase());
  const cards = [
    ["Employees", activeEmployees.length, icons.people],
    ["Present Today", present, icons.check],
    ["Avg Check-in", averageCheckIn, icons.clock],
    ["Late Today", late, icons.alert]
  ];
  const departmentTable = departments.length
    ? `<div class="table-wrap"><table><thead><tr><th>Department</th><th>Headcount</th><th>Present</th></tr></thead><tbody>${departments.map(([name, counts]) => `<tr><td>${escapeHtml(name)}</td><td>${counts.headcount}</td><td><span class="roster-present">${counts.present}</span></td></tr>`).join("")}</tbody></table></div>`
    : emptyState("No departments yet", "Active departments will appear here.", icons.people);
  const recentActivity = activityEvents.length
    ? `<div class="recent-activity-list">${activityEvents.map(({ employee, action, at, status }) => `<article class="recent-activity-item">${avatarMarkup(employee.fullName || "Employee", employee.photoURL || "", "activity-avatar")}<div class="activity-copy"><p><b>${escapeHtml(employee.fullName || "Employee")}</b> ${action.toLowerCase()}</p><small>${escapeHtml(employee.department || "Unassigned")} · ${timeLabel(Timestamp.fromDate(at))}</small></div><span class="activity-status">${status ? escapeHtml(status) : "On shift"}</span></article>`).join("")}</div>`
    : emptyState("No recent activity", "Check-ins and check-outs will appear here.", icons.clock);
  const monthCards = [
    ["Present", monthlySummary.present, icons.check],
    ["Late", monthlySummary.late, icons.alert],
    ["Leave", monthlySummary.leaveDays, icons.calendar],
    ["Overtime", formatOvertime(monthlySummary.overtime), icons.clock]
  ];
  const adminDisplayName = state.user?.displayName || state.user?.email?.split("@")[0] || "Admin";
  const greetingName = state.admin
    ? adminDisplayName.split(/\s+/)[0]
    : state.profile?.fullName?.split(/\s+/)[0] || "Manager";
  const firstShift = state.shifts[0];
  const greetingSubtitle = state.admin
    ? (firstShift ? `${escapeHtml(firstShift.name)} starts at ${escapeHtml(shiftTimeLabel(firstShift.startTime))}` : "Daily factory workforce overview")
    : `${escapeHtml(state.profile?.department || "Department")} shift overview`;
  const holidays = getHolidayMap(state.settings);
  const todayHoliday = holidays.get(day);
  const todayWeekday = new Date(`${day}T12:00:00+05:30`).getUTCDay();
  const isTodayWorkday = (state.settings?.workingDays || [1, 2, 3, 4, 5, 6]).includes(todayWeekday) && !todayHoliday;
  const nowObj = new Date();
  const absentTodayList = isTodayWorkday
    ? activeEmployees.filter((emp) => {
      if (emp.joiningDate > day) return false;
      if (presentRecords.some((rec) => rec.uid === emp.id)) return false;
      if (state.leaves.some((lv) => lv.uid === emp.id && lv.status === "approved" && lv.startDate <= day && lv.endDate >= day)) return false;
      const shift = selectedShift(assignmentByUid.get(emp.id) || emp.shiftId);
      if (!shift) return false;
      const deadline = factoryTimestamp(day, shift.startTime).toDate();
      deadline.setMinutes(deadline.getMinutes() + Number(shift.absentAfterMinutes || 120));
      return deadline <= nowObj;
    })
    : [];
  const absentWaText = `Aone Sharma Furniture — Absent Report (${day})\nTotal absent: ${absentTodayList.length}\n${absentTodayList.map((e, i) => `${i + 1}. ${e.fullName} (${e.employeeId} - ${e.department})`).join("\n")}`;
  const absentWaHref = whatsAppUrl(state.settings?.company?.whatsapp || "", absentWaText);
  const anniversaries = getWorkAnniversaries(state.employees, day);
  const anniversaryBanner = anniversaries.length
    ? `<section class="panel anniversary-banner"><div class="panel-heading"><div><h2>Work anniversaries</h2><p>Celebrating our team milestones today</p></div></div><div class="anniversary-chips">${anniversaries.map((emp) => `<span class="anniversary-chip"><b>${escapeHtml(emp.fullName)}</b> · ${emp.years} yr${emp.years > 1 ? "s" : ""}</span>`).join("")}</div></section>`
    : "";
  const absentPanel = `<section class="panel absent-today-panel"><div class="panel-heading"><div><h2>Today's absences${todayHoliday ? ` · Holiday: ${escapeHtml(todayHoliday)}` : ""}</h2><p>${todayHoliday ? "Factory holiday — no absences counted." : `${absentTodayList.length} employee(s) past shift deadline without check-in`}</p></div>${absentTodayList.length ? `<a class="button small outline" href="${escapeHtml(absentWaHref)}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>` : ""}</div>${absentTodayList.length ? `<div class="absent-chips">${absentTodayList.map((emp) => `<span class="absent-chip"><b>${escapeHtml(emp.fullName)}</b><small>${escapeHtml(emp.department)} · ${escapeHtml(emp.employeeId)}</small></span>`).join("")}</div>` : emptyState(todayHoliday ? "Enjoy the holiday!" : "Everyone accounted for", todayHoliday ? todayHoliday : "No employees are past their absence deadline without check-in.", icons.check)}</section>`;
  return `<header class="factory-dashboard-heading"><div class="factory-heading-copy"><p class="factory-greeting">Good morning, ${escapeHtml(greetingName)}</p><p class="factory-greeting-subtitle">${greetingSubtitle}</p><h1>${state.admin ? "Factory Overview" : "Department Overview"}</h1></div><div class="factory-heading-actions"><span class="date-pill">${escapeHtml(nowLabel)}</span><button class="button outline refresh-dashboard" id="refresh-dashboard">${icons.refresh}<span>Refresh</span></button><div class="hero-3d-stage" aria-hidden="true"><canvas class="hero-3d-canvas" id="hero-3d-canvas"></canvas></div></div></header>
    <div class="stat-grid factory-stat-grid">${cards.map(([label, value, icon]) => `<article class="stat-card factory-stat-card"><span class="stat-icon blue">${icon}</span><span class="factory-stat-label">${label}</span><strong>${value}</strong></article>`).join("")}</div>
    ${anniversaryBanner}
    ${absentPanel}
    <section class="panel monthly-overview-panel"><div class="panel-heading"><div><h2>This month's attendance</h2><p>Team totals · ${escapeHtml(month)}</p></div><button class="link-button" data-goto="reports"><span>Open reports</span>${icons.arrowRight}</button></div><div class="stat-grid monthly-summary-grid">${monthCards.map(([label, value, icon]) => `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon blue">${icon}</span></div><strong>${value}</strong></article>`).join("")}</div>${attendanceCalendar(month, monthlySummary.records, null, state.leaves)}</section>
    <div class="overview-grid factory-overview-grid">
      <section class="panel factory-roster-panel"><div class="panel-heading"><div><h2>Department Roster</h2><p>Headcount and attendance by department</p></div></div>${departmentTable}</section>
      <section class="panel factory-pulse-panel"><div class="panel-heading"><div><h2>Shift pulse</h2><p>Check-in activity · today</p></div></div><div class="factory-pulse-chart">${hourCounts.map(({ hour, count }) => `<div class="factory-pulse-column"><div class="factory-pulse-track"><span class="${count ? "is-active" : ""}" style="height:${Math.max(count ? 8 : 3, count / maxHourCount * 100)}%"></span></div><small>${hour === 12 ? "12 PM" : hour > 12 ? `${hour - 12} PM` : `${hour} AM`}</small></div>`).join("")}</div><div class="factory-pulse-summary"><span><small>Avg</small><b>${averageHours === "—" ? averageHours : `${averageHours}h`}</b></span><span><small>Early %</small><b>${earlyPercentage}%</b></span></div></section>
    </div>
    <section class="panel factory-recent-panel"><div class="panel-heading"><div><h2>Recent activity</h2><p>Latest employee check-ins and check-outs</p></div></div>${recentActivity}</section>${announcementPreview()}${factoryShowcaseSection(true)}`;
}

function employeeCell(employee) {
  const name = employee?.fullName || "Former employee";
  return `<span class="person-cell">${avatarMarkup(name, employee?.photoURL || "", "small")}<span><b>${escapeHtml(name)}</b><small>${escapeHtml(employee?.employeeId || "")}</small></span></span>`;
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
  const shift = employeeShift(state.profile) || getDefaultFactoryShift();
  const monthlySummary = monthlyAttendanceSummary(state.monthAttendance, state.leaves, today.slice(0, 7), state.profile);
  const geofence = state.settings?.geofence;
  const strictFence = isStrictGeofenceActive(geofence);
  const fenceRadius = Math.max(20, Number(geofence?.radiusMeters || 300));
  const todayRemote = remoteApprovalFor(state.user.uid, today);
  const remoteOkToday = todayRemote?.status === "approved";
  const checkOutStatus = todayRecord && !todayRecord.checkOut
    ? getCheckOutWindowStatus(todayRecord, new Date(), remoteOkToday)
    : null;
  const checkOutDisabled = Boolean(state.checkOutPending || (checkOutStatus && !checkOutStatus.allowed));
  const geofenceStatusBar = todayRemote?.status === "approved"
    ? `<div class="geofence-status-bar is-approved"><span class="geo-ico">${icons.check}</span><b>Remote check-in &amp; check-out approved by Admin today</b>${todayRemote.reason ? `<small>${escapeHtml(todayRemote.reason)}</small>` : ""}</div>`
    : todayRemote?.status === "pending"
      ? `<div class="geofence-status-bar is-pending"><span class="geo-ico">${icons.clock}</span><b>Remote approval requested — waiting for Admin</b>${todayRemote.reason ? `<small>${escapeHtml(todayRemote.reason)}</small>` : ""}</div>`
      : strictFence
        ? `<div class="geofence-status-bar is-strict"><span class="geo-ico">${icons.target}</span><b>Factory ${fenceRadius}m fence active</b><small>${state.language === "hi" ? `चेक-इन और चेक-आउट के लिए फ़ैक्टरी के ${fenceRadius} मीटर के अंदर रहें या एडमिन से रिमोट मंज़ूरी लें।` : `Stay within ${fenceRadius}m of the factory to check in or out, or request Admin remote approval.`}</small><button type="button" class="button small outline" id="quick-request-remote">Request Remote Approval</button></div>`
        : "";
  const locationNote = strictFence && todayRemote?.status !== "approved"
    ? `GPS required (${fenceRadius}m factory limit unless Admin approves remote).`
    : "Location is optional. If allowed, your check-in location is saved for attendance review.";
  const pushOptInBanner = ("Notification" in window && Notification.permission === "default" && localStorage.getItem("aone-push-prompt-dismissed") !== "1")
    ? `<section class="panel push-optin-banner"><div><b>Turn on phone alerts</b><small>Get instant notifications for announcements, salary slips, advances &amp; remote approvals.</small></div><div class="push-optin-actions"><button type="button" class="button primary small" id="quick-enable-notifications">Enable alerts</button><button type="button" class="button outline small" id="dismiss-push-prompt">Not now</button></div></section>`
    : "";
  return `${headerBlock("EMPLOYEE WORKSPACE", `Good morning, ${escapeHtml(state.profile.fullName.split(" ")[0])}.`, `${dateLabel(today)} · ${escapeHtml(state.profile.department)} department`)}
    ${pushOptInBanner}
    <div class="employee-welcome"><div><div class="eyebrow light">YOUR SHIFT TODAY</div><h2>${escapeHtml(shift.name)}</h2><p><span class="shift-time-range">${escapeHtml(shiftTimeLabel(shift.startTime))} – ${escapeHtml(shiftTimeLabel(shift.endTime))}</span> · ${Number(shift.graceMinutes || 0)} min grace period</p></div><div class="hero-3d-stage" aria-hidden="true"><canvas class="hero-3d-canvas" id="hero-3d-canvas"></canvas></div><div class="shift-clock">${icons.clock}</div></div>
    <div class="stat-grid employee-stats"><article class="stat-card"><div class="stat-top"><span>Present</span><span class="stat-icon blue">${icons.grid}</span></div><strong>${monthlySummary.present}</strong><small>Days this month</small></article><article class="stat-card"><div class="stat-top"><span>Late arrivals</span><span class="stat-icon orange">${icons.clock}</span></div><strong>${monthlySummary.late}</strong><small>Beyond shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Approved leave</span><span class="stat-icon green">${icons.check}</span></div><strong>${monthlySummary.leaveDays}</strong><small>Workdays this month</small></article><article class="stat-card"><div class="stat-top"><span>Overtime</span><span class="stat-icon blue">${icons.clock}</span></div><strong>${formatOvertime(monthlySummary.overtime)}</strong><small>Recorded this month</small></article></div>
    <section class="panel monthly-overview-panel"><div class="panel-heading"><div><h2>This month's calendar</h2><p>Daily attendance status · ${escapeHtml(today.slice(0, 7))}</p></div><button class="link-button" data-goto="attendance"><span>Full attendance</span>${icons.arrowRight}</button></div>${attendanceCalendar(today.slice(0, 7), monthlySummary.records, state.profile, state.leaves)}</section>
    ${announcementPreview()}
    <section class="panel checkin-panel"><div class="panel-heading"><div><h2>Today's attendance</h2><p>Record your arrival and departure for today's shift.</p></div>${todayRecord ? badge(attendanceStatus(todayRecord, state.profile)) : badge("Not checked in")}</div>
      ${geofenceStatusBar}
      ${state.lastCheckError ? `<div class="checkin-error-card" role="alert">
        <b>${escapeHtml(state.lastCheckError.title || "Could not record attendance")}</b>
        <p>${escapeHtml(state.lastCheckError.message)}</p>
        <div class="checkin-error-links">
          ${state.lastCheckError.myLocation ? `<a href="https://maps.google.com/?q=${Number(state.lastCheckError.myLocation.latitude)},${Number(state.lastCheckError.myLocation.longitude)}" target="_blank" rel="noopener noreferrer">My pin (${Number(state.lastCheckError.myLocation.latitude)}, ${Number(state.lastCheckError.myLocation.longitude)} · ±${Math.round(Number(state.lastCheckError.myLocation.accuracyMeters || 0))}m)</a>` : ""}
          ${state.lastCheckError.factoryLocation ? `<a href="https://maps.google.com/?q=${Number(state.lastCheckError.factoryLocation.latitude)},${Number(state.lastCheckError.factoryLocation.longitude)}" target="_blank" rel="noopener noreferrer">Factory pin (${Number(state.lastCheckError.factoryLocation.latitude)}, ${Number(state.lastCheckError.factoryLocation.longitude)})</a>` : ""}
        </div>
        ${todayRemote?.status !== "approved" && todayRemote?.status !== "pending" ? `<button type="button" class="button small outline" id="error-request-remote">Request Remote Approval</button>` : ""}
      </div>` : ""}
      <p class="attendance-guidance">${state.language === "hi"
        ? `शिफ़्ट शुरू होने के बाद भी चेक-इन कर सकते हैं। ${Number(shift?.graceMinutes || 0)} मिनट की छूट अवधि के बाद आने पर देर से उपस्थिति दर्ज होगी। लंच 1:00 – 2:00 PM है; चेक-आउट केवल दोपहर 1:00 – 2:15 PM (हाफ़-डे) या शाम 7:00 बजे के बाद ही होगा (चेक-इन के 15 मिनट बाद; आपात स्थिति में एडमिन मंज़ूरी से कभी भी)।`
        : `You can check in after your shift starts. Arrivals after the ${Number(shift?.graceMinutes || 0)}-minute grace period are marked late. Lunch is 1:00 – 2:00 PM; check-out is allowed only between 1:00 PM – 2:15 PM (half-day) or after 7:00 PM (min 15 min after check-in, or anytime with Admin remote approval). Overtime starts after 7:00 PM once the full 10-hour shift is worked.`}</p>
      <div class="time-cards"><div><span>CHECK IN</span><b>${todayRecord ? timeLabel(todayRecord.checkIn) : "--:--"}</b></div><div><span>CHECK OUT</span><b>${todayRecord?.checkOut ? timeLabel(todayRecord.checkOut) : "--:--"}</b></div><div><span>SHIFT</span><b><span class="shift-time-range">${escapeHtml(shiftTimeLabel(shift?.startTime))}${shift ? ` – ${escapeHtml(shiftTimeLabel(shift.endTime))}` : ""}</span></b></div><div><span>OVERTIME</span><b>${todayRecord?.checkOut ? formatOvertime(overtimeMinutes(todayRecord, state.profile)) : "—"}</b></div></div>
      ${todayRecord && !todayRecord.checkOut ? `<div id="live-shift-timer" class="live-shift-timer" data-checkin-ms="${todayRecord.checkIn.toDate().getTime()}" data-work-date="${escapeHtml(attendanceDate(todayRecord))}" data-remote-approved="${remoteOkToday ? "1" : "0"}" data-shift-start="${escapeHtml(shift.startTime)}" data-shift-end="${escapeHtml(shift.endTime)}"><div class="live-timer-row"><div><small>ELAPSED TIME</small><b id="timer-elapsed">00:00:00</b></div><div><small id="timer-rem-label">REMAINING</small><b id="timer-remaining">--:--:--</b></div></div><div class="live-timer-track"><span id="timer-progress"></span></div></div>` : ""}
      ${checkOutStatus ? `<div id="checkout-window-note" class="checkout-window-note ${checkOutStatus.allowed ? "is-open" : "is-locked"}" role="status">${escapeHtml(checkOutStatus.shortLabel)}</div>` : ""}
      <div class="checkin-actions">${!todayRecord ? `<button id="checkin" class="button primary" ${state.checkInPending ? 'disabled aria-busy="true"' : ''}>${icons.check}<span>${state.checkInPending ? "Please wait…" : "Check in now"}</span></button>` : !todayRecord.checkOut ? `<button id="checkout" class="button primary" ${checkOutDisabled ? 'disabled' : ''} ${state.checkOutPending ? 'aria-busy="true"' : ''}>${icons.logout}<span>${state.checkOutPending ? "Please wait…" : (checkOutStatus && !checkOutStatus.allowed ? "Check-out locked" : "Check out")}</span></button>` : `<span class="success-note">${icons.check}<span>Your attendance for today is complete.</span></span>`}<button type="button" id="voice-toggle" class="button outline small voice-toggle" aria-pressed="${state.voiceEnabled}">${state.voiceEnabled ? "Voice alerts ON" : "Voice alerts OFF"}</button><span class="attendance-note">${locationNote}</span></div>
    </section>
    <section class="panel"><div class="panel-heading"><div><h2>Recent attendance</h2><p>Your latest recorded workdays</p></div><button class="link-button" data-goto="attendance"><span>Full history</span>${icons.arrowRight}</button></div>${attendanceTable(state.attendance.slice(0, 6), state.profile)}</section>
    <div class="quick-actions employee-quick"><button data-goto="requests"><span class="quick-icon orange">${icons.plus}</span><span><b>Request time off</b><small>Submit a leave request</small></span><i class="quick-arrow" aria-hidden="true">${icons.arrowRight}</i></button><button data-goto="requests"><span class="quick-icon blue">${icons.edit}</span><span><b>Correct attendance</b><small>Request a record correction</small></span><i class="quick-arrow" aria-hidden="true">${icons.arrowRight}</i></button></div>
    ${factoryShowcaseSection(true)}`;
}

function formatLocationChip(loc, isRemote, prefix = "") {
  const geo = evaluateGeofence(loc, state.settings?.geofence);
  const tag = prefix ? `${prefix}: ` : "";
  if (loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) {
    const mapLink = `<a href="https://maps.google.com/?q=${Number(loc.latitude)},${Number(loc.longitude)}" target="_blank" rel="noopener noreferrer">${tag}Map</a>`;
    if (isRemote) return `${mapLink} <span class="badge remote-approved">${tag}Remote Approved</span>`;
    return `${mapLink}${geo ? ` <span class="badge ${geo.inside ? "present" : "late"}">${escapeHtml(tag + geo.label)}</span>` : ""}`;
  }
  if (isRemote) return `<span class="badge remote-approved">${tag}Remote Approved</span>`;
  return "";
}

function attendanceTable(records, employee = null) {
  if (!records.length) return emptyState("No attendance records", "Attendance records will show here after a check-in.", icons.clock);
  return `<div class="table-wrap"><table><thead><tr><th>WORK DATE</th>${canReviewTeam() ? "<th>EMPLOYEE</th>" : ""}<th>CHECK IN</th><th>CHECK OUT</th><th>OVERTIME</th><th>LOCATION</th><th>STATUS</th></tr></thead><tbody>${records.map((record) => {
    const person = employee || state.employees.find((item) => item.id === record.uid);
    const status = attendanceStatus(record, person);
    const inChip = formatLocationChip(record.location, record.remoteOverride === true, record.checkOutLocation || record.checkOutRemoteOverride ? "In" : "");
    const outChip = formatLocationChip(record.checkOutLocation, record.checkOutRemoteOverride === true, "Out");
    const location = [inChip, outChip].filter(Boolean).join("<br>") || "—";
    return `<tr><td>${dateLabel(reportDate(record))}${record.corrected ? ` <small class="correction-mark">Corrected</small>` : ""}</td>${canReviewTeam() ? `<td>${employeeCell(person)}</td>` : ""}<td>${timeLabel(record.checkIn)}</td><td>${timeLabel(record.checkOut)}</td><td>${record.checkOut ? formatOvertime(overtimeMinutes(record, person)) : "—"}</td><td>${location}</td><td>${badge(status)}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function employeesPage() {
  if (!state.admin && !state.manager) return "";
  const active = directoryEmployees().filter((employee) => employee.active);
  const shiftOptions = availableShiftOptions();
  const unassignedActive = state.admin ? active.filter((emp) => emp.shiftId !== FACTORY_DEFAULT_SHIFT.id) : [];
  const bulkAssignBar = unassignedActive.length
    ? `<section class="panel unassigned-shift-bar">
        <div>
          <b>${unassignedActive.length} active employee(s) not yet synced to ${escapeHtml(getDefaultFactoryShift().name)}</b>
          <small>${unassignedActive.slice(0, 4).map((e) => escapeHtml(e.fullName)).join(", ")}${unassignedActive.length > 4 ? ` +${unassignedActive.length - 4} more` : ""}</small>
        </div>
        <form id="bulk-assign-shift-form" class="bulk-assign-form">
          <select name="shiftId" class="select-control" required aria-label="Choose shift for employees">
            ${shiftOptions.map((shift) => `<option value="${escapeHtml(shift.id)}" ${shift.id === FACTORY_DEFAULT_SHIFT.id ? "selected" : ""}>${escapeHtml(shift.name)}</option>`).join("")}
          </select>
          <button type="submit" class="button primary small">Sync all to 9 AM – 7 PM</button>
        </form>
      </section>`
    : "";
  return `${headerBlock(state.admin ? "PEOPLE DIRECTORY" : "DEPARTMENT TEAM", state.manager ? state.profile.department : "Employees", state.admin ? "Manage employee records, roles and emergency contact access." : "View active team members in your assigned department.", "")}
    ${bulkAssignBar}
    <section class="panel directory-panel"><div class="directory-toolbar"><div class="search-field"><span class="search-ico" aria-hidden="true">${icons.search}</span><input id="employee-search" placeholder="Search name, ID, department…" aria-label="Search employees" autocomplete="off"></div><select id="employee-status" class="select-control" aria-label="Employee status"><option value="active">Active employees (${active.length})</option><option value="inactive">Inactive employees</option><option value="all">All employees</option></select><select id="employee-department" class="select-control" aria-label="Department"><option value="">All departments</option>${[...new Set(state.employees.map((item) => item.department).filter(Boolean))].sort().map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")}</select><select id="employee-shift" class="select-control" aria-label="Shift"><option value="">All shifts</option>${shiftOptions.map((shift) => `<option value="${escapeHtml(shift.id)}">${escapeHtml(shift.name)}</option>`).join("")}</select></div>
      <div id="employees-table">${employeeDirectory(directoryEmployees())}</div>
    </section>
    ${state.admin ? `<section class="panel"><div class="panel-heading"><div><h2>Emergency contacts</h2><p>Restricted to administrators; employees manage their own contact details.</p></div></div>${emergencyContactsTable()}</section>
    <dialog id="employee-dialog" class="modal"><form id="employee-form" class="modal-card"><div class="modal-heading"><div><div class="eyebrow">EMPLOYEE DETAILS</div><h2>Edit employee</h2></div><button type="button" class="modal-close" data-close aria-label="Close">${icons.close}</button></div><p class="modal-copy">Update employee details, department, assigned shift and manager role. Login email cannot be changed here.</p>
      <div class="form-grid"><input type="hidden" name="uid"><label>Full name<input name="fullName" required maxlength="90" autocomplete="name"></label><label>Work email<input name="email" type="email" required readonly autocomplete="email"></label><label>Employee ID<input name="employeeId" required maxlength="30" autocomplete="off"></label><label>Department<input name="department" required maxlength="60" autocomplete="organization"></label><label>Designation<input name="designation" required maxlength="60" autocomplete="organization-title"></label><label>Role<select name="role"><option value="employee">Employee</option><option value="manager">Department manager</option></select></label><label>Pay type<select name="payType"><option value="monthly">Monthly (Fixed Salary)</option><option value="daily">Daily Wage (Per Day / Dihadi)</option></select></label><label>Default pay rate (INR)<input name="payRate" type="number" min="0" step="0.01" placeholder="e.g. 18000 or 600"></label><label>Default shift<select name="shiftId" required>${shiftOptions.map((shift) => `<option value="${escapeHtml(shift.id)}">${escapeHtml(shift.name)}</option>`).join("")}</select></label><label>Joining date<input name="joiningDate" type="date" required></label></div>
      <div class="modal-actions"><button type="button" class="button outline" data-close>Cancel</button><button class="button primary" type="submit">Save changes</button></div></form></dialog>` : ""}`;
}

function employeeDirectory(employees) {
  if (!employees.length) return emptyState("No employees found", "New employees can create an account from the sign-in page.", icons.people);
  return `<div class="table-wrap"><table class="employee-directory-table"><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th><th>ROLE</th><th>SHIFT</th><th>JOINED</th><th>STATUS</th><th></th></tr></thead><tbody>${employees.map((employee) => {
    const remoteToday = state.admin && hasRemoteApprovalFor(employee.id, todayKey());
    const empShift = getDefaultFactoryShift();
    const shiftCell = escapeHtml(selectedShift(employee.shiftId)?.name || empShift.name);
    const payLine = state.admin && (employee.payType || Number(employee.payRate || 0) > 0)
      ? `<small class="email-line">${employee.payType === "daily" ? `Daily Wage${Number(employee.payRate || 0) > 0 ? ` · ${rupee(employee.payRate)}/day` : ""}` : `Monthly Fixed${Number(employee.payRate || 0) > 0 ? ` · ${rupee(employee.payRate)}` : ""}`}</small>`
      : "";
    return `<tr><td>${employeeCell(employee)}<small class="email-line">${escapeHtml(employee.email)}</small>${payLine}</td><td>${escapeHtml(employee.department)}</td><td>${escapeHtml(employee.designation)}</td><td>${employee.role === "manager" ? "Manager" : "Employee"}</td><td class="employee-shift-cell">${shiftCell}</td><td>${dateLabel(employee.joiningDate)}</td><td>${badge(employee.active ? "Active" : "Inactive")}${remoteToday ? ` <span class="badge remote-approved">Remote OK</span>` : ""}</td><td><button class="row-action" data-id-card="${escapeHtml(employee.id)}">ID Card</button>${state.admin ? ` <button class="row-action" data-quick-advance="${escapeHtml(employee.id)}">+ Advance</button> <button class="row-action" data-grant-remote="${escapeHtml(employee.id)}">${remoteToday ? "Revoke Remote" : "Allow Remote"}</button> <button class="row-action" data-edit-employee="${escapeHtml(employee.id)}">Edit</button> <button class="row-action" data-toggle-employee="${escapeHtml(employee.id)}" aria-label="${employee.active ? "Deactivate" : "Activate"} ${escapeHtml(employee.fullName)}">${employee.active ? "Deactivate" : "Activate"}</button>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function announcementPreview() {
  const recent = state.announcements.slice(0, 3);
  if (!recent.length) return "";
  return `<section class="panel announcement-preview"><div class="panel-heading"><div><h2>Factory announcements</h2><p>Updates from your team</p></div><button class="link-button" data-goto="announcements"><span>View all</span>${icons.arrowRight}</button></div>${recent.map((item) => `<article class="announcement-item"><b>${escapeHtml(item.title)}</b><p>${escapeHtml(item.body)}</p><small>${item.createdAt?.toDate ? escapeHtml(item.createdAt.toDate().toLocaleString()) : "Recently posted"}</small></article>`).join("")}</section>`;
}

function announcementsPage() {
  const items = state.announcements.length
    ? `<div class="announcement-list">${state.announcements.map((item) => `<article class="announcement-item"><div class="announcement-heading"><div><h2>${escapeHtml(item.title)}</h2><small>${item.createdAt?.toDate ? escapeHtml(item.createdAt.toDate().toLocaleString()) : "Recently posted"}</small></div>${state.admin ? `<button class="row-action" data-delete-announcement="${escapeHtml(item.id)}">Delete</button>` : ""}</div><p>${escapeHtml(item.body)}</p></article>`).join("")}</div>`
    : emptyState("No announcements yet", "Factory updates will appear here.", icons.bell);
  const createForm = state.admin
    ? `<section class="panel request-form-panel"><h2>Post an announcement</h2><p>Share a schedule, holiday, or factory update with employees.</p><form id="announcement-form" class="stack-form compact"><label>Title<input name="title" maxlength="120" autocomplete="off" required></label><label>Announcement<textarea name="body" maxlength="1000" rows="4" required></textarea></label><button class="button primary" type="submit">Publish announcement</button></form></section>`
    : "";
  return `${headerBlock("FACTORY UPDATES", "Announcements", "Important updates from your factory administrator.")}${createForm}<section class="panel announcements-panel">${items}</section>`;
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
  const pendingReviewable = overtimeRows.filter((record) => !record.overtimeApproval && (state.admin || (state.manager && record.uid !== state.user.uid)));
  return `${pendingReviewable.length > 1 ? `<div class="bulk-overtime-bar"><span>${pendingReviewable.length} pending overtime record(s)</span><button type="button" class="button small primary" id="approve-all-overtime">Approve all pending</button></div>` : ""}<div class="table-wrap"><table><thead><tr><th>DATE</th><th>EMPLOYEE</th><th>SHIFT OVERTIME</th><th>APPROVAL</th><th></th></tr></thead><tbody>${overtimeRows.map((record) => {
    const status = overtimeApprovalStatus(record);
    const employee = record.employee || {};
    const canReview = state.admin || (state.manager && record.uid !== state.user.uid);
    return `<tr><td>${dateLabel(attendanceDate(record))}</td><td>${employeeCell(employee)}</td><td>${formatOvertime(overtimeMinutes(record, employee))}</td><td>${badge(status)}</td><td>${!record.overtimeApproval && canReview ? `<button class="row-action" data-overtime-review="${escapeHtml(record.id)}:rejected">Reject</button> <button class="row-action" data-overtime-review="${escapeHtml(record.id)}:approved">Approve</button>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function requestCard(item, type) {
  const pending = item.status === "pending";
  const employee = canReviewTeam() ? state.employees.find((person) => person.id === item.uid) : null;
  const details = type === "leave"
    ? `<div class="request-dates">${dateLabel(item.startDate)} <span class="date-arrow" aria-hidden="true">${icons.arrowRight}</span> ${dateLabel(item.endDate)}${item.leaveType ? ` · ${escapeHtml(item.leaveType)}` : ""}</div>`
    : `<div class="request-dates">${dateLabel(item.date)} · Requested: ${escapeHtml(item.requestedCheckIn || "—")} / ${escapeHtml(item.requestedCheckOut || "—")}</div>`;
  const canReview = canReviewTeam() && (!state.manager || item.uid !== state.user.uid);
  const leaveWaHref = type === "leave" && !pending && canReviewTeam()
    ? whatsAppUrl("", `${brandLabel()} — Leave Update\nEmployee: ${employee?.fullName || item.employeeName || "Employee"}\nDates: ${item.startDate} to ${item.endDate} (${item.leaveType || "Leave"})\nStatus: ${String(item.status || "").toUpperCase()}`)
    : "";
  return `<article class="request-card"><div class="request-main"><div class="request-symbol ${type}">${type === "leave" ? icons.calendar : icons.clock}</div><div><div class="request-title">${escapeHtml(type === "leave" ? "Leave request" : "Attendance correction")}${canReviewTeam() ? ` <span>· ${escapeHtml(employee?.fullName || item.employeeName || "Employee")}</span>` : ""}</div>${details}<p>${escapeHtml(item.reason)}</p><small>Submitted ${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleDateString() : "just now"}${item.status === "approved" && type === "correction" ? " · Applied as an audited report adjustment; original check-in record remains unchanged." : ""}</small></div></div><div class="request-side">${badge(item.status || "Pending")}${canReview && pending ? `<div class="request-actions"><button class="button small outline" data-review="${type}:${escapeHtml(item.id)}:rejected">Reject</button><button class="button small primary" data-review="${type}:${escapeHtml(item.id)}:approved">Approve</button></div>` : ""}${leaveWaHref ? `<a class="button small outline" href="${escapeHtml(leaveWaHref)}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>` : ""}</div></article>`;
}

function remoteApprovalsSection() {
  const today = todayKey();
  const activeEmployees = state.employees.filter((emp) => emp.active);
  const adminGrantForm = state.admin
    ? `<form id="admin-remote-grant-form" class="form-grid remote-grant-form">
        <label>Employee<select name="uid" required><option value="">Select employee</option>${activeEmployees.map((emp) => `<option value="${escapeHtml(emp.id)}">${escapeHtml(emp.fullName)} (${escapeHtml(emp.employeeId)})</option>`).join("")}</select></label>
        <label>Date<input name="date" type="date" value="${today}" required></label>
        <label>Reason / Work site<input name="reason" maxlength="300" value="On-site home visit / remote duty" autocomplete="off" required></label>
        <div class="field-full modal-actions"><button class="button primary small" type="submit">Allow Remote Check-in/Out</button></div>
      </form>`
    : "";
  const cards = state.remoteApprovals.length
    ? state.remoteApprovals.map((item) => {
      const statusBadge = item.status === "approved"
        ? `<span class="badge remote-approved">Approved</span>`
        : badge(item.status || "pending");
      const actions = state.admin
        ? (item.status === "pending"
          ? `<div class="request-actions"><button class="button small outline" data-remote-review="${escapeHtml(item.id)}:rejected">Reject</button><button class="button small primary" data-remote-review="${escapeHtml(item.id)}:approved">Approve</button></div>`
          : item.status === "approved"
            ? `<button class="button small outline" data-remote-review="${escapeHtml(item.id)}:rejected">Revoke</button>`
            : `<button class="button small primary" data-remote-review="${escapeHtml(item.id)}:approved">Approve</button>`)
        : "";
      return `<article class="request-card"><div class="request-main"><div class="request-symbol clock">${icons.target}</div><div><div class="request-title">Remote check-in/out${state.admin ? ` <span>· ${escapeHtml(item.employeeName || "Employee")}</span>` : ""}</div><div class="request-dates">${dateLabel(item.date)}${state.admin ? ` · ${escapeHtml(item.department || "")}` : ""}</div><p>${escapeHtml(item.reason || "")}</p></div></div><div class="request-side">${statusBadge}${actions}</div></article>`;
    }).join("")
    : emptyState("No remote approvals", state.admin ? "Approve requests or grant remote check-in/out above." : "If you are working on-site away from the factory, request remote approval.", icons.clock);
  return `<section class="panel requests-list"><div class="panel-heading"><div><h2>Remote / Off-site Check-in Approvals</h2><p>${state.admin ? "Let field/home-visit staff check in and check out from any location on approved dates." : "Request permission to check in and check out from outside the 300m factory area."}</p></div></div>${adminGrantForm}${cards}</section>`;
}

function requestsPage() {
  const corrections = state.corrections;
  const canSubmit = !state.admin;
  return `${headerBlock(canReviewTeam() ? "TEAM INBOX" : "YOUR REQUESTS", "Requests", canReviewTeam() ? `Review requests for ${state.admin ? "the factory" : escapeHtml(state.profile.department)}.` : "Request time off, correct attendance or remote check-in.")}
    ${canSubmit ? `<div class="request-create-grid"><section class="panel request-form-panel"><h2>Request leave</h2><p>Send a request to your department manager or administrator.</p><form id="leave-form" class="stack-form compact"><label>Leave type<select name="leaveType"><option>Annual leave</option><option>Sick leave</option><option>Personal leave</option><option>Unpaid leave</option></select></label><div class="inline-fields"><label>From<input name="startDate" type="date" required min="${todayKey()}"></label><label>To<input name="endDate" type="date" required min="${todayKey()}"></label></div><label>Reason<textarea name="reason" required maxlength="500" rows="3"></textarea></label><button class="button primary" type="submit">Submit leave request</button></form></section>
    <section class="panel request-form-panel"><h2>Correct attendance</h2><p>Approved corrections appear in reports with an audit trail; the original check-in record is preserved.</p><form id="correction-form" class="stack-form compact"><label>Attendance date<input name="date" type="date" required max="${todayKey()}"></label><div class="inline-fields"><label>Requested check-in<input name="requestedCheckIn" type="time"></label><label>Requested check-out<input name="requestedCheckOut" type="time"></label></div><label>Reason<textarea name="reason" required maxlength="500" rows="3"></textarea></label><button class="button outline" type="submit">Submit correction</button></form></section>
    ${state.shifts.length > 1 ? `<section class="panel request-form-panel"><h2>Request a shift swap</h2><p>Choose a teammate in your department. They must accept before a manager reviews it.</p><form id="shift-swap-form" class="stack-form compact"><label>Teammate<select name="toUid" required><option value="">Choose a teammate</option>${state.employees.filter((person) => person.id !== state.user.uid && person.active).map((person) => `<option value="${escapeHtml(person.id)}">${escapeHtml(person.fullName)} · ${escapeHtml(selectedShift(person.shiftId)?.name || getDefaultFactoryShift().name)}</option>`).join("")}</select></label><label>Swap date<input name="date" type="date" required min="${todayKey()}"></label><button class="button outline" type="submit">Request shift swap</button></form></section>` : ""}
    <section class="panel request-form-panel"><h2>Request remote check-in</h2><p>For home visits, modular kitchen fittings or work away from the 300m factory boundary.</p><form id="remote-request-form" class="stack-form compact"><label>Date<input name="date" type="date" required min="${todayKey()}" value="${todayKey()}"></label><label>Reason / Site location<textarea name="reason" required maxlength="300" rows="3" placeholder="e.g. Modular kitchen fitting at customer home"></textarea></label><button class="button outline" type="submit">Request Remote Approval</button></form></section></div>` : ""}
    ${remoteApprovalsSection()}
    <section class="panel requests-list"><div class="panel-heading"><div><h2>Leave requests</h2><p>${canReviewTeam() ? "Requests from your department" : "Your submitted leave requests"}</p></div></div>${state.leaves.length ? state.leaves.map((item) => requestCard(item, "leave")).join("") : emptyState("No leave requests", "Requests will appear here.", icons.calendar)}</section>
    <section class="panel requests-list"><div class="panel-heading"><div><h2>Attendance corrections</h2><p>${canReviewTeam() ? "Review requests from your department" : "Your submitted correction requests"}</p></div></div>${corrections.length ? corrections.map((item) => requestCard(item, "correction")).join("") : emptyState("No correction requests", "Correction requests will appear here.", icons.clock)}</section>
    ${state.shiftSwaps.length || state.shifts.length > 1 ? `<section class="panel requests-list"><div class="panel-heading"><div><h2>Shift swaps</h2><p>One-day shift exchanges require both employees and a manager's approval.</p></div></div>${state.shiftSwaps.length ? state.shiftSwaps.map(shiftSwapCard).join("") : emptyState("No shift swap requests", "Submitted shift swaps will appear here.", icons.clock)}</section>` : ""}`;
}

function supportPage() {
  const activeChat = state.supportChats.find((item) => item.id === state.activeSupportChatId);
  const employeeChat = !state.admin ? state.supportChats[0] : null;
  const chat = state.admin ? activeChat : employeeChat;
  const title = state.admin ? "Employee support inbox" : "Support chat";
  const description = state.admin
    ? "Review and reply to employee questions."
    : "Chat with your administrator about attendance or account issues.";
  const inbox = state.admin
    ? `<aside class="support-inbox panel"><div class="panel-heading"><div><h2>Conversations</h2><p>${state.supportChats.length} employees</p></div></div>${state.supportChats.length
      ? state.supportChats.map((item) => `<button class="support-thread ${item.id === chat?.id ? "active" : ""}" type="button" data-support-chat="${escapeHtml(item.id)}"><span class="support-thread-top"><b>${escapeHtml(item.employeeName || "Employee")}</b>${badge(item.status === "answered" ? "Answered" : "Open")}</span><small>${escapeHtml(item.department || "")}</small><span>${escapeHtml(item.lastMessage || "")}</span></button>`).join("")
      : emptyState("No support conversations yet", "Messages from employees will appear here.", icons.support)}</aside>`
    : "";
  const messages = chat
    ? state.supportMessages.map((message) => `<article class="support-message ${message.senderRole === "admin" ? "from-admin" : "from-employee"}"><div class="support-message-meta"><b>${escapeHtml(message.senderName || (message.senderRole === "admin" ? "Administrator" : "Employee"))}</b><time>${message.createdAt?.toDate ? escapeHtml(message.createdAt.toDate().toLocaleString(state.language === "hi" ? "hi-IN" : undefined, { dateStyle: "short", timeStyle: "short" })) : "Just now"}</time></div><p>${escapeHtml(message.text || "")}</p></article>`).join("")
    : "";
  const emptyMessages = chat && state.supportMessages.length === 0
    ? emptyState("No support messages yet", "Send a message to start the conversation.", icons.support)
    : !chat ? emptyState("Select an employee conversation", "Choose an employee from the inbox to read and reply.", icons.support) : "";
  const supportWaNumber = activeWhatsAppNumber();
  const supportSender = state.admin
    ? "Admin"
    : `${state.profile?.fullName || "Employee"} (${state.profile?.employeeId || "ID"}, ${state.profile?.department || "General"})`;
  const supportWaHref = whatsAppUrl(
    supportWaNumber,
    `Hello ${brandLabel()} Support,\nFrom: ${supportSender}\nI need help with my attendance / account.`
  );
  const botTopics = [
    ["Attendance / Check-in help", "Attendance / Check-in issue"],
    ["Salary / Advance query", "Salary slip / Advance query"],
    ["Leave / Shift swap help", "Leave request / Shift swap help"],
    ["Login / Password issue", "Login / Password reset issue"]
  ];
  const whatsappBotBanner = `<section class="panel wa-bot-panel">
    <div class="wa-bot-top">
      <div>
        <div class="eyebrow">INSTANT WHATSAPP HELP</div>
        <h2>WhatsApp Support Bot · +91 70500 07624</h2>
        <p>${state.admin ? "Employees can reach your WhatsApp support directly with one tap." : "Tap any topic below to instantly message Aone Sharma Furniture Support on WhatsApp."}</p>
      </div>
      <a class="button primary wa-bot-btn" href="${escapeHtml(supportWaHref)}" target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
    </div>
    <div class="wa-bot-chips">
      ${botTopics.map(([label, topic]) => `<a class="wa-bot-chip" href="${escapeHtml(whatsAppUrl(supportWaNumber, `Hello ${brandLabel()} Support,\nFrom: ${supportSender}\nTopic: ${topic}\nPlease assist me.`))}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`).join("")}
    </div>
  </section>`;
  return `${headerBlock(state.admin ? "EMPLOYEE SUPPORT" : "GET HELP", title, description)}
    ${whatsappBotBanner}
    <section class="support-layout ${state.admin ? "admin-support" : "employee-support"}">
      ${inbox}
      <div class="support-conversation panel">
        ${chat ? `<div class="support-conversation-heading"><div><h2>${escapeHtml(state.admin ? chat.employeeName || "Employee" : "Attendance or account support")}</h2><p>${escapeHtml(state.admin ? `${chat.department || ""} · ${chat.employeeId || ""}` : "Your messages are visible to the administrator.")}</p></div>${state.admin ? badge(chat.status === "answered" ? "Answered" : "Open") : ""}</div>` : ""}
        <div class="support-messages" aria-live="polite">${messages || emptyMessages}</div>
        ${(state.admin ? chat : true) ? `<form id="support-message-form" class="support-message-form"><label class="sr-only" for="support-message-input">Send a message</label><textarea id="support-message-input" name="message" rows="2" maxlength="2000" placeholder="Type your message…" required></textarea><button class="button primary" type="submit">Send</button></form>` : ""}
      </div>
    </section>`;
}

async function sendSupportMessage(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const input = form.elements.message;
  const text = input.value.trim();
  if (state.busy) return;
  if (!text || text.length > 2000) {
    showToast("Enter a message (up to 2000 characters).", "error");
    return;
  }
  const chatId = state.admin ? state.activeSupportChatId : state.user.uid;
  if (!chatId) {
    showToast("Select an employee conversation.", "error");
    return;
  }
  setBusy(true);
  try {
    const chatRef = doc(db, "supportChats", chatId);
    const existingChat = await getDoc(chatRef);
    const batch = writeBatch(db);
    if (!existingChat.exists()) {
      if (state.admin) throw new Error("Select an employee conversation.");
      batch.set(chatRef, {
        uid: state.user.uid,
        employeeName: state.profile.fullName,
        employeeId: state.profile.employeeId || "",
        department: state.profile.department || "",
        status: "open",
        lastMessage: text,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      batch.update(chatRef, {
        lastMessage: text,
        status: state.admin ? "answered" : "open",
        updatedAt: serverTimestamp()
      });
    }
    const msgRef = doc(collection(db, "supportChats", chatId, "messages"));
    batch.set(msgRef, {
      uid: state.user.uid,
      senderRole: state.admin ? "admin" : "employee",
      senderName: state.admin ? "Administrator" : state.profile.fullName,
      text,
      createdAt: serverTimestamp()
    });
    await batch.commit();
    form.reset();
    showToast("Support message sent.");
  } catch (error) {
    console.error("Support message could not be sent.", error);
    showToast(errorMessage(error) || "Could not send your message. Please try again.", "error");
  } finally {
    setBusy(false);
  }
}

function shiftSwapCard(item) {
  const pending = item.status === "pending";
  const peerCanAccept = item.toUid === state.user.uid && item.status === "pending_peer";
  const canReview = state.admin || (state.manager && item.fromUid !== state.user.uid && item.toUid !== state.user.uid);
  const canApprove = item.date >= factoryLocalTime().date;
  const fromShift = selectedShift(item.fromShiftId)?.name || "Shift";
  const toShift = selectedShift(item.toShiftId)?.name || "Shift";
  return `<article class="request-card"><div class="request-main"><div class="request-symbol">${icons.calendar}</div><div><div class="request-title">${escapeHtml(item.fromName)} <span class="swap-ico" aria-hidden="true">${icons.swap}</span> ${escapeHtml(item.toName)}</div><div class="request-dates">${dateLabel(item.date)} · ${escapeHtml(fromShift)} <span class="swap-ico" aria-hidden="true">${icons.swap}</span> ${escapeHtml(toShift)}</div><small>Requested ${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleDateString() : "just now"}</small></div></div><div class="request-side">${badge(item.status.replace(/_/g, " "))}${peerCanAccept ? `<button class="button small primary" data-swap-accept="${escapeHtml(item.id)}">Accept</button> <button class="button small outline" data-swap-decline="${escapeHtml(item.id)}">Decline</button>` : ""}${canReview && pending ? `<button class="button small outline" data-swap-review="${escapeHtml(item.id)}:rejected">Reject</button>${canApprove ? ` <button class="button small primary" data-swap-review="${escapeHtml(item.id)}:approved">Approve</button>` : ""}` : ""}</div></article>`;
}

function notificationsPage() {
  const permissionText = state.notificationPermission === "granted"
    ? (state.notificationPushEnabled
      ? "Background phone push & in-app alerts are enabled on this device."
      : "In-app & open-app phone alerts are enabled on this device.")
    : state.notificationPermission === "denied"
      ? "Notifications are blocked in browser settings."
      : "Enable notifications to receive announcements, salary slips, advances, remote approvals, leave updates and shift reminders.";
  const setupNotice = state.notificationSetupError || appServiceWorkerError;
  const canEnable = !state.notificationPushEnabled && state.notificationPermission !== "denied" && (state.notificationPermission !== "granted" || Boolean(firebaseVapidKey));
  return `${headerBlock("UPDATES & REMINDERS", "Your notifications", "Announcements, salary slips, advances, remote approvals, leave updates and shift reminders.") }
    <section class="panel notification-settings">
      <div><b>Phone notifications</b><p>${escapeHtml(permissionText)}</p></div>
      <div class="notification-actions">
        <button class="button primary" id="enable-notifications" ${!canEnable ? "disabled" : ""}>${state.notificationPushEnabled ? "Background push enabled" : state.notificationPermission === "granted" && !firebaseVapidKey ? "Open-app alerts ON" : "Enable phone notifications"}</button>
        ${state.notificationPushEnabled ? `<button class="button outline" id="disable-notifications">Turn off background push</button>` : ""}
      </div>
      ${setupNotice ? `<div class="notice ${state.notificationSetupError ? "error" : "info"}" role="status">${escapeHtml(setupNotice)}</div>` : ""}
      ${!firebaseVapidKey ? `<p class="notification-setup-note">Open-app alerts work immediately once allowed! For notifications when the installed app is completely <b>closed</b>, the administrator needs to add the Firebase Web Push (VAPID) key in <code>firebase-config-public.js</code> and deploy Firebase Cloud Functions (Blaze plan free tier).</p>` : ""}
    </section>
    <section class="panel notification-list"><div class="panel-heading"><div><h2>Recent updates</h2><p>${unreadNotifications()} unread</p></div></div>
      ${notificationsForDisplay().length ? notificationsForDisplay().map((item) => `<article class="notification-item ${item.readAt ? "read" : "unread"}"><span class="notification-dot"></span><div><b>${escapeHtml(item.title || "Update")}</b><p>${escapeHtml(item.body || "")}</p><small>${item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString() : item.createdAt?.toLocaleString?.() || "Just now"}</small></div>${!item.readAt ? `<button class="link-button" data-mark-read="${escapeHtml(item.id)}">Mark read</button>` : ""}</article>`).join("") : emptyState("No notifications yet.", "Announcements, salary slips, leave updates and shift reminders will appear here.", icons.bell)}
    </section>`;
}

async function enableDeviceNotifications() {
  state.notificationSetupError = "";
  try {
    if (!("Notification" in window)) {
      throw new Error("Notifications are not supported by this browser.");
    }
    const permission = await Notification.requestPermission();
    state.notificationPermission = permission;
    if (permission !== "granted") {
      throw new Error("Notification permission was not granted. Enable it in browser/app settings.");
    }
    if (!firebaseVapidKey) {
      state.notificationSetupError = "In-app & open-app alerts are ON! For alerts while the app is fully closed, add the Firebase Web Push (VAPID) key and deploy Cloud Functions.";
      showToast("Phone alerts enabled while app is open.");
      showDeviceNotification("aone-alerts-enabled", "Aone Sharma Furniture", "Notifications enabled! You'll get announcements, salary slips & updates.");
      renderWorkspace();
      return;
    }
    if (!(await isSupported())) {
      showToast("Browser alerts enabled. Background push is not supported on this device.");
      renderWorkspace();
      return;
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
      const { title = "Aone Sharma Furniture", body = "You have an attendance update.", notificationId } = payload.data || {};
      addLocalNotification(notificationId || `push-${Date.now()}`, title, body);
    });
    showToast("Background phone push notifications enabled!");
    showDeviceNotification("aone-push-enabled", "Aone Sharma Furniture", "Phone push notifications are now active on this device.");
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
  const workingDays = state.settings?.workingDays || [0, 1, 2, 3, 4, 5, 6];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const holidays = Array.isArray(state.settings?.holidays) ? [...state.settings.holidays].sort((a, b) => a.date.localeCompare(b.date)) : [];
  const company = state.settings?.company || {};
  const geofence = state.settings?.geofence || {};
  const adminName = state.user?.displayName || state.user?.email?.split("@")[0] || "Administrator";
  const adminPhoto = currentAdminPhotoUrl();
  return `${headerBlock("FACTORY CONFIGURATION", "Settings", "Configure shifts, working days, holidays, geofence, admin photo and company details.")}
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Administrator profile photo &amp; ID card</h2><p>Upload your photo (auto-resized for free Firestore storage). Shown in the top bar and Admin ID card.</p></div><button type="button" class="button outline" id="print-admin-id-card">${icons.download} Print Admin ID Card</button></div>
      <div class="admin-photo-row">
        ${avatarMarkup(adminName, adminPhoto, "profile-avatar")}
        <div class="admin-photo-controls">
          <b>${escapeHtml(adminName)}</b>
          <small>${escapeHtml(state.user?.email || "Administrator")}</small>
          <div class="admin-photo-actions">
            <label class="button primary small photo-upload-btn" for="admin-photo-input">Upload photo<input id="admin-photo-input" type="file" accept="image/*" hidden></label>
            ${adminPhoto ? `<button type="button" class="button outline small" id="remove-admin-photo">Remove photo</button>` : ""}
          </div>
        </div>
      </div></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Company &amp; WhatsApp details</h2><p>Displayed automatically on printed salary slips, staff ID cards and WhatsApp quotes.</p></div></div>
      <form id="company-settings-form" class="form-grid">
        <label class="field-full">Factory address<input name="address" maxlength="180" placeholder="Industrial Area, Plot No. ..." autocomplete="street-address" value="${escapeHtml(company.address || "")}"></label>
        <label>Contact phone (ID card &amp; website)<input name="phone" maxlength="30" placeholder="+91 85272 60291" autocomplete="tel" value="${escapeHtml(company.phone || "")}"></label>
        <label>WhatsApp number (Support &amp; order chats)<input name="whatsapp" maxlength="20" placeholder="917050007624" autocomplete="tel" value="${escapeHtml(company.whatsapp || "")}"></label>
        <label>GSTIN (optional)<input name="gst" maxlength="25" placeholder="22AAAAA0000A1Z5" autocomplete="off" value="${escapeHtml(company.gst || "")}"></label>
        <label>Authorized signatory<input name="signatory" maxlength="80" placeholder="Proprietor / Manager" autocomplete="name" value="${escapeHtml(company.signatory || "")}"></label>
        <div class="field-full modal-actions"><button class="button primary" type="submit">Save company details</button></div>
      </form></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Factory working days</h2><p>Select the days your factory normally operates.</p></div></div><form id="working-days-form"><div class="day-options">${dayNames.map((day, index) => `<label class="day-option"><input type="checkbox" name="day" value="${index}" ${workingDays.includes(index) ? "checked" : ""}><span>${day.slice(0, 3)}</span></label>`).join("")}</div><button class="button primary" type="submit">Save working days</button></form></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Holiday &amp; festival calendar</h2><p>Holidays are excluded from absences and salary deductions automatically.</p></div></div>
      <form id="holiday-form" class="inline-add-form"><label>Date<input name="date" type="date" required></label><label>Festival / Holiday name<input name="name" maxlength="80" placeholder="Diwali, Holi, Independence Day" autocomplete="off" required></label><button class="button primary" type="submit">Add holiday</button></form>
      ${holidays.length ? `<div class="holiday-chips">${holidays.map((item) => `<span class="holiday-chip"><b>${escapeHtml(item.name)}</b><small>${dateLabel(item.date)}</small><button type="button" class="chip-remove" data-delete-holiday="${escapeHtml(item.date)}" aria-label="Remove ${escapeHtml(item.name)}">${icons.close}</button></span>`).join("")}</div>` : `<p class="form-help">No holidays configured yet.</p>`}</section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Factory geofence (300m GPS check-in &amp; check-out)</h2><p>Stand physically at your factory gate and tap <b>Capture &amp; Save Current Location (300m)</b>. Employees can check in/out only inside this radius unless you approve remote access.</p></div>${geofence.latitude != null && geofence.longitude != null ? `<a class="button small outline" href="https://maps.google.com/?q=${Number(geofence.latitude)},${Number(geofence.longitude)}" target="_blank" rel="noopener noreferrer">Open pin in Maps</a>` : `<span class="badge pending">Factory location not set yet</span>`}</div>
      <div class="geofence-guide-box">
        <b>How to set your factory location:</b>
        <span>1. Stand at your factory with GPS ON. &nbsp;2. Tap <b>Capture &amp; Save Current Location (300m)</b> and allow Location permission. &nbsp;3. Verify the pin in Google Maps. (To let field staff check in from a client's home, approve them under <b>Requests</b> or click <b>Allow Remote</b> in <b>Employees</b>.)</span>
      </div>
      <form id="geofence-form" class="form-grid">
        <label class="field-full toggle-row"><input type="checkbox" name="enabled" ${geofence.enabled ? "checked" : ""}><span>Enable factory geofence tracking</span></label>
        <label class="field-full toggle-row"><input type="checkbox" name="enforceStrict" ${geofence.enforceStrict ? "checked" : ""}><span>Strict mode: Only allow check-in &amp; check-out inside radius (unless Admin approves remote)</span></label>
        <label>Latitude<input name="latitude" type="number" step="0.00001" placeholder="Stand at factory & tap Capture" value="${geofence.latitude ?? ""}"></label>
        <label>Longitude<input name="longitude" type="number" step="0.00001" placeholder="Stand at factory & tap Capture" value="${geofence.longitude ?? ""}"></label>
        <label>Allowed radius (meters)<input name="radiusMeters" type="number" min="20" max="5000" value="${Number(geofence.radiusMeters || 300)}"></label>
        <div class="field-full modal-actions"><button type="button" class="button primary" id="capture-save-geofence">Capture &amp; Save Current Location (300m)</button><button type="button" class="button outline" id="use-current-geofence">Fill location only</button><button class="button outline" type="submit">Save geofence</button></div>
      </form><p id="geofence-capture-status" class="form-help" aria-live="polite">${geofence.latitude != null && geofence.longitude != null ? `Saved pin: ${Number(geofence.latitude).toFixed(5)}, ${Number(geofence.longitude).toFixed(5)} · Radius: ${Number(geofence.radiusMeters || 300)}m · Mode: ${geofence.enforceStrict ? "Strict (block outside)" : "Informational only"}` : "No factory coordinates saved yet. Employees are not blocked until you save a location."}</p></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Permanent Factory Shift</h2><p>One permanent shift for every employee — 9:00 AM to 7:00 PM (10 hours).</p></div><button class="button outline" data-edit-shift="${escapeHtml(getDefaultFactoryShift().id)}">Edit shift rules</button></div><div class="notice info">Overtime starts automatically after ${escapeHtml(shiftTimeLabel(getDefaultFactoryShift().endTime))} and once the full scheduled shift duration is worked (late arrival time is made up first).</div>
      ${(() => {
        const primaryShift = getDefaultFactoryShift();
        const legacyShifts = state.shifts.filter((shift) => shift.id !== FACTORY_DEFAULT_SHIFT.id);
        return `<div class="shift-list"><div class="shift-row"><span class="shift-symbol">${icons.clock}</span><div><b>${escapeHtml(primaryShift.name)}</b><small>${escapeHtml(shiftTimeLabel(primaryShift.startTime))} – ${escapeHtml(shiftTimeLabel(primaryShift.endTime))} · ${Number(primaryShift.graceMinutes)} min grace · Half-day &lt; ${Number(primaryShift.halfDayHours)} hr</small></div><span class="badge present">ACTIVE FOR ALL STAFF</span><span class="deadline-label">Absence after ${Number(primaryShift.absentAfterMinutes)} min</span><button class="row-action" data-edit-shift="${escapeHtml(primaryShift.id)}">Edit</button></div></div>${legacyShifts.length ? `<p class="form-help">Legacy shift records kept for past attendance history only: ${legacyShifts.map((s) => escapeHtml(s.name)).join(", ")}.</p>` : ""}`;
      })()}
      <div id="shift-dialog-root"></div></section>
    <section class="panel settings-section"><div class="panel-heading"><div><h2>Administrative audit log</h2><p>Recent configuration and employee-management actions.</p></div></div>${state.auditLogs.length ? `<div class="table-wrap"><table><thead><tr><th>TIME</th><th>ADMINISTRATOR UID</th><th>ACTION</th><th>RECORD</th></tr></thead><tbody>${state.auditLogs.map((entry) => `<tr><td>${entry.createdAt?.toDate ? entry.createdAt.toDate().toLocaleString() : "Just now"}</td><td>${escapeHtml(entry.actorUid)}</td><td>${escapeHtml(entry.action)}</td><td>${escapeHtml(entry.targetType)} · ${escapeHtml(entry.targetId)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("No administrative activity", "Important actions will be recorded here.", icons.clock)}</section>`;
}

function attendancePage() {
  const month = todayKey().slice(0, 7);
  const summary = monthlyAttendanceSummary(state.monthAttendance, state.leaves, month, state.profile);
  const records = summary.records;
  return `${headerBlock("PERSONAL RECORD", "My attendance", "A clear view of your recorded shifts and arrival times.", `<label class="month-picker">MONTH<input id="attendance-month" type="month" value="${month}"></label>`)}
    <div class="stat-grid employee-stats"><article class="stat-card"><div class="stat-top"><span>Present</span><span class="stat-icon blue">${icons.grid}</span></div><strong id="month-count">${summary.present}</strong><small>Days this month</small></article><article class="stat-card"><div class="stat-top"><span>Late arrivals</span><span class="stat-icon orange">${icons.clock}</span></div><strong id="month-late">${summary.late}</strong><small>Beyond shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Leave</span><span class="stat-icon green">${icons.check}</span></div><strong id="month-leave">${summary.leaveDays}</strong><small>Approved workdays</small></article><article class="stat-card"><div class="stat-top"><span>Overtime</span><span class="stat-icon blue">${icons.clock}</span></div><strong id="month-overtime">${formatOvertime(summary.overtime)}</strong><small>Completed shifts</small></article></div>
    <section class="panel monthly-overview-panel"><div class="panel-heading"><div><h2>Monthly calendar</h2><p>Attendance status by day</p></div></div><div id="personal-calendar">${attendanceCalendar(month, records, state.profile, state.leaves)}</div></section>
    <section class="panel"><div id="personal-history">${attendanceTable(records, state.profile)}</div></section>`;
}

function salaryCalculation(employee, month, inputs = {}, records = state.monthAttendance, leaves = state.leaves) {
  const workingDaysConfig = state.settings?.workingDays || [0, 1, 2, 3, 4, 5, 6];
  const holidays = getHolidayMap(state.settings);
  const today = todayKey();
  const monthDates = monthDayKeys(month);
  const workingDates = monthDates.filter((date) =>
    workingDaysConfig.includes(new Date(`${date}T12:00:00+05:30`).getUTCDay()) && !holidays.has(date)
  );
  const elapsedWorkingDates = workingDates.filter((date) => date <= today);
  const employeeRecords = records.filter((record) =>
    record.uid === employee.id && attendanceDate(record).startsWith(month)
  );
  const uniqueDates = new Set();
  let halfDays = 0;
  let fullPresentDays = 0;
  for (const record of employeeRecords) {
    const d = attendanceDate(record);
    if (!d || uniqueDates.has(d)) continue;
    uniqueDates.add(d);
    if (attendanceStatus(record, employee) === "Half day") halfDays += 1;
    else fullPresentDays += 1;
  }
  const presentDays = fullPresentDays + halfDays;
  const effectivePresentCredits = fullPresentDays + halfDays * 0.5;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  for (const date of workingDates) {
    if (uniqueDates.has(date)) continue;
    const approvedLeave = leaves.find((leave) =>
      leave.uid === employee.id
      && leave.status === "approved"
      && leave.startDate <= date
      && leave.endDate >= date
    );
    if (!approvedLeave) continue;
    if (approvedLeave.leaveType === "Unpaid leave") unpaidLeaveDays += 1;
    else paidLeaveDays += 1;
  }
  const absentDays = Math.max(
    0,
    elapsedWorkingDates.filter((date) =>
      !uniqueDates.has(date)
      && (!employee.joiningDate || employee.joiningDate <= date)
      && !leaves.some((leave) => leave.uid === employee.id && leave.status === "approved" && leave.startDate <= date && leave.endDate >= date)
    ).length
  );
  const approvedOvertimeMinutes = employeeRecords
    .filter((record) => record.overtimeApproval === "approved")
    .reduce((total, record) => total + overtimeMinutes(record, employee), 0);
  const payType = (inputs.payType || employee.payType) === "daily" ? "daily" : "monthly";
  const basic = Number(inputs.basic ?? employee.payRate ?? 0);
  const dailyRate = payType === "daily" ? Number(inputs.dailyRate ?? inputs.basic ?? employee.payRate ?? 0) : 0;
  const allowances = Number(inputs.allowances || 0);
  const overtimeRate = Number(inputs.overtimeRate || 0);
  const advanceDeduction = Number(inputs.advanceDeduction || 0);
  const otherDeductions = Number(inputs.otherDeductions || 0);
  let perDay = 0;
  let unpaidLeaveDeduction = 0;
  let absentDeduction = 0;
  let halfDayDeduction = 0;
  let earnedSalary = 0;
  if (payType === "daily") {
    // Daily-wage (dihadi): pay only for days actually worked (full day = 1x, half day = 0.5x).
    perDay = dailyRate;
    earnedSalary = Math.max(0, effectivePresentCredits * dailyRate + allowances);
  } else {
    const monthlyEarnings = basic + allowances;
    perDay = workingDates.length ? monthlyEarnings / workingDates.length : 0;
    unpaidLeaveDeduction = unpaidLeaveDays * perDay;
    absentDeduction = absentDays * perDay;
    halfDayDeduction = halfDays * perDay * 0.5;
    // Deduct unpaid leave, absences, and half-day difference ONCE (no double deduction).
    earnedSalary = Math.max(0, monthlyEarnings - unpaidLeaveDeduction - absentDeduction - halfDayDeduction);
  }
  const overtimePay = (approvedOvertimeMinutes / 60) * overtimeRate;
  const grossPay = earnedSalary + overtimePay;
  const totalDeductions = unpaidLeaveDeduction + absentDeduction + halfDayDeduction + advanceDeduction + otherDeductions;
  const netPay = Math.max(0, grossPay - advanceDeduction - otherDeductions);
  return {
    payType,
    dailyRate,
    workingDays: workingDates.length,
    holidayDays: monthDates.filter((date) => holidays.has(date)).length,
    presentDays,
    halfDays,
    effectivePresentCredits,
    paidLeaveDays,
    unpaidLeaveDays,
    absentDays,
    approvedOvertimeMinutes,
    overtimeHours: approvedOvertimeMinutes / 60,
    basic,
    allowances,
    overtimeRate,
    advanceDeduction,
    otherDeductions,
    perDay,
    earnedSalary,
    unpaidLeaveDeduction,
    absentDeduction,
    halfDayDeduction,
    overtimePay,
    grossPay,
    totalDeductions,
    netPay
  };
}

const rupee = (amount) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
}).format(Number(amount || 0));

function advancesLedgerTotals(uid, month) {
  let advance = 0;
  let bonus = 0;
  let deduction = 0;
  for (const item of state.advances) {
    if (item.uid !== uid || item.month !== month) continue;
    if (item.type === "bonus") bonus += Number(item.amount || 0);
    else if (item.type === "deduction") deduction += Number(item.amount || 0);
    else advance += Number(item.amount || 0);
  }
  return { advance, bonus, deduction };
}

function salarySlipsPage() {
  const month = todayKey().slice(0, 7);
  if (state.admin) {
    const activeEmployees = state.employees.filter((employee) => employee.active);
    const preselectUid = state.quickAdvanceUid && activeEmployees.some((e) => e.id === state.quickAdvanceUid)
      ? state.quickAdvanceUid
      : "";
    const employeeOptions = activeEmployees.map((employee) =>
      `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.fullName)} (${escapeHtml(employee.employeeId)}) · ${employee.payType === "daily" ? "Daily" : "Monthly"}</option>`
    ).join("");
    const advanceOptions = activeEmployees.map((employee) =>
      `<option value="${escapeHtml(employee.id)}" ${employee.id === preselectUid ? "selected" : ""}>${escapeHtml(employee.fullName)} (${escapeHtml(employee.employeeId)})</option>`
    ).join("");
    const monthAdvanceTotal = state.advances
      .filter((entry) => entry.month === month && entry.type !== "bonus" && entry.type !== "deduction")
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const dailyStaffCount = activeEmployees.filter((e) => e.payType === "daily").length;
    const monthlyStaffCount = activeEmployees.length - dailyStaffCount;
    return `${headerBlock("FACTORY PAYROLL", "Salary slips", "Supports both Fixed Monthly Salary and Daily Wage (per day / dihadi) employees. Advances & overtime auto-sync.", `<div class="payroll-head-actions"><button type="button" class="button primary" id="jump-add-advance">+ Add Advance / Kharch</button><button type="button" class="button outline" id="export-payroll-csv">${icons.download} Export Payroll CSV</button></div>`)}
      <div class="payroll-summary-strip">
        <span class="payroll-summary-pill">Total Advance This Month: <b>${rupee(monthAdvanceTotal)}</b></span>
        <span class="payroll-summary-pill">Daily-wage staff: <b>${dailyStaffCount}</b></span>
        <span class="payroll-summary-pill">Monthly staff: <b>${monthlyStaffCount}</b></span>
      </div>
      <section class="panel salary-form-panel" id="advance-section"><div class="panel-heading"><div><h2>Add Advance / Kharch &amp; Bonus</h2><p>Quickly record cash advance / kharch, bonus, or deduction. Totals auto-fill in salary slips.</p></div></div>
      <form id="advance-form" class="form-grid">
        <label>Employee<select name="uid" required><option value="">Select employee</option>${advanceOptions}</select></label>
        <label>Month<input name="month" type="month" value="${month}" required></label>
        <label>Date<input name="date" type="date" value="${todayKey()}" required></label>
        <label>Type<select name="type"><option value="advance">Advance / Kharch</option><option value="bonus">Bonus / Allowance</option><option value="deduction">Other deduction</option></select></label>
        <label>Amount (INR)<input name="amount" type="number" min="1" step="0.01" placeholder="e.g. 500" required></label>
        <label>Note<input name="note" maxlength="300" placeholder="Cash advance, festival bonus…" autocomplete="off"></label>
        <div class="field-full modal-actions"><button class="button primary" type="submit">+ Add Advance / Kharch</button></div>
      </form>
      ${advancesTable(state.advances, true)}</section>
      <section class="panel salary-form-panel"><div class="panel-heading"><div><h2>Generate monthly salary slip</h2><p>Choose Fixed Monthly Salary or Daily Wage (per day / dihadi) per employee. Holidays, half-days, overtime and advances auto-sync.</p></div></div>
      <form id="salary-slip-form" class="form-grid salary-slip-form">
        <label>Month<input name="month" type="month" value="${month}" required></label>
        <label>Employee<select name="uid" required><option value="">Select employee</option>${employeeOptions}</select></label>
        <label>Pay type<select name="payType"><option value="monthly">Monthly (Fixed Salary)</option><option value="daily">Daily Wage (Per Day / Dihadi)</option></select></label>
        <label><span id="salary-rate-label">Monthly salary (INR)</span><input name="basic" type="number" min="0" step="0.01" value="0" required></label>
        <label>Allowances / Bonus (INR)<input name="allowances" type="number" min="0" step="0.01" value="0"></label>
        <label>Overtime rate (INR/hour)<input name="overtimeRate" type="number" min="0" step="0.01" value="0"></label>
        <label>Advance deducted (INR)<input name="advanceDeduction" type="number" min="0" step="0.01" value="0"></label>
        <label>Other deductions (INR)<input name="otherDeductions" type="number" min="0" step="0.01" value="0"></label>
        <label class="field-full">Payment note<input name="paymentNote" maxlength="300" placeholder="Optional bank or payment note" autocomplete="off"></label>
        <div class="field-full modal-actions"><button class="button primary" type="submit">Generate salary slip</button></div>
      </form></section>
      ${salarySlipList(state.salarySlips)}`;
  }
  const ownAdvanceTotal = state.advances
    .filter((entry) => entry.month === month && entry.type !== "bonus" && entry.type !== "deduction")
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  return `${headerBlock("YOUR PAYROLL", "Salary slips", "View and print your monthly or daily-wage slips and advance history.")}<div class="payroll-summary-strip"><span class="payroll-summary-pill">Total Advance This Month: <b>${rupee(ownAdvanceTotal)}</b></span></div>${salarySlipList(state.salarySlips)}<section class="panel"><div class="panel-heading"><div><h2>Your advance &amp; bonus ledger</h2><p>Recorded entries from your administrator</p></div></div>${advancesTable(state.advances, false)}</section>`;
}

function advancesTable(entries, canDelete) {
  if (!entries.length) return emptyState("No ledger entries", "Advances, bonuses and deductions will appear here.", icons.download);
  return `<div class="table-wrap"><table><thead><tr><th>DATE</th><th>MONTH</th>${canDelete ? "<th>EMPLOYEE</th>" : ""}<th>TYPE</th><th>AMOUNT</th><th>NOTE</th>${canDelete ? "<th></th>" : ""}</tr></thead><tbody>${entries.map((entry) => {
    const label = entry.type === "bonus" ? "Bonus" : entry.type === "deduction" ? "Deduction" : "Advance";
    return `<tr><td>${dateLabel(entry.date)}</td><td>${escapeHtml(entry.month)}</td>${canDelete ? `<td>${escapeHtml(entry.employeeName || "Employee")}</td>` : ""}<td>${badge(label)}</td><td><b>${rupee(entry.amount)}</b></td><td>${escapeHtml(entry.note || "—")}</td>${canDelete ? `<td><button class="row-action" data-delete-advance="${escapeHtml(entry.id)}">Delete</button></td>` : ""}</tr>`;
  }).join("")}</tbody></table></div>`;
}

function salarySlipList(slips) {
  if (!slips.length) return `<section class="panel">${emptyState("No salary slips", "Generated salary slips will appear here.", icons.download)}</section>`;
  return `<section class="panel salary-slip-list"><div class="table-wrap"><table><thead><tr><th>MONTH</th><th>EMPLOYEE</th><th>PAY TYPE</th><th>WORKING DAYS</th><th>PRESENT</th><th>LEAVE</th><th>NET PAY</th><th></th></tr></thead><tbody>${slips.map((slip) => {
    const employee = state.employees.find((item) => item.id === slip.uid);
    const typeLabel = slip.payType === "daily" ? `Daily (${rupee(slip.dailyRate || slip.basic)}/d)` : "Monthly";
    return `<tr><td>${escapeHtml(slip.month)}</td><td>${escapeHtml(employee?.fullName || slip.employeeName || "Employee")}</td><td>${escapeHtml(typeLabel)}</td><td>${Number(slip.workingDays || 0)}</td><td>${Number(slip.presentDays || 0)}</td><td>${Number(slip.paidLeaveDays || 0) + Number(slip.unpaidLeaveDays || 0)}</td><td><b>${rupee(slip.netPay)}</b></td><td><button class="row-action" data-print-salary="${escapeHtml(slip.id)}">Print / PDF</button> <button class="row-action" data-wa-salary="${escapeHtml(slip.id)}">WhatsApp</button></td></tr>`;
  }).join("")}</tbody></table></div></section>`;
}

async function saveSalarySlip(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const employee = state.employees.find((item) => item.id === values.uid);
  if (!employee) {
    showToast("Select an employee.", "error");
    return;
  }
  const slipId = `${employee.id}_${values.month}`;
  setBusy(true);
  try {
    const [year, monthNumber] = values.month.split("-").map(Number);
    const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1) - 330 * 60_000);
    const nextMonth = new Date(Date.UTC(year, monthNumber, 1) - 330 * 60_000);
    const monthFirst = `${values.month}-01`;
    const monthLast = monthDayKeys(values.month).slice(-1)[0];
    const [attendanceSnapshot, leaveSnapshot, correctionSnapshot] = await Promise.all([
      getDocs(query(
        collection(db, "attendance"),
        where("uid", "==", employee.id),
        where("checkIn", ">=", Timestamp.fromDate(monthStart)),
        where("checkIn", "<", Timestamp.fromDate(nextMonth)),
        orderBy("checkIn", "desc")
      )),
      getDocs(query(
        collection(db, "leaveRequests"),
        where("uid", "==", employee.id),
        orderBy("createdAt", "desc"),
        limit(300)
      )),
      getDocs(query(
        collection(db, "corrections"),
        where("uid", "==", employee.id),
        where("status", "==", "approved"),
        where("date", ">=", monthFirst),
        where("date", "<=", monthLast)
      )).catch(() => ({ docs: [] }))
    ]);
    const rawRecords = attendanceSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const approvedCorrections = correctionSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const monthRecords = applyApprovedCorrections(rawRecords, approvedCorrections);
    const monthLeaves = leaveSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const calculation = salaryCalculation(employee, values.month, {
      ...values,
      payType: values.payType === "daily" ? "daily" : "monthly",
      dailyRate: values.payType === "daily" ? Number(values.basic || 0) : 0
    }, monthRecords, monthLeaves);
    const existingSlip = state.salarySlips.find((item) => item.id === slipId);
    await setDoc(doc(db, "salarySlips", slipId), {
      uid: employee.id,
      employeeName: employee.fullName,
      employeeId: employee.employeeId,
      department: employee.department,
      designation: employee.designation,
      month: values.month,
      paymentNote: values.paymentNote.trim(),
      ...calculation,
      createdBy: existingSlip?.createdBy || state.user.uid,
      createdAt: existingSlip?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await audit("salarySlip.generated", "salarySlip", slipId, { month: values.month, uid: employee.id, netPay: calculation.netPay });
    showToast("Salary slip generated.");
    await loadWorkspace();
    state.page = "salary";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

function printSalarySlip(slipId) {
  const slip = state.salarySlips.find((item) => item.id === slipId);
  if (!slip) return;
  document.querySelector("#aone-salary-slip-dialog")?.remove();
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" })
    .format(new Date(`${slip.month}-01T12:00:00+05:30`));
  const company = state.settings?.company || {};
  const companyMeta = [company.address, `Ph: ${company.phone || DEFAULT_DISPLAY_PHONE}`, company.gst ? `GSTIN: ${company.gst}` : ""].filter(Boolean).join(" · ");

  const dialog = document.createElement("dialog");
  dialog.id = "aone-salary-slip-dialog";
  dialog.className = "aone-salary-dialog";
  dialog.innerHTML = `
    <div class="slip-modal-shell">
      <div class="id-modal-bar slip-modal-bar">
        <div>
          <span class="eyebrow">MONTHLY SALARY SLIP</span>
          <h2>${escapeHtml(slip.employeeName)} · ${escapeHtml(monthLabel)}</h2>
        </div>
        <div class="id-modal-actions">
          <button type="button" class="button primary" id="slip-print-btn">Print / Save PDF</button>
          <button type="button" class="modal-close slip-close-btn" aria-label="Close">${icons.close}</button>
        </div>
      </div>
      <main class="slip-sheet-print">
        <header class="slip-brand">
          <img src="${BRAND_LOGO_3D_PRINT}" alt="Aone Sharma Furniture">
          <div>
            <h1>Aone Sharma Furniture</h1>
            <p>${slip.payType === "daily" ? "Daily Wage Slip" : "Salary Slip"} · ${escapeHtml(monthLabel)}</p>
            ${companyMeta ? `<p>${escapeHtml(companyMeta)}</p>` : ""}
          </div>
          <div class="slip-period"><b>Employee ID</b><br>${escapeHtml(slip.employeeId)}</div>
        </header>
        <section class="slip-details">
          <div><span>Employee</span><b>${escapeHtml(slip.employeeName)}</b></div>
          <div><span>Department</span><b>${escapeHtml(slip.department)}</b></div>
          <div><span>Designation</span><b>${escapeHtml(slip.designation)}</b></div>
          <div><span>Pay Type</span><b>${slip.payType === "daily" ? `Daily Wage (${rupee(slip.dailyRate || slip.basic)}/day)` : "Monthly Fixed"}</b></div>
        </section>
        <section class="slip-attendance">
          <div><b>${Number(slip.workingDays || 0)}</b><span>Working days</span></div>
          <div><b>${Number(slip.presentDays || 0)}</b><span>Present</span></div>
          <div><b>${Number(slip.halfDays || 0)}</b><span>Half days</span></div>
          <div><b>${Number(slip.paidLeaveDays || 0)}</b><span>Paid leave</span></div>
          <div><b>${Number(slip.unpaidLeaveDays || 0)}</b><span>Unpaid leave</span></div>
          <div><b>${Number(slip.absentDays || 0)}</b><span>Absent</span></div>
        </section>
        <section class="slip-totals">
          ${slip.payType === "daily"
            ? `<div><span>Daily wage rate (${escapeHtml(String(slip.effectivePresentCredits ?? slip.presentDays ?? 0))} paid days)</span><b>${rupee(slip.dailyRate || slip.basic)}/day</b></div>`
            : `<div><span>Basic salary</span><b>${rupee(slip.basic)}</b></div>`}
          <div><span>Allowances / Bonus</span><b>${rupee(slip.allowances)}</b></div>
          <div><span>Earned salary</span><b>${rupee(slip.earnedSalary)}</b></div>
          <div><span>Approved overtime (${escapeHtml(Number(slip.overtimeHours || 0).toFixed(2))} hr)</span><b>${rupee(slip.overtimePay)}</b></div>
          ${slip.payType === "daily" ? "" : `<div><span>Unpaid leave deduction</span><b>${rupee(slip.unpaidLeaveDeduction)}</b></div>
          <div><span>Absent deduction</span><b>${rupee(slip.absentDeduction)}</b></div>
          <div><span>Half-day deduction</span><b>${rupee(slip.halfDayDeduction || 0)}</b></div>`}
          <div><span>Advance deduction</span><b>${rupee(slip.advanceDeduction)}</b></div>
          <div><span>Other deductions</span><b>${rupee(slip.otherDeductions)}</b></div>
          <div class="slip-total"><span>Net payable</span><b>${rupee(slip.netPay)}</b></div>
        </section>
        ${slip.paymentNote ? `<p class="slip-note"><b>Payment note:</b> ${escapeHtml(slip.paymentNote)}</p>` : ""}
        <div class="slip-signatures">
          <div>Employee Signature</div>
          <div>Authorized Signatory · ${escapeHtml(company.signatory || "Aone Sharma Furniture")}</div>
        </div>
      </main>
    </div>`;

  document.body.append(dialog);
  localize(dialog);
  const closeDialog = () => {
    document.body.classList.remove("printing-salary-slip");
    dialog.close();
    dialog.remove();
  };
  dialog.querySelector(".slip-close-btn").addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });
  dialog.addEventListener("cancel", () => {
    document.body.classList.remove("printing-salary-slip");
    dialog.remove();
  });
  dialog.querySelector("#slip-print-btn").addEventListener("click", () => {
    document.body.classList.add("printing-salary-slip");
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => document.body.classList.remove("printing-salary-slip"), 400);
    }, 60);
  });
  dialog.showModal();
}

function profilePage() {
  const profile = state.profile;
  const contact = state.emergencyContacts.find((item) => item.id === state.user.uid) || {};
  return `${headerBlock("YOUR DETAILS", "My profile", "Your employee information is managed by your factory administrator.", `<button type="button" class="button outline" id="print-my-id-card">${icons.download} Print ID Card</button>`)}
    <section class="panel profile-card"><div class="profile-hero">${avatarMarkup(profile.fullName, profile.photoURL || state.user?.photoURL || "", "profile-avatar")}<div><h2>${escapeHtml(profile.fullName)}</h2><p>${escapeHtml(profile.designation)} · ${escapeHtml(profile.department)}</p></div>${badge(profile.active ? "Active" : "Inactive")}</div>
    <div class="profile-details"><div><small>EMPLOYEE ID</small><b>${escapeHtml(profile.employeeId)}</b></div><div><small>WORK EMAIL</small><b>${escapeHtml(profile.email)}</b></div><div><small>DEPARTMENT</small><b>${escapeHtml(profile.department)}</b></div><div><small>SHIFT TODAY</small><b>${escapeHtml(employeeShift(profile)?.name || FACTORY_DEFAULT_SHIFT.name)}</b></div><div><small>JOINING DATE</small><b>${dateLabel(profile.joiningDate)}</b></div></div></section>
    <section class="panel request-form-panel"><h2>Emergency contact</h2><p>This information is private to you and factory administrators.</p><form id="emergency-contact-form" class="form-grid"><label>Contact name<input name="name" required maxlength="90" autocomplete="name" value="${escapeHtml(contact.name || "")}"></label><label>Relationship<input name="relationship" required maxlength="40" autocomplete="off" value="${escapeHtml(contact.relationship || "")}"></label><label>Phone number<input name="phone" type="tel" required maxlength="25" pattern="[+0-9() .-]{7,25}" autocomplete="tel" value="${escapeHtml(contact.phone || "")}"></label><div class="field-full"><button class="button primary" type="submit">Save emergency contact</button></div></form></section>`;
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
  document.querySelector("#bulk-assign-shift-form")?.addEventListener("submit", bulkAssignShiftToUnassigned);
  document.querySelector("#employee-search")?.addEventListener("input", filterEmployees);
  document.querySelector("#employee-status")?.addEventListener("change", filterEmployees);
  document.querySelector("#employee-department")?.addEventListener("change", filterEmployees);
  document.querySelector("#employee-shift")?.addEventListener("change", filterEmployees);
  document.querySelectorAll("[data-toggle-employee]").forEach((button) => button.addEventListener("click", () => toggleEmployee(button.dataset.toggleEmployee)));
  document.querySelectorAll("[data-edit-employee]").forEach((button) => button.addEventListener("click", () => editEmployee(button.dataset.editEmployee)));
  document.querySelectorAll("[data-id-card]").forEach((button) => button.addEventListener("click", () => printEmployeeIdCard(button.dataset.idCard)));
  document.querySelectorAll("[data-grant-remote]").forEach((button) => button.addEventListener("click", () => toggleEmployeeRemoteToday(button.dataset.grantRemote)));
  document.querySelector("#admin-remote-grant-form")?.addEventListener("submit", grantRemoteApproval);
  document.querySelector("#remote-request-form")?.addEventListener("submit", submitRemoteRequest);
  document.querySelector("#quick-request-remote")?.addEventListener("click", quickRequestRemoteToday);
  document.querySelector("#error-request-remote")?.addEventListener("click", quickRequestRemoteToday);
  document.querySelectorAll("[data-remote-review]").forEach((button) => button.addEventListener("click", () => reviewRemoteApproval(button.dataset.remoteReview)));
  document.querySelector("#print-my-id-card")?.addEventListener("click", () => printEmployeeIdCard(state.user.uid));
  document.querySelector("#apply-report")?.addEventListener("click", loadReport);
  document.querySelector("#export-csv")?.addEventListener("click", exportReport);
  document.querySelector("#export-payroll-csv")?.addEventListener("click", exportPayrollCsv);
  document.querySelector("#salary-slip-form")?.addEventListener("submit", saveSalarySlip);
  document.querySelector("#salary-slip-form [name='uid']")?.addEventListener("change", autoFillSalaryAdvance);
  document.querySelector("#salary-slip-form [name='month']")?.addEventListener("change", autoFillSalaryAdvance);
  document.querySelector("#salary-slip-form [name='payType']")?.addEventListener("change", updateSalaryRateLabel);
  document.querySelector("#jump-add-advance")?.addEventListener("click", () => {
    const section = document.querySelector("#advance-section");
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("#advance-form [name='amount']")?.focus();
  });
  if (state.page === "salary" && state.quickAdvanceUid) {
    state.quickAdvanceUid = "";
    window.setTimeout(() => {
      document.querySelector("#advance-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelector("#advance-form [name='amount']")?.focus();
    }, 80);
  }
  document.querySelector("#advance-form")?.addEventListener("submit", saveAdvanceEntry);
  document.querySelectorAll("[data-delete-advance]").forEach((button) => button.addEventListener("click", () => deleteAdvanceEntry(button.dataset.deleteAdvance)));
  document.querySelectorAll("[data-print-salary]").forEach((button) => button.addEventListener("click", () => printSalarySlip(button.dataset.printSalary)));
  document.querySelectorAll("[data-wa-salary]").forEach((button) => button.addEventListener("click", () => shareSalaryWhatsApp(button.dataset.waSalary)));
  document.querySelector("#company-settings-form")?.addEventListener("submit", saveCompanySettings);
  document.querySelector("#admin-photo-input")?.addEventListener("change", uploadAdminPhoto);
  document.querySelector("#remove-admin-photo")?.addEventListener("click", removeAdminPhoto);
  document.querySelector("#print-admin-id-card")?.addEventListener("click", printAdminIdCard);
  document.querySelector("#holiday-form")?.addEventListener("submit", addHoliday);
  document.querySelectorAll("[data-delete-holiday]").forEach((button) => button.addEventListener("click", () => deleteHoliday(button.dataset.deleteHoliday)));
  document.querySelector("#geofence-form")?.addEventListener("submit", saveGeofenceSettings);
  document.querySelector("#capture-save-geofence")?.addEventListener("click", captureAndSaveGeofence);
  document.querySelector("#use-current-geofence")?.addEventListener("click", fillCurrentGeofence);
  document.querySelector("#voice-toggle")?.addEventListener("click", toggleVoiceAlerts);
  document.querySelector("#leave-form")?.addEventListener("submit", submitLeave);
  document.querySelector("#correction-form")?.addEventListener("submit", submitCorrection);
  document.querySelector("#support-message-form")?.addEventListener("submit", sendSupportMessage);
  document.querySelectorAll("[data-support-chat]").forEach((button) => button.addEventListener("click", () => {
    state.activeSupportChatId = button.dataset.supportChat;
    state.supportMessages = [];
    renderWorkspace();
  }));
  document.querySelector("#shift-swap-form")?.addEventListener("submit", submitShiftSwap);
  document.querySelector("#emergency-contact-form")?.addEventListener("submit", saveEmergencyContact);
  document.querySelector("#incident-form")?.addEventListener("submit", submitIncident);
  document.querySelector("#announcement-form")?.addEventListener("submit", submitAnnouncement);
  document.querySelectorAll("[data-delete-announcement]").forEach((button) => button.addEventListener("click", () => deleteAnnouncement(button.dataset.deleteAnnouncement)));
  document.querySelectorAll("[data-review]").forEach((button) => button.addEventListener("click", () => reviewRequest(button.dataset.review)));
  document.querySelectorAll("[data-swap-accept]").forEach((button) => button.addEventListener("click", () => respondToShiftSwap(button.dataset.swapAccept, "pending")));
  document.querySelectorAll("[data-swap-decline]").forEach((button) => button.addEventListener("click", () => respondToShiftSwap(button.dataset.swapDecline, "declined")));
  document.querySelectorAll("[data-swap-review]").forEach((button) => button.addEventListener("click", () => reviewShiftSwap(button.dataset.swapReview)));
  document.querySelectorAll("[data-incident-review]").forEach((button) => button.addEventListener("click", () => reviewIncident(button.dataset.incidentReview)));
  document.querySelectorAll("[data-overtime-review]").forEach((button) => button.addEventListener("click", () => reviewOvertime(button)));
  document.querySelector("#working-days-form")?.addEventListener("submit", saveWorkingDays);
  document.querySelectorAll("[data-edit-shift]").forEach((button) => button.addEventListener("click", () => showShiftDialog(button.dataset.editShift)));
  document.querySelector("#checkin")?.addEventListener("click", checkIn);
  document.querySelector("#checkout")?.addEventListener("click", checkOut);
  document.querySelector("#attendance-month")?.addEventListener("change", filterPersonalHistory);
  document.querySelector("#enable-notifications")?.addEventListener("click", enableDeviceNotifications);
  document.querySelector("#quick-enable-notifications")?.addEventListener("click", enableDeviceNotifications);
  document.querySelector("#dismiss-push-prompt")?.addEventListener("click", () => {
    localStorage.setItem("aone-push-prompt-dismissed", "1");
    document.querySelector(".push-optin-banner")?.remove();
  });
  document.querySelector("#disable-notifications")?.addEventListener("click", disableDeviceNotifications);
  document.querySelector("#install-app")?.addEventListener("click", installAttendanceApp);
  document.querySelector("#refresh-dashboard")?.addEventListener("click", () => window.location.reload());
  document.querySelectorAll("[data-mark-read]").forEach((button) => button.addEventListener("click", () => markNotificationRead(button.dataset.markRead)));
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
  const departmentFilter = document.querySelector("#employee-department").value;
  const shiftFilter = document.querySelector("#employee-shift").value;
  const items = directoryEmployees().filter((employee) => {
    const matchesFilter = filter === "all" || (filter === "active" ? employee.active : !employee.active);
    const matchesSearch = `${employee.fullName} ${employee.employeeId} ${employee.department} ${employee.designation} ${employee.email}`.toLowerCase().includes(needle);
    return matchesFilter && matchesSearch
      && (!departmentFilter || employee.department === departmentFilter)
      && (!shiftFilter || employee.shiftId === shiftFilter);
  });
  document.querySelector("#employees-table").innerHTML = employeeDirectory(items);
  document.querySelectorAll("[data-toggle-employee]").forEach((button) => button.addEventListener("click", () => toggleEmployee(button.dataset.toggleEmployee)));
  document.querySelectorAll("[data-edit-employee]").forEach((button) => button.addEventListener("click", () => editEmployee(button.dataset.editEmployee)));
  document.querySelectorAll("[data-id-card]").forEach((button) => button.addEventListener("click", () => printEmployeeIdCard(button.dataset.idCard)));
  document.querySelectorAll("[data-grant-remote]").forEach((button) => button.addEventListener("click", () => toggleEmployeeRemoteToday(button.dataset.grantRemote)));
}

async function audit(action, targetType, targetId, details = {}) {
  await addDoc(collection(db, "auditLogs"), {
    actorUid: state.user.uid, action, targetType, targetId, details,
    department: state.manager ? state.profile.department : "",
    createdAt: serverTimestamp()
  });
}

async function refreshEmployeeShiftLive({ silent = false } = {}) {
  if (!state.user || state.admin) return;
  const workDate = factoryLocalTime().date;
  const btn = document.querySelector("#refresh-shift-status");
  if (btn && !silent) btn.disabled = true;
  try {
    const prevShiftId = state.profile?.shiftId || "";
    const prevEff = state.effectiveShiftId || "";
    const prevShiftsSig = state.shifts.map((s) => `${s.id}:${s.name}`).join("|");
    const [freshProfileSnap, freshShiftsSnap, freshAssignSnap] = await Promise.all([
      getDoc(doc(db, "users", state.user.uid)),
      getDocs(collection(db, "shifts")),
      getDoc(doc(db, "shiftAssignments", `${state.user.uid}_${workDate}`))
    ]);
    state.shifts = freshShiftsSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (freshProfileSnap.exists()) {
      state.profile = { id: freshProfileSnap.id, ...freshProfileSnap.data() };
      state.manager = state.profile.role === "manager";
    }
    state.effectiveShiftId = FACTORY_DEFAULT_SHIFT.id;
    const nextShiftsSig = state.shifts.map((s) => `${s.id}:${s.name}`).join("|");
    const changed = prevShiftId !== (state.profile?.shiftId || "")
      || prevEff !== state.effectiveShiftId
      || prevShiftsSig !== nextShiftsSig;
    const shift = employeeShift(state.profile);
    if (!silent) {
      showToast(`Shift synced: ${shift.name}`);
    }
    if (!silent || changed) renderWorkspace();
  } catch (error) {
    if (!silent) showToast(`Could not refresh shift: ${errorMessage(error)}`, "error");
  } finally {
    if (btn?.isConnected) btn.disabled = false;
  }
}

async function bulkAssignShiftToUnassigned(event) {
  event.preventDefault();
  if (!state.admin) return;
  const shiftId = new FormData(event.currentTarget).get("shiftId") || FACTORY_DEFAULT_SHIFT.id;
  const shift = shiftId === FACTORY_DEFAULT_SHIFT.id ? getDefaultFactoryShift() : selectedShift(shiftId);
  if (!shift) {
    showToast("Select a valid shift first.", "error");
    return;
  }
  const targets = state.employees.filter((emp) => emp.active && emp.shiftId !== shiftId);
  if (!targets.length) {
    showToast(`All active employees are already on ${shift.name}.`);
    return;
  }
  if (!window.confirm(`Assign "${shift.name}" to ${targets.length} employee(s)?`)) return;
  setBusy(true);
  try {
    for (const chunk of chunks(targets, 150)) {
      const batch = writeBatch(db);
      for (const emp of chunk) {
        batch.update(doc(db, "users", emp.id), { shiftId, updatedAt: serverTimestamp() });
      }
      await batch.commit();
    }
    await audit("employee.bulkShiftAssigned", "shift", shiftId, { count: targets.length });
    showToast(`Assigned "${shift.name}" to ${targets.length} employee(s).`);
    await loadWorkspace();
    state.page = "employees";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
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
  updates.payType = updates.payType === "daily" ? "daily" : "monthly";
  updates.payRate = Math.max(0, Number(updates.payRate || 0));
  if (!updates.shiftId || (updates.shiftId !== FACTORY_DEFAULT_SHIFT.id && !selectedShift(updates.shiftId))) {
    showToast("Please select a valid shift for this employee.", "error");
    return;
  }
  setBusy(true);
  try {
    await updateDoc(doc(db, "users", uid), { ...updates, updatedAt: serverTimestamp() });
    await audit("employee.updated", "user", uid, { employeeId: updates.employeeId, shiftId: updates.shiftId });
    document.querySelector("#employee-dialog").close();
    const assignedShift = selectedShift(updates.shiftId) || getDefaultFactoryShift();
    showToast(`Employee updated — Shift: ${assignedShift?.name || updates.shiftId}.`);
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
    form.elements[key].value = employee[key] || (key === "shiftId" ? FACTORY_DEFAULT_SHIFT.id : "");
  }
  if (form.elements.payType) form.elements.payType.value = employee.payType === "daily" ? "daily" : "monthly";
  if (form.elements.payRate) form.elements.payRate.value = Number(employee.payRate || 0) > 0 ? String(employee.payRate) : "";
  if (!form.elements.shiftId.value) form.elements.shiftId.value = FACTORY_DEFAULT_SHIFT.id;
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
  const holidays = getHolidayMap(state.settings);
  const dailyCounts = new Map();
  const cursor = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (cursor <= end) {
    const date = todayKey(cursor);
    const [year, month, day] = date.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (state.settings?.workingDays?.includes(weekday) && !holidays.has(date) && date <= today) {
      for (const employee of employees) {
        if (!employee.active || employee.joiningDate > date) continue;
        const key = `${employee.id}|${date}`;
        if (presentKeys.has(key) || approvedLeave.has(key)) continue;
        const shiftId = assignmentByDay.get(key) || employee.shiftId || FACTORY_DEFAULT_SHIFT.id;
        if (shiftFilter && shiftId !== shiftFilter) continue;
        const shift = selectedShift(shiftId) || getDefaultFactoryShift();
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
    results.innerHTML = `<div class="stat-grid report-stats"><article class="stat-card"><div class="stat-top"><span>Attendance records</span><span class="stat-icon blue">${icons.grid}</span></div><strong>${reportRows.length}</strong><small>Selected date range</small></article><article class="stat-card"><div class="stat-top"><span>Late check-ins</span><span class="stat-icon orange">${icons.clock}</span></div><strong>${lateCount}</strong><small>Beyond shift grace period</small></article><article class="stat-card"><div class="stat-top"><span>Absences</span><span class="stat-icon red">${icons.alert}</span></div><strong>${absences.total}</strong><small>After shift deadline; approved leave excluded</small></article><article class="stat-card"><div class="stat-top"><span>Overtime</span><span class="stat-icon purple">${icons.clock}</span></div><strong>${formatOvertime(totalOvertime)}</strong><small>Calculated before approval</small></article></div><section class="panel"><div class="panel-heading"><div><h2>Monthly trends</h2><p>Late arrivals, absences and calculated overtime</p></div></div><div class="month-trends">${trendData.map((item) => `<article class="month-trend"><b>${dateLabel(`${item.month}-01`)}</b><span>Late ${item.late} · Absent ${item.absent} · Overtime ${formatOvertime(item.overtime)}</span><div class="trend-bars"><i class="late-trend" style="width:${item.late / maxTrend * 100}%"></i><i class="absent-trend" style="width:${item.absent / maxTrend * 100}%"></i></div></article>`).join("") || emptyState("No data for this period", "Choose a date range with attendance records.", icons.chart)}</div></section><section class="panel"><div class="panel-heading"><div><h2>Attendance details</h2><p>${dateLabel(from)} – ${dateLabel(to)} · ${reportRows.length} records</p></div></div>${attendanceTable(reportRows, null)}</section><section class="panel overtime-approval-panel"><div class="panel-heading"><div><h2>Overtime approvals</h2><p>Calculated overtime must be reviewed by an administrator or assigned department manager before it is marked approved.</p></div></div>${overtimeApprovalTable()}</section>`;
    results.querySelectorAll("[data-overtime-review]").forEach((button) => button.addEventListener("click", () => reviewOvertime(button)));
    results.querySelector("#approve-all-overtime")?.addEventListener("click", approveAllOvertime);
    refreshTilt3d(results);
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
    const rawShiftId = existingRecord?.shiftId || (assignmentSnapshot.exists() ? assignmentSnapshot.data().shiftId : state.profile.shiftId);
    const shiftId = FACTORY_DEFAULT_SHIFT.id;
    const shift = selectedShift(rawShiftId) || getDefaultFactoryShift();
    const currentCheckIn = values.requestedCheckIn || (existingRecord?.checkIn?.toDate
      ? factoryLocalTime(existingRecord.checkIn.toDate()).minute
      : null);
    const requestedInMinute = values.requestedCheckIn ? minutesOfDay(values.requestedCheckIn) : currentCheckIn;
    if (values.requestedCheckOut && requestedInMinute !== null
      && minutesOfDay(values.requestedCheckOut) <= requestedInMinute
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

async function submitAnnouncement(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const title = values.title.trim();
  const body = values.body.trim();
  if (title.length < 3 || !body) {
    showToast("Enter an announcement title and message.", "error");
    return;
  }
  setBusy(true);
  try {
    const announcement = {
      title,
      body,
      createdBy: state.user.uid,
      createdAt: serverTimestamp()
    };
    await addDoc(collection(db, "announcements"), announcement);
    await audit("announcement.created", "announcement", title);
    showToast("Announcement published.");
    await loadWorkspace();
    state.page = "announcements";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function deleteAnnouncement(announcementId) {
  if (!state.admin || !state.announcements.some((item) => item.id === announcementId)) return;
  if (!window.confirm("Delete this announcement for everyone?")) return;
  try {
    await deleteDoc(doc(db, "announcements", announcementId));
    await audit("announcement.deleted", "announcement", announcementId);
    showToast("Announcement deleted.");
    await loadWorkspace();
    state.page = "announcements";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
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
    await setDoc(doc(db, "settings", "factory"), { workingDays, updatedAt: serverTimestamp() }, { merge: true });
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

function updateSalaryRateLabel() {
  const form = document.querySelector("#salary-slip-form");
  const labelEl = document.querySelector("#salary-rate-label");
  if (!form || !labelEl) return;
  const isDaily = form.elements.payType?.value === "daily";
  labelEl.textContent = translateText(isDaily ? "Daily wage rate (INR/day)" : "Monthly salary (INR)");
}

function autoFillSalaryAdvance() {
  const form = document.querySelector("#salary-slip-form");
  if (!form) return;
  const uid = form.elements.uid.value;
  const month = form.elements.month.value;
  if (!uid || !month) {
    form.elements.advanceDeduction.value = "0";
    form.elements.allowances.value = "0";
    form.elements.otherDeductions.value = "0";
    return;
  }
  const emp = state.employees.find((item) => item.id === uid);
  if (emp) {
    if (form.elements.payType) form.elements.payType.value = emp.payType === "daily" ? "daily" : "monthly";
    if (Number(emp.payRate || 0) > 0) form.elements.basic.value = String(emp.payRate);
    updateSalaryRateLabel();
  }
  const totals = advancesLedgerTotals(uid, month);
  form.elements.advanceDeduction.value = totals.advance > 0 ? totals.advance.toFixed(2) : "0";
  form.elements.allowances.value = totals.bonus > 0 ? totals.bonus.toFixed(2) : "0";
  form.elements.otherDeductions.value = totals.deduction > 0 ? totals.deduction.toFixed(2) : "0";
  if (totals.advance || totals.bonus || totals.deduction) {
    showToast(`Auto-filled from ledger: Advance ${rupee(totals.advance)}, Bonus ${rupee(totals.bonus)}.`);
  }
}

async function saveAdvanceEntry(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const employee = state.employees.find((item) => item.id === values.uid);
  const amount = Number(values.amount);
  if (!employee || !Number.isFinite(amount) || amount <= 0) {
    showToast("Select an employee and enter a valid amount.", "error");
    return;
  }
  setBusy(true);
  try {
    await addDoc(collection(db, "advances"), {
      uid: employee.id,
      employeeName: employee.fullName,
      employeeId: employee.employeeId,
      month: values.month,
      date: values.date,
      type: values.type,
      amount,
      note: (values.note || "").trim().slice(0, 300),
      createdBy: state.user.uid,
      createdAt: serverTimestamp()
    });
    await audit("advance.created", "advance", employee.id, { month: values.month, type: values.type, amount });
    showToast("Ledger entry saved.");
    await loadWorkspace();
    state.page = "salary";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function deleteAdvanceEntry(advanceId) {
  if (!state.admin || !window.confirm("Delete this ledger entry?")) return;
  try {
    await deleteDoc(doc(db, "advances", advanceId));
    await audit("advance.deleted", "advance", advanceId);
    showToast("Ledger entry deleted.");
    await loadWorkspace();
    state.page = "salary";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

function shareSalaryWhatsApp(slipId) {
  const slip = state.salarySlips.find((item) => item.id === slipId);
  if (!slip) return;
  const rateLine = slip.payType === "daily"
    ? `Pay Type: Daily Wage (${rupee(slip.dailyRate || slip.basic)}/day × ${slip.effectivePresentCredits ?? slip.presentDays} days)`
    : `Pay Type: Monthly Fixed (${rupee(slip.basic)})`;
  const text = `${brandLabel()} — ${slip.payType === "daily" ? "Daily Wage Slip" : "Salary Slip"} (${slip.month})\nEmployee: ${slip.employeeName} (${slip.employeeId})\n${rateLine}\nWorking days: ${slip.workingDays} | Present: ${slip.presentDays} | Half days: ${slip.halfDays || 0} | Leave: ${(slip.paidLeaveDays || 0) + (slip.unpaidLeaveDays || 0)} | Absent: ${slip.absentDays}\nEarned: ${rupee(slip.earnedSalary)} | Overtime: ${rupee(slip.overtimePay)}\nAdvance deducted: ${rupee(slip.advanceDeduction)} | Other: ${rupee(slip.otherDeductions)}\nNet Payable: ${rupee(slip.netPay)}`;
  window.open(whatsAppUrl("", text), "_blank", "noopener,noreferrer");
}

function exportPayrollCsv() {
  if (!state.admin) return;
  const month = document.querySelector("#salary-slip-form [name='month']")?.value || todayKey().slice(0, 7);
  const columns = ["month", "employeeId", "fullName", "department", "designation", "payType", "payRate", "workingDays", "presentDays", "halfDays", "paidLeaveDays", "unpaidLeaveDays", "absentDays", "approvedOvertimeHours", "advanceTotal", "bonusTotal", "slipNetPay"];
  const rows = state.employees.filter((emp) => emp.active).map((emp) => {
    const calc = salaryCalculation(emp, month, {}, state.monthAttendance, state.leaves);
    const ledger = advancesLedgerTotals(emp.id, month);
    const slip = state.salarySlips.find((s) => s.uid === emp.id && s.month === month);
    return [month, emp.employeeId, emp.fullName, emp.department, emp.designation, emp.payType === "daily" ? "daily" : "monthly", Number(emp.payRate || 0), calc.workingDays, calc.presentDays, calc.halfDays, calc.paidLeaveDays, calc.unpaidLeaveDays, calc.absentDays, calc.overtimeHours.toFixed(2), ledger.advance, ledger.bonus, slip ? slip.netPay.toFixed(2) : ""];
  });
  downloadCsv(columns, rows, `payroll-summary-${month}.csv`);
}

function printEmployeeIdCard(uid) {
  const employee = uid === state.user.uid && state.profile
    ? { ...state.profile, photoURL: state.profile.photoURL || state.user?.photoURL || "" }
    : state.employees.find((item) => item.id === uid);
  if (!employee) return;
  const contact = state.emergencyContacts.find((item) => item.id === uid) || employee.emergencyContact || null;
  const opened = openPrintableIdCard({
    employee,
    shiftName: employeeShift(employee)?.name || FACTORY_DEFAULT_SHIFT.name,
    company: state.settings?.company || {},
    emergencyContact: contact,
    language: state.language
  });
  if (opened) localize(document.querySelector("#aone-id-card-dialog"));
  if (!opened) showToast("Allow pop-ups to print the ID card.", "error");
}

function printAdminIdCard() {
  if (!state.admin) return;
  const adminName = state.user?.displayName || state.user?.email?.split("@")[0] || "Administrator";
  openPrintableIdCard({
    employee: {
      fullName: adminName,
      employeeId: "ADMIN-001",
      department: "Management",
      designation: "Administrator / Owner",
      joiningDate: todayKey(),
      active: true,
      photoURL: currentAdminPhotoUrl()
    },
    shiftName: "All Shifts",
    company: state.settings?.company || {},
    emergencyContact: {
      name: adminName,
      phone: state.settings?.company?.phone || DEFAULT_DISPLAY_PHONE,
      relationship: "Owner / Admin"
    },
    language: state.language
  });
  localize(document.querySelector("#aone-id-card-dialog"));
}

function resizeImageToDataUrl(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Selected file is not a valid image."));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.80));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadAdminPhoto(event) {
  if (!state.admin) return;
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    input.value = "";
    showToast("Choose a valid image file (JPG, PNG, or WebP).", "error");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    input.value = "";
    showToast("Photo must be 5 MB or smaller.", "error");
    return;
  }
  setBusy(true);
  try {
    const dataUrl = await resizeImageToDataUrl(file, 256);
    if (dataUrl.length > 150000) throw new Error("Image is too large after compression. Try a smaller photo.");
    await setDoc(doc(db, "settings", "factory"), { adminPhotoURL: dataUrl, updatedAt: serverTimestamp() }, { merge: true });
    state.settings = { ...state.settings, adminPhotoURL: dataUrl };
    await audit("settings.adminPhoto.updated", "settings", "factory");
    showToast("Admin photo updated.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    input.value = "";
    setBusy(false);
  }
}

async function removeAdminPhoto() {
  if (!state.admin || !window.confirm("Remove the saved administrator photo?")) return;
  setBusy(true);
  try {
    await setDoc(doc(db, "settings", "factory"), { adminPhotoURL: "", updatedAt: serverTimestamp() }, { merge: true });
    state.settings = { ...state.settings, adminPhotoURL: "" };
    await audit("settings.adminPhoto.removed", "settings", "factory");
    showToast("Admin photo removed.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function saveCompanySettings(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const rawWa = values.whatsapp.replace(/[^\d]/g, "");
  const company = {
    address: values.address.trim(),
    phone: values.phone.trim(),
    whatsapp: rawWa.length === 10 ? `91${rawWa}` : rawWa,
    gst: values.gst.trim(),
    signatory: values.signatory.trim()
  };
  setBusy(true);
  try {
    await setDoc(doc(db, "settings", "factory"), { company, updatedAt: serverTimestamp() }, { merge: true });
    await audit("settings.company.updated", "settings", "factory");
    state.settings = { ...state.settings, company };
    showToast("Company details saved.");
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function addHoliday(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const name = values.name.trim();
  if (!values.date || !name) return;
  const existing = Array.isArray(state.settings?.holidays) ? state.settings.holidays.filter((h) => h.date !== values.date) : [];
  const holidays = [...existing, { date: values.date, name }].sort((a, b) => a.date.localeCompare(b.date));
  setBusy(true);
  try {
    await setDoc(doc(db, "settings", "factory"), { holidays, updatedAt: serverTimestamp() }, { merge: true });
    await audit("settings.holiday.added", "settings", "factory", { date: values.date, name });
    showToast("Holiday added.");
    await loadWorkspace();
    state.page = "settings";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function deleteHoliday(date) {
  if (!state.admin) return;
  const holidays = (Array.isArray(state.settings?.holidays) ? state.settings.holidays : []).filter((h) => h.date !== date);
  try {
    await setDoc(doc(db, "settings", "factory"), { holidays, updatedAt: serverTimestamp() }, { merge: true });
    await audit("settings.holiday.deleted", "settings", "factory", { date });
    showToast("Holiday removed.");
    await loadWorkspace();
    state.page = "settings";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

async function saveGeofenceSettings(event) {
  event.preventDefault();
  if (!state.admin) return;
  const form = event.currentTarget;
  const enabled = form.elements.enabled.checked;
  const enforceStrict = form.elements.enforceStrict?.checked ?? false;
  const rawLat = form.elements.latitude.value.trim();
  const rawLon = form.elements.longitude.value.trim();
  const latitude = rawLat === "" ? NaN : Number(rawLat);
  const longitude = rawLon === "" ? NaN : Number(rawLon);
  const radiusMeters = Math.max(20, Math.min(5000, Number(form.elements.radiusMeters.value || 300)));
  if ((enabled || enforceStrict) && (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)) {
    showToast("Stand at the factory and capture valid latitude and longitude coordinates first.", "error");
    return;
  }
  const geofence = {
    enabled: Boolean(enabled || enforceStrict),
    enforceStrict: Boolean(enforceStrict),
    latitude: Number.isFinite(latitude) ? Number(latitude.toFixed(5)) : null,
    longitude: Number.isFinite(longitude) ? Number(longitude.toFixed(5)) : null,
    radiusMeters
  };
  setBusy(true);
  try {
    await setDoc(doc(db, "settings", "factory"), { geofence, updatedAt: serverTimestamp() }, { merge: true });
    await audit("settings.geofence.updated", "settings", "factory", { enabled: geofence.enabled, enforceStrict: geofence.enforceStrict, radiusMeters });
    state.settings = { ...state.settings, geofence };
    showToast(geofence.enforceStrict ? `Strict ${radiusMeters}m factory geofence saved.` : "Factory geofence saved.");
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

function captureAndSaveGeofence() {
  if (!state.admin) return;
  if (!navigator.geolocation) {
    showToast("Location is not supported on this device.", "error");
    return;
  }
  const statusEl = document.querySelector("#geofence-capture-status");
  if (statusEl) statusEl.textContent = "Reading high-accuracy GPS location…";
  setBusy(true);
  (async () => {
    try {
      const result = await getOptionalCheckinLocation();
      if (!result.location) throw new Error(result.message || "Could not read GPS location.");
      const { latitude: lat, longitude: lon, accuracyMeters: accuracy } = result.location;
      const form = document.querySelector("#geofence-form");
      const radiusMeters = 300;
      const geofence = { enabled: true, enforceStrict: true, latitude: lat, longitude: lon, radiusMeters };
      if (form?.elements?.radiusMeters) form.elements.radiusMeters.value = "300";
      await setDoc(doc(db, "settings", "factory"), { geofence, updatedAt: serverTimestamp() }, { merge: true });
      await audit("settings.geofence.updated", "settings", "factory", { enabled: true, enforceStrict: true, radiusMeters, accuracy });
      state.settings = { ...state.settings, geofence };
      showToast(accuracy > 100
        ? `Factory location saved (${radiusMeters}m). Note: GPS accuracy was ±${Math.round(accuracy)}m (probably Wi-Fi/laptop location) — best to capture outdoors on a phone!`
        : `Factory location saved (${lat}, ${lon} · ±${Math.round(accuracy)}m · strict ${radiusMeters}m).`);
      renderWorkspace();
    } catch (error) {
      if (statusEl) statusEl.textContent = errorMessage(error);
      showToast(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  })();
}

function fillCurrentGeofence() {
  if (!navigator.geolocation) {
    showToast("Location is not supported on this device.", "error");
    return;
  }
  const statusEl = document.querySelector("#geofence-capture-status");
  if (statusEl) statusEl.textContent = "Reading GPS location…";
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const form = document.querySelector("#geofence-form");
      if (!form) return;
      const lat = coords.latitude.toFixed(5);
      const lon = coords.longitude.toFixed(5);
      const accuracy = Math.round(coords.accuracy || 0);
      form.elements.latitude.value = lat;
      form.elements.longitude.value = lon;
      form.elements.enabled.checked = true;
      if (form.elements.enforceStrict) form.elements.enforceStrict.checked = true;
      if (!form.elements.radiusMeters.value || form.elements.radiusMeters.value === "100") form.elements.radiusMeters.value = "300";
      if (statusEl) statusEl.textContent = `Captured ${lat}, ${lon} (±${accuracy}m). Click Save geofence to apply.`;
      showToast(`Current location filled (±${accuracy}m). Click Save geofence to apply.`);
    },
    () => {
      if (statusEl) statusEl.textContent = "Could not read GPS location. Check browser permission.";
      showToast("Could not read current location. Check browser permission.", "error");
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
  );
}

async function grantRemoteApproval(event) {
  event.preventDefault();
  if (!state.admin) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const employee = state.employees.find((emp) => emp.id === values.uid);
  const date = values.date || todayKey();
  const reason = (values.reason || "Approved by administrator").trim().slice(0, 300);
  if (!employee) {
    showToast("Select an employee.", "error");
    return;
  }
  setBusy(true);
  try {
    const id = `${employee.id}_${date}`;
    await setDoc(doc(db, "remoteCheckInApprovals", id), {
      uid: employee.id,
      employeeName: employee.fullName,
      department: employee.department,
      date,
      reason,
      status: "approved",
      createdBy: state.user.uid,
      createdAt: serverTimestamp(),
      reviewedBy: state.user.uid,
      reviewedAt: serverTimestamp()
    });
    await audit("remoteApproval.granted", "remoteCheckInApproval", id, { date, uid: employee.id });
    showToast(`Remote check-in/out approved for ${employee.fullName} on ${date}.`);
    await loadWorkspace();
    state.page = "requests";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function toggleEmployeeRemoteToday(uid) {
  if (!state.admin) return;
  const employee = state.employees.find((emp) => emp.id === uid);
  if (!employee) return;
  const date = todayKey();
  const id = `${employee.id}_${date}`;
  const existing = remoteApprovalFor(employee.id, date);
  const nextApproved = existing?.status !== "approved";
  if (!window.confirm(nextApproved
    ? `Allow ${employee.fullName} to check in and check out from ANY location today (${date})?`
    : `Revoke today's remote check-in/out permission for ${employee.fullName}?`)) return;
  setBusy(true);
  try {
    if (existing) {
      await updateDoc(doc(db, "remoteCheckInApprovals", id), {
        status: nextApproved ? "approved" : "rejected",
        reason: existing.reason || "Approved by administrator",
        reviewedBy: state.user.uid,
        reviewedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, "remoteCheckInApprovals", id), {
        uid: employee.id,
        employeeName: employee.fullName,
        department: employee.department,
        date,
        reason: "Remote duty approved by administrator",
        status: "approved",
        createdBy: state.user.uid,
        createdAt: serverTimestamp(),
        reviewedBy: state.user.uid,
        reviewedAt: serverTimestamp()
      });
    }
    await audit(nextApproved ? "remoteApproval.granted" : "remoteApproval.revoked", "remoteCheckInApproval", id, { date, uid: employee.id });
    showToast(nextApproved ? `Remote OK granted to ${employee.fullName} for today.` : `Remote access revoked for ${employee.fullName}.`);
    await loadWorkspace();
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function reviewRemoteApproval(compoundKey) {
  if (!state.admin) return;
  const [id, status] = compoundKey.split(":");
  if (!["approved", "rejected"].includes(status)) return;
  const existing = state.remoteApprovals.find((item) => item.id === id);
  setBusy(true);
  try {
    await updateDoc(doc(db, "remoteCheckInApprovals", id), {
      status,
      reason: existing?.reason || "Reviewed by administrator",
      reviewedBy: state.user.uid,
      reviewedAt: serverTimestamp()
    });
    await audit(`remoteApproval.${status}`, "remoteCheckInApproval", id, { status });
    showToast(status === "approved" ? "Remote check-in/out approved." : "Remote check-in/out rejected/revoked.");
    await loadWorkspace();
    state.page = "requests";
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function submitRemoteRequest(event) {
  event.preventDefault();
  if (state.admin || !state.profile) return;
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const date = values.date || todayKey();
  const reason = (values.reason || "").trim().slice(0, 300);
  if (!reason) {
    showToast("Enter a reason or work site location.", "error");
    return;
  }
  await createRemoteApprovalRequest(date, reason);
}

async function quickRequestRemoteToday() {
  if (state.admin || !state.profile) return;
  const reason = window.prompt("Reason / work site location (e.g. Modular kitchen fitting at client home):", "On-site home visit / client fitting");
  if (reason === null) return;
  const trimmed = reason.trim().slice(0, 300);
  if (!trimmed) {
    showToast("Enter a reason to request remote approval.", "error");
    return;
  }
  await createRemoteApprovalRequest(todayKey(), trimmed);
}

async function createRemoteApprovalRequest(date, reason) {
  const id = `${state.user.uid}_${date}`;
  const existing = remoteApprovalFor(state.user.uid, date);
  if (existing?.status === "approved") {
    showToast("Remote check-in/out is already approved for this date.");
    return;
  }
  if (existing?.status === "pending") {
    showToast("Your request is already pending Admin approval.");
    return;
  }
  setBusy(true);
  try {
    await setDoc(doc(db, "remoteCheckInApprovals", id), {
      uid: state.user.uid,
      employeeName: state.profile.fullName,
      department: state.profile.department,
      date,
      reason,
      status: "pending",
      createdBy: state.user.uid,
      createdAt: serverTimestamp(),
      reviewedBy: null,
      reviewedAt: null
    });
    showToast("Remote approval request sent to Admin.");
    await loadWorkspace();
    renderWorkspace();
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    setBusy(false);
  }
}

async function approveAllOvertime() {
  const pending = reportRows.filter((record) =>
    !record.id.startsWith("correction-")
    && record.checkOut
    && overtimeMinutes(record, record.employee) > 0
    && !record.overtimeApproval
    && (state.admin || (state.manager && record.uid !== state.user.uid))
  );
  if (!pending.length) return;
  if (!window.confirm(`Approve all ${pending.length} pending overtime record(s)?`)) return;
  try {
    for (const chunk of chunks(pending, 150)) {
      const batch = writeBatch(db);
      for (const record of chunk) {
        batch.update(doc(db, "attendance", record.id), {
          overtimeApproval: "approved",
          overtimeReviewedBy: state.user.uid,
          overtimeReviewedAt: serverTimestamp()
        });
        batch.set(doc(collection(db, "auditLogs")), {
          actorUid: state.user.uid,
          action: "attendance.overtime.approved",
          targetType: "attendance",
          targetId: record.id,
          department: state.manager ? state.profile.department : "",
          createdAt: serverTimestamp()
        });
      }
      await batch.commit();
    }
    showToast(`Approved ${pending.length} overtime record(s).`);
    await loadReport();
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

function toggleVoiceAlerts() {
  state.voiceEnabled = !state.voiceEnabled;
  localStorage.setItem("aone-voice-enabled", String(state.voiceEnabled));
  const btn = document.querySelector("#voice-toggle");
  if (btn) {
    btn.setAttribute("aria-pressed", String(state.voiceEnabled));
    btn.textContent = translateText(state.voiceEnabled ? "Voice alerts ON" : "Voice alerts OFF");
  }
  if (state.voiceEnabled) {
    speakAttendance(state.language === "hi" ? "आवाज़ सूचना चालू हो गई है।" : "Voice alerts enabled.", state.language);
  }
}

function startLiveShiftTimer() {
  if (shiftTimerInterval) {
    window.clearInterval(shiftTimerInterval);
    shiftTimerInterval = null;
  }
  const host = document.querySelector("#live-shift-timer");
  if (!host) return;
  const checkInMs = Number(host.dataset.checkinMs);
  const startMin = minutesOfDay(host.dataset.shiftStart);
  const endMin = minutesOfDay(host.dataset.shiftEnd);
  const shiftDurMs = (endMin > startMin ? endMin - startMin : endMin + 1440 - startMin) * 60_000;
  const elapsedEl = document.querySelector("#timer-elapsed");
  const remEl = document.querySelector("#timer-remaining");
  const remLabelEl = document.querySelector("#timer-rem-label");
  const progEl = document.querySelector("#timer-progress");
  const tick = () => {
    if (!host.isConnected) {
      window.clearInterval(shiftTimerInterval);
      shiftTimerInterval = null;
      return;
    }
    const elapsed = Math.max(0, Date.now() - checkInMs);
    const diff = shiftDurMs - elapsed;
    if (elapsedEl) elapsedEl.textContent = formatDurationHms(elapsed);
    if (remEl) remEl.textContent = formatDurationHms(Math.abs(diff));
    if (remLabelEl) remLabelEl.textContent = diff >= 0 ? "REMAINING" : "OVERTIME ACTIVE";
    if (progEl) {
      progEl.style.width = `${Math.min(100, (elapsed / Math.max(1, shiftDurMs)) * 100).toFixed(1)}%`;
      progEl.classList.toggle("is-overtime", diff < 0);
    }
    if (!state.checkOutPending) {
      const checkoutBtn = document.querySelector("#checkout");
      const noteEl = document.querySelector("#checkout-window-note");
      const liveRec = { checkIn: Timestamp.fromDate(new Date(checkInMs)), workDate: host.dataset.workDate || "" };
      const win = getCheckOutWindowStatus(liveRec, new Date(), host.dataset.remoteApproved === "1");
      if (checkoutBtn) {
        checkoutBtn.disabled = !win.allowed;
        const lbl = checkoutBtn.querySelector("span");
        if (lbl) lbl.textContent = translateText(win.allowed ? "Check out" : "Check-out locked");
      }
      if (noteEl) {
        noteEl.textContent = win.shortLabel;
        noteEl.classList.toggle("is-open", win.allowed);
        noteEl.classList.toggle("is-locked", !win.allowed);
      }
    }
  };
  tick();
  shiftTimerInterval = window.setInterval(tick, 1000);
}

function showShiftDialog(id = FACTORY_DEFAULT_SHIFT.id) {
  const shift = id === FACTORY_DEFAULT_SHIFT.id ? getDefaultFactoryShift() : selectedShift(id);
  const host = document.querySelector("#shift-dialog-root");
  host.innerHTML = `<dialog id="shift-dialog" class="modal"><form id="shift-form" class="modal-card"><div class="modal-heading"><div><div class="eyebrow">PERMANENT SHIFT RULES</div><h2>${shift ? "Edit shift rules" : "Configure shift"}</h2></div><button type="button" class="modal-close" data-close aria-label="Close">${icons.close}</button></div><input type="hidden" name="id" value="${escapeHtml(id || FACTORY_DEFAULT_SHIFT.id)}"><div class="form-grid"><label>Shift name<input name="name" required maxlength="50" autocomplete="off" value="${escapeHtml(shift?.name || FACTORY_DEFAULT_SHIFT.name)}"></label><label>Start time<input name="startTime" type="time" required value="${escapeHtml(shift?.startTime || FACTORY_DEFAULT_SHIFT.startTime)}"></label><label>End time<input name="endTime" type="time" required value="${escapeHtml(shift?.endTime || FACTORY_DEFAULT_SHIFT.endTime)}"></label><label>Grace period (minutes)<input name="graceMinutes" type="number" min="0" max="180" value="${Number(shift?.graceMinutes ?? FACTORY_DEFAULT_SHIFT.graceMinutes)}" required></label><label>Half-day hours<input name="halfDayHours" type="number" min="1" max="12" value="${Number(shift?.halfDayHours ?? FACTORY_DEFAULT_SHIFT.halfDayHours)}" required></label><label class="field-full">Absence deadline after shift starts (minutes)<input name="absentAfterMinutes" type="number" min="1" max="720" value="${Number(shift?.absentAfterMinutes ?? FACTORY_DEFAULT_SHIFT.absentAfterMinutes)}" required><small>Employees are not counted absent until this many minutes after the shift starts.</small></label></div><div class="modal-actions"><button type="button" class="button outline" data-close>Cancel</button><button class="button primary" type="submit">Save shift</button></div></form></dialog>`;
  host.querySelector("#shift-dialog").showModal();
  host.querySelector("[data-close]").addEventListener("click", () => host.querySelector("#shift-dialog").close());
  host.querySelector("#shift-form").addEventListener("submit", saveShift);
}

async function saveShift(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const id = values.id || FACTORY_DEFAULT_SHIFT.id;
  delete values.id;
  values.graceMinutes = Number(values.graceMinutes);
  values.absentAfterMinutes = Number(values.absentAfterMinutes);
  values.halfDayHours = Number(values.halfDayHours);
  setBusy(true);
  try {
    await setDoc(doc(db, "shifts", id), { ...values, updatedAt: serverTimestamp() }, { merge: true });
    await audit("shift.saved", "shift", id);
    showToast("Permanent shift rules saved.");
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
  state.lastCheckError = null;
  const button = document.querySelector("#checkin");
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.dataset.originalText ||= button.textContent;
    button.textContent = translateText("Please wait…");
  }
  let shift = employeeShift(state.profile);
  const now = new Date();
  const recordId = attendanceId(state.user.uid, now);
  const workDate = factoryLocalTime(now).date;
  const attendanceRef = doc(db, "attendance", recordId);
  let lastGeoCtx = null;
  let lastLoc = null;
  try {
    // Always fetch fresh profile, shifts, geofence & remote approval live before check-in!
    const [freshProfileSnap, freshShiftsSnap, geoCtx] = await Promise.all([
      getDoc(doc(db, "users", state.user.uid)).catch(() => null),
      getDocs(collection(db, "shifts")).catch(() => null),
      liveCheckGeofenceContext(state.user.uid, workDate)
    ]);
    if (freshShiftsSnap?.docs) {
      state.shifts = freshShiftsSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    }
    if (freshProfileSnap?.exists?.()) {
      state.profile = { id: freshProfileSnap.id, ...freshProfileSnap.data() };
      state.manager = state.profile.role === "manager";
    }
    // Every employee uses the single permanent Factory Shift (9:00 AM – 7:00 PM).
    const activeShiftId = FACTORY_DEFAULT_SHIFT.id;
    state.effectiveShiftId = activeShiftId;
    shift = getDefaultFactoryShift();
    lastGeoCtx = geoCtx;
    const { geofence, remoteApproved, strict } = geoCtx;
    const locationResult = await getOptionalCheckinLocation();
    lastLoc = locationResult.location;
    if (strict && !remoteApproved) {
      if (!locationResult.location) {
        throw new Error(locationResult.message || `GPS location is required to verify you are within ${Number(geofence?.radiusMeters || 300)}m of the factory.`);
      }
      const geo = evaluateGeofence(locationResult.location, geofence);
      if (geo && !geo.inside) {
        throw new Error(`Your GPS shows ${geo.distanceMeters}m away from the saved factory pin (accuracy ±${geo.accuracyMeters}m, limit ${geo.radiusMeters}m). If you are at the factory, compare 'My pin' vs 'Factory pin' below — Admin may need to re-capture the factory pin on a phone outdoors or approve Remote Access.`);
      }
    }
    const created = await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(attendanceRef);
      if (existing.exists()) return false;
      const localDate = factoryLocalTime(now);
      const attendanceRecord = {
        uid: state.user.uid, dayYear: Number(localDate.date.slice(0, 4)), dayMonth: Number(localDate.date.slice(5, 7)),
        dayOfMonth: Number(localDate.date.slice(8, 10)),
        workDate,
        department: state.profile.department,
        shiftId: activeShiftId,
        checkIn: serverTimestamp(), checkOut: null, createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (remoteApproved) attendanceRecord.remoteOverride = true;
      if (locationResult.location) {
        attendanceRecord.location = locationResult.location;
        attendanceRecord.locationCapturedAt = serverTimestamp();
      }
      transaction.set(attendanceRef, attendanceRecord);
      return true;
    });
    if (!created) {
      state.lastCheckError = null;
      await loadWorkspace();
      showToast("You have already checked in today.", "error");
      return;
    }
    state.lastCheckError = null;
    await loadWorkspace();
    const record = state.attendance.find((item) => attendanceDate(item) === todayKey());
    const lateNow = record && isLate(record, state.profile);
    if (state.voiceEnabled) {
      speakAttendance(
        state.language === "hi"
          ? (lateNow ? "देर से चेक-इन दर्ज हुआ। आपका दिन शुभ हो।" : "चेक-इन सफलतापूर्वक दर्ज हो गया। आपका दिन शुभ हो।")
          : (lateNow ? "Late check-in recorded. Have a productive shift." : "Check-in recorded successfully. Have a great shift."),
        state.language
      );
    }
    showToast(remoteApproved
      ? `${lateNow ? "Late check-in recorded." : `Checked in${shift ? ` for ${shift.name}` : ""}.`} (Remote Approved)`
      : locationResult.message
        ? `${lateNow ? "Late check-in recorded." : `Checked in${shift ? ` for ${shift.name}` : ""}.`} ${locationResult.message}`
        : lateNow
          ? "Late check-in recorded."
          : `Checked in${shift ? ` for ${shift.name}` : ""}.`);
  } catch (error) {
    const detailed = error?.code === "permission-denied"
      ? "Check-in was blocked by server rules. Compare 'My pin' vs 'Factory pin' below — the saved factory pin may be far from your GPS location, or your shift/profile may need Admin verification."
      : errorMessage(error);
    state.lastCheckError = {
      title: "Check-in blocked",
      message: detailed,
      myLocation: lastLoc,
      factoryLocation: lastGeoCtx?.geofence?.latitude != null && lastGeoCtx?.geofence?.longitude != null
        ? { latitude: lastGeoCtx.geofence.latitude, longitude: lastGeoCtx.geofence.longitude }
        : null
    };
    showToast(detailed, "error");
    renderWorkspace();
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
  state.lastCheckError = null;
  const button = document.querySelector("#checkout");
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.dataset.originalText ||= button.textContent;
    button.textContent = translateText("Please wait…");
  }
  let lastGeoCtx = null;
  let lastLoc = null;
  try {
    const todayDate = factoryLocalTime().date;
    const recordWorkDate = record.workDate || attendanceDate(record);
    const geoCtx = await liveCheckGeofenceContext(state.user.uid, todayDate, recordWorkDate);
    lastGeoCtx = geoCtx;
    const { geofence, remoteApproved, strict } = geoCtx;
    const winStatus = getCheckOutWindowStatus(record, new Date(), remoteApproved);
    if (!winStatus.allowed) {
      throw new Error(winStatus.reason || "Check-out is allowed only between 1:00 PM – 2:15 PM (lunch/half-day) or after 7:00 PM (min 15 min after check-in).");
    }
    const locationResult = await getOptionalCheckinLocation();
    lastLoc = locationResult.location;
    if (strict && !remoteApproved) {
      if (!locationResult.location) {
        throw new Error(locationResult.message || `GPS location is required to verify you are within ${Number(geofence?.radiusMeters || 300)}m of the factory to check out.`);
      }
      const geo = evaluateGeofence(locationResult.location, geofence);
      if (geo && !geo.inside) {
        throw new Error(`Your GPS shows ${geo.distanceMeters}m away from the saved factory pin (accuracy ±${geo.accuracyMeters}m, limit ${geo.radiusMeters}m). Compare 'My pin' vs 'Factory pin' below or request Remote Access.`);
      }
    }
    const attendanceRef = doc(db, "attendance", record.id);
    const checkedOut = await runTransaction(db, async (transaction) => {
      const current = await transaction.get(attendanceRef);
      if (!current.exists() || !current.data().checkIn || current.data().checkOut) return false;
      const updates = { checkOut: serverTimestamp(), updatedAt: serverTimestamp() };
      if (remoteApproved) updates.checkOutRemoteOverride = true;
      if (locationResult.location) {
        updates.checkOutLocation = locationResult.location;
        updates.checkOutLocationCapturedAt = serverTimestamp();
      }
      transaction.update(attendanceRef, updates);
      return true;
    });
    if (!checkedOut) {
      state.lastCheckError = null;
      await loadWorkspace();
      showToast("You have already checked out today.", "error");
      return;
    }
    state.lastCheckError = null;
    await loadWorkspace();
    const completedRecord = state.attendance.find((item) => item.id === record.id);
    const overtime = overtimeMinutes(completedRecord, state.profile);
    if (state.voiceEnabled) {
      speakAttendance(
        state.language === "hi"
          ? "चेक-आउट हो गया। धन्यवाद, आपका दिन शुभ हो।"
          : "Checked out successfully. Have a great day!",
        state.language
      );
    }
    showToast(overtime
      ? `Checked out${remoteApproved ? " (Remote Approved)" : ""}. Overtime recorded: ${formatOvertime(overtime)}.`
      : remoteApproved
        ? "Checked out (Remote Approved). Have a great day!"
        : "Checked out. Have a great day!");
  } catch (error) {
    const detailed = error?.code === "permission-denied"
      ? "Check-out was blocked by server rules. Check-out is allowed only 1:00 PM – 2:15 PM or after 7:00 PM (min 15 min after check-in) inside the 300m factory fence, or with Admin Remote Approval."
      : errorMessage(error);
    state.lastCheckError = {
      title: "Check-out blocked",
      message: detailed,
      myLocation: lastLoc,
      factoryLocation: lastGeoCtx?.geofence?.latitude != null && lastGeoCtx?.geofence?.longitude != null
        ? { latitude: lastGeoCtx.geofence.latitude, longitude: lastGeoCtx.geofence.longitude }
        : null
    };
    showToast(detailed, "error");
    renderWorkspace();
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
  const monthInput = document.querySelector("#attendance-month");
  const month = /^\d{4}-\d{2}$/.test(monthInput.value) ? monthInput.value : todayKey().slice(0, 7);
  monthInput.value = month;
  const summary = monthlyAttendanceSummary(state.monthAttendance, state.leaves, month, state.profile);
  const records = summary.records;
  document.querySelector("#month-count").textContent = summary.present;
  document.querySelector("#month-late").textContent = summary.late;
  document.querySelector("#month-leave").textContent = summary.leaveDays;
  document.querySelector("#month-overtime").textContent = formatOvertime(summary.overtime);
  document.querySelector("#personal-calendar").innerHTML = attendanceCalendar(month, records, state.profile, state.leaves);
  document.querySelector("#personal-history").innerHTML = attendanceTable(records, state.profile);
}

if (isFirebaseConfigured) {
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
      stopBroadcastListeners();
      stopSupportListeners();
      state.supportChats = [];
      state.supportMessages = [];
      state.activeSupportChatId = "";
      foregroundMessageUnsubscribe?.();
      foregroundMessageUnsubscribe = null;
      if (shiftReminderTimer) window.clearInterval(shiftReminderTimer);
      shiftReminderTimer = null;
      if (shiftTimerInterval) window.clearInterval(shiftTimerInterval);
      shiftTimerInterval = null;
      state.notifications = [];
      state.liveNotifications = [];
      state.notificationPushEnabled = false;
      renderHome();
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
}

window.addEventListener("online", () => {
  if (auth?.currentUser && document.querySelector("#retry-workspace")) retryWorkspace();
});

document.addEventListener("click", (event) => {
  const advBtn = event.target.closest?.("[data-quick-advance]");
  if (!advBtn || !state.admin) return;
  state.quickAdvanceUid = advBtn.dataset.quickAdvance;
  state.page = "salary";
  renderWorkspace();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.user && !state.admin && state.profile && appRoot.querySelector(".app-shell")) {
    refreshEmployeeShiftLive({ silent: true });
  }
});

if (!isFirebaseConfigured) renderHome();
