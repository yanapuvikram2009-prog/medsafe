<<<<<<< HEAD
const API_URL = "backend/api.php";
const CATEGORY_LABELS = {
  patient: "Patient",
  caregiver: "Caregiver",
  clinician: "Doctor"
};

const openRegisterBtn = document.getElementById("open-register-btn");
const loginModal = document.getElementById("login-modal");
const registerModal = document.getElementById("register-modal");
const switchToRegister = document.getElementById("switch-to-register");
const switchToLogin = document.getElementById("switch-to-login");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const loginFeedback = document.getElementById("login-feedback");
const registerFeedback = document.getElementById("register-feedback");
const logoutBtn = document.getElementById("logout-btn");
const accountStatus = document.getElementById("account-status");
const homeFeedback = document.getElementById("home-feedback");
const closeModalBtns = document.querySelectorAll("[data-close-modal]");
const loginEmail = document.getElementById("login-email");
const loginPassword = document.getElementById("login-password");
const loginCategory = document.getElementById("login-category");
const registerEmail = document.getElementById("register-email");
const registerName = document.getElementById("register-name");
const registerPassword = document.getElementById("register-password");
const registerCategory = document.getElementById("register-category");
let currentUser = null;
let csrfToken = "";

async function api(action, data) {
  const headers = {};
  const options = { method: data ? "POST" : "GET", credentials: "same-origin", headers };
  if (data) {
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrfToken;
    options.body = JSON.stringify(data);
  }

  const response = await fetch(`${API_URL}?action=${encodeURIComponent(action)}`, options);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

function setFeedback(element, message, type) {
  if (!element) return;
  element.textContent = message;
  element.className = type ? `auth-feedback ${type}` : "auth-feedback";
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function openModal(modal) {
  if (!modal) return;
  [loginModal, registerModal].forEach(other => {
    if (other && other !== modal) closeModal(other);
  });
  setFeedback(loginFeedback, "", "");
  setFeedback(registerFeedback, "", "");
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  const firstInput = modal.querySelector("input");
  if (firstInput) firstInput.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function renderProfileCorner() {
  if (logoutBtn) logoutBtn.disabled = !currentUser;
  if (accountStatus) {
    accountStatus.textContent = currentUser
      ? `${currentUser.name} · ${CATEGORY_LABELS[currentUser.category] || "Member"}`
      : "";
  }
}

function setHomeFeedback(message, type) {
  if (!homeFeedback) return;
  homeFeedback.textContent = message;
  homeFeedback.className = type ? `home-feedback ${type}` : "home-feedback";
  homeFeedback.hidden = !message;
}

document.querySelectorAll("[data-login-role]").forEach(button => {
  button.addEventListener("click", () => {
    loginCategory.value = button.dataset.loginRole;
    openModal(loginModal);
  });
});

if (openRegisterBtn) openRegisterBtn.addEventListener("click", () => openModal(registerModal));
if (switchToRegister) switchToRegister.addEventListener("click", () => openModal(registerModal));
if (switchToLogin) switchToLogin.addEventListener("click", () => openModal(loginModal));
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    if (!currentUser) return;
    try {
      await api("logout", {});
      currentUser = null;
      csrfToken = "";
      renderProfileCorner();
      setHomeFeedback("You have been logged out. Choose a role to sign in again.", "success");
    } catch (error) {
      setHomeFeedback(error.message, "error");
    }
  });
}

closeModalBtns.forEach(button => {
  button.addEventListener("click", () => {
    closeModal(document.getElementById(button.getAttribute("data-close-modal")));
  });
});

[loginModal, registerModal].forEach(modal => {
  if (!modal) return;
  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal(modal);
  });
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeModal(loginModal);
    closeModal(registerModal);
  }
});

function launchDashboard(user) {
  currentUser = user;
  renderProfileCorner();
  setHomeFeedback("", "");
  window.location.href = "med%20safe%20.html";
}

if (registerForm) {
  registerForm.addEventListener("submit", async event => {
    event.preventDefault();
    const name = registerName.value.trim();
    const email = normalizeEmail(registerEmail.value);
    const password = registerPassword.value;
    const category = registerCategory.value;
    if (!name || !isValidEmail(email) || password.length < 8
      || !["patient", "clinician", "caregiver"].includes(category)) {
      setFeedback(registerFeedback, "Enter your name, a valid email, a password of at least 8 characters, and select a role.", "error");
      return;
    }
    try {
      const result = await api("register", { name, email, password, category });
      csrfToken = result.csrfToken;
      setFeedback(registerFeedback, "Profile saved! Opening MedSafe+...", "success");
      launchDashboard(result.user);
    } catch (error) {
      setFeedback(registerFeedback, error.message, "error");
    }
  });
}

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const email = normalizeEmail(loginEmail.value);
    const password = loginPassword.value;
    if (!isValidEmail(email) || !password) {
      setFeedback(loginFeedback, "Enter your email address and password.", "error");
      return;
    }
    if (!["patient", "clinician", "caregiver"].includes(loginCategory.value)) {
      setFeedback(loginFeedback, "Select the role you registered with.", "error");
      return;
    }
    try {
      const result = await api("login", { email, password, category: loginCategory.value });
      csrfToken = result.csrfToken;
      const role = CATEGORY_LABELS[result.user.category] || "account";
      setFeedback(loginFeedback, `Welcome back, ${result.user.name}! Loading your ${role} dashboard...`, "success");
      launchDashboard(result.user);
    } catch (error) {
      setFeedback(loginFeedback, error.message, "error");
    }
  });
}

async function initialize() {
  try {
    const result = await api("session");
    currentUser = result.user;
    csrfToken = result.csrfToken;
    renderProfileCorner();
  } catch (error) {
    setHomeFeedback("Backend unavailable. Start Apache and MySQL in XAMPP, then refresh.", "error");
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

const openRegisterBtn = document.getElementById("open-register-btn");
const loginModal = document.getElementById("login-modal");
const registerModal = document.getElementById("register-modal");
const switchToRegister = document.getElementById("switch-to-register");
const switchToLogin = document.getElementById("switch-to-login");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const loginFeedback = document.getElementById("login-feedback");
const registerFeedback = document.getElementById("register-feedback");
const logoutBtn = document.getElementById("logout-btn");
const accountStatus = document.getElementById("account-status");
const homeFeedback = document.getElementById("home-feedback");
const closeModalBtns = document.querySelectorAll("[data-close-modal]");
const loginEmail = document.getElementById("login-email");
const loginPassword = document.getElementById("login-password");
const loginCategory = document.getElementById("login-category");
const registerEmail = document.getElementById("register-email");
const registerName = document.getElementById("register-name");
const registerPassword = document.getElementById("register-password");
const registerCategory = document.getElementById("register-category");
let currentUser = null;
let csrfToken = "";

async function api(action, data) {
  const headers = {};
  const options = { method: data ? "POST" : "GET", credentials: "same-origin", headers };
  if (data) {
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrfToken;
    options.body = JSON.stringify(data);
  }

  const response = await fetch(`${API_URL}?action=${encodeURIComponent(action)}`, options);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

function setFeedback(element, message, type) {
  if (!element) return;
  element.textContent = message;
  element.className = type ? `auth-feedback ${type}` : "auth-feedback";
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function openModal(modal) {
  if (!modal) return;
  [loginModal, registerModal].forEach(other => {
    if (other && other !== modal) closeModal(other);
  });
  setFeedback(loginFeedback, "", "");
  setFeedback(registerFeedback, "", "");
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  const firstInput = modal.querySelector("input");
  if (firstInput) firstInput.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function renderProfileCorner() {
  if (logoutBtn) logoutBtn.disabled = !currentUser;
  if (accountStatus) {
    accountStatus.textContent = currentUser
      ? `${currentUser.name} · ${CATEGORY_LABELS[currentUser.category] || "Member"}`
      : "";
  }
}

function setHomeFeedback(message, type) {
  if (!homeFeedback) return;
  homeFeedback.textContent = message;
  homeFeedback.className = type ? `home-feedback ${type}` : "home-feedback";
  homeFeedback.hidden = !message;
}

document.querySelectorAll("[data-login-role]").forEach(button => {
  button.addEventListener("click", () => {
    loginCategory.value = button.dataset.loginRole;
    openModal(loginModal);
  });
});

if (openRegisterBtn) openRegisterBtn.addEventListener("click", () => openModal(registerModal));
if (switchToRegister) switchToRegister.addEventListener("click", () => openModal(registerModal));
if (switchToLogin) switchToLogin.addEventListener("click", () => openModal(loginModal));
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    if (!currentUser) return;
    try {
      await api("logout", {});
      currentUser = null;
      csrfToken = "";
      renderProfileCorner();
      setHomeFeedback("You have been logged out. Choose a role to sign in again.", "success");
    } catch (error) {
      setHomeFeedback(error.message, "error");
    }
  });
}

closeModalBtns.forEach(button => {
  button.addEventListener("click", () => {
    closeModal(document.getElementById(button.getAttribute("data-close-modal")));
  });
});

[loginModal, registerModal].forEach(modal => {
  if (!modal) return;
  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal(modal);
  });
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeModal(loginModal);
    closeModal(registerModal);
  }
});

function launchDashboard(user) {
  currentUser = user;
  renderProfileCorner();
  setHomeFeedback("", "");
  window.location.href = "med%20safe%20.html";
}

if (registerForm) {
  registerForm.addEventListener("submit", async event => {
    event.preventDefault();
    const name = registerName.value.trim();
    const email = normalizeEmail(registerEmail.value);
    const password = registerPassword.value;
    const category = registerCategory.value;
    if (!name || !isValidEmail(email) || password.length < 8
      || !["patient", "clinician", "caregiver"].includes(category)) {
      setFeedback(registerFeedback, "Enter your name, a valid email, a password of at least 8 characters, and select a role.", "error");
      return;
    }
    try {
      const result = await api("register", { name, email, password, category });
      csrfToken = result.csrfToken;
      setFeedback(registerFeedback, "Profile saved! Opening MedSafe+...", "success");
      launchDashboard(result.user);
    } catch (error) {
      setFeedback(registerFeedback, error.message, "error");
    }
  });
}

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const email = normalizeEmail(loginEmail.value);
    const password = loginPassword.value;
    if (!isValidEmail(email) || !password) {
      setFeedback(loginFeedback, "Enter your email address and password.", "error");
      return;
    }
    if (!["patient", "clinician", "caregiver"].includes(loginCategory.value)) {
      setFeedback(loginFeedback, "Select the role you registered with.", "error");
      return;
    }
    try {
      const result = await api("login", { email, password, category: loginCategory.value });
      csrfToken = result.csrfToken;
      const role = CATEGORY_LABELS[result.user.category] || "account";
      setFeedback(loginFeedback, `Welcome back, ${result.user.name}! Loading your ${role} dashboard...`, "success");
      launchDashboard(result.user);
    } catch (error) {
      setFeedback(loginFeedback, error.message, "error");
    }
  });
}

async function initialize() {
  try {
    const result = await api("session");
    currentUser = result.user;
    csrfToken = result.csrfToken;
    renderProfileCorner();
  } catch (error) {
    setHomeFeedback("Backend unavailable. Start Apache and MySQL in XAMPP, then refresh.", "error");
    console.error(error);
  }
}

initialize();
>>>>>>> 2029de0 (project update)
