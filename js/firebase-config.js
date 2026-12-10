/**
 * RichVine College - Firebase Config v5
 * Real-Time Cloud Synchronization, Multi-Tab Persistent Cache & Spark Free-Tier Quota Shield
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-analytics.js";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot,
  writeBatch,
  deleteField
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBUlH62ZDntFFCX965zw45tqhNmnQ17mQQ",
  authDomain: "richvine-4696c.firebaseapp.com",
  projectId: "richvine-4696c",
  storageBucket: "richvine-4696c.firebasestorage.app",
  messagingSenderId: "495473769171",
  appId: "1:495473769171:web:64a0180f71ae33a95db226",
  measurementId: "G-DWD4TR5GMJ"
};

const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

// ── Multi-Tab Persistent IndexedDB Cache (Quota Shield) ───────────────────────
// Firestore caches documents in IndexedDB across tabs and page reloads.
// Unchanged documents are served from local cache with ZERO server reads!
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
  console.log("[RichVine Firebase] Persistent multi-tab IndexedDB cache active ✓ (Quota Shield Active)");
} catch (e) {
  console.warn("[RichVine Firebase] Local cache init note, falling back to standard getFirestore:", e.message);
  db = getFirestore(app);
}

// ─── Window Bridge ─────────────────────────────────────────────────────────
window.RichVineFirebase = {
  ready: false,
  _syncing: false,
  _realtimeActive: false,
  _refreshTimer: null,

  _scheduleRefresh(cb) {
    if (this._refreshTimer) clearTimeout(this._refreshTimer);
    this._refreshTimer = setTimeout(() => {
      this._refreshTimer = null;
      if (typeof cb === "function") cb();
    }, 250);
  },

  _sanitize(obj) {
    if (!obj || typeof obj !== "object") return obj;
    const clean = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null) {
        continue;
      } else if (Array.isArray(v)) {
        clean[k] = v.map(item => (item && typeof item === "object") ? this._sanitize(item) : (item === undefined || item === null ? "" : item));
      } else if (typeof v === "object" && !(v instanceof Date)) {
        clean[k] = this._sanitize(v);
      } else {
        clean[k] = v;
      }
    }
    return clean;
  },

  _sanitizeStudentForCloud(student) {
    const clean = this._sanitize(student);
    delete clean._pendingUpload;
    delete clean._cloudSynced;
    delete clean._localEditedAt;

    clean.id = String(student?.id ?? clean.id ?? "");
    let regNo = String(clean.regNo || clean.id || "RVC-STU").trim().slice(0, 50);
    if (regNo.length < 3) regNo = regNo.padEnd(3, "0");
    clean.regNo = regNo;

    clean.firstName = String(clean.firstName || "Learner").trim().slice(0, 60) || "Learner";
    clean.lastName = String(clean.lastName || "Student").trim().slice(0, 60) || "Student";

    if (!clean.enrolledDate || String(clean.enrolledDate).trim().length < 8) {
      clean.enrolledDate = new Date().toISOString().split("T")[0];
    } else {
      clean.enrolledDate = String(clean.enrolledDate).trim().slice(0, 30);
    }

    if ("gender" in clean && !["Male", "Female", "Other"].includes(clean.gender)) {
      clean.gender = deleteField();
    }
    clean.status = ["Active", "Graduated", "Withdrawn", "Suspended", "Inactive"].includes(clean.status)
      ? clean.status
      : "Active";
    clean.currentClass = String(clean.currentClass || clean.class || "Primary 1").trim().slice(0, 50) || "Primary 1";
    clean.class = clean.currentClass;

    if (!["primary", "junior", "senior"].includes(clean.section)) {
      const sec = window.getSectionByClass ? window.getSectionByClass(clean.currentClass) : null;
      clean.section = sec ? sec.id : "junior";
    }

    const stringLimits = {
      parentName: 100,
      parentPhone: 30,
      parentEmail: 100,
      address: 250,
      dob: 30,
      clearanceStatus: 50,
      clearanceDate: 50,
      examPassId: 50,
      clearanceNote: 250,
      billingSession: 35,
      billingTerm: 35,
      graduatedSession: 35,
      graduatedTerm: 35,
      graduatedClass: 50,
      withdrawnSession: 35,
      withdrawnTerm: 35,
      statusChangedAt: 50,
      statusReason: 250
    };
    for (const [field, maxLen] of Object.entries(stringLimits)) {
      if (field in clean) {
        clean[field] = String(clean[field] ?? "").slice(0, maxLen);
      }
    }

    ["arrears", "openingArrears", "termFee"].forEach(numField => {
      if (numField in clean) {
        const val = Number(clean[numField]);
        clean[numField] = Number.isFinite(val) ? Math.min(100000000, Math.max(0, Math.round(val * 100) / 100)) : 0;
      }
    });

    if (student && (student.nextTermFee === null || student.nextTermFee === "")) {
      clean.nextTermFee = deleteField();
    } else if ("nextTermFee" in clean) {
      const ntf = Number(clean.nextTermFee);
      clean.nextTermFee = Number.isFinite(ntf) ? Math.min(100000000, Math.max(0, Math.round(ntf * 100) / 100)) : deleteField();
    }

    if ("billingStartedAt" in clean) {
      const bs = Number(clean.billingStartedAt);
      if (Number.isFinite(bs) && bs >= 0 && bs <= 9999999999999) clean.billingStartedAt = bs;
      else delete clean.billingStartedAt;
    }

    if (Array.isArray(clean.financialHistory)) {
      clean.financialHistory = clean.financialHistory.slice(-100);
    } else if ("financialHistory" in clean) {
      delete clean.financialHistory;
    }
    ["currentTermUniqueItems", "nextTermUniqueItems"].forEach(listField => {
      if (Array.isArray(clean[listField])) {
        clean[listField] = clean[listField].slice(0, 50);
      } else if (listField in clean) {
        delete clean[listField];
      }
    });

    if ("externalExamOverrides" in clean) {
      if (clean.externalExamOverrides && typeof clean.externalExamOverrides === "object" && !Array.isArray(clean.externalExamOverrides)) {
        const safeMap = {};
        Object.entries(clean.externalExamOverrides).slice(0, 30).forEach(([k, v]) => {
          const num = Number(v);
          if (k && Number.isFinite(num) && (num === -1 || (num >= 0 && num <= 100000000))) {
            safeMap[String(k).slice(0, 50)] = num === -1 ? -1 : Math.round(num * 100) / 100;
          }
        });
        clean.externalExamOverrides = safeMap;
      } else {
        delete clean.externalExamOverrides;
      }
    }

    if (clean.avatar && String(clean.avatar).length > 2900) {
      clean.avatar = deleteField();
    }

    clean.updatedAt = typeof clean.updatedAt === "string" && clean.updatedAt.length <= 50
      ? clean.updatedAt
      : new Date().toISOString();
    return clean;
  },

  _shouldKeepLocalStudent(existing, cloudData) {
    if (!existing) return false;
    if (existing._pendingUpload === true) return true;
    const recentEditAge = Date.now() - (Number(existing._localEditedAt) || 0);
    if (existing._localEditedAt && recentEditAge >= 0 && recentEditAge < 15000) {
      const localTs = Number(existing._localEditedAt) || Date.parse(existing.updatedAt || "") || 0;
      const cloudTs = Number(cloudData?._localEditedAt) || Date.parse(cloudData?.updatedAt || "") || 0;
      if (localTs > 0 && cloudTs > 0 && localTs > cloudTs) return true;
    }
    return false;
  },

  _mergeStudentFromCloud(existing, cloudData) {
    const merged = { ...(existing || {}), ...(cloudData || {}), _cloudSynced: true };
    delete merged._pendingUpload;
    delete merged._localEditedAt;
    if (cloudData && !("nextTermFee" in cloudData)) {
      delete merged.nextTermFee;
    }
    return merged;
  },

  _setSyncStatus(status, text) {
    const badge = document.getElementById("cloud-sync-badge");
    const textEl = document.getElementById("cloud-sync-text");
    const iconEl = badge ? badge.querySelector("i") : null;
    if (!badge || !textEl) return;
    if (status === "synced") {
      badge.style.background = "#f0fdf4";
      badge.style.borderColor = "#bbf7d0";
      badge.style.color = "#166534";
      if (iconEl) iconEl.className = "fas fa-cloud text-emerald-500";
      textEl.textContent = text || "Cloud Synced";
    } else if (status === "syncing") {
      badge.style.background = "#eff6ff";
      badge.style.borderColor = "#bfdbfe";
      badge.style.color = "#1e40af";
      if (iconEl) iconEl.className = "fas fa-sync fa-spin text-sky-500";
      textEl.textContent = text || "Syncing...";
    } else if (status === "offline") {
      badge.style.background = "#fffbeb";
      badge.style.borderColor = "#fde68a";
      badge.style.color = "#92400e";
      if (iconEl) iconEl.className = "fas fa-cloud-rain text-amber-500";
      textEl.textContent = text || "Offline";
    } else {
      badge.style.background = "#fef2f2";
      badge.style.borderColor = "#fecaca";
      badge.style.color = "#991b1b";
      if (iconEl) iconEl.className = "fas fa-exclamation-triangle text-red-500";
      textEl.textContent = text || "Sync Alert";
    }
  },

  // ── Permanent Cloud Tombstone Logger ─────────────────────────────────────
  async recordCloudDeletion(col, id) {
    if (!col || !id) return;
    const tombstoneId = `${col}_${id}`;
    const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
    if (!localDb._tombstones) localDb._tombstones = {};
    localDb._tombstones[id] = Date.now();
    localDb._tombstones[tombstoneId] = Date.now();
    try {
      await setDoc(doc(db, "deletedRecords", tombstoneId), {
        id: tombstoneId,
        col: col,
        targetId: id,
        deletedAt: Date.now()
      }, { merge: true });
      console.log(`[Firebase] Permanent tombstone logged: deletedRecords/${tombstoneId}`);
    } catch (e) {
      console.warn(`[Firebase] Tombstone write note (${col}/${id}):`, e.message);
    }
  },

  // ── Flush Pending Offline Writes (Zero-Read Spark Quota Protection) ───────
  async _flushPendingOfflineChanges() {
    const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
    let changed = false;

    // 1. Process pending offline deletes
    if (Array.isArray(localDb._pendingDeletes) && localDb._pendingDeletes.length > 0) {
      const remaining = [];
      for (const item of localDb._pendingDeletes) {
        try {
          if (item && item.col && item.id) {
            await deleteDoc(doc(db, item.col, item.id));
            await this.recordCloudDeletion(item.col, item.id);
            if (!localDb._tombstones) localDb._tombstones = {};
            localDb._tombstones[item.id] = Date.now();
            changed = true;
          }
        } catch (e) {
          console.warn(`[Firebase] Pending delete note for ${item.col}/${item.id}:`, e.message);
          remaining.push(item);
        }
      }
      localDb._pendingDeletes = remaining;
    }

    // 2. Process pending offline uploads across all collections
    // Also auto-migrate legacy local-only tutorial/loan records that lack _cloudSynced
    const tombstones = localDb._tombstones || {};
    const collections = ["students", "payments", "expenses", "stocks", "stockSales", "stockRestocks", "sessionSnapshots", "staff", "salaries", "staffLoans", "tutorialStudents", "tutorialPayments"];
    for (const colName of collections) {
      const list = Array.isArray(localDb[colName]) ? localDb[colName] : [];
      const isLegacyLocalCol = colName === "tutorialStudents" || colName === "tutorialPayments" || colName === "staffLoans";
      for (const item of list) {
        if (!item || !item.id) continue;
        const needsUpload = item._pendingUpload === true || (isLegacyLocalCol && !item._cloudSynced && !tombstones[item.id] && !tombstones[`${colName}_${item.id}`]);
        if (needsUpload) {
          try {
            if (colName === "students") {
              await this._writeStudentDoc(item);
            } else {
              const clean = this._sanitize(item);
              delete clean._pendingUpload;
              delete clean._cloudSynced;
              delete clean._localEditedAt;
              await setDoc(doc(db, colName, item.id), clean, { merge: true });
            }
            delete item._pendingUpload;
            delete item._localEditedAt;
            item._cloudSynced = true;
            changed = true;
            console.log(`[RichVine Firebase] Flushed offline item to Cloud: ${colName}/${item.id}`);
          } catch (err) {
            console.warn(`[RichVine Firebase] Pending upload failed for ${colName}/${item.id}:`, err.message);
          }
        }
      }
    }

    if (localDb.config && localDb.config._pendingConfigUpload === true) {
      await this.saveSchoolConfig(localDb.config);
    }

    if (changed && window.RichVineDB) {
      window.RichVineDB.save(localDb);
    }
  },

  // ── Two-Way Cloud Synchronization with Free-Tier Protection ───────────────
  async syncWithCloud(force = false, options = {}) {
    if (this._syncing) return { synced: false, inProgress: true };
    const now = Date.now();
    const lastSync = Number(localStorage.getItem("richvine_last_cloud_sync") || 0);

    // Free Spark Plan Quota Shield:
    // When real-time listeners are active, full collection scans via getDocs are completely disabled
    // unless explicitly forced by the admin (e.g. clicking the cloud sync or audit button).
    if (!force && this._realtimeActive) {
      this._syncing = true;
      try {
        await this._flushPendingOfflineChanges();
        this._setSyncStatus("synced", "Cloud Synced");
        return { synced: true, flushedOnly: true };
      } catch (err) {
        console.warn("[RichVine Firebase] Offline flush note:", err.message);
        return { synced: false, error: err.message };
      } finally {
        this._syncing = false;
      }
    }

    // Rate-limit automatic forced full scans to at most once every 30 seconds;
    // explicit user clicks bypass throttle since this._syncing already prevents concurrent runs.
    if (force && !(options && options.userInitiated) && lastSync && (now - lastSync < 30 * 1000)) {
      console.log("[RichVine Firebase] Quota shield: Auto sync throttled (< 30s since last scan).");
      return { synced: true, throttled: true };
    }

    // Rate-limit unforced full scans when realtime is not yet active to 15 minutes
    if (!force && lastSync && (now - lastSync < 15 * 60 * 1000)) {
      console.log("[RichVine Firebase] Quota shield active: Full scan throttled. Local cache active.");
      return { synced: true, throttled: true };
    }

    this._syncing = true;
    this._setSyncStatus("syncing", "Syncing Cloud...");

    try {
      const collections = ["students", "payments", "expenses", "stocks", "stockSales", "stockRestocks", "sessionSnapshots", "staff", "salaries", "staffLoans", "tutorialStudents", "tutorialPayments"];
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      let changed = false;

      if (!localDb._tombstones) localDb._tombstones = {};

      // 1. Process explicit user-initiated pending deletes (from offline actions)
      await this._flushPendingOfflineChanges();

      // 2. Fetch all Tombstones from Cloud (ensures deletions on other devices are respected)
      const cloudTombstoneSet = new Set();
      try {
        const delSnap = await getDocs(collection(db, "deletedRecords"));
        if (!delSnap.empty) {
          for (const docSnap of delSnap.docs) {
            const d = docSnap.data();
            if (d && d.targetId) {
              cloudTombstoneSet.add(d.targetId);
              cloudTombstoneSet.add(`${d.col || ''}_${d.targetId}`);
              localDb._tombstones[d.targetId] = d.deletedAt || Date.now();
            }
            cloudTombstoneSet.add(docSnap.id);
          }
        }
      } catch (delErr) {
        console.warn("[RichVine Firebase] Notice reading deletedRecords:", delErr.message);
      }

      // Heal any false local-only tombstones created when tutorialStudents/tutorialPayments/staffLoans
      // had not yet been uploaded to Firestore (only keep tombstones verified in Cloud deletedRecords)
      for (const tKey of Object.keys(localDb._tombstones)) {
        const isTutorialOrLoan = /^(RVC-TUT-|PAY-TUT-|TUT-|LOAN-|tutorialStudents_|tutorialPayments_|staffLoans_)/.test(tKey);
        if (isTutorialOrLoan && !cloudTombstoneSet.has(tKey) && !cloudTombstoneSet.has(`tutorialStudents_${tKey}`) && !cloudTombstoneSet.has(`tutorialPayments_${tKey}`) && !cloudTombstoneSet.has(`staffLoans_${tKey}`)) {
          delete localDb._tombstones[tKey];
          changed = true;
        }
      }

      const tombstoneSet = new Set([
        ...Object.keys(localDb._tombstones || {}),
        ...cloudTombstoneSet
      ]);

      // 3. Two-Way Collection Reconciliation (Only on forced full scan)
      for (const colName of collections) {
        try {
          const snap = await getDocs(collection(db, colName));
          const cloudDocsMap = new Map();

          if (!snap.empty) {
            for (const docSnap of snap.docs) {
              // Ignore any document that has already been registered as deleted
              if (tombstoneSet.has(docSnap.id) || tombstoneSet.has(`${colName}_${docSnap.id}`)) {
                try { await deleteDoc(doc(db, colName, docSnap.id)); } catch (_) {}
                continue;
              }
              cloudDocsMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
            }
          }

          if (!localDb[colName]) localDb[colName] = [];
          const currentLocal = Array.isArray(localDb[colName]) ? localDb[colName] : [];
          const reconciledLocal = [];
          const seenIds = new Set();

          // A. Process existing local records:
          for (const item of currentLocal) {
            if (!item || !item.id || seenIds.has(item.id)) continue;

            if (tombstoneSet.has(item.id) || tombstoneSet.has(`${colName}_${item.id}`)) {
              changed = true;
              continue;
            }

            seenIds.add(item.id);

            if (cloudDocsMap.has(item.id)) {
              const cloudData = cloudDocsMap.get(item.id);
              const localTs = Number(item._localEditedAt) || Date.parse(item.updatedAt || "") || 0;
              const cloudTs = Number(cloudData._localEditedAt) || Date.parse(cloudData.updatedAt || "") || 0;
              const localIsNewer = colName === "students"
                ? this._shouldKeepLocalStudent(item, cloudData)
                : (item._pendingUpload === true || (localTs > 0 && cloudTs > 0 && localTs > cloudTs));

              if (localIsNewer) {
                reconciledLocal.push(item);
                try {
                  if (colName === "students") {
                    await this._writeStudentDoc(item);
                  } else {
                    const clean = this._sanitize(item);
                    delete clean._pendingUpload;
                    delete clean._cloudSynced;
                    delete clean._localEditedAt;
                    await setDoc(doc(db, colName, item.id), clean, { merge: true });
                  }
                  delete item._pendingUpload;
                  delete item._localEditedAt;
                  item._cloudSynced = true;
                  changed = true;
                } catch (upErr) {
                  item._pendingUpload = true;
                }
              } else {
                if (colName === "payments" && window.RichVineDB?.getPaymentBreakdown) {
                  const b = window.RichVineDB.getPaymentBreakdown(cloudData);
                  cloudData.termFeePaid = b.termFeePaid;
                  cloudData.arrearsDeducted = b.arrearsRecovered;
                  cloudData.otherFeesPaid = b.otherFeesPaid;
                }
                const mergedDoc = colName === "students"
                  ? this._mergeStudentFromCloud(item, cloudData)
                  : { ...item, ...cloudData, _cloudSynced: true };
                reconciledLocal.push(mergedDoc);
                changed = true;
              }
              cloudDocsMap.delete(item.id);
            } else {
              // Non-tombstoned local record not yet in Firestore: keep it intact and upload to Cloud
              // (never destructively wipe un-deleted local records when a Firestore collection is empty or stale)
              reconciledLocal.push(item);
              try {
                if (colName === "students") {
                  await this._writeStudentDoc(item);
                } else {
                  const clean = this._sanitize(item);
                  delete clean._pendingUpload;
                  delete clean._cloudSynced;
                  delete clean._localEditedAt;
                  await setDoc(doc(db, colName, item.id), clean, { merge: true });
                }
                delete item._pendingUpload;
                delete item._localEditedAt;
                item._cloudSynced = true;
                console.log(`[RichVine Firebase] Uploaded local record to Cloud: ${colName}/${item.id}`);
                changed = true;
              } catch (upErr) {
                item._pendingUpload = true;
                console.warn(`[RichVine Firebase] Queued local record for Cloud retry (${colName}/${item.id}):`, upErr.message);
              }
            }
          }

          // B. Add new Cloud records not yet in local storage:
          for (const [cId, cloudData] of cloudDocsMap.entries()) {
            if (seenIds.has(cId) || tombstoneSet.has(cId) || tombstoneSet.has(`${colName}_${cId}`)) continue;
            seenIds.add(cId);

            if (colName === "payments" && window.RichVineDB?.getPaymentBreakdown) {
              const b = window.RichVineDB.getPaymentBreakdown(cloudData);
              cloudData.termFeePaid = b.termFeePaid;
              cloudData.arrearsDeducted = b.arrearsRecovered;
              cloudData.otherFeesPaid = b.otherFeesPaid;
            }
            reconciledLocal.unshift(cloudData);
            changed = true;
          }

          localDb[colName] = reconciledLocal;
        } catch (colErr) {
          console.warn(`[RichVine Firebase] Error syncing collection ${colName}:`, colErr.message);
        }
      }

      localDb._hasCloudSynced = true;

      // Safe deduplication and student balance rebalancing
      if (window.RichVineDB) {
        if (window.RichVineDB.cleanDuplicatePayments) {
          const dupRes = window.RichVineDB.cleanDuplicatePayments(localDb);
          if (dupRes && dupRes.removedCount > 0) changed = true;
        }
        if (window.RichVineDB.recalculateAllStudentBalances) {
          window.RichVineDB.recalculateAllStudentBalances(localDb);
        }
      }

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        if (window.RichVineApp && window.RichVineApp.refreshCurrentTab) {
          window.RichVineApp.refreshCurrentTab();
        }
      }

      await this.syncSchoolConfigOnly();

      localStorage.setItem("richvine_last_cloud_sync", String(Date.now()));
      this.ready = true;
      this._setSyncStatus("synced", "Cloud Synced");
      console.log("[RichVine Firebase] Manual cloud reconciliation complete ✓");
      return { synced: true, changed };
    } catch (e) {
      console.warn("[RichVine Firebase] Sync notice:", e.message);
      this._setSyncStatus("offline", "Offline Mode");
      return { synced: false, error: e.message };
    } finally {
      this._syncing = false;
    }
  },

  _diagnoseStudentRuleCompliance(clean, docId) {
    const issues = [];
    if (!clean || typeof clean !== "object") return ["Missing payload"];
    const req = ["id", "regNo", "firstName", "lastName", "currentClass", "enrolledDate"];
    req.forEach(k => { if (!(k in clean) || typeof clean[k] !== "string") issues.push(`${k}:not-string`); });
    if (clean.id !== docId) issues.push(`id-mismatch(${clean.id}!=${docId})`);
    if (typeof clean.id === "string" && (clean.id.length < 3 || clean.id.length > 50)) issues.push(`id-len(${clean.id.length})`);
    if (typeof clean.regNo === "string" && (clean.regNo.length < 3 || clean.regNo.length > 50)) issues.push(`regNo-len(${clean.regNo.length})`);
    if (typeof clean.firstName === "string" && (clean.firstName.length < 1 || clean.firstName.length > 60)) issues.push(`firstName-len(${clean.firstName.length})`);
    if (typeof clean.lastName === "string" && (clean.lastName.length < 1 || clean.lastName.length > 60)) issues.push(`lastName-len(${clean.lastName.length})`);
    if (typeof clean.currentClass === "string" && (clean.currentClass.length < 1 || clean.currentClass.length > 50)) issues.push(`currentClass-len(${clean.currentClass.length})`);
    if (typeof clean.enrolledDate === "string" && (clean.enrolledDate.length < 8 || clean.enrolledDate.length > 30)) issues.push(`enrolledDate-len(${clean.enrolledDate.length})`);
    ["arrears", "openingArrears", "termFee", "nextTermFee"].forEach(n => {
      if (n in clean && clean[n] != null && (typeof clean[n] !== "number" || !Number.isFinite(clean[n]) || clean[n] < 0 || clean[n] > 100000000)) {
        // Ignore FieldValue sentinels (deleteField)
        if (typeof clean[n] !== "object") issues.push(`${n}-bad(${clean[n]})`);
      }
    });
    return issues;
  },

  async _writeStudentDoc(student) {
    const clean = this._sanitizeStudentForCloud(student);
    const ref = doc(db, "students", student.id);
    try {
      await setDoc(ref, clean, { merge: true });
    } catch (mergeErr) {
      const msg = String(mergeErr?.message || "");
      const isRuleErr = mergeErr?.code === "permission-denied" || /permission/i.test(msg);
      if (!isRuleErr) throw mergeErr;
      // Legacy doc in Firestore may contain a corrupted untouched field (e.g. non-string dob or bad type);
      // retry once with a full clean overwrite (dropping deleteField sentinels, which omit cleared fields).
      const deleteSentinel = deleteField();
      const fullClean = {};
      for (const [k, v] of Object.entries(clean)) {
        if (v !== deleteSentinel && !(v && typeof v === "object" && v.__deleteField === true && deleteSentinel && deleteSentinel.__deleteField === true)) {
          // Check constructor/methodName equality as well for real Firestore FieldValue sentinels
          const isFieldVal = deleteSentinel && v && typeof v === "object" &&
            (v === deleteSentinel || (v.constructor && deleteSentinel.constructor && v.constructor === deleteSentinel.constructor && v._methodName === deleteSentinel._methodName));
          if (!isFieldVal) fullClean[k] = v;
        }
      }
      await setDoc(ref, fullClean);
    }
  },

  async pullFromCloud(options = {}) {
    return this.syncWithCloud(true, options);
  },

  // ── Students ────────────────────────────────────────────────────────────
  async saveStudent(student) {
    try {
      if (!student || !student.id) return { ok: false, error: "Invalid student record" };
      await this._writeStudentDoc(student);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.students?.find(s => s.id === student.id);
      if (target) {
        delete target._pendingUpload;
        delete target._localEditedAt;
        target._cloudSynced = true;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
      console.log("[Firebase] Student synced to cloud:", student.id);
      return { ok: true };
    } catch (e) {
      const cleanCheck = this._sanitizeStudentForCloud(student || {});
      const ruleIssues = this._diagnoseStudentRuleCompliance(cleanCheck, student?.id);
      console.error("[Firebase v41] saveStudent failed:", e?.code, e?.message, {
        id: student?.id,
        ruleIssues,
        keys: Object.keys(cleanCheck || {})
      });
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.students?.find(s => s.id === student?.id);
      if (target) {
        target._pendingUpload = true;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("error", "Sync Pending");
      if (typeof window !== "undefined" && window.RichVineApp && typeof window.RichVineApp.showToast === "function" && navigator.onLine !== false) {
        const msg = String(e?.message || "");
        const isRuleErr = e?.code === "permission-denied" || /permission/i.test(msg);
        const detail = ruleIssues.length
          ? `Field issue [${ruleIssues.join(", ")}]`
          : `All student fields valid — publish firestore.rules v8 to Firebase Console (richvine-4696c)`;
        window.RichVineApp.showToast(
          isRuleErr
            ? `⚠️ [v41] Cloud write rejected (${e?.code || "permission-denied"}): ${detail}.`
            : `⚠️ [v41] Cloud sync pending for ${student?.firstName || "learner"}: ${msg || "Check internet connection"}`,
          "warning",
          8000
        );
      }
      return { ok: false, error: e?.message || "Sync failed", code: e?.code, ruleIssues };
    }
  },

  async deleteStudent(id) {
    try {
      await deleteDoc(doc(db, "students", id));
      await this.recordCloudDeletion("students", id);
      console.log("[Firebase] Student permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deleteStudent failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "students", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  // ── Payments ────────────────────────────────────────────────────────────
  async savePayment(payment) {
    try {
      if (!payment || !payment.id) return;
      const clean = this._sanitize(payment);
      await setDoc(doc(db, "payments", payment.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
      console.log("[Firebase] Payment synced to cloud:", payment.id);
    } catch (e) {
      console.warn("[Firebase] savePayment failed:", e.message);
      this._setSyncStatus("error", "Sync Pending");
    }
  },

  async deletePayment(id) {
    try {
      await deleteDoc(doc(db, "payments", id));
      await this.recordCloudDeletion("payments", id);
      console.log("[Firebase] Payment permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deletePayment failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "payments", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  // ── Expenses ────────────────────────────────────────────────────────────
  async saveExpenses(expensesList) {
    if (!Array.isArray(expensesList) || !expensesList.length) return;
    try {
      const chunkSize = 400;
      for (let i = 0; i < expensesList.length; i += chunkSize) {
        const chunk = expensesList.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        chunk.forEach(expense => {
          if (!expense || !expense.id) return;
          const clean = this._sanitize(expense);
          batch.set(doc(db, "expenses", expense.id), clean, { merge: true });
        });
        await batch.commit();
      }
      this._setSyncStatus("synced", "Cloud Synced");
      console.log(`[Firebase] Synced ${expensesList.length} expenses to cloud ✓`);
    } catch (e) {
      console.warn("[Firebase] Batch saveExpenses failed, falling back to individual:", e.message);
      for (const expense of expensesList) {
        await this.saveExpense(expense);
      }
    }
  },

  async saveExpense(expense) {
    try {
      if (!expense || !expense.id) return;
      const clean = this._sanitize(expense);
      await setDoc(doc(db, "expenses", expense.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveExpense failed:", e.message);
    }
  },

  async deleteExpense(id) {
    try {
      await deleteDoc(doc(db, "expenses", id));
      await this.recordCloudDeletion("expenses", id);
      console.log("[Firebase] Expense permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deleteExpense failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "expenses", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  // ── Staff & Salary ────────────────────────────────────────────────────────
  async saveStaff(staff) {
    try {
      if (!staff || !staff.id) return;
      const clean = this._sanitize(staff);
      await setDoc(doc(db, "staff", staff.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveStaff failed:", e.message);
    }
  },

  async deleteStaff(id) {
    try {
      await deleteDoc(doc(db, "staff", id));
      await this.recordCloudDeletion("staff", id);
      console.log("[Firebase] Staff permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deleteStaff failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "staff", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  async saveSalary(salary) {
    try {
      if (!salary || !salary.id) return;
      const clean = this._sanitize(salary);
      await setDoc(doc(db, "salaries", salary.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveSalary failed:", e.message);
    }
  },

  async deleteSalary(id) {
    try {
      await deleteDoc(doc(db, "salaries", id));
      await this.recordCloudDeletion("salaries", id);
      console.log("[Firebase] Salary permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deleteSalary failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "salaries", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },
  async saveStaffLoan(loan) {
    try {
      if (!loan || !loan.id) return;
      const clean = this._sanitize(loan);
      await setDoc(doc(db, "staffLoans", loan.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveStaffLoan failed:", e.message);
    }
  },

  async deleteStaffLoan(id) {
    try {
      await deleteDoc(doc(db, "staffLoans", id));
      await this.recordCloudDeletion("staffLoans", id);
      console.log("[Firebase] Staff loan permanently deleted from cloud:", id);
    } catch (e) {
      console.warn("[Firebase] deleteStaffLoan failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "staffLoans", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  // ── Tutorial Learners & Payments (Stakeholders Revenue) ─────────────────
  async saveTutorialStudent(student) {
    try {
      if (!student || !student.id) return;
      const clean = this._sanitize(student);
      delete clean._pendingUpload;
      delete clean._cloudSynced;
      if (clean.updatedAt !== undefined && typeof clean.updatedAt !== "number") {
        clean.updatedAt = Number(clean.updatedAt) || Date.now();
      }
      await setDoc(doc(db, "tutorialStudents", student.id), clean, { merge: true });
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.tutorialStudents?.find(s => s.id === student.id);
      if (target) {
        delete target._pendingUpload;
        target._cloudSynced = true;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveTutorialStudent failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.tutorialStudents?.find(s => s.id === student?.id);
      if (target) {
        target._pendingUpload = true;
        window.RichVineDB.save(localDb);
      }
    }
  },

  async deleteTutorialStudent(id) {
    try {
      await deleteDoc(doc(db, "tutorialStudents", id));
      await this.recordCloudDeletion("tutorialStudents", id);
    } catch (e) {
      console.warn("[Firebase] deleteTutorialStudent failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "tutorialStudents", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  async saveTutorialPayment(payment) {
    try {
      if (!payment || !payment.id) return;
      const clean = this._sanitize(payment);
      delete clean._pendingUpload;
      delete clean._cloudSynced;
      await setDoc(doc(db, "tutorialPayments", payment.id), clean, { merge: true });
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.tutorialPayments?.find(p => p.id === payment.id);
      if (target) {
        delete target._pendingUpload;
        target._cloudSynced = true;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveTutorialPayment failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      const target = localDb?.tutorialPayments?.find(p => p.id === payment?.id);
      if (target) {
        target._pendingUpload = true;
        window.RichVineDB.save(localDb);
      }
    }
  },

  async syncTutorialRecordsNow() {
    if (!db || !window.RichVineDB) return { students: 0, payments: 0, uploaded: 0, pulled: 0 };
    const localDb = window.RichVineDB.get();
    if (!localDb._tombstones) localDb._tombstones = {};
    if (!Array.isArray(localDb.tutorialStudents)) localDb.tutorialStudents = [];
    if (!Array.isArray(localDb.tutorialPayments)) localDb.tutorialPayments = [];

    // Flush any pending tutorial deletes first
    if (Array.isArray(localDb._pendingDeletes) && localDb._pendingDeletes.length > 0) {
      const remaining = [];
      for (const item of localDb._pendingDeletes) {
        if (item && (item.col === "tutorialStudents" || item.col === "tutorialPayments") && item.id) {
          try {
            await deleteDoc(doc(db, item.col, item.id));
            await this.recordCloudDeletion(item.col, item.id);
          } catch (_) {
            remaining.push(item);
          }
        } else {
          remaining.push(item);
        }
      }
      localDb._pendingDeletes = remaining;
    }

    // Load authoritative cloud tombstones
    const cloudTombstones = new Set();
    try {
      const delSnap = await getDocs(collection(db, "deletedRecords"));
      delSnap.forEach(dSnap => {
        const d = dSnap.data();
        if (d && d.targetId) {
          cloudTombstones.add(d.targetId);
          cloudTombstones.add(`${d.col || ''}_${d.targetId}`);
        }
        cloudTombstones.add(dSnap.id);
      });
    } catch (_) {}

    // Clear any false local-only tutorial tombstones
    for (const k of Object.keys(localDb._tombstones)) {
      if (/^(RVC-TUT-|PAY-TUT-|TUT-|tutorialStudents_|tutorialPayments_)/.test(k) &&
          !cloudTombstones.has(k) && !cloudTombstones.has(`tutorialStudents_${k}`) && !cloudTombstones.has(`tutorialPayments_${k}`)) {
        delete localDb._tombstones[k];
      }
    }

    let uploaded = 0, pulled = 0;
    for (const colName of ["tutorialStudents", "tutorialPayments"]) {
      const snap = await getDocs(collection(db, colName));
      const cloudMap = new Map();
      snap.forEach(docSnap => {
        if (!cloudTombstones.has(docSnap.id) && !cloudTombstones.has(`${colName}_${docSnap.id}`)) {
          cloudMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data(), _cloudSynced: true });
        }
      });

      const localMap = new Map();
      for (const item of localDb[colName]) {
        if (!item || !item.id) continue;
        if (cloudTombstones.has(item.id) || cloudTombstones.has(`${colName}_${item.id}`)) continue;
        if (!cloudMap.has(item.id)) {
          try {
            const clean = this._sanitize(item);
            delete clean._pendingUpload;
            delete clean._cloudSynced;
            await setDoc(doc(db, colName, item.id), clean, { merge: true });
            item._cloudSynced = true;
            delete item._pendingUpload;
            uploaded++;
          } catch (_) {}
          localMap.set(item.id, item);
        } else {
          localMap.set(item.id, { ...item, ...cloudMap.get(item.id), _cloudSynced: true });
          cloudMap.delete(item.id);
        }
      }

      for (const [id, cItem] of cloudMap.entries()) {
        localMap.set(id, cItem);
        pulled++;
      }
      localDb[colName] = Array.from(localMap.values());
    }

    window.RichVineDB.save(localDb);
    return {
      students: localDb.tutorialStudents.length,
      payments: localDb.tutorialPayments.length,
      uploaded,
      pulled
    };
  },

  async deleteTutorialPayment(id) {
    try {
      await deleteDoc(doc(db, "tutorialPayments", id));
      await this.recordCloudDeletion("tutorialPayments", id);
    } catch (e) {
      console.warn("[Firebase] deleteTutorialPayment failed/offline:", e.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : {};
      if (!localDb._pendingDeletes) localDb._pendingDeletes = [];
      localDb._pendingDeletes.push({ col: "tutorialPayments", id });
      if (window.RichVineDB) window.RichVineDB.save(localDb);
    }
  },

  // ── Inventory & Stocks ──────────────────────────────────────────────────
  async saveStockItem(item) {
    try {
      if (!item || !item.id) return;
      const clean = this._sanitize(item);
      await setDoc(doc(db, "stocks", item.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveStockItem failed:", e.message);
    }
  },

  async saveStockSale(sale) {
    try {
      if (!sale || !sale.id) return;
      const clean = this._sanitize(sale);
      await setDoc(doc(db, "stockSales", sale.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveStockSale failed:", e.message);
    }
  },

  async saveStockRestock(restock) {
    try {
      if (!restock || !restock.id) return;
      const clean = this._sanitize(restock);
      await setDoc(doc(db, "stockRestocks", restock.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveStockRestock failed:", e.message);
    }
  },

  async deleteStockItem(id) {
    try {
      await deleteDoc(doc(db, "stocks", id));
      await this.recordCloudDeletion("stocks", id);
    } catch (e) {
      console.warn("[Firebase] deleteStockItem failed:", e.message);
    }
  },

  // ── Multi-Session Snapshots, Config & Batch Student Sync ────────────────
  async saveStudentsBatch(studentsList) {
    if (!db || !Array.isArray(studentsList) || studentsList.length === 0) return;
    const chunkSize = 400;
    for (let i = 0; i < studentsList.length; i += chunkSize) {
      const chunk = studentsList.slice(i, i + chunkSize);
      try {
        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        chunk.forEach(student => {
          if (!student || !student.id) return;
          const clean = this._sanitizeStudentForCloud(student);
          clean.updatedAt = nowIso;
          batch.set(doc(db, "students", student.id), clean, { merge: true });
        });
        await batch.commit();
        const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
        if (localDb && Array.isArray(localDb.students)) {
          const chunkIds = new Set(chunk.map(s => s && s.id).filter(Boolean));
          localDb.students.forEach(s => {
            if (s && chunkIds.has(s.id)) {
              delete s._pendingUpload;
              delete s._localEditedAt;
              s._cloudSynced = true;
            }
          });
          window.RichVineDB.save(localDb);
        }
      } catch (e) {
        console.warn("[Firebase] Batch saveStudentsBatch chunk fallback:", e.message);
        for (const s of chunk) { await this.saveStudent(s); }
      }
    }
    this._setSyncStatus("synced", "Cloud Synced");
  },

  async saveSessionSnapshot(snapshot) {
    try {
      if (!snapshot || !snapshot.id) return;
      const clean = this._sanitize(snapshot);
      clean.updatedAt = new Date().toISOString();
      await setDoc(doc(db, "sessionSnapshots", snapshot.id), clean, { merge: true });
      this._setSyncStatus("synced", "Cloud Synced");
    } catch (e) {
      console.warn("[Firebase] saveSessionSnapshot failed:", e.message);
    }
  },

  _sanitizeSchoolConfigForCloud(config) {
    const clean = this._sanitize(config || {});
    delete clean._pendingConfigUpload;
    delete clean._configEditedAt;
    clean.currentSession = String(clean.currentSession || "2026/2027").trim().slice(0, 35) || "2026/2027";
    clean.currentTerm = String(clean.currentTerm || "1st Term").trim().slice(0, 35) || "1st Term";
    const strLimits = {
      schoolName: 150,
      motto: 150,
      address: 300,
      contactEmail: 120,
      phone: 40,
      adminContact: 40,
      currency: 10
    };
    for (const [f, maxLen] of Object.entries(strLimits)) {
      if (f in clean) clean[f] = String(clean[f] ?? "").slice(0, maxLen);
    }
    if ("bankDetails" in clean && clean.bankDetails && typeof clean.bankDetails === "object") {
      clean.bankDetails = {
        name: String(clean.bankDetails.name ?? "").slice(0, 100),
        accountName: String(clean.bankDetails.accountName ?? "").slice(0, 150),
        accountNumber: String(clean.bankDetails.accountNumber ?? "").slice(0, 40)
      };
    } else if ("bankDetails" in clean) {
      delete clean.bankDetails;
    }
    if ("externalExamConfig" in clean && clean.externalExamConfig && typeof clean.externalExamConfig === "object") {
      const safeItems = {};
      if (clean.externalExamConfig.items && typeof clean.externalExamConfig.items === "object") {
        Object.entries(clean.externalExamConfig.items).slice(0, 50).forEach(([k, v]) => {
          if (v && typeof v === "object") {
            safeItems[String(k).slice(0, 50)] = {
              enabled: v.enabled !== false,
              amount: Number.isFinite(Number(v.amount)) ? Math.min(100000000, Math.max(0, Number(v.amount))) : 0,
              label: String(v.label ?? "").slice(0, 120),
              forClass: String(v.forClass ?? "").slice(0, 40)
            };
          }
        });
      }
      clean.externalExamConfig = {
        enabled: clean.externalExamConfig.enabled !== false,
        items: safeItems
      };
    } else if ("externalExamConfig" in clean) {
      delete clean.externalExamConfig;
    }
    clean.updatedAt = typeof clean.updatedAt === "string" && clean.updatedAt.length <= 50
      ? clean.updatedAt
      : new Date().toISOString();
    return clean;
  },

  async saveSchoolConfig(config) {
    if (!db || !config) return { ok: false };
    try {
      const clean = this._sanitizeSchoolConfigForCloud(config);
      const ref = doc(db, "schoolConfig", "current");
      try {
        await setDoc(ref, clean, { merge: true });
      } catch (mergeErr) {
        const mMsg = String(mergeErr?.message || "");
        if (mergeErr?.code === "permission-denied" || /permission/i.test(mMsg)) {
          await setDoc(ref, clean);
        } else {
          throw mergeErr;
        }
      }
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (localDb && localDb.config) {
        delete localDb.config._pendingConfigUpload;
        delete localDb.config._configEditedAt;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
      return { ok: true };
    } catch (e) {
      console.error("[Firebase v46] saveSchoolConfig failed:", e?.code, e?.message);
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (localDb && localDb.config) {
        localDb.config._pendingConfigUpload = true;
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("error", "Sync Pending");
      return { ok: false, error: e?.message, code: e?.code };
    }
  },

  async syncSchoolConfigOnly() {
    if (!db) return;
    try {
      const snap = await getDoc(doc(db, "schoolConfig", "current"));
      if (snap.exists() && window.RichVineDB) {
        const localDb = window.RichVineDB.get();
        if (localDb.config && localDb.config._pendingConfigUpload === true) {
          await this.saveSchoolConfig(localDb.config);
          return;
        }
        const cloudCfg = snap.data() || {};
        localDb.config = Object.assign({}, localDb.config || {}, cloudCfg);
        if (!cloudCfg._bece2026RatesV3Migrated) {
          delete localDb.config._bece2026RatesV3Migrated;
        }
        const migrated = window.RichVineDB.applyDefaultConfigMigrations
          ? window.RichVineDB.applyDefaultConfigMigrations(localDb)
          : false;
        window.RichVineDB.save(localDb);
        if (migrated || !cloudCfg._bece2026RatesV3Migrated) this.saveSchoolConfig(localDb.config);
      }
    } catch (e) {
      console.warn("[Firebase] syncSchoolConfigOnly note:", e.message);
    }
  },

  // ── Audit Logs (Local Storage Managed - Zero Quota Overhead) ────────────
  async saveLog(log) {
    return Promise.resolve();
  },

  // ── Realtime Multi-Device Listeners (Cached & Debounced) ─────────────────
  initRealtimeSync(callbacks = {}) {
    if (this._realtimeActive) return;
    this._realtimeActive = true;

    // 0. Listen for Deleted Records (Tombstones) to purge deletions instantly everywhere
    onSnapshot(collection(db, "deletedRecords"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      let changed = false;
      if (!localDb._tombstones) localDb._tombstones = {};

      snap.docChanges().forEach(change => {
        if (change.type === "added" || change.type === "modified") {
          const data = change.doc.data();
          const col = data?.col;
          const targetId = data?.targetId || change.doc.id;
          if (targetId) localDb._tombstones[targetId] = data?.deletedAt || Date.now();

          if (col && targetId && Array.isArray(localDb[col])) {
            const before = localDb[col].length;
            localDb[col] = localDb[col].filter(it => it && it.id !== targetId);
            if (localDb[col].length !== before) {
              changed = true;
              console.log(`[Realtime] Purged deleted item from local ${col}:`, targetId);
            }
          }
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.cleanDuplicatePayments) window.RichVineDB.cleanDuplicatePayments(localDb);
        if (window.RichVineDB.recalculateAllStudentBalances) window.RichVineDB.recalculateAllStudentBalances(localDb);
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (window.RichVineApp && window.RichVineApp.refreshCurrentTab) {
            window.RichVineApp.refreshCurrentTab();
          }
        });
      }
    }, e => console.warn("[Realtime] deletedRecords warning:", e.message));

    // 1. Listen for Students
    onSnapshot(collection(db, "students"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = (localDb.students || []).findIndex(s => s.id === data.id);
          if (idx === -1) {
            if (!localDb.students) localDb.students = [];
            localDb.students.unshift(data);
            changed = true;
          } else {
            const existing = localDb.students[idx];
            if (this._shouldKeepLocalStudent(existing, data)) {
              // Preserve genuinely unsynced local edit and push it instead of letting stale cloud snapshot revert it
              if (!change.doc.metadata?.hasPendingWrites && existing._pendingUpload === true) {
                this.saveStudent(existing);
              }
            } else {
              localDb.students[idx] = this._mergeStudentFromCloud(existing, data);
              changed = true;
            }
          }
        } else if (change.type === "removed") {
          localDb.students = (localDb.students || []).filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.recalculateAllStudentBalances) window.RichVineDB.recalculateAllStudentBalances(localDb);
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onStudentsChange) callbacks.onStudentsChange(localDb.students);
          if (callbacks.onPaymentsChange) callbacks.onPaymentsChange(localDb.payments);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => {
      console.warn("[Realtime] students sync warning:", e.message);
      this._setSyncStatus("offline", "Offline");
    });

    // 2. Listen for Payments
    onSnapshot(collection(db, "payments"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          if (window.RichVineDB && window.RichVineDB.getPaymentBreakdown) {
            const b = window.RichVineDB.getPaymentBreakdown(data);
            data.termFeePaid = b.termFeePaid;
            data.arrearsDeducted = b.arrearsRecovered;
            data.otherFeesPaid = b.otherFeesPaid;
          }
          const idx = (localDb.payments || []).findIndex(p => p.id === data.id);
          if (idx === -1) {
            if (!localDb.payments) localDb.payments = [];
            localDb.payments.unshift(data);
            changed = true;
          } else {
            localDb.payments[idx] = { ...localDb.payments[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.payments = (localDb.payments || []).filter(p => p.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.cleanDuplicatePayments) window.RichVineDB.cleanDuplicatePayments(localDb);
        if (window.RichVineDB.recalculateAllStudentBalances) window.RichVineDB.recalculateAllStudentBalances(localDb);
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onPaymentsChange) callbacks.onPaymentsChange(localDb.payments);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] payments sync warning:", e.message));

    // 3. Listen for Stocks
    onSnapshot(collection(db, "stocks"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.stocks) localDb.stocks = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.stocks.findIndex(s => s.id === data.id);
          if (idx === -1) { localDb.stocks.unshift(data); changed = true; }
          else { localDb.stocks[idx] = { ...localDb.stocks[idx], ...data }; changed = true; }
        } else if (change.type === "removed") {
          localDb.stocks = localDb.stocks.filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.recalculateStockQuantities) window.RichVineDB.recalculateStockQuantities(localDb);
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onStocksChange) callbacks.onStocksChange(localDb.stocks);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] stocks sync warning:", e.message));

    // 4. Listen for Stock Sales
    onSnapshot(collection(db, "stockSales"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.stockSales) localDb.stockSales = [];
      let changed = false;

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.stockSales.findIndex(s => s.id === data.id);
          if (idx === -1) { localDb.stockSales.unshift(data); changed = true; }
          else { localDb.stockSales[idx] = { ...localDb.stockSales[idx], ...data }; changed = true; }
        } else if (change.type === "removed") {
          localDb.stockSales = localDb.stockSales.filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.recalculateStockQuantities) window.RichVineDB.recalculateStockQuantities(localDb);
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] stockSales sync warning:", e.message));

    // 5. Listen for Stock Restocks
    onSnapshot(collection(db, "stockRestocks"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.stockRestocks) localDb.stockRestocks = [];
      let changed = false;

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.stockRestocks.findIndex(r => r.id === data.id);
          if (idx === -1) { localDb.stockRestocks.unshift(data); changed = true; }
          else { localDb.stockRestocks[idx] = { ...localDb.stockRestocks[idx], ...data }; changed = true; }
        } else if (change.type === "removed") {
          localDb.stockRestocks = localDb.stockRestocks.filter(r => r.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        if (window.RichVineDB.recalculateStockQuantities) window.RichVineDB.recalculateStockQuantities(localDb);
        window.RichVineDB.save(localDb);
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] stockRestocks sync warning:", e.message));

    // 6. Listen for Expenses
    onSnapshot(collection(db, "expenses"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.expenses) localDb.expenses = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.expenses.findIndex(e => e.id === data.id);
          if (idx === -1) {
            localDb.expenses.unshift(data);
            changed = true;
          } else {
            localDb.expenses[idx] = { ...localDb.expenses[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.expenses = localDb.expenses.filter(e => e.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        const seen = new Set();
        localDb.expenses = localDb.expenses.filter(e => {
          if (!e || !e.id || seen.has(e.id)) return false;
          seen.add(e.id);
          return true;
        });
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onExpensesChange) callbacks.onExpensesChange(localDb.expenses);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] expenses sync warning:", e.message));

    // 7. Listen for Session Snapshots & School Config
    onSnapshot(collection(db, "sessionSnapshots"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.sessionSnapshots) localDb.sessionSnapshots = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};
      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;
        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.sessionSnapshots.findIndex(s => s.id === data.id);
          if (idx === -1) {
            localDb.sessionSnapshots.unshift(data);
            changed = true;
          } else {
            localDb.sessionSnapshots[idx] = { ...localDb.sessionSnapshots[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.sessionSnapshots = localDb.sessionSnapshots.filter(s => s.id !== data.id);
          changed = true;
        }
      });
      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onSnapshotChange) callbacks.onSnapshotChange(localDb.sessionSnapshots);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] sessionSnapshots sync warning:", e.message));

    onSnapshot(doc(db, "schoolConfig", "current"), snap => {
      if (snap.exists() && window.RichVineDB) {
        const localDb = window.RichVineDB.get();
        if (localDb.config && localDb.config._pendingConfigUpload === true) {
          if (!snap.metadata?.hasPendingWrites) {
            this.saveSchoolConfig(localDb.config);
          }
          return;
        }
        const cloudCfg = snap.data() || {};
        localDb.config = Object.assign({}, localDb.config || {}, cloudCfg);
        if (!cloudCfg._bece2026RatesV3Migrated) {
          delete localDb.config._bece2026RatesV3Migrated;
        }
        const migrated = window.RichVineDB.applyDefaultConfigMigrations
          ? window.RichVineDB.applyDefaultConfigMigrations(localDb)
          : false;
        window.RichVineDB.save(localDb);
        if (!cloudCfg._bece2026RatesV3Migrated && migrated && !snap.metadata?.hasPendingWrites) {
          this.saveSchoolConfig(localDb.config);
        }
        if (window.RichVineApp && window.RichVineApp.refreshCurrentTab) {
          this._scheduleRefresh(() => window.RichVineApp.refreshCurrentTab());
        }
      }
    }, e => console.warn("[Realtime] schoolConfig sync warning:", e.message));

    // 8. Listen for Staff
    onSnapshot(collection(db, "staff"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.staff) localDb.staff = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.staff.findIndex(s => s.id === data.id);
          if (idx === -1) {
            localDb.staff.push(data);
            changed = true;
          } else {
            localDb.staff[idx] = { ...localDb.staff[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.staff = localDb.staff.filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onStaffChange) callbacks.onStaffChange(localDb.staff);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] staff sync warning:", e.message));

    // 9. Listen for Salaries
    onSnapshot(collection(db, "salaries"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.salaries) localDb.salaries = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.salaries.findIndex(s => s.id === data.id);
          if (idx === -1) {
            localDb.salaries.unshift(data);
            changed = true;
          } else {
            localDb.salaries[idx] = { ...localDb.salaries[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.salaries = localDb.salaries.filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onSalariesChange) callbacks.onSalariesChange(localDb.salaries);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] salaries sync warning:", e.message));

    // 10. Listen for Staff Loans & Repayments
    onSnapshot(collection(db, "staffLoans"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.staffLoans) localDb.staffLoans = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.staffLoans.findIndex(l => l.id === data.id);
          if (idx === -1) {
            localDb.staffLoans.unshift(data);
            changed = true;
          } else {
            localDb.staffLoans[idx] = { ...localDb.staffLoans[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.staffLoans = localDb.staffLoans.filter(l => l.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onStaffLoansChange) callbacks.onStaffLoansChange(localDb.staffLoans);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] staffLoans sync warning:", e.message));

    // 11. Listen for Tutorial Learners
    onSnapshot(collection(db, "tutorialStudents"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.tutorialStudents) localDb.tutorialStudents = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.tutorialStudents.findIndex(s => s.id === data.id);
          if (idx === -1) {
            localDb.tutorialStudents.unshift(data);
            changed = true;
          } else {
            localDb.tutorialStudents[idx] = { ...localDb.tutorialStudents[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.tutorialStudents = localDb.tutorialStudents.filter(s => s.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onTutorialChange) callbacks.onTutorialChange(localDb.tutorialStudents);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] tutorialStudents sync warning:", e.message));

    // 12. Listen for Tutorial Payments
    onSnapshot(collection(db, "tutorialPayments"), snap => {
      const localDb = window.RichVineDB ? window.RichVineDB.get() : null;
      if (!localDb) return;
      if (!localDb.tutorialPayments) localDb.tutorialPayments = [];
      let changed = false;
      const tombstones = localDb._tombstones || {};

      snap.docChanges().forEach(change => {
        const data = { id: change.doc.id, ...change.doc.data() };
        if (tombstones[data.id]) return;

        if (change.type === "added" || change.type === "modified") {
          const idx = localDb.tutorialPayments.findIndex(p => p.id === data.id);
          if (idx === -1) {
            localDb.tutorialPayments.unshift(data);
            changed = true;
          } else {
            localDb.tutorialPayments[idx] = { ...localDb.tutorialPayments[idx], ...data };
            changed = true;
          }
        } else if (change.type === "removed") {
          localDb.tutorialPayments = localDb.tutorialPayments.filter(p => p.id !== data.id);
          changed = true;
        }
      });

      if (changed && window.RichVineDB) {
        window.RichVineDB.save(localDb);
        this._scheduleRefresh(() => {
          if (callbacks.onTutorialChange) callbacks.onTutorialChange(localDb.tutorialPayments);
        });
      }
      this._setSyncStatus("synced", "Cloud Synced");
    }, e => console.warn("[Realtime] tutorialPayments sync warning:", e.message));
  }
};

// Context-aware initialization
if (typeof window !== "undefined") {
  const path = window.location.pathname.toLowerCase();
  if (path.includes("dashboard.html")) {
    setTimeout(() => {
      if (window.RichVineFirebase && window.RichVineFirebase.syncWithCloud) {
        // Zero-read flush of pending offline changes
        window.RichVineFirebase.syncWithCloud(false);
      }
    }, 800);
  }
}
