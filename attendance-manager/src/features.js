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
  const radius = Math.max(20, Number(geofence.radiusMeters || 300));
  if (!Number.isFinite(gLat) || !Number.isFinite(gLon)) return null;
  if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    return null;
  }
  const distance = Math.round(haversineMeters(location.latitude, location.longitude, gLat, gLon));
  const rawAcc = Number(location.accuracyMeters || 0);
  const accuracySlack = Number.isFinite(rawAcc) && rawAcc > 0 ? Math.min(150, Math.round(rawAcc)) : 0;
  const effectiveDistance = Math.max(0, distance - accuracySlack);
  const inside = effectiveDistance <= radius;
  const accTag = accuracySlack > 0 ? ` · ±${Math.round(rawAcc)}m` : "";
  return {
    distanceMeters: distance,
    effectiveDistanceMeters: effectiveDistance,
    accuracyMeters: Math.round(rawAcc),
    inside,
    radiusMeters: radius,
    label: inside ? `Inside factory (${distance}m${accTag})` : `Outside (${distance}m${accTag})`
  };
}

// 2. Free WhatsApp Deep-Link Generator (wa.me — zero API cost)
const DEFAULT_DISPLAY_PHONE = "+91 85272 60291";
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
      <button type="button" class="modal-close lightbox-close" aria-label="Close"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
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

// 8. In-Page Dual-Face Employee ID Card Modal (Zero popups, CSP-safe Print/PDF + Instant PNG Download)
function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    if (/^https:\/\//i.test(src)) {
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCircleCover(ctx, img, cx, cy, radius) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return false;
  const size = Math.min(sw, sh);
  const sx = (sw - size) / 2;
  const sy = (sh - size) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, sx, sy, size, size, cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
  return true;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function downloadIdCardPng({ employee, shiftName, company, emergencyContact, logoUrl, qrUrl, language = "en" }) {
  const hi = language === "hi";
  const width = 1480;
  const height = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Clean background
  ctx.fillStyle = "#edf2f2";
  ctx.fillRect(0, 0, width, height);

  const photoUrl = employee.photoURL || "";
  const [logoImg, qrImg, photoImg] = await Promise.all([loadImg(logoUrl), loadImg(qrUrl), loadImg(photoUrl)]);
  const cardW = 640;
  const cardH = 976;
  const topY = 52;
  const frontX = 76;
  const backX = 764;
  const initials = (employee.fullName || "E")
    .split(/\s+/)
    .map((part) => part[0] || "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const phoneDisplay = company.phone || DEFAULT_DISPLAY_PHONE;
  const companyLine = [company.address, phoneDisplay].filter(Boolean).join(" · ");

  // Helper to paint card shell with shadow
  const paintShell = (x) => {
    ctx.save();
    ctx.shadowColor = "rgba(10,34,38,0.18)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, x, topY, cardW, cardH, 34);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
    drawRoundedRect(ctx, x, topY, cardW, cardH, 34);
    ctx.strokeStyle = "#bfd0d2";
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  // --- FRONT CARD ---
  paintShell(frontX);
  ctx.save();
  drawRoundedRect(ctx, frontX, topY, cardW, cardH, 34);
  ctx.clip();

  const headGrad = ctx.createLinearGradient(frontX, topY, frontX + cardW, topY + 290);
  headGrad.addColorStop(0, "#0c282e");
  headGrad.addColorStop(0.6, "#14545d");
  headGrad.addColorStop(1, "#1c1915");
  ctx.fillStyle = headGrad;
  ctx.fillRect(frontX, topY, cardW, 300);

  const barGrad = ctx.createLinearGradient(frontX, 0, frontX + cardW, 0);
  barGrad.addColorStop(0, "#c88a4b");
  barGrad.addColorStop(0.5, "#f0cfa1");
  barGrad.addColorStop(1, "#2fb5ab");
  ctx.fillStyle = barGrad;
  ctx.fillRect(frontX, topY + 294, cardW, 8);

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, frontX + cardW / 2 - 58, topY + 34, 116, 116, 22);
    ctx.clip();
    ctx.drawImage(logoImg, frontX + cardW / 2 - 58, topY + 34, 116, 116);
    ctx.restore();
    drawRoundedRect(ctx, frontX + cardW / 2 - 58, topY + 34, 116, 116, 22);
    ctx.strokeStyle = "#e6b475";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px Arial, sans-serif";
  ctx.fillText(hi ? "एवन शर्मा फर्नीचर" : "AONE SHARMA FURNITURE", frontX + cardW / 2, topY + 194);
  ctx.fillStyle = "#f0cfa1";
  ctx.font = "bold 17px Arial, sans-serif";
  ctx.fillText(hi ? "आधिकारिक कर्मचारी पहचान पत्र" : "OFFICIAL STAFF IDENTITY CARD", frontX + cardW / 2, topY + 226);

  // Avatar circle overlapping header (real Gmail/Admin photo with initials fallback)
  const avX = frontX + cardW / 2;
  const avY = topY + 318;
  ctx.beginPath();
  ctx.arc(avX, avY, 76, 0, Math.PI * 2);
  const avGrad = ctx.createLinearGradient(avX - 70, avY - 70, avX + 70, avY + 70);
  avGrad.addColorStop(0, "#176d78");
  avGrad.addColorStop(1, "#0e3f46");
  ctx.fillStyle = avGrad;
  ctx.fill();
  const drewPhoto = photoImg ? drawCircleCover(ctx, photoImg, avX, avY, 72) : false;
  if (!drewPhoto) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 48px Arial, sans-serif";
    ctx.fillText(initials, avX, avY + 17);
  }
  ctx.beginPath();
  ctx.arc(avX, avY, 76, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  ctx.fillStyle = "#0e3036";
  ctx.font = "bold 36px Arial, sans-serif";
  ctx.fillText(String(employee.fullName || "Employee").slice(0, 26), avX, topY + 448);
  ctx.fillStyle = "#176d78";
  ctx.font = "bold 21px Arial, sans-serif";
  ctx.fillText(String(employee.designation || "Employee").toUpperCase(), avX, topY + 486);

  const metaRows = [
    ["Employee ID", employee.employeeId || "—"],
    ["Department", employee.department || "—"],
    ["Shift", shiftName || "—"],
    ["Joining Date", employee.joiningDate || "—"],
    ["Status", employee.active ? "Active" : "Inactive"]
  ];
  let rowY = topY + 558;
  ctx.strokeStyle = "#e2ecec";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(frontX + 48, topY + 516);
  ctx.lineTo(frontX + cardW - 48, topY + 516);
  ctx.stroke();

  for (const [k, v] of metaRows) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#667d81";
    ctx.font = "22px Arial, sans-serif";
    ctx.fillText(k, frontX + 52, rowY);
    ctx.textAlign = "right";
    ctx.fillStyle = "#122b30";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText(String(v).slice(0, 24), frontX + cardW - 52, rowY);
    rowY += 62;
  }

  // Front footer strip
  ctx.fillStyle = "#f3f7f7";
  ctx.fillRect(frontX, topY + cardH - 84, cardW, 84);
  ctx.strokeStyle = "#e2ecec";
  ctx.beginPath();
  ctx.moveTo(frontX, topY + cardH - 84);
  ctx.lineTo(frontX + cardW, topY + cardH - 84);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#176d78";
  ctx.font = "bold 20px Arial, sans-serif";
  ctx.fillText(`EMPLOYEE ID: ${employee.employeeId || "—"}`, avX, topY + cardH - 34);
  ctx.restore();

  // --- BACK CARD ---
  paintShell(backX);
  ctx.save();
  drawRoundedRect(ctx, backX, topY, cardW, cardH, 34);
  ctx.clip();

  ctx.fillStyle = "#0e3036";
  ctx.fillRect(backX, topY, cardW, 108);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f0cfa1";
  ctx.font = "bold 22px Arial, sans-serif";
  ctx.fillText("SCAN FOR ATTENDANCE PORTAL", backX + cardW / 2, topY + 62);

  if (qrImg) {
    drawRoundedRect(ctx, backX + cardW / 2 - 146, topY + 150, 292, 292, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#d4e2e3";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.drawImage(qrImg, backX + cardW / 2 - 126, topY + 170, 252, 252);
  }

  ctx.fillStyle = "#546a6f";
  ctx.font = "20px Arial, sans-serif";
  ctx.fillText(hi ? "एवन शर्मा फर्नीचर अटेंडेंस खोलने के लिए स्कैन करें" : "Scan to open Aone Sharma Furniture Attendance", backX + cardW / 2, topY + 492);
  ctx.fillText(hi ? "और अपने खाते से सुरक्षित साइन इन करें।" : "and sign in securely with your account.", backX + cardW / 2, topY + 522);

  // Emergency box
  drawRoundedRect(ctx, backX + 48, topY + 564, cardW - 96, 134, 18);
  ctx.fillStyle = "#f5f9f9";
  ctx.fill();
  ctx.strokeStyle = "#dce8e9";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#698084";
  ctx.font = "bold 16px Arial, sans-serif";
  ctx.fillText(hi ? "आपातकालीन और सपोर्ट संपर्क" : "EMERGENCY & SUPPORT CONTACT", backX + 76, topY + 602);
  ctx.fillStyle = "#122b30";
  ctx.font = "bold 24px Arial, sans-serif";
  ctx.fillText(String(emergencyContact?.name || (hi ? "एवन शर्मा फर्नीचर सपोर्ट" : "Aone Sharma Furniture Support")).slice(0, 32), backX + 76, topY + 640);
  ctx.fillStyle = "#176d78";
  ctx.font = "21px Arial, sans-serif";
  const emPhone = emergencyContact?.phone || phoneDisplay;
  ctx.fillText(`${emPhone}${emergencyContact?.relationship ? ` (${emergencyContact.relationship})` : ""}`, backX + 76, topY + 674);

  if (companyLine) {
    drawRoundedRect(ctx, backX + 48, topY + 720, cardW - 96, 94, 18);
    ctx.fillStyle = "#f5f9f9";
    ctx.fill();
    ctx.strokeStyle = "#dce8e9";
    ctx.stroke();
    ctx.fillStyle = "#698084";
    ctx.font = "bold 16px Arial, sans-serif";
    ctx.fillText(hi ? "फ़ैक्टरी संपर्क" : "FACTORY CONTACT", backX + 76, topY + 754);
    ctx.fillStyle = "#365055";
    ctx.font = "19px Arial, sans-serif";
    ctx.fillText(companyLine.slice(0, 44), backX + 76, topY + 790);
  }

  ctx.strokeStyle = "#8fa5a9";
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(backX + 76, topY + cardH - 94);
  ctx.lineTo(backX + cardW - 76, topY + cardH - 94);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  ctx.fillStyle = "#53696e";
  ctx.font = "bold 18px Arial, sans-serif";
  ctx.fillText(hi ? `अधिकृत हस्ताक्षरकर्ता · ${company.signatory || "एवन शर्मा फर्नीचर"}` : `Authorized Signatory · ${company.signatory || "Aone Sharma Furniture"}`, backX + cardW / 2, topY + cardH - 56);
  ctx.restore();

  const fileSlug = String(employee.employeeId || employee.fullName || "staff").replace(/[^A-Za-z0-9_-]+/g, "-");
  let blob = null;
  try {
    blob = await new Promise((resolve, reject) => {
      try {
        canvas.toBlob((result) => resolve(result), "image/png");
      } catch (err) {
        reject(err);
      }
    });
  } catch {
    // If remote image tainted the canvas, retry cleanly without the external photo.
    if (employee.photoURL && /^https:\/\//i.test(employee.photoURL)) {
      return downloadIdCardPng({
        employee: { ...employee, photoURL: "" },
        shiftName, company, emergencyContact, logoUrl, qrUrl, language
      });
    }
  }
  if (!blob) {
    if (employee.photoURL && /^https:\/\//i.test(employee.photoURL)) {
      return downloadIdCardPng({
        employee: { ...employee, photoURL: "" },
        shiftName, company, emergencyContact, logoUrl, qrUrl, language
      });
    }
    throw new Error("Could not generate ID card image.");
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Aone-ID-Card-${fileSlug}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openPrintableIdCard({ employee, shiftName, company = {}, emergencyContact = null, language = "en" }) {
  const hi = language === "hi";
  document.querySelector("#aone-id-card-dialog")?.remove();
  const origin = window.location.origin;
  const logoUrl = `${origin}/icons/aone-512.png?v=20261227-2`;
  const qrUrl = `${origin}/aone-sharma-furniture-website-qr.png`;
  const initials = (employee.fullName || "E")
    .split(/\s+/)
    .map((part) => part[0] || "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const phoneDisplay = company.phone || DEFAULT_DISPLAY_PHONE;
  const companyLine = [company.address, phoneDisplay].filter(Boolean).join(" · ");

  const validPhoto = /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(employee.photoURL || "")
    ? employee.photoURL
    : "";
  const dialog = document.createElement("dialog");
  dialog.id = "aone-id-card-dialog";
  dialog.className = "aone-id-dialog";
  dialog.innerHTML = `
    <div class="id-modal-shell">
      <div class="id-modal-bar">
        <div>
          <span class="eyebrow">OFFICIAL STAFF ID CARD</span>
          <h2>${safeEscape(employee.fullName || "Employee")}</h2>
        </div>
        <div class="id-modal-actions">
          <button type="button" class="button outline" id="id-download-png">Download PNG</button>
          <button type="button" class="button primary" id="id-print-btn">Print / Save PDF</button>
          <button type="button" class="modal-close id-close-btn" aria-label="Close"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
        </div>
      </div>
      <div class="id-sheet-print" id="id-sheet-print">
        <section class="id-card-face">
          <div class="id-front-head">
            <img class="id-logo" src="${logoUrl}" alt="Aone Sharma Furniture">
            <h3>AONE SHARMA FURNITURE</h3>
            <p>Official Staff Identity Card</p>
          </div>
          <div class="id-avatar">${validPhoto ? `<img class="id-avatar-img" src="${safeEscape(validPhoto)}" alt="${safeEscape(employee.fullName || "Employee")}" referrerpolicy="no-referrer">` : safeEscape(initials)}</div>
          <div class="id-front-body">
            <h4>${safeEscape(employee.fullName || "Employee")}</h4>
            <p class="id-role">${safeEscape(employee.designation || "Employee")}</p>
            <div class="id-meta">
              <div><span>Employee ID</span><b>${safeEscape(employee.employeeId || "—")}</b></div>
              <div><span>Department</span><b>${safeEscape(employee.department || "—")}</b></div>
              <div><span>Shift</span><b>${safeEscape(shiftName || "—")}</b></div>
              <div><span>Joining Date</span><b>${safeEscape(employee.joiningDate || "—")}</b></div>
              <div><span>Status</span><b>${employee.active ? "Active" : "Inactive"}</b></div>
            </div>
          </div>
          <div class="id-front-foot">EMPLOYEE ID: ${safeEscape(employee.employeeId || "—")}</div>
        </section>
        <section class="id-card-face">
          <div class="id-back-head">Scan For Attendance Portal</div>
          <div class="id-back-body">
            <img class="id-qr" src="${qrUrl}" alt="Attendance Portal QR">
            <p class="id-back-note">Scan this QR code to open the Aone Sharma Furniture Attendance Portal and sign in securely.</p>
            <div class="id-back-meta">
              <small>Emergency &amp; Support Contact</small>
              <b>${safeEscape(emergencyContact?.name || "Aone Sharma Furniture Support")}</b>
              <span>${safeEscape(emergencyContact?.phone || phoneDisplay)}${emergencyContact?.relationship ? ` (${safeEscape(emergencyContact.relationship)})` : ""}</span>
            </div>
            ${companyLine ? `<div class="id-back-meta"><small>Factory Contact</small><span>${safeEscape(companyLine)}</span></div>` : ""}
            <div class="id-sign">Authorized Signatory · ${safeEscape(company.signatory || "Aone Sharma Furniture")}</div>
          </div>
        </section>
      </div>
    </div>`;

  document.body.append(dialog);
  const closeDialog = () => {
    document.body.classList.remove("printing-id-card");
    dialog.close();
    dialog.remove();
  };
  const avatarImg = dialog.querySelector(".id-avatar-img");
  avatarImg?.addEventListener("error", () => {
    const parent = avatarImg.parentElement;
    if (parent) parent.textContent = initials;
  });
  dialog.querySelector(".id-close-btn").addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });
  dialog.addEventListener("cancel", () => {
    document.body.classList.remove("printing-id-card");
    dialog.remove();
  });
  dialog.querySelector("#id-print-btn").addEventListener("click", () => {
    document.body.classList.add("printing-id-card");
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => document.body.classList.remove("printing-id-card"), 400);
    }, 60);
  });
  dialog.querySelector("#id-download-png").addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = hi ? "बन रहा है…" : "Generating…";
    let failed = false;
    dialog.querySelector(".id-error-note")?.remove();
    try {
      await downloadIdCardPng({ employee, shiftName, company, emergencyContact, logoUrl, qrUrl, language });
    } catch {
      failed = true;
      btn.textContent = hi ? "डाउनलोड विफल — फिर कोशिश करें" : "Download failed — retry";
      const note = document.createElement("p");
      note.className = "id-error-note";
      note.setAttribute("role", "alert");
      note.textContent = hi ? "PNG एक्सपोर्ट नहीं हो सका। प्रिंट / PDF सेव करें या दोबारा कोशिश करें।" : "Could not export PNG. Try Print / Save PDF or retry.";
      dialog.querySelector(".id-modal-shell")?.append(note);
    } finally {
      window.setTimeout(() => {
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = orig;
        }
      }, failed ? 2600 : 900);
    }
  });
  dialog.showModal();
  return true;
}

// 7. Live Front-Camera Selfie Verification (free, zero Storage cost — compressed JPEG watermark)
export function captureLiveSelfie({ employeeName = "", language = "en" } = {}) {
  const hi = language === "hi";
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error(hi
      ? "इस ब्राउज़र में लाइव कैमरा समर्थित नहीं है। Chrome/Safari में HTTPS से खोलें।"
      : "Live camera is not supported in this browser. Open this site in Chrome or Safari over HTTPS."));
  }
  document.querySelector("#aone-selfie-dialog")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "aone-selfie-dialog";
  dialog.className = "aone-selfie-dialog";
  dialog.innerHTML = `
    <div class="selfie-modal-shell">
      <div class="selfie-modal-head">
        <div>
          <span class="eyebrow">${hi ? "लाइव सेल्फ़ी सत्यापन" : "LIVE SELFIE VERIFICATION"}</span>
          <h2>${hi ? "चेक-इन से पहले सेल्फ़ी लें" : "Take a live selfie to check in"}</h2>
        </div>
        <button type="button" class="modal-close" data-selfie-cancel aria-label="${hi ? "बंद करें" : "Close"}">
          <svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <p class="selfie-modal-copy">${hi
        ? "फ़्रॉड और प्रॉक्सी उपस्थिति रोकने के लिए केवल लाइव फ़्रंट कैमरा सेल्फ़ी मान्य है (गैलरी फ़ोटो अनुमति नहीं)।"
        : "Only a live front-camera selfie is accepted to prevent proxy attendance. Gallery uploads are disabled."}</p>
      <div class="selfie-stage">
        <video id="selfie-video" autoplay playsinline muted></video>
        <img id="selfie-preview" alt="${hi ? "कैप्चर की गई सेल्फ़ी" : "Captured selfie"}" hidden>
        <div class="selfie-face-guide" aria-hidden="true"></div>
        <div class="selfie-stage-status" id="selfie-stage-status">${hi ? "कैमरा शुरू हो रहा है…" : "Starting front camera…"}</div>
      </div>
      <p class="selfie-error" id="selfie-error" role="alert" hidden></p>
      <div class="selfie-actions">
        <button type="button" class="button outline" data-selfie-cancel>${hi ? "रद्द करें" : "Cancel"}</button>
        <button type="button" class="button outline" id="selfie-retake" hidden>${hi ? "दोबारा लें" : "Retake"}</button>
        <button type="button" class="button primary" id="selfie-capture" disabled>${hi ? "सेल्फ़ी लें" : "Capture Selfie"}</button>
        <button type="button" class="button primary" id="selfie-confirm" hidden>${hi ? "पुष्टि करें और चेक-इन करें" : "Confirm & Check In"}</button>
      </div>
    </div>`;
  document.body.append(dialog);

  const video = dialog.querySelector("#selfie-video");
  const preview = dialog.querySelector("#selfie-preview");
  const guide = dialog.querySelector(".selfie-face-guide");
  const statusEl = dialog.querySelector("#selfie-stage-status");
  const errorEl = dialog.querySelector("#selfie-error");
  const captureBtn = dialog.querySelector("#selfie-capture");
  const retakeBtn = dialog.querySelector("#selfie-retake");
  const confirmBtn = dialog.querySelector("#selfie-confirm");

  let stream = null;
  let capturedDataUrl = "";
  let settled = false;

  const stopCamera = () => {
    if (stream) {
      for (const track of stream.getTracks()) {
        try { track.stop(); } catch {}
      }
      stream = null;
    }
    if (video) video.srcObject = null;
  };

  return new Promise((resolve, reject) => {
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      stopCamera();
      try { dialog.close(); } catch {}
      dialog.remove();
      if (ok) resolve(value);
      else reject(value);
    };

    const startCamera = async () => {
      errorEl.hidden = true;
      statusEl.hidden = false;
      statusEl.textContent = hi ? "कैमरा शुरू हो रहा है…" : "Starting front camera…";
      captureBtn.disabled = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "user" }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        if (settled) { stopCamera(); return; }
        video.srcObject = stream;
        await video.play();
        statusEl.hidden = true;
        captureBtn.disabled = false;
      } catch (err) {
        const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
        const notFound = err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError";
        const msg = denied
          ? (hi ? "कैमरा अनुमति नहीं मिली। ब्राउज़र सेटिंग में Camera Allow करें और दोबारा कोशिश करें।" : "Camera permission denied. Allow Camera access in browser settings and try again.")
          : notFound
            ? (hi ? "इस डिवाइस में कैमरा नहीं मिला। Admin से Remote Approval मांगें।" : "No camera found on this device. Request Remote Approval from Admin.")
            : (hi ? "कैमरा चालू नहीं हो सका। कृपया दोबारा कोशिश करें।" : "Could not start the camera. Please try again.");
        statusEl.textContent = msg;
        errorEl.textContent = msg;
        errorEl.hidden = false;
        captureBtn.disabled = true;
      }
    };

    const showCaptured = (dataUrl) => {
      capturedDataUrl = dataUrl;
      preview.src = dataUrl;
      preview.hidden = false;
      video.hidden = true;
      guide.hidden = true;
      statusEl.hidden = true;
      captureBtn.hidden = true;
      retakeBtn.hidden = false;
      confirmBtn.hidden = false;
    };

    captureBtn.addEventListener("click", () => {
      if (!video.videoWidth || !video.videoHeight) return;
      const maxW = 320;
      const scale = Math.min(1, maxW / video.videoWidth);
      const cw = Math.round(video.videoWidth * scale);
      const ch = Math.round(video.videoHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      // Draw mirrored selfie frame
      ctx.save();
      ctx.translate(cw, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, cw, ch);
      ctx.restore();
      // Draw un-mirrored timestamp watermark strip
      const stamp = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
      }).format(new Date());
      const barH = 30;
      ctx.fillStyle = "rgba(10, 32, 36, 0.78)";
      ctx.fillRect(0, ch - barH, cw, barH);
      ctx.fillStyle = "#f0cfa1";
      ctx.font = "bold 11px Arial, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(stamp, 8, ch - barH / 2);
      if (employeeName) {
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "right";
        ctx.fillText(String(employeeName).slice(0, 18), cw - 8, ch - barH / 2);
      }
      let dataUrl = canvas.toDataURL("image/jpeg", 0.62);
      if (dataUrl.length > 85000) dataUrl = canvas.toDataURL("image/jpeg", 0.45);
      if (dataUrl.length > 89000) {
        errorEl.textContent = hi ? "फ़ोटो साइज बड़ा है, दोबारा लें।" : "Selfie was too large, please retake.";
        errorEl.hidden = false;
        return;
      }
      stopCamera();
      showCaptured(dataUrl);
    });

    retakeBtn.addEventListener("click", () => {
      capturedDataUrl = "";
      preview.hidden = true;
      preview.src = "";
      video.hidden = false;
      guide.hidden = false;
      captureBtn.hidden = false;
      retakeBtn.hidden = true;
      confirmBtn.hidden = true;
      startCamera();
    });

    confirmBtn.addEventListener("click", () => {
      if (capturedDataUrl) finish(true, capturedDataUrl);
    });

    dialog.querySelectorAll("[data-selfie-cancel]").forEach((btn) => {
      btn.addEventListener("click", () => finish(false, new Error(hi ? "सेल्फ़ी रद्द — चेक-इन दर्ज नहीं हुआ।" : "Selfie cancelled — check-in was not recorded.")));
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(false, new Error(hi ? "सेल्फ़ी रद्द — चेक-इन दर्ज नहीं हुआ।" : "Selfie cancelled — check-in was not recorded."));
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        finish(false, new Error(hi ? "सेल्फ़ी रद्द — चेक-इन दर्ज नहीं हुआ।" : "Selfie cancelled — check-in was not recorded."));
      }
    });

    dialog.showModal();
    startCamera();
  });
}

export function openSelfieViewer({ src, employeeName = "", dateLabel = "", timeLabel = "", status = "", locationLabel = "", language = "en" }) {
  const hi = language === "hi";
  if (!/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src || "")) return;
  document.querySelector("#aone-selfie-view-dialog")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "aone-selfie-view-dialog";
  dialog.className = "aone-selfie-dialog";
  dialog.innerHTML = `
    <div class="selfie-modal-shell">
      <div class="selfie-modal-head">
        <div>
          <span class="eyebrow">${hi ? "चेक-इन सेल्फ़ी रिकॉर्ड" : "CHECK-IN SELFIE RECORD"}</span>
          <h2>${safeEscape(employeeName || (hi ? "कर्मचारी" : "Employee"))}</h2>
        </div>
        <button type="button" class="modal-close" data-close-viewer aria-label="${hi ? "बंद करें" : "Close"}">
          <svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="selfie-view-frame">
        <img src="${safeEscape(src)}" alt="${safeEscape(employeeName || "Check-in selfie")}">
      </div>
      <div class="selfie-view-meta">
        ${dateLabel ? `<span><b>${hi ? "तिथि:" : "Date:"}</b> ${safeEscape(dateLabel)}</span>` : ""}
        ${timeLabel ? `<span><b>${hi ? "समय:" : "Time:"}</b> ${safeEscape(timeLabel)}</span>` : ""}
        ${status ? `<span><b>${hi ? "स्थिति:" : "Status:"}</b> ${safeEscape(status)}</span>` : ""}
        ${locationLabel ? `<span><b>${hi ? "लोकेशन:" : "Location:"}</b> ${safeEscape(locationLabel)}</span>` : ""}
      </div>
      <div class="selfie-actions">
        <button type="button" class="button primary" data-close-viewer>${hi ? "बंद करें" : "Close"}</button>
      </div>
    </div>`;
  document.body.append(dialog);
  const close = () => { try { dialog.close(); } catch {} dialog.remove(); };
  dialog.querySelectorAll("[data-close-viewer]").forEach((btn) => btn.addEventListener("click", close));
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.showModal();
}
