<<<<<<< HEAD
const API_URL = "backend/api.php";
const CATEGORY_LABELS = {
  patient: "Patient",
  caregiver: "Caregiver",
  clinician: "Doctor"
};
const VALID_ROLES = Object.keys(CATEGORY_LABELS);

let prescriptions = [];
let auditLogs = [];
let doctors = [];
let patients = [];
let caregivers = [];
let caregiverRequests = [];
let messages = [];
let activeUser = null;
let currentRole = "patient";
let selectedDoctorId = null;
let selectedPatientId = null;
let csrfToken = "";
let messagePollInFlight = false;
let messageSending = false;
let pendingPrescription = null;

const roleSelect = document.getElementById("role-select");
const medForm = document.getElementById("med-form");
const formPanel = document.getElementById("prescription-form-panel");
const medListEl = document.getElementById("medication-list");
const alertsListEl = document.getElementById("safety-alerts-list");
const auditLogEl = document.getElementById("audit-log");
const serverFeedback = document.getElementById("server-feedback");
const patientDoctorPanel = document.getElementById("patient-doctor-panel");
const patientDoctorForm = document.getElementById("patient-doctor-form");
const patientDoctorSelect = document.getElementById("patient-doctor-select");
const patientDoctorStatus = document.getElementById("patient-doctor-status");
const linkedPatientsPanel = document.getElementById("linked-patients-panel");
const linkedPatientSelect = document.getElementById("linked-patient-select");
const linkedPatientStatus = document.getElementById("linked-patient-status");
const caregiverRequestPanel = document.getElementById("caregiver-request-panel");
const caregiverRequestForm = document.getElementById("caregiver-request-form");
const caregiverRequestStatus = document.getElementById("caregiver-request-status");
const patientCaregiverPanel = document.getElementById("patient-caregiver-panel");
const caregiverAccessRequests = document.getElementById("caregiver-access-requests");
const caregiverLinkedList = document.getElementById("caregiver-linked-list");
const patientConcernPanel = document.getElementById("patient-concern-panel");
const patientConcernForm = document.getElementById("patient-concern-form");
const messagesPanel = document.getElementById("messages-panel");
const messageList = document.getElementById("message-list");
const messageForm = document.getElementById("message-form");
const resetDayButton = document.getElementById("reset-day-btn");
const prescriptionReviewModal = document.getElementById("prescription-review-modal");
const prescriptionReviewConfirm = document.getElementById("prescription-review-confirm");
const prescriptionReviewClose = document.getElementById("prescription-review-close");
const prescriptionReviewCancel = document.getElementById("prescription-review-cancel");
let prescriptionReviewReturnFocus = null;

async function api(action, data, query = {}) {
  const headers = {};
  const options = { method: data ? "POST" : "GET", credentials: "same-origin", headers };
  if (data) {
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrfToken;
    options.body = JSON.stringify(data);
  }
  const params = new URLSearchParams({ action });
  Object.entries(query).forEach(([key, value]) => {
    if (value !== null && value !== undefined) params.set(key, String(value));
  });
  const response = await fetch(`${API_URL}?${params.toString()}`, options);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(result.error || "The request failed.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

function formatDoseTime(value) {
  const [hourText, minuteText = "00"] = String(value || "").split(":");
  const hour = Number(hourText);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return String(value || "");
  const minute = minuteText.slice(0, 2).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
}

function getPrescriptionDoses(prescription) {
  if (Array.isArray(prescription.doses) && prescription.doses.length) {
    return prescription.doses;
  }
  return [{
    id: prescription.id,
    shift: "scheduled",
    scheduledTime: prescription.schedule,
    status: prescription.status,
    pillsPerDose: 1,
    adherenceReporterName: prescription.adherenceReporterName,
    adherenceReportedAt: prescription.adherenceReportedAt,
    legacy: true
  }];
}

function getPrescriptionStatus(prescription) {
  const doses = getPrescriptionDoses(prescription);
  if (doses.every(dose => dose.status === "taken")) return "taken";
  if (doses.some(dose => dose.status === "missed")) return "missed";
  return "pending";
}

function showError(message) {
  serverFeedback.textContent = message;
  serverFeedback.hidden = false;
}

function clearError() {
  serverFeedback.textContent = "";
  serverFeedback.hidden = true;
}

function getInitials(name) {
  const parts = String(name || "U").trim().split(/\s+/);
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("") || "U";
}

function renderDashboardProfile() {
  const container = document.getElementById("dashboard-profile-corner");
  if (!container) return;
  if (!activeUser) {
    container.innerHTML = '<a href="homepage.html" class="profile-login-link">Login / Register</a>';
    return;
  }

  const role = CATEGORY_LABELS[activeUser.category] || "Member";
  container.innerHTML = `
    <button type="button" class="profile-pill" id="dash-profile-btn" aria-expanded="false">
      <span class="profile-avatar">${escapeHtml(getInitials(activeUser.name))}</span>
      <span class="profile-meta">
        <strong>${escapeHtml(activeUser.name)}</strong>
        <span>${role}</span>
      </span>
    </button>
    <div class="profile-dropdown" id="dash-profile-dropdown">
      <div class="profile-dropdown-header">
        <strong>${escapeHtml(activeUser.name)}</strong>
        <small>${escapeHtml(activeUser.email || "")}</small>
        <span class="profile-role-badge">${role}</span>
      </div>
      <button type="button" class="profile-action-btn" id="dash-logout-btn">Logout</button>
    </div>
  `;

  const button = document.getElementById("dash-profile-btn");
  const dropdown = document.getElementById("dash-profile-dropdown");
  button.addEventListener("click", event => {
    event.stopPropagation();
    const isOpen = dropdown.classList.toggle("open");
    button.setAttribute("aria-expanded", String(isOpen));
  });
  document.getElementById("dash-logout-btn").addEventListener("click", async () => {
    try {
      await api("logout", {});
      window.location.href = "homepage.html";
    } catch (error) {
      showError(error.message);
    }
  });
}

document.addEventListener("click", () => {
  const dropdown = document.getElementById("dash-profile-dropdown");
  const button = document.getElementById("dash-profile-btn");
  if (dropdown && dropdown.classList.contains("open")) {
    dropdown.classList.remove("open");
    if (button) button.setAttribute("aria-expanded", "false");
  }
});

function evaluateSafetySignals() {
  const signals = [];
  const ingredientMap = new Map();
  prescriptions.forEach(rx => {
    const key = String(rx.ingredient).trim().toLowerCase();
    if (ingredientMap.has(key)) {
      signals.push({
        type: "critical",
        text: `Possible Duplicate Active Ingredient (${rx.ingredient}): Found in both "${ingredientMap.get(key)}" and "${rx.name}". Professional pharmacist/doctor review recommended before taking both.`
      });
    } else {
      ingredientMap.set(key, rx.name);
    }

    if (!rx.doctor || !rx.doctor.trim()) {
      signals.push({
        type: "warning",
        text: `Missing Prescriber Info: "${rx.name}" has no assigned doctor. Confirm prescription source.`
      });
    }
    if (rx.refillsLeft <= 5) {
      signals.push({
        type: "warning",
        text: `Refill Needed Soon: Only ${rx.refillsLeft} doses remaining for "${rx.name}". Contact pharmacy for renewal.`
      });
    }
    if (getPrescriptionDoses(rx).some(dose => dose.status === "missed")) {
      signals.push({
        type: "critical",
        text: `Caregiver & Clinician Escalation: A scheduled dose for "${rx.name}" was reported MISSED.`
      });
    }
  });
  return signals;
}

function populateSelect(select, options, selectedId, placeholderLabel, emptyLabel) {
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = options.length ? placeholderLabel : emptyLabel;
  select.appendChild(placeholder);

  options.forEach(optionData => {
    const option = document.createElement("option");
    option.value = String(optionData.id);
    option.textContent = optionData.name;
    select.appendChild(option);
  });

  select.value = selectedId === null ? "" : String(selectedId);
  select.disabled = options.length === 0;
}

function renderMessages() {
  messageList.replaceChildren();
  if (messages.length === 0) {
    const empty = document.createElement("p");
    empty.className = "message-empty muted";
    empty.textContent = "No messages yet. Start the private conversation below.";
    messageList.appendChild(empty);
    return;
  }

  messages.forEach((message, index) => {
    const item = document.createElement("article");
    item.className = `message-item${message.senderId === Number(activeUser.id) ? " message-own" : ""}`;
    if (index === messages.length - 1) item.classList.add("message-enter");
    const header = document.createElement("div");
    header.className = "message-header";
    const sender = document.createElement("strong");
    sender.textContent = message.senderName;
    const kind = document.createElement("span");
    kind.className = message.type === "concern" ? "tag tag-review" : "tag";
    kind.textContent = message.type === "concern" ? "Health concern" : "Message";
    const timestamp = document.createElement("time");
    timestamp.textContent = message.createdAt;
    header.append(sender, kind, timestamp);
    const body = document.createElement("p");
    body.textContent = message.body;
    item.append(header, body);
    messageList.appendChild(item);
  });
  messageList.scrollTop = messageList.scrollHeight;
}

function renderCaregiverAccess() {
  caregiverAccessRequests.replaceChildren();
  caregiverLinkedList.replaceChildren();

  if (caregiverRequests.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "There are no caregiver requests waiting for your approval.";
    caregiverAccessRequests.appendChild(empty);
  } else {
    caregiverRequests.forEach(caregiver => {
      const request = document.createElement("div");
      request.className = "access-request";
      const description = document.createElement("p");
      description.textContent = `${caregiver.name} requested access to your medication schedule.`;
      const actions = document.createElement("div");
      actions.className = "access-actions";
      [
        ["approve", "Approve", "btn-primary"],
        ["decline", "Decline", "btn-outline"]
      ].forEach(([decision, label, buttonClass]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `btn ${buttonClass}`;
        button.dataset.caregiverId = String(caregiver.id);
        button.dataset.caregiverDecision = decision;
        button.textContent = label;
        actions.appendChild(button);
      });
      request.append(description, actions);
      caregiverAccessRequests.appendChild(request);
    });
  }

  if (caregivers.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No caregivers currently have access to your schedule.";
    caregiverLinkedList.appendChild(empty);
  } else {
    caregivers.forEach(caregiver => {
      const link = document.createElement("div");
      link.className = "access-request";
      const name = document.createElement("strong");
      name.textContent = caregiver.name;
      const revoke = document.createElement("button");
      revoke.type = "button";
      revoke.className = "btn btn-outline";
      revoke.dataset.caregiverId = String(caregiver.id);
      revoke.dataset.caregiverDecision = "revoke";
      revoke.textContent = "Remove access";
      link.append(name, revoke);
      caregiverLinkedList.appendChild(link);
    });
  }
}

function renderApp() {
  const isPatient = currentRole === "patient";
  const isDoctor = currentRole === "clinician";
  const isCaregiver = currentRole === "caregiver";
  const hasDoctor = isPatient && selectedDoctorId !== null;
  const hasPatient = isDoctor && selectedPatientId !== null;
  const hasCaregiverPatient = isCaregiver && selectedPatientId !== null;
  const selectedPatient = patients.find(patient => patient.id === selectedPatientId);

  patientDoctorPanel.hidden = !isPatient;
  patientCaregiverPanel.hidden = !isPatient;
  linkedPatientsPanel.hidden = !(isDoctor || isCaregiver);
  caregiverRequestPanel.hidden = !isCaregiver;
  patientConcernPanel.hidden = !hasDoctor;
  messagesPanel.hidden = !(hasDoctor || hasPatient);
  formPanel.hidden = !hasPatient;
  resetDayButton.hidden = !isPatient;

  populateSelect(patientDoctorSelect, doctors, selectedDoctorId, "Select a doctor", "No doctors registered yet");
  populateSelect(
    linkedPatientSelect,
    patients,
    selectedPatientId,
    "Select a patient",
    isCaregiver ? "No patient access approved yet" : "No patients connected yet"
  );
  document.getElementById("linked-patients-title").textContent = isCaregiver
    ? "Patients who approved your access"
    : "Connected Patients";
  document.getElementById("linked-patients-tag").textContent = isCaregiver
    ? "Patient-approved access"
    : "Private Care Links";
  document.getElementById("linked-patients-intro").textContent = isCaregiver
    ? "Choose an approved patient to review their medication schedule and report doses."
    : "Choose a connected patient to view their prescriptions and private conversation.";
  document.getElementById("linked-patient-label").textContent = isCaregiver
    ? "Patient with approved access"
    : "Patient";

  const linkedDoctor = doctors.find(doctor => doctor.id === selectedDoctorId);
  patientDoctorStatus.textContent = linkedDoctor
    ? `Your selected doctor is ${linkedDoctor.name}. Only this doctor can see your messages and new health concerns.`
    : doctors.length
      ? "Select a doctor to share prescription questions and private messages."
      : "No doctor accounts are available yet. You can select one after a doctor registers.";
  linkedPatientStatus.textContent = isCaregiver
    ? patients.length
      ? `You can view and report adherence for ${selectedPatient ? selectedPatient.name : "the selected patient"}.`
      : "No patient has approved your access yet. Request access below using the patient's registered email."
    : patients.length
      ? "Choose a patient to view their prescriptions and private conversation."
      : "No patients have connected to your account yet.";
  document.getElementById("messages-title").textContent = isPatient && linkedDoctor
    ? `Private conversation with ${linkedDoctor.name}`
    : hasPatient
      ? `Private conversation with ${patients.find(patient => patient.id === selectedPatientId).name}`
      : "Private Messages";
  document.getElementById("medication-list-title").textContent = isPatient
    ? "Prescriptions from Your Doctor"
    : isDoctor
      ? "Prescriptions for Connected Patients"
      : hasCaregiverPatient
        ? `Medication schedule for ${selectedPatient ? selectedPatient.name : "your patient"}`
        : "Patient Medication Schedule";
  document.getElementById("patient-medication-guidance").hidden = !isPatient;
  document.getElementById("caregiver-medication-guidance").hidden = !hasCaregiverPatient;

  const signals = evaluateSafetySignals();
  document.getElementById("kpi-alerts").textContent = signals.length;
  document.getElementById("kpi-active").textContent = prescriptions.length;
  const scheduledDoses = prescriptions.flatMap(getPrescriptionDoses);
  const takenCount = scheduledDoses.filter(dose => dose.status === "taken").length;
  document.getElementById("kpi-adherence").textContent = isCaregiver && !hasCaregiverPatient
    ? "—"
    : scheduledDoses.length === 0
      ? "—"
      : `${Math.round((takenCount / scheduledDoses.length) * 100)}%`;
  document.getElementById("kpi-adherence-sub").textContent = isCaregiver && !hasCaregiverPatient
    ? "Waiting for patient-approved access"
    : scheduledDoses.length === 0
      ? "No scheduled doses yet"
      : `${takenCount} of ${scheduledDoses.length} scheduled doses reported taken`;

  alertsListEl.innerHTML = signals.length === 0
    ? '<p class="muted">No active conflicts, duplicate records, or missed-dose escalations.</p>'
    : signals.map(signal => `
        <div class="alert-item ${signal.type === "critical" ? "critical" : ""}">
          ${escapeHtml(signal.text)}
        </div>
      `).join("");

  medListEl.innerHTML = prescriptions.length === 0
    ? `<p class="muted">${isPatient
      ? "Your doctor has not sent any prescriptions yet."
      : isDoctor
        ? "No prescriptions are available for your connected patients yet."
        : hasCaregiverPatient
          ? "This patient's doctor has not sent any prescriptions yet."
          : "Select a patient with approved access to view their medication schedule."}</p>`
    : prescriptions.map(rx => {
      const doses = getPrescriptionDoses(rx);
      const overallStatus = getPrescriptionStatus(rx);
      const canVerify = isDoctor && rx.createdByUserId === Number(activeUser.id) && !rx.clinicianVerified;
      return `
        <article class="med-card status-${escapeHtml(overallStatus)}">
          <div class="med-card-main">
            <div>
              <div class="med-title-row">
                <strong>${escapeHtml(rx.name)}</strong>
                <span class="tag">${escapeHtml(rx.schedule)}</span>
                <span class="tag ${overallStatus === "taken" ? "tag-verified" : overallStatus === "missed" ? "tag-review" : ""}">
                  ${overallStatus === "taken" ? "All doses reported taken" : overallStatus === "missed" ? "Missed dose reported" : "Doses pending"}
                </span>
                ${rx.clinicianVerified
                  ? '<span class="tag tag-verified">Clinician Verified</span>'
                  : '<span class="tag tag-review">Unverified Entry</span>'}
              </div>
              <div class="med-meta">
                ${isDoctor && rx.patientName
                  ? `<span><strong>Patient:</strong> ${escapeHtml(rx.patientName)}</span>`
                  : ""}
                <span><strong>Ingredient:</strong> ${escapeHtml(rx.ingredient)}</span>
                <span><strong>Doctor:</strong> ${escapeHtml(rx.prescriberName || rx.doctor || "Unspecified")}</span>
                <span><strong>Pills remaining:</strong> ${Number(rx.refillsLeft) || 0}</span>
                <span><strong>Doctor's instructions:</strong> ${escapeHtml(rx.instructions || "No additional instructions provided.")}</span>
              </div>
            </div>
            ${canVerify
              ? `<button class="btn btn-verify" data-verify-id="${rx.id}">Verify Rx</button>`
              : ""}
          </div>
          <div class="med-dose-list">
            ${doses.map(dose => {
              const isLegacyDose = Boolean(dose.legacy);
              const shiftName = dose.shift === "morning"
                ? "Morning"
                : dose.shift === "evening"
                  ? "Evening"
                  : "Scheduled dose";
              const shiftCode = dose.shift === "morning"
                ? "AM"
                : dose.shift === "evening"
                  ? "PM"
                  : "Rx";
              const doseTime = isLegacyDose
                ? String(dose.scheduledTime || "")
                : `${formatDoseTime(dose.scheduledTime)} · ${dose.pillsPerDose} pill${dose.pillsPerDose === 1 ? "" : "s"}`;
              const doseStatusLabel = dose.status === "taken"
                ? "Reported taken"
                : dose.status === "missed"
                  ? "Reported missed"
                  : "Pending";
              const reporter = dose.adherenceReporterName && dose.adherenceReportedAt
                ? `<span class="med-dose-reporter">Reported by ${escapeHtml(dose.adherenceReporterName)} · ${escapeHtml(dose.adherenceReportedAt)}</span>`
                : "";
              return `
                <div class="med-dose-row">
                  <div class="med-dose-info">
                    <span class="med-dose-shift">${shiftCode}</span>
                    <span class="med-dose-label">
                      <strong>${shiftName}</strong>
                      <span>${escapeHtml(doseTime)}</span>
                    </span>
                  </div>
                  <div class="med-dose-report">
                    <span class="tag ${dose.status === "taken" ? "tag-verified" : dose.status === "missed" ? "tag-review" : ""}">
                      ${doseStatusLabel}
                    </span>
                    ${reporter}
                  </div>
                  ${!isDoctor
                    ? `<div class="med-dose-actions">
                        <button class="btn btn-taken" data-dose-id="${isLegacyDose ? "" : dose.id}"
                          data-legacy-id="${isLegacyDose ? rx.id : ""}" data-dose-status="taken">Mark Taken</button>
                        <button class="btn btn-missed" data-dose-id="${isLegacyDose ? "" : dose.id}"
                          data-legacy-id="${isLegacyDose ? rx.id : ""}" data-dose-status="missed">Report Missed</button>
                      </div>`
                    : ""}
                </div>
              `;
            }).join("")}
          </div>
        </article>
      `;
    }).join("");

  renderMessages();
  if (isPatient) renderCaregiverAccess();
  auditLogEl.innerHTML = auditLogs.map(entry => `<li>${escapeHtml(entry)}</li>`).join("");
}

async function refreshDashboard(patientId) {
  const query = ["clinician", "caregiver"].includes(currentRole) && patientId !== null && patientId !== undefined
    ? { patientId }
    : {};
  const result = await api("dashboard", null, query);
  activeUser = result.user;
  currentRole = VALID_ROLES.includes(activeUser.category) ? activeUser.category : "patient";
  csrfToken = result.csrfToken;
  prescriptions = result.prescriptions;
  auditLogs = result.auditLogs;
  doctors = result.doctors;
  patients = result.patients;
  caregivers = result.caregivers;
  caregiverRequests = result.caregiverRequests;
  messages = result.messages;
  selectedDoctorId = result.selectedDoctorId;
  selectedPatientId = result.selectedPatientId;
  if (roleSelect) {
    roleSelect.value = currentRole;
    roleSelect.disabled = true;
    roleSelect.title = "Your account role controls these permissions.";
  }
  renderDashboardProfile();
  renderApp();
}

function getConversationScope() {
  if (currentRole === "patient" && selectedDoctorId !== null) {
    return {
      key: `patient:${activeUser.id}:${selectedDoctorId}`,
      query: {}
    };
  }
  if (currentRole === "clinician" && selectedPatientId !== null) {
    return {
      key: `doctor:${activeUser.id}:${selectedPatientId}`,
      query: { patientId: selectedPatientId }
    };
  }
  return null;
}

async function refreshPrivateConversation() {
  if (document.hidden || messagesPanel.hidden || !activeUser || messagePollInFlight) return;
  const requestedScope = getConversationScope();
  if (!requestedScope) return;

  messagePollInFlight = true;
  try {
    const result = await api("messages", null, requestedScope.query);
    const currentScope = getConversationScope();
    if (!currentScope || currentScope.key !== requestedScope.key) return;

    const hasChanged = result.messages.length !== messages.length
      || result.messages.some((message, index) => !messages[index] || messages[index].id !== message.id);
    messages = result.messages;
    if (hasChanged) renderMessages();
  } catch (error) {
    showError(error.message);
  } finally {
    messagePollInFlight = false;
  }
}

if (patientDoctorForm) {
  patientDoctorForm.addEventListener("submit", async event => {
    event.preventDefault();
    const doctorId = Number.parseInt(patientDoctorSelect.value, 10);
    if (!doctorId) {
      showError("Select a doctor before saving.");
      return;
    }
    try {
      await api("link-doctor", { doctorId });
      clearError();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (caregiverRequestForm) {
  caregiverRequestForm.addEventListener("submit", async event => {
    event.preventDefault();
    const patientEmail = document.getElementById("caregiver-patient-email").value.trim();
    try {
      const result = await api("request-caregiver-access", { patientEmail });
      clearError();
      caregiverRequestStatus.textContent = result.message;
      caregiverRequestForm.reset();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (patientCaregiverPanel) {
  patientCaregiverPanel.addEventListener("click", async event => {
    const button = event.target.closest("[data-caregiver-decision]");
    if (!button) return;
    try {
      await api("respond-caregiver-access", {
        caregiverId: Number.parseInt(button.dataset.caregiverId, 10),
        decision: button.dataset.caregiverDecision
      });
      clearError();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (linkedPatientSelect) {
  linkedPatientSelect.addEventListener("change", async () => {
    const patientId = Number.parseInt(linkedPatientSelect.value, 10);
    try {
      await refreshDashboard(patientId || null);
      clearError();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (patientConcernForm) {
  patientConcernForm.addEventListener("submit", async event => {
    event.preventDefault();
    const condition = document.getElementById("patient-condition").value.trim();
    const symptoms = document.getElementById("patient-concern").value.trim();
    const body = [
      `Patient-reported condition (not a diagnosis): ${condition || "Not specified"}`,
      `Symptoms or health concern: ${symptoms}`
    ].join("\n");
    try {
      await api("send-message", { type: "concern", body });
      clearError();
      patientConcernForm.reset();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (messageForm) {
  messageForm.addEventListener("submit", async event => {
    event.preventDefault();
    const body = document.getElementById("message-text").value.trim();
    if (!body || messageSending) return;
    const message = { type: "message", body };
    if (currentRole === "clinician" && selectedPatientId !== null) {
      message.patientId = selectedPatientId;
    }
    const submitButton = messageForm.querySelector('button[type="submit"]');
    messageSending = true;
    submitButton.disabled = true;
    try {
      await api("send-message", message);
      clearError();
      messageForm.reset();
      await refreshDashboard(selectedPatientId);
    } catch (error) {
      showError(error.message);
    } finally {
      messageSending = false;
      submitButton.disabled = false;
    }
  });
}

function openPrescriptionReview(formData) {
  const patient = patients.find(item => item.id === formData.patientId);
  if (!patient) {
    showError("Select a connected patient before reviewing the prescription.");
    return;
  }
  pendingPrescription = formData;
  prescriptionReviewReturnFocus = medForm.querySelector('button[type="submit"]');
  document.getElementById("review-patient").textContent = patient.name;
  document.getElementById("review-medication").textContent = formData.name;
  document.getElementById("review-ingredient").textContent = formData.ingredient;
  document.getElementById("review-morning").textContent =
    `${formatDoseTime(formData.morningTime)} · ${formData.pillsPerMorning} pill${formData.pillsPerMorning === 1 ? "" : "s"}`;
  document.getElementById("review-evening").textContent =
    `${formatDoseTime(formData.eveningTime)} · ${formData.pillsPerEvening} pill${formData.pillsPerEvening === 1 ? "" : "s"}`;
  document.getElementById("review-stock").textContent =
    `${formData.refillsLeft} pill${formData.refillsLeft === 1 ? "" : "s"}`;
  document.getElementById("review-instructions").textContent = formData.instructions;
  const feedback = document.getElementById("prescription-review-feedback");
  feedback.textContent = "";
  feedback.hidden = true;
  prescriptionReviewModal.hidden = false;
  prescriptionReviewModal.setAttribute("aria-hidden", "false");
  prescriptionReviewModal.classList.add("open");
  document.getElementById("prescription-review-cancel").focus();
}

function closePrescriptionReview(force = false) {
  if (prescriptionReviewConfirm.disabled && !force) return;
  prescriptionReviewModal.classList.remove("open");
  prescriptionReviewModal.hidden = true;
  prescriptionReviewModal.setAttribute("aria-hidden", "true");
  pendingPrescription = null;
  if (prescriptionReviewReturnFocus) prescriptionReviewReturnFocus.focus();
}

prescriptionReviewClose.addEventListener("click", () => closePrescriptionReview());
prescriptionReviewCancel.addEventListener("click", () => closePrescriptionReview());
prescriptionReviewModal.addEventListener("click", event => {
  if (event.target === prescriptionReviewModal) closePrescriptionReview();
});
document.addEventListener("keydown", event => {
  if (!prescriptionReviewModal.classList.contains("open")) return;
  if (event.key === "Escape") {
    closePrescriptionReview();
    return;
  }
  if (event.key === "Tab") {
    const focusable = [...prescriptionReviewModal.querySelectorAll("button:not(:disabled)")];
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !prescriptionReviewModal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

prescriptionReviewConfirm.addEventListener("click", async () => {
  if (!pendingPrescription || prescriptionReviewConfirm.disabled) return;
  const patientId = pendingPrescription.patientId;
  const originalLabel = prescriptionReviewConfirm.textContent;
  prescriptionReviewConfirm.disabled = true;
  prescriptionReviewClose.disabled = true;
  prescriptionReviewCancel.disabled = true;
  prescriptionReviewConfirm.textContent = "Sending...";
  document.querySelector(".prescription-review-dialog").focus();
  try {
    await api("add-prescription", pendingPrescription);
    clearError();
    closePrescriptionReview(true);
    medForm.reset();
    await refreshDashboard(patientId);
  } catch (error) {
    if (prescriptionReviewModal.classList.contains("open")) {
      const feedback = document.getElementById("prescription-review-feedback");
      feedback.textContent = error.message;
      feedback.hidden = false;
    } else {
      showError(error.message);
    }
  } finally {
    prescriptionReviewConfirm.disabled = false;
    prescriptionReviewClose.disabled = false;
    prescriptionReviewCancel.disabled = false;
    prescriptionReviewConfirm.textContent = originalLabel;
    if (prescriptionReviewModal.classList.contains("open")) prescriptionReviewConfirm.focus();
  }
});

if (medForm) {
  medForm.addEventListener("submit", event => {
    event.preventDefault();
    if (selectedPatientId === null) {
      showError("Select a connected patient before sending a prescription.");
      return;
    }
    const formData = {
      patientId: selectedPatientId,
      name: document.getElementById("med-name").value.trim(),
      ingredient: document.getElementById("med-ingredient").value.trim(),
      morningTime: document.getElementById("med-morning-time").value,
      pillsPerMorning: Number.parseInt(document.getElementById("med-morning-pills").value, 10),
      eveningTime: document.getElementById("med-evening-time").value,
      pillsPerEvening: Number.parseInt(document.getElementById("med-evening-pills").value, 10),
      refillsLeft: Number.parseInt(document.getElementById("med-refills").value, 10),
      instructions: document.getElementById("med-instructions").value.trim()
    };
    clearError();
    openPrescriptionReview(formData);
  });
}

medListEl.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;
  try {
    if (button.dataset.doseId || button.dataset.legacyId) {
      const doseUpdate = { status: button.dataset.doseStatus };
      if (button.dataset.doseId) {
        doseUpdate.doseId = Number(button.dataset.doseId);
      } else {
        doseUpdate.id = Number(button.dataset.legacyId);
      }
      if (currentRole === "caregiver") {
        doseUpdate.patientId = selectedPatientId;
      }
      await api("dose-status", doseUpdate);
    } else if (button.dataset.verifyId) {
      await api("verify-prescription", { id: Number(button.dataset.verifyId) });
    } else {
      return;
    }
    clearError();
    await refreshDashboard(currentRole === "caregiver" ? selectedPatientId : undefined);
  } catch (error) {
    showError(error.message);
  }
});

document.getElementById("reset-day-btn").addEventListener("click", async () => {
  try {
    await api("reset-day", {});
    clearError();
    await refreshDashboard();
  } catch (error) {
    showError(error.message);
  }
});

async function initialize() {
  try {
    const session = await api("session");
    if (!session.user) {
      window.location.href = "homepage.html";
      return;
    }
    activeUser = session.user;
    csrfToken = session.csrfToken;
    await refreshDashboard();
    window.setInterval(refreshPrivateConversation, 5000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshPrivateConversation();
    });
  } catch (error) {
    if (error.status === 401) {
      window.location.href = "homepage.html";
      return;
    }
    showError("Backend unavailable. Start Apache and MySQL in XAMPP, then refresh.");
    console.error(error);
  }
}

initialize();
=======
const API_URL = "backend/api.php";
const CATEGORY_LABELS = {
  patient: "Patient",
  caregiver: "Caregiver",
  clinician: "Doctor"
};
const VALID_ROLES = Object.keys(CATEGORY_LABELS);

let prescriptions = [];
let auditLogs = [];
let doctors = [];
let patients = [];
let caregivers = [];
let caregiverRequests = [];
let messages = [];
let activeUser = null;
let currentRole = "patient";
let selectedDoctorId = null;
let selectedPatientId = null;
let csrfToken = "";
let messagePollInFlight = false;
let messageSending = false;
let pendingPrescription = null;

const roleSelect = document.getElementById("role-select");
const medForm = document.getElementById("med-form");
const formPanel = document.getElementById("prescription-form-panel");
const medListEl = document.getElementById("medication-list");
const alertsListEl = document.getElementById("safety-alerts-list");
const auditLogEl = document.getElementById("audit-log");
const serverFeedback = document.getElementById("server-feedback");
const patientDoctorPanel = document.getElementById("patient-doctor-panel");
const patientDoctorForm = document.getElementById("patient-doctor-form");
const patientDoctorSelect = document.getElementById("patient-doctor-select");
const patientDoctorStatus = document.getElementById("patient-doctor-status");
const linkedPatientsPanel = document.getElementById("linked-patients-panel");
const linkedPatientSelect = document.getElementById("linked-patient-select");
const linkedPatientStatus = document.getElementById("linked-patient-status");
const caregiverRequestPanel = document.getElementById("caregiver-request-panel");
const caregiverRequestForm = document.getElementById("caregiver-request-form");
const caregiverRequestStatus = document.getElementById("caregiver-request-status");
const patientCaregiverPanel = document.getElementById("patient-caregiver-panel");
const caregiverAccessRequests = document.getElementById("caregiver-access-requests");
const caregiverLinkedList = document.getElementById("caregiver-linked-list");
const patientConcernPanel = document.getElementById("patient-concern-panel");
const patientConcernForm = document.getElementById("patient-concern-form");
const messagesPanel = document.getElementById("messages-panel");
const messageList = document.getElementById("message-list");
const messageForm = document.getElementById("message-form");
const resetDayButton = document.getElementById("reset-day-btn");
const prescriptionReviewModal = document.getElementById("prescription-review-modal");
const prescriptionReviewConfirm = document.getElementById("prescription-review-confirm");
const prescriptionReviewClose = document.getElementById("prescription-review-close");
const prescriptionReviewCancel = document.getElementById("prescription-review-cancel");
let prescriptionReviewReturnFocus = null;

async function api(action, data, query = {}) {
  const headers = {};
  const options = { method: data ? "POST" : "GET", credentials: "same-origin", headers };
  if (data) {
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrfToken;
    options.body = JSON.stringify(data);
  }
  const params = new URLSearchParams({ action });
  Object.entries(query).forEach(([key, value]) => {
    if (value !== null && value !== undefined) params.set(key, String(value));
  });
  const response = await fetch(`${API_URL}?${params.toString()}`, options);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(result.error || "The request failed.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

function formatDoseTime(value) {
  const [hourText, minuteText = "00"] = String(value || "").split(":");
  const hour = Number(hourText);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return String(value || "");
  const minute = minuteText.slice(0, 2).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
}

function getPrescriptionDoses(prescription) {
  if (Array.isArray(prescription.doses) && prescription.doses.length) {
    return prescription.doses;
  }
  return [{
    id: prescription.id,
    shift: "scheduled",
    scheduledTime: prescription.schedule,
    status: prescription.status,
    pillsPerDose: 1,
    adherenceReporterName: prescription.adherenceReporterName,
    adherenceReportedAt: prescription.adherenceReportedAt,
    legacy: true
  }];
}

function getPrescriptionStatus(prescription) {
  const doses = getPrescriptionDoses(prescription);
  if (doses.every(dose => dose.status === "taken")) return "taken";
  if (doses.some(dose => dose.status === "missed")) return "missed";
  return "pending";
}

function showError(message) {
  serverFeedback.textContent = message;
  serverFeedback.hidden = false;
}

function clearError() {
  serverFeedback.textContent = "";
  serverFeedback.hidden = true;
}

function getInitials(name) {
  const parts = String(name || "U").trim().split(/\s+/);
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("") || "U";
}

function renderDashboardProfile() {
  const container = document.getElementById("dashboard-profile-corner");
  if (!container) return;
  if (!activeUser) {
    container.innerHTML = '<a href="homepage.html" class="profile-login-link">Login / Register</a>';
    return;
  }

  const role = CATEGORY_LABELS[activeUser.category] || "Member";
  container.innerHTML = `
    <button type="button" class="profile-pill" id="dash-profile-btn" aria-expanded="false">
      <span class="profile-avatar">${escapeHtml(getInitials(activeUser.name))}</span>
      <span class="profile-meta">
        <strong>${escapeHtml(activeUser.name)}</strong>
        <span>${role}</span>
      </span>
    </button>
    <div class="profile-dropdown" id="dash-profile-dropdown">
      <div class="profile-dropdown-header">
        <strong>${escapeHtml(activeUser.name)}</strong>
        <small>${escapeHtml(activeUser.email || "")}</small>
        <span class="profile-role-badge">${role}</span>
      </div>
      <button type="button" class="profile-action-btn" id="dash-logout-btn">Logout</button>
    </div>
  `;

  const button = document.getElementById("dash-profile-btn");
  const dropdown = document.getElementById("dash-profile-dropdown");
  button.addEventListener("click", event => {
    event.stopPropagation();
    const isOpen = dropdown.classList.toggle("open");
    button.setAttribute("aria-expanded", String(isOpen));
  });
  document.getElementById("dash-logout-btn").addEventListener("click", async () => {
    try {
      await api("logout", {});
      window.location.href = "homepage.html";
    } catch (error) {
      showError(error.message);
    }
  });
}

document.addEventListener("click", () => {
  const dropdown = document.getElementById("dash-profile-dropdown");
  const button = document.getElementById("dash-profile-btn");
  if (dropdown && dropdown.classList.contains("open")) {
    dropdown.classList.remove("open");
    if (button) button.setAttribute("aria-expanded", "false");
  }
});

function evaluateSafetySignals() {
  const signals = [];
  const ingredientMap = new Map();
  prescriptions.forEach(rx => {
    const key = String(rx.ingredient).trim().toLowerCase();
    if (ingredientMap.has(key)) {
      signals.push({
        type: "critical",
        text: `Possible Duplicate Active Ingredient (${rx.ingredient}): Found in both "${ingredientMap.get(key)}" and "${rx.name}". Professional pharmacist/doctor review recommended before taking both.`
      });
    } else {
      ingredientMap.set(key, rx.name);
    }

    if (!rx.doctor || !rx.doctor.trim()) {
      signals.push({
        type: "warning",
        text: `Missing Prescriber Info: "${rx.name}" has no assigned doctor. Confirm prescription source.`
      });
    }
    if (rx.refillsLeft <= 5) {
      signals.push({
        type: "warning",
        text: `Refill Needed Soon: Only ${rx.refillsLeft} doses remaining for "${rx.name}". Contact pharmacy for renewal.`
      });
    }
    if (getPrescriptionDoses(rx).some(dose => dose.status === "missed")) {
      signals.push({
        type: "critical",
        text: `Caregiver & Clinician Escalation: A scheduled dose for "${rx.name}" was reported MISSED.`
      });
    }
  });
  return signals;
}

function populateSelect(select, options, selectedId, placeholderLabel, emptyLabel) {
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = options.length ? placeholderLabel : emptyLabel;
  select.appendChild(placeholder);

  options.forEach(optionData => {
    const option = document.createElement("option");
    option.value = String(optionData.id);
    option.textContent = optionData.name;
    select.appendChild(option);
  });

  select.value = selectedId === null ? "" : String(selectedId);
  select.disabled = options.length === 0;
}

function renderMessages() {
  messageList.replaceChildren();
  if (messages.length === 0) {
    const empty = document.createElement("p");
    empty.className = "message-empty muted";
    empty.textContent = "No messages yet. Start the private conversation below.";
    messageList.appendChild(empty);
    return;
  }

  messages.forEach((message, index) => {
    const item = document.createElement("article");
    item.className = `message-item${message.senderId === Number(activeUser.id) ? " message-own" : ""}`;
    if (index === messages.length - 1) item.classList.add("message-enter");
    const header = document.createElement("div");
    header.className = "message-header";
    const sender = document.createElement("strong");
    sender.textContent = message.senderName;
    const kind = document.createElement("span");
    kind.className = message.type === "concern" ? "tag tag-review" : "tag";
    kind.textContent = message.type === "concern" ? "Health concern" : "Message";
    const timestamp = document.createElement("time");
    timestamp.textContent = message.createdAt;
    header.append(sender, kind, timestamp);
    const body = document.createElement("p");
    body.textContent = message.body;
    item.append(header, body);
    messageList.appendChild(item);
  });
  messageList.scrollTop = messageList.scrollHeight;
}

function renderCaregiverAccess() {
  caregiverAccessRequests.replaceChildren();
  caregiverLinkedList.replaceChildren();

  if (caregiverRequests.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "There are no caregiver requests waiting for your approval.";
    caregiverAccessRequests.appendChild(empty);
  } else {
    caregiverRequests.forEach(caregiver => {
      const request = document.createElement("div");
      request.className = "access-request";
      const description = document.createElement("p");
      description.textContent = `${caregiver.name} requested access to your medication schedule.`;
      const actions = document.createElement("div");
      actions.className = "access-actions";
      [
        ["approve", "Approve", "btn-primary"],
        ["decline", "Decline", "btn-outline"]
      ].forEach(([decision, label, buttonClass]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `btn ${buttonClass}`;
        button.dataset.caregiverId = String(caregiver.id);
        button.dataset.caregiverDecision = decision;
        button.textContent = label;
        actions.appendChild(button);
      });
      request.append(description, actions);
      caregiverAccessRequests.appendChild(request);
    });
  }

  if (caregivers.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No caregivers currently have access to your schedule.";
    caregiverLinkedList.appendChild(empty);
  } else {
    caregivers.forEach(caregiver => {
      const link = document.createElement("div");
      link.className = "access-request";
      const name = document.createElement("strong");
      name.textContent = caregiver.name;
      const revoke = document.createElement("button");
      revoke.type = "button";
      revoke.className = "btn btn-outline";
      revoke.dataset.caregiverId = String(caregiver.id);
      revoke.dataset.caregiverDecision = "revoke";
      revoke.textContent = "Remove access";
      link.append(name, revoke);
      caregiverLinkedList.appendChild(link);
    });
  }
}

function renderApp() {
  const isPatient = currentRole === "patient";
  const isDoctor = currentRole === "clinician";
  const isCaregiver = currentRole === "caregiver";
  const hasDoctor = isPatient && selectedDoctorId !== null;
  const hasPatient = isDoctor && selectedPatientId !== null;
  const hasCaregiverPatient = isCaregiver && selectedPatientId !== null;
  const selectedPatient = patients.find(patient => patient.id === selectedPatientId);

  patientDoctorPanel.hidden = !isPatient;
  patientCaregiverPanel.hidden = !isPatient;
  linkedPatientsPanel.hidden = !(isDoctor || isCaregiver);
  caregiverRequestPanel.hidden = !isCaregiver;
  patientConcernPanel.hidden = !hasDoctor;
  messagesPanel.hidden = !(hasDoctor || hasPatient);
  formPanel.hidden = !hasPatient;
  resetDayButton.hidden = !isPatient;

  populateSelect(patientDoctorSelect, doctors, selectedDoctorId, "Select a doctor", "No doctors registered yet");
  populateSelect(
    linkedPatientSelect,
    patients,
    selectedPatientId,
    "Select a patient",
    isCaregiver ? "No patient access approved yet" : "No patients connected yet"
  );
  document.getElementById("linked-patients-title").textContent = isCaregiver
    ? "Patients who approved your access"
    : "Connected Patients";
  document.getElementById("linked-patients-tag").textContent = isCaregiver
    ? "Patient-approved access"
    : "Private Care Links";
  document.getElementById("linked-patients-intro").textContent = isCaregiver
    ? "Choose an approved patient to review their medication schedule and report doses."
    : "Choose a connected patient to view their prescriptions and private conversation.";
  document.getElementById("linked-patient-label").textContent = isCaregiver
    ? "Patient with approved access"
    : "Patient";

  const linkedDoctor = doctors.find(doctor => doctor.id === selectedDoctorId);
  patientDoctorStatus.textContent = linkedDoctor
    ? `Your selected doctor is ${linkedDoctor.name}. Only this doctor can see your messages and new health concerns.`
    : doctors.length
      ? "Select a doctor to share prescription questions and private messages."
      : "No doctor accounts are available yet. You can select one after a doctor registers.";
  linkedPatientStatus.textContent = isCaregiver
    ? patients.length
      ? `You can view and report adherence for ${selectedPatient ? selectedPatient.name : "the selected patient"}.`
      : "No patient has approved your access yet. Request access below using the patient's registered email."
    : patients.length
      ? "Choose a patient to view their prescriptions and private conversation."
      : "No patients have connected to your account yet.";
  document.getElementById("messages-title").textContent = isPatient && linkedDoctor
    ? `Private conversation with ${linkedDoctor.name}`
    : hasPatient
      ? `Private conversation with ${patients.find(patient => patient.id === selectedPatientId).name}`
      : "Private Messages";
  document.getElementById("medication-list-title").textContent = isPatient
    ? "Prescriptions from Your Doctor"
    : isDoctor
      ? "Prescriptions for Connected Patients"
      : hasCaregiverPatient
        ? `Medication schedule for ${selectedPatient ? selectedPatient.name : "your patient"}`
        : "Patient Medication Schedule";
  document.getElementById("patient-medication-guidance").hidden = !isPatient;
  document.getElementById("caregiver-medication-guidance").hidden = !hasCaregiverPatient;

  const signals = evaluateSafetySignals();
  document.getElementById("kpi-alerts").textContent = signals.length;
  document.getElementById("kpi-active").textContent = prescriptions.length;
  const scheduledDoses = prescriptions.flatMap(getPrescriptionDoses);
  const takenCount = scheduledDoses.filter(dose => dose.status === "taken").length;
  document.getElementById("kpi-adherence").textContent = isCaregiver && !hasCaregiverPatient
    ? "—"
    : scheduledDoses.length === 0
      ? "—"
      : `${Math.round((takenCount / scheduledDoses.length) * 100)}%`;
  document.getElementById("kpi-adherence-sub").textContent = isCaregiver && !hasCaregiverPatient
    ? "Waiting for patient-approved access"
    : scheduledDoses.length === 0
      ? "No scheduled doses yet"
      : `${takenCount} of ${scheduledDoses.length} scheduled doses reported taken`;

  alertsListEl.innerHTML = signals.length === 0
    ? '<p class="muted">No active conflicts, duplicate records, or missed-dose escalations.</p>'
    : signals.map(signal => `
        <div class="alert-item ${signal.type === "critical" ? "critical" : ""}">
          ${escapeHtml(signal.text)}
        </div>
      `).join("");

  medListEl.innerHTML = prescriptions.length === 0
    ? `<p class="muted">${isPatient
      ? "Your doctor has not sent any prescriptions yet."
      : isDoctor
        ? "No prescriptions are available for your connected patients yet."
        : hasCaregiverPatient
          ? "This patient's doctor has not sent any prescriptions yet."
          : "Select a patient with approved access to view their medication schedule."}</p>`
    : prescriptions.map(rx => {
      const doses = getPrescriptionDoses(rx);
      const overallStatus = getPrescriptionStatus(rx);
      const canVerify = isDoctor && rx.createdByUserId === Number(activeUser.id) && !rx.clinicianVerified;
      return `
        <article class="med-card status-${escapeHtml(overallStatus)}">
          <div class="med-card-main">
            <div>
              <div class="med-title-row">
                <strong>${escapeHtml(rx.name)}</strong>
                <span class="tag">${escapeHtml(rx.schedule)}</span>
                <span class="tag ${overallStatus === "taken" ? "tag-verified" : overallStatus === "missed" ? "tag-review" : ""}">
                  ${overallStatus === "taken" ? "All doses reported taken" : overallStatus === "missed" ? "Missed dose reported" : "Doses pending"}
                </span>
                ${rx.clinicianVerified
                  ? '<span class="tag tag-verified">Clinician Verified</span>'
                  : '<span class="tag tag-review">Unverified Entry</span>'}
              </div>
              <div class="med-meta">
                ${isDoctor && rx.patientName
                  ? `<span><strong>Patient:</strong> ${escapeHtml(rx.patientName)}</span>`
                  : ""}
                <span><strong>Ingredient:</strong> ${escapeHtml(rx.ingredient)}</span>
                <span><strong>Doctor:</strong> ${escapeHtml(rx.prescriberName || rx.doctor || "Unspecified")}</span>
                <span><strong>Pills remaining:</strong> ${Number(rx.refillsLeft) || 0}</span>
                <span><strong>Doctor's instructions:</strong> ${escapeHtml(rx.instructions || "No additional instructions provided.")}</span>
              </div>
            </div>
            ${canVerify
              ? `<button class="btn btn-verify" data-verify-id="${rx.id}">Verify Rx</button>`
              : ""}
          </div>
          <div class="med-dose-list">
            ${doses.map(dose => {
              const isLegacyDose = Boolean(dose.legacy);
              const shiftName = dose.shift === "morning"
                ? "Morning"
                : dose.shift === "evening"
                  ? "Evening"
                  : "Scheduled dose";
              const shiftCode = dose.shift === "morning"
                ? "AM"
                : dose.shift === "evening"
                  ? "PM"
                  : "Rx";
              const doseTime = isLegacyDose
                ? String(dose.scheduledTime || "")
                : `${formatDoseTime(dose.scheduledTime)} · ${dose.pillsPerDose} pill${dose.pillsPerDose === 1 ? "" : "s"}`;
              const doseStatusLabel = dose.status === "taken"
                ? "Reported taken"
                : dose.status === "missed"
                  ? "Reported missed"
                  : "Pending";
              const reporter = dose.adherenceReporterName && dose.adherenceReportedAt
                ? `<span class="med-dose-reporter">Reported by ${escapeHtml(dose.adherenceReporterName)} · ${escapeHtml(dose.adherenceReportedAt)}</span>`
                : "";
              return `
                <div class="med-dose-row">
                  <div class="med-dose-info">
                    <span class="med-dose-shift">${shiftCode}</span>
                    <span class="med-dose-label">
                      <strong>${shiftName}</strong>
                      <span>${escapeHtml(doseTime)}</span>
                    </span>
                  </div>
                  <div class="med-dose-report">
                    <span class="tag ${dose.status === "taken" ? "tag-verified" : dose.status === "missed" ? "tag-review" : ""}">
                      ${doseStatusLabel}
                    </span>
                    ${reporter}
                  </div>
                  ${!isDoctor
                    ? `<div class="med-dose-actions">
                        <button class="btn btn-taken" data-dose-id="${isLegacyDose ? "" : dose.id}"
                          data-legacy-id="${isLegacyDose ? rx.id : ""}" data-dose-status="taken">Mark Taken</button>
                        <button class="btn btn-missed" data-dose-id="${isLegacyDose ? "" : dose.id}"
                          data-legacy-id="${isLegacyDose ? rx.id : ""}" data-dose-status="missed">Report Missed</button>
                      </div>`
                    : ""}
                </div>
              `;
            }).join("")}
          </div>
        </article>
      `;
    }).join("");

  renderMessages();
  if (isPatient) renderCaregiverAccess();
  auditLogEl.innerHTML = auditLogs.map(entry => `<li>${escapeHtml(entry)}</li>`).join("");
}

async function refreshDashboard(patientId) {
  const query = ["clinician", "caregiver"].includes(currentRole) && patientId !== null && patientId !== undefined
    ? { patientId }
    : {};
  const result = await api("dashboard", null, query);
  activeUser = result.user;
  currentRole = VALID_ROLES.includes(activeUser.category) ? activeUser.category : "patient";
  csrfToken = result.csrfToken;
  prescriptions = result.prescriptions;
  auditLogs = result.auditLogs;
  doctors = result.doctors;
  patients = result.patients;
  caregivers = result.caregivers;
  caregiverRequests = result.caregiverRequests;
  messages = result.messages;
  selectedDoctorId = result.selectedDoctorId;
  selectedPatientId = result.selectedPatientId;
  if (roleSelect) {
    roleSelect.value = currentRole;
    roleSelect.disabled = true;
    roleSelect.title = "Your account role controls these permissions.";
  }
  renderDashboardProfile();
  renderApp();
}

function getConversationScope() {
  if (currentRole === "patient" && selectedDoctorId !== null) {
    return {
      key: `patient:${activeUser.id}:${selectedDoctorId}`,
      query: {}
    };
  }
  if (currentRole === "clinician" && selectedPatientId !== null) {
    return {
      key: `doctor:${activeUser.id}:${selectedPatientId}`,
      query: { patientId: selectedPatientId }
    };
  }
  return null;
}

async function refreshPrivateConversation() {
  if (document.hidden || messagesPanel.hidden || !activeUser || messagePollInFlight) return;
  const requestedScope = getConversationScope();
  if (!requestedScope) return;

  messagePollInFlight = true;
  try {
    const result = await api("messages", null, requestedScope.query);
    const currentScope = getConversationScope();
    if (!currentScope || currentScope.key !== requestedScope.key) return;

    const hasChanged = result.messages.length !== messages.length
      || result.messages.some((message, index) => !messages[index] || messages[index].id !== message.id);
    messages = result.messages;
    if (hasChanged) renderMessages();
  } catch (error) {
    showError(error.message);
  } finally {
    messagePollInFlight = false;
  }
}

if (patientDoctorForm) {
  patientDoctorForm.addEventListener("submit", async event => {
    event.preventDefault();
    const doctorId = Number.parseInt(patientDoctorSelect.value, 10);
    if (!doctorId) {
      showError("Select a doctor before saving.");
      return;
    }
    try {
      await api("link-doctor", { doctorId });
      clearError();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (caregiverRequestForm) {
  caregiverRequestForm.addEventListener("submit", async event => {
    event.preventDefault();
    const patientEmail = document.getElementById("caregiver-patient-email").value.trim();
    try {
      const result = await api("request-caregiver-access", { patientEmail });
      clearError();
      caregiverRequestStatus.textContent = result.message;
      caregiverRequestForm.reset();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (patientCaregiverPanel) {
  patientCaregiverPanel.addEventListener("click", async event => {
    const button = event.target.closest("[data-caregiver-decision]");
    if (!button) return;
    try {
      await api("respond-caregiver-access", {
        caregiverId: Number.parseInt(button.dataset.caregiverId, 10),
        decision: button.dataset.caregiverDecision
      });
      clearError();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (linkedPatientSelect) {
  linkedPatientSelect.addEventListener("change", async () => {
    const patientId = Number.parseInt(linkedPatientSelect.value, 10);
    try {
      await refreshDashboard(patientId || null);
      clearError();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (patientConcernForm) {
  patientConcernForm.addEventListener("submit", async event => {
    event.preventDefault();
    const condition = document.getElementById("patient-condition").value.trim();
    const symptoms = document.getElementById("patient-concern").value.trim();
    const body = [
      `Patient-reported condition (not a diagnosis): ${condition || "Not specified"}`,
      `Symptoms or health concern: ${symptoms}`
    ].join("\n");
    try {
      await api("send-message", { type: "concern", body });
      clearError();
      patientConcernForm.reset();
      await refreshDashboard();
    } catch (error) {
      showError(error.message);
    }
  });
}

if (messageForm) {
  messageForm.addEventListener("submit", async event => {
    event.preventDefault();
    const body = document.getElementById("message-text").value.trim();
    if (!body || messageSending) return;
    const message = { type: "message", body };
    if (currentRole === "clinician" && selectedPatientId !== null) {
      message.patientId = selectedPatientId;
    }
    const submitButton = messageForm.querySelector('button[type="submit"]');
    messageSending = true;
    submitButton.disabled = true;
    try {
      await api("send-message", message);
      clearError();
      messageForm.reset();
      await refreshDashboard(selectedPatientId);
    } catch (error) {
      showError(error.message);
    } finally {
      messageSending = false;
      submitButton.disabled = false;
    }
  });
}

function openPrescriptionReview(formData) {
  const patient = patients.find(item => item.id === formData.patientId);
  if (!patient) {
    showError("Select a connected patient before reviewing the prescription.");
    return;
  }
  pendingPrescription = formData;
  prescriptionReviewReturnFocus = medForm.querySelector('button[type="submit"]');
  document.getElementById("review-patient").textContent = patient.name;
  document.getElementById("review-medication").textContent = formData.name;
  document.getElementById("review-ingredient").textContent = formData.ingredient;
  document.getElementById("review-morning").textContent =
    `${formatDoseTime(formData.morningTime)} · ${formData.pillsPerMorning} pill${formData.pillsPerMorning === 1 ? "" : "s"}`;
  document.getElementById("review-evening").textContent =
    `${formatDoseTime(formData.eveningTime)} · ${formData.pillsPerEvening} pill${formData.pillsPerEvening === 1 ? "" : "s"}`;
  document.getElementById("review-stock").textContent =
    `${formData.refillsLeft} pill${formData.refillsLeft === 1 ? "" : "s"}`;
  document.getElementById("review-instructions").textContent = formData.instructions;
  const feedback = document.getElementById("prescription-review-feedback");
  feedback.textContent = "";
  feedback.hidden = true;
  prescriptionReviewModal.hidden = false;
  prescriptionReviewModal.setAttribute("aria-hidden", "false");
  prescriptionReviewModal.classList.add("open");
  document.getElementById("prescription-review-cancel").focus();
}

function closePrescriptionReview(force = false) {
  if (prescriptionReviewConfirm.disabled && !force) return;
  prescriptionReviewModal.classList.remove("open");
  prescriptionReviewModal.hidden = true;
  prescriptionReviewModal.setAttribute("aria-hidden", "true");
  pendingPrescription = null;
  if (prescriptionReviewReturnFocus) prescriptionReviewReturnFocus.focus();
}

prescriptionReviewClose.addEventListener("click", () => closePrescriptionReview());
prescriptionReviewCancel.addEventListener("click", () => closePrescriptionReview());
prescriptionReviewModal.addEventListener("click", event => {
  if (event.target === prescriptionReviewModal) closePrescriptionReview();
});
document.addEventListener("keydown", event => {
  if (!prescriptionReviewModal.classList.contains("open")) return;
  if (event.key === "Escape") {
    closePrescriptionReview();
    return;
  }
  if (event.key === "Tab") {
    const focusable = [...prescriptionReviewModal.querySelectorAll("button:not(:disabled)")];
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !prescriptionReviewModal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

prescriptionReviewConfirm.addEventListener("click", async () => {
  if (!pendingPrescription || prescriptionReviewConfirm.disabled) return;
  const patientId = pendingPrescription.patientId;
  const originalLabel = prescriptionReviewConfirm.textContent;
  prescriptionReviewConfirm.disabled = true;
  prescriptionReviewClose.disabled = true;
  prescriptionReviewCancel.disabled = true;
  prescriptionReviewConfirm.textContent = "Sending...";
  document.querySelector(".prescription-review-dialog").focus();
  try {
    await api("add-prescription", pendingPrescription);
    clearError();
    closePrescriptionReview(true);
    medForm.reset();
    await refreshDashboard(patientId);
  } catch (error) {
    if (prescriptionReviewModal.classList.contains("open")) {
      const feedback = document.getElementById("prescription-review-feedback");
      feedback.textContent = error.message;
      feedback.hidden = false;
    } else {
      showError(error.message);
    }
  } finally {
    prescriptionReviewConfirm.disabled = false;
    prescriptionReviewClose.disabled = false;
    prescriptionReviewCancel.disabled = false;
    prescriptionReviewConfirm.textContent = originalLabel;
    if (prescriptionReviewModal.classList.contains("open")) prescriptionReviewConfirm.focus();
  }
});

if (medForm) {
  medForm.addEventListener("submit", event => {
    event.preventDefault();
    if (selectedPatientId === null) {
      showError("Select a connected patient before sending a prescription.");
      return;
    }
    const formData = {
      patientId: selectedPatientId,
      name: document.getElementById("med-name").value.trim(),
      ingredient: document.getElementById("med-ingredient").value.trim(),
      morningTime: document.getElementById("med-morning-time").value,
      pillsPerMorning: Number.parseInt(document.getElementById("med-morning-pills").value, 10),
      eveningTime: document.getElementById("med-evening-time").value,
      pillsPerEvening: Number.parseInt(document.getElementById("med-evening-pills").value, 10),
      refillsLeft: Number.parseInt(document.getElementById("med-refills").value, 10),
      instructions: document.getElementById("med-instructions").value.trim()
    };
    clearError();
    openPrescriptionReview(formData);
  });
}

medListEl.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;
  try {
    if (button.dataset.doseId || button.dataset.legacyId) {
      const doseUpdate = { status: button.dataset.doseStatus };
      if (button.dataset.doseId) {
        doseUpdate.doseId = Number(button.dataset.doseId);
      } else {
        doseUpdate.id = Number(button.dataset.legacyId);
      }
      if (currentRole === "caregiver") {
        doseUpdate.patientId = selectedPatientId;
      }
      await api("dose-status", doseUpdate);
    } else if (button.dataset.verifyId) {
      await api("verify-prescription", { id: Number(button.dataset.verifyId) });
    } else {
      return;
    }
    clearError();
    await refreshDashboard(currentRole === "caregiver" ? selectedPatientId : undefined);
  } catch (error) {
    showError(error.message);
  }
});

document.getElementById("reset-day-btn").addEventListener("click", async () => {
  try {
    await api("reset-day", {});
    clearError();
    await refreshDashboard();
  } catch (error) {
    showError(error.message);
  }
});

async function initialize() {
  try {
    const session = await api("session");
    if (!session.user) {
      window.location.href = "homepage.html";
      return;
    }
    activeUser = session.user;
    csrfToken = session.csrfToken;
    await refreshDashboard();
    window.setInterval(refreshPrivateConversation, 5000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshPrivateConversation();
    });
  } catch (error) {
    if (error.status === 401) {
      window.location.href = "homepage.html";
      return;
    }
    showError("Backend unavailable. Start Apache and MySQL in XAMPP, then refresh.");
    console.error(error);
  }
}

initialize();
>>>>>>> 2029de0 (project update)
