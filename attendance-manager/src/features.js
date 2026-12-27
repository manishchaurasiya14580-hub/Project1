// Zero-cost utility features for Aone Sharma Furniture Attendance.
// Pure browser Web APIs only — no paid services, no external CDNs (CSP 'self' safe).

const safeEscape = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

// 1. Free Haversine Geofencing (no Google Maps API needed)
export function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function evaluateGeofence(location, geofence) {
  if (!geofence?.enabled) return null;
  const gLat = Number(geofence.latitude);
  const gLon = Number(geofence.longitude);
  const radius = Math.max(20, Number(geofence.radiusMeters || 150));
  if (!Number.isFinite(gLat) || !Number.isFinite(gLon)) return null;
  if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    return null;
  }
  const distance = Math.round(haversineMeters(location.latitude, location.longitude, gLat, gLon));
  return {
    distanceMeters: distance,
    inside: distance <= radius,
    radiusMeters: radius,
    label: distance <= radius ? `Inside factory (${distance}m)` : `Outside (${distance}m)`
  };
}

// 2. Free WhatsApp Deep-Link Generator (wa.me — zero API cost)
export function cleanPhoneDigits(value = "") {
  return String(value).replace(/[^\d]/g, "");
}

export function whatsAppUrl(phone = "", text = "") {
  const digits = cleanPhoneDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

// 3. Free Voice Readout (Web Speech API — Hindi / English)
export function speakAttendance(text, language = "en") {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully skip on browsers without speech support
  }
}

// 4. Live Shift Timer Formatter
export function formatDurationHms(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// 5. Factory Holiday Helpers
export function getHolidayMap(settings) {
  const map = new Map();
  const list = Array.isArray(settings?.holidays) ? settings.holidays : [];
  for (const item of list) {
    if (item && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      map.set(item.date, String(item.name || "Holiday").trim() || "Holiday");
    }
  }
  return map;
}

// 6. Work Anniversaries (from joiningDate)
export function getWorkAnniversaries(employees, todayDateKey) {
  const md = todayDateKey.slice(5);
  const currentYear = Number(todayDateKey.slice(0, 4));
  return (employees || [])
    .filter((emp) => emp.active && /^\d{4}-\d{2}-\d{2}$/.test(emp.joiningDate || ""))
    .filter((emp) => emp.joiningDate.slice(5) === md && Number(emp.joiningDate.slice(0, 4)) < currentYear)
    .map((emp) => ({
      ...emp,
      years: currentYear - Number(emp.joiningDate.slice(0, 4))
    }));
}

// 7. Full-Screen 3D Showcase Photo Lightbox
export function openPhotoLightbox({ src, title, copy, waHref }) {
  document.querySelector("#aone-lightbox")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "aone-lightbox";
  dialog.className = "aone-lightbox";
  dialog.innerHTML = `
    <div class="lightbox-card">
      <button type="button" class="modal-close lightbox-close" aria-label="Close">×</button>
      <div class="lightbox-media">
        <img src="${safeEscape(src)}" alt="${safeEscape(title)}">
      </div>
      <div class="lightbox-info">
        <div>
          <span class="eyebrow">AONE SHARMA FURNITURE</span>
          <h2>${safeEscape(title)}</h2>
          <p>${safeEscape(copy)}</p>
        </div>
        <a class="button primary lightbox-wa" href="${safeEscape(waHref)}" target="_blank" rel="noopener noreferrer">Order / Quote on WhatsApp</a>
      </div>
    </div>`;
  document.body.append(dialog);
  dialog.querySelector(".lightbox-close").addEventListener("click", () => {
    dialog.close();
    dialog.remove();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
      dialog.remove();
    }
  });
  dialog.addEventListener("cancel", () => dialog.remove());
  dialog.showModal();
}

// 8. Printable Dual-Face Employee ID Card (Pure HTML/CSS, uses the exact 3D logo + QR)
export function openPrintableIdCard({ employee, shiftName, company = {}, emergencyContact = null }) {
  const popup = window.open("", "_blank", "width=820,height=640");
  if (!popup) return false;
  popup.opener = null;
  const origin = window.location.origin;
  const logoUrl = `${origin}/icons/aone-512.png?v=20261227-2`;
  const qrUrl = `${origin}/aone-sharma-furniture-website-qr.png`;
  const initials = (employee.fullName || "E")
    .split(/\s+/)
    .map((part) => part[0] || "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const companyLine = [company.address, company.phone].filter(Boolean).join(" · ");

  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>ID Card - ${safeEscape(employee.fullName)}</title><style>
    *{box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:32px;background:#edf2f2;color:#14282c;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sheet{display:flex;flex-wrap:wrap;justify-content:center;gap:28px;max-width:760px;margin:auto}
    .card{width:320px;min-height:488px;border-radius:20px;overflow:hidden;background:#fff;border:1px solid #bfd0d2;box-shadow:0 16px 36px rgba(10,34,38,0.16);display:flex;flex-direction:column}
    .front-head{background:linear-gradient(145deg,#0c282e 0%,#14545d 60%,#1c1915 100%);color:#fff;padding:22px 20px 30px;text-align:center;position:relative}
    .front-head::after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,#c88a4b,#f0cfa1,#2fb5ab)}
    .logo{width:68px;height:68px;border-radius:14px;border:2px solid #e6b475;object-fit:cover;box-shadow:0 8px 18px rgba(0,0,0,0.34)}
    .front-head h1{font-size:16px;margin:10px 0 3px;letter-spacing:0.04em}
    .front-head p{font-size:10px;margin:0;color:#f0cfa1;letter-spacing:0.16em;text-transform:uppercase}
    .avatar{width:86px;height:86px;margin:-28px auto 12px;border-radius:50%;background:linear-gradient(145deg,#176d78,#0e3f46);color:#fff;border:4px solid #fff;display:grid;place-items:center;font-size:28px;font-weight:700;position:relative;z-index:2;box-shadow:0 8px 18px rgba(14,63,70,0.22)}
    .front-body{padding:0 22px 20px;text-align:center;flex:1;display:flex;flex-direction:column}
    .emp-name{font-size:20px;font-weight:700;margin:0;color:#0e3036}
    .emp-role{font-size:12px;color:#176d78;font-weight:700;margin:4px 0 16px;text-transform:uppercase;letter-spacing:0.08em}
    .meta{text-align:left;border-top:1px solid #e2ecec;padding-top:12px;display:grid;gap:8px;font-size:12px}
    .meta div{display:flex;justify-content:space-between;gap:10px}
    .meta span{color:#667d81}.meta b{color:#122b30}
    .front-foot{margin-top:auto;padding:12px 16px;background:#f3f7f7;border-top:1px solid #e2ecec;font-size:10px;color:#556b70;text-align:center;font-weight:700;letter-spacing:0.08em}
    .back-head{padding:18px 20px;background:#0e3036;color:#f0cfa1;text-align:center;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase}
    .back-body{padding:22px;display:flex;flex-direction:column;align-items:center;text-align:center;flex:1;gap:14px}
    .qr{width:146px;height:146px;border:1px solid #d4e2e3;border-radius:14px;padding:10px;background:#fff}
    .back-meta{width:100%;text-align:left;background:#f5f9f9;border:1px solid #e1ecec;border-radius:12px;padding:12px;font-size:11px;display:grid;gap:6px}
    .back-meta small{color:#698084;text-transform:uppercase;font-size:9px;letter-spacing:0.1em}
    .sign{margin-top:auto;width:100%;padding-top:26px;border-top:1px dashed #9fb2b5;font-size:11px;color:#53696e}
    .print-bar{text-align:center;margin-top:24px}
    .print-bar button{padding:10px 22px;border:0;border-radius:10px;background:#176d78;color:#fff;font-size:13px;font-weight:700;cursor:pointer}
    @media print{body{background:#fff;padding:12px}.card{box-shadow:none;page-break-inside:avoid}.print-bar{display:none}}
  </style></head><body>
    <main class="sheet">
      <section class="card">
        <div class="front-head">
          <img class="logo" src="${logoUrl}" alt="Aone Sharma Furniture">
          <h1>AONE SHARMA FURNITURE</h1>
          <p>Official Staff Identity Card</p>
        </div>
        <div class="avatar">${safeEscape(initials)}</div>
        <div class="front-body">
          <h2 class="emp-name">${safeEscape(employee.fullName || "Employee")}</h2>
          <p class="emp-role">${safeEscape(employee.designation || "Employee")}</p>
          <div class="meta">
            <div><span>Employee ID</span><b>${safeEscape(employee.employeeId || "—")}</b></div>
            <div><span>Department</span><b>${safeEscape(employee.department || "—")}</b></div>
            <div><span>Shift</span><b>${safeEscape(shiftName || "—")}</b></div>
            <div><span>Joining Date</span><b>${safeEscape(employee.joiningDate || "—")}</b></div>
            <div><span>Status</span><b>${employee.active ? "Active" : "Inactive"}</b></div>
          </div>
        </div>
        <div class="front-foot">EMPLOYEE ID: ${safeEscape(employee.employeeId || "—")}</div>
      </section>
      <section class="card">
        <div class="back-head">Scan For Attendance Portal</div>
        <div class="back-body">
          <img class="qr" src="${qrUrl}" alt="Attendance Portal QR">
          <p style="font-size:11px;color:#546a6f;margin:0;line-height:1.5">Scan this QR code to open the Aone Sharma Furniture Attendance Portal and sign in securely.</p>
          <div class="back-meta">
            <small>Emergency Contact</small>
            <b>${safeEscape(emergencyContact?.name || "Contact HR / Admin")}</b>
            <span>${safeEscape(emergencyContact?.phone || company.phone || "—")}${emergencyContact?.relationship ? ` (${safeEscape(emergencyContact.relationship)})` : ""}</span>
          </div>
          ${companyLine ? `<div class="back-meta"><small>Factory Address &amp; Contact</small><span>${safeEscape(companyLine)}</span></div>` : ""}
          <div class="sign">Authorized Signatory · ${safeEscape(company.signatory || "Aone Sharma Furniture")}</div>
        </div>
      </section>
    </main>
    <div class="print-bar"><button onclick="window.print()">Print / Save PDF</button></div>
  </body></html>`);
  popup.document.close();
  popup.focus();
  return true;
}
