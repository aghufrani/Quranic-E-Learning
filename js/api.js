// Serverless Google Apps Script (GAS) connector
// Automatically syncs with Google Drive + Sheets when gasUrl is configured;
// otherwise operates smoothly in offline/local prototype mode.

import { getState, updateState } from "./store.js";

export function isGasConnected() {
  return Boolean(getState().gasUrl && getState().gasUrl.trim().startsWith("https://"));
}

async function gasRequest(action, payload = null) {
  const { gasUrl } = getState();
  if (!gasUrl || !gasUrl.trim()) {
    return { ok: true, mode: "local" };
  }

  const url = payload ? gasUrl.trim() : `${gasUrl.trim()}?action=${encodeURIComponent(action)}`;
  const options = payload
    ? {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // avoids CORS preflight on GAS
        body: JSON.stringify({ action, ...payload }),
      }
    : { method: "GET" };

  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function testGasConnection(urlToTest) {
  const res = await fetch(`${urlToTest.trim()}?action=ping`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function syncBooksFromDrive() {
  if (!isGasConnected()) {
    return { ok: true, local: true, count: getState().books.length };
  }
  const data = await gasRequest("listBooks");
  if (data.ok && Array.isArray(data.books)) {
    updateState((s) => {
      data.books.forEach((b) => {
        const existing = s.books.find((x) => x.driveFileId === b.driveFileId);
        if (!existing) {
          s.books.push({
            id: `book_${b.driveFileId.slice(0, 8)}`,
            driveFileId: b.driveFileId,
            title: b.name.replace(/\.pdf$/i, ""),
            fileName: b.name,
            category: b.name.toLowerCase().includes("quran") ? "both" : "tahsin",
            size: b.sizeFormatted || "-",
            totalPages: 1,
            demoPages: [],
          });
        }
      });
    });
  }
  return data;
}

export async function saveAnnotationToDrive(studentId, bookId, page, pageData) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveAnnotation", { studentId, bookId, page, data: pageData });
  } catch (err) {
    console.warn("Background GAS annotation sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function saveSessionToDrive(sessionObj) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveSession", { session: sessionObj });
  } catch (err) {
    console.warn("Background GAS session sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function uploadAudioToDrive(studentId, fileName, audioDataUrl) {
  if (!isGasConnected()) return { ok: true, local: true, audioDataUrl };
  try {
    return await gasRequest("uploadAudio", { studentId, fileName, base64DataUrl: audioDataUrl });
  } catch (err) {
    console.warn("Background GAS audio upload failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function uploadProofImageToDrive(studentId, fileName, imageDataUrl) {
  if (!isGasConnected()) return { ok: true, local: true, imageDataUrl };
  try {
    return await gasRequest("uploadProof", { studentId, fileName, base64DataUrl: imageDataUrl });
  } catch (err) {
    console.warn("Background GAS proof image upload failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function saveTemplateToDrive(templateObj) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveTemplate", { template: templateObj });
  } catch (err) {
    console.warn("Background GAS template sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function saveTajwidProgressToDrive(studentId, progressObj) {
  if (!isGasConnected()) return { ok: true, local: true };
  try {
    return await gasRequest("saveTajwidProgress", { studentId, progress: progressObj });
  } catch (err) {
    console.warn("Background GAS tajwid sync failed:", err);
    return { ok: false, error: err.message };
  }
}

export async function fetchPdfBase64FromDrive(driveFileId) {
  if (!isGasConnected()) return null;
  const data = await gasRequest(`getBookPdf&fileId=${encodeURIComponent(driveFileId)}`);
  if (data.ok && data.base64) return data.base64;
  return null;
}
