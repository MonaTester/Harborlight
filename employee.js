import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js";
import {
  createUserWithEmailAndPassword, getAuth, onAuthStateChanged,
  signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, getFirestore,
  orderBy, query, serverTimestamp, setDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const byId = (id) => document.getElementById(id);
const authPanel = byId("auth-panel");
const pendingPanel = byId("pending-panel");
const dashboard = byId("dashboard");
const authMessage = byId("auth-message");
const dashboardMessage = byId("dashboard-message");
const roomForm = byId("room-form");
const configReady = ["apiKey", "authDomain", "projectId", "appId"]
  .every((key) => typeof firebaseConfig[key] === "string" && firebaseConfig[key].trim());

let auth;
let database;
let currentUser = null;
let currentProfile = null;
let rooms = [];

function message(element, text, isError = false) {
  element.textContent = text;
  element.dataset.error = String(isError);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showView(view) {
  authPanel.hidden = view !== "auth";
  pendingPanel.hidden = view !== "pending";
  dashboard.hidden = view !== "dashboard";
}

function formatPrice(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? new Intl.NumberFormat(undefined, { style: "currency", currency: "PHP" }).format(amount) : "Rate not set";
}

function formatDate(value) {
  if (!value) return "—";
  if (typeof value.toDate === "function") return value.toDate().toLocaleString();
  return String(value);
}

async function loadProfile(user) {
  const profileSnapshot = await getDoc(doc(database, "users", user.uid));
  if (!profileSnapshot.exists()) {
    await signOut(auth);
    throw new Error("No staff profile is registered for this account. Ask an administrator to review it.");
  }
  return profileSnapshot.data();
}

async function enterPortal(user) {
  currentUser = user;
  try {
    currentProfile = await loadProfile(user);
    if (currentProfile.isApproved !== true) {
      showView("pending");
      return;
    }
    showView("dashboard");
    byId("welcome").textContent = `${user.email || ""} · ${currentProfile.role === "admin" ? "Administrator" : "Approved staff"}`;
    byId("admin-panel").hidden = currentProfile.role !== "admin";
    await refreshDashboard();
  } catch (error) {
    console.error("Could not load employee profile:", error);
    showView("auth");
    message(authMessage, error.message || "Could not load your staff account.", true);
  }
}

async function refreshDashboard() {
  await Promise.all([loadRooms(), loadReservations()]);
  if (currentProfile.role === "admin") await loadStaff();
}

async function loadRooms() {
  const snapshot = await getDocs(query(collection(database, "rooms"), orderBy("name")));
  rooms = snapshot.docs.map((roomDoc) => ({ id: roomDoc.id, ...roomDoc.data() }));
  renderRooms();
}

function renderRooms() {
  const list = byId("room-admin-list");
  list.replaceChildren();
  if (!rooms.length) {
    list.append(element("p", "muted", "No rooms have been added yet."));
    return;
  }
  rooms.forEach((room) => {
    const row = element("article", "record");
    const details = element("div");
    details.append(element("strong", "", room.name || "Unnamed room"));
    details.append(element("p", "", `${room.bedInfo || "Bed details not set"} · Up to ${room.capacity || "?"} guests · ${formatPrice(room.nightlyRate)} / night`));
    details.append(element("span", "record-status", room.active ? "Active" : "Hidden"));
    const actions = element("div", "record-actions");
    const edit = element("button", "button button-secondary", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => startEdit(room));
    const remove = element("button", "button button-secondary", "Delete");
    remove.type = "button";
    remove.addEventListener("click", () => deleteRoom(room));
    actions.append(edit, remove);
    row.append(details, actions);
    list.append(row);
  });
}

function startEdit(room) {
  roomForm.elements.id.value = room.id;
  roomForm.elements.name.value = room.name || "";
  roomForm.elements.bedInfo.value = room.bedInfo || "";
  roomForm.elements.capacity.value = room.capacity || "";
  roomForm.elements.nightlyRate.value = room.nightlyRate ?? "";
  roomForm.elements.style.value = room.style || "";
  roomForm.elements.description.value = room.description || "";
  roomForm.elements.active.checked = room.active === true;
  byId("cancel-room-edit").hidden = false;
  roomForm.scrollIntoView({ behavior: "smooth", block: "center" });
}

function clearRoomForm() {
  roomForm.reset();
  roomForm.elements.id.value = "";
  roomForm.elements.active.checked = true;
  byId("cancel-room-edit").hidden = true;
}

roomForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(roomForm));
  const room = {
    name: String(values.name).trim(),
    bedInfo: String(values.bedInfo).trim(),
    capacity: Number(values.capacity),
    nightlyRate: Number(values.nightlyRate),
    style: String(values.style).trim(),
    description: String(values.description).trim(),
    active: roomForm.elements.active.checked,
    updatedAt: serverTimestamp()
  };
  if (!Number.isInteger(room.capacity) || room.capacity < 1 || !Number.isFinite(room.nightlyRate) || room.nightlyRate < 0) {
    message(dashboardMessage, "Enter a valid guest capacity and nightly rate.", true);
    return;
  }
  try {
    if (values.id) await updateDoc(doc(database, "rooms", values.id), room);
    else await addDoc(collection(database, "rooms"), { ...room, createdAt: serverTimestamp() });
    clearRoomForm();
    await loadRooms();
    message(dashboardMessage, "Room saved.");
  } catch (error) {
    console.error("Could not save room:", error);
    message(dashboardMessage, "Could not save the room. Check Firestore permissions and try again.", true);
  }
});

byId("cancel-room-edit").addEventListener("click", clearRoomForm);

async function deleteRoom(room) {
  if (!window.confirm(`Delete "${room.name || "this room"}"?`)) return;
  try {
    await deleteDoc(doc(database, "rooms", room.id));
    await loadRooms();
    message(dashboardMessage, "Room deleted.");
  } catch (error) {
    console.error("Could not delete room:", error);
    message(dashboardMessage, "Could not delete the room. Check Firestore permissions and try again.", true);
  }
}

async function loadReservations() {
  const snapshot = await getDocs(query(collection(database, "reservations"), orderBy("createdAt", "desc")));
  const reservations = snapshot.docs.map((reservationDoc) => ({ id: reservationDoc.id, ...reservationDoc.data() }));
  renderReservations(reservations);
}

function renderReservations(reservations) {
  const list = byId("reservation-admin-list");
  list.replaceChildren();
  if (!reservations.length) {
    list.append(element("p", "muted", "No reservation requests yet."));
    return;
  }
  reservations.forEach((reservation) => {
    const row = element("article", "record");
    const details = element("div");
    details.append(element("strong", "", reservation.guestName || "Guest request"));
    details.append(element("p", "", `${reservation.guestEmail || ""} · ${reservation.guestPhone || ""}`));
    details.append(element("p", "", `${reservation.checkIn || "—"} to ${reservation.checkOut || "—"} · ${reservation.guestCount || "?"} guests`));
    details.append(element("p", "", `Requested room: ${reservation.roomName || "Unassigned"} · ${formatPrice(reservation.nightlyRate)}`));
    details.append(element("p", "", `Submitted: ${formatDate(reservation.createdAt)}`));
    details.append(element("span", "record-status", reservation.status || "pending"));

    const actions = element("div", "record-actions");
    const status = document.createElement("select");
    status.setAttribute("aria-label", `Status for ${reservation.guestName || "guest request"}`);
    ["pending", "approved", "declined", "completed"].forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value[0].toUpperCase() + value.slice(1);
      status.append(option);
    });
    status.value = ["pending", "approved", "declined", "completed"].includes(reservation.status) ? reservation.status : "pending";
    const assign = document.createElement("select");
    assign.setAttribute("aria-label", `Room assignment for ${reservation.guestName || "guest request"}`);
    const unassigned = document.createElement("option");
    unassigned.value = "";
    unassigned.textContent = "Assign room";
    assign.append(unassigned);
    rooms.forEach((room) => {
      const option = document.createElement("option");
      option.value = room.id;
      option.textContent = room.name || "Unnamed room";
      assign.append(option);
    });
    assign.value = reservation.roomId || "";
    const save = element("button", "button button-primary", "Update");
    save.type = "button";
    save.addEventListener("click", () => updateReservation(reservation, status.value, assign.value));
    actions.append(status, assign, save);
    row.append(details, actions);
    list.append(row);
  });
}

async function updateReservation(reservation, status, roomId) {
  const room = rooms.find((item) => item.id === roomId);
  const update = {
    status,
    updatedAt: serverTimestamp(),
    roomId: room ? room.id : "",
    roomName: room ? (room.name || "Guest room") : "",
    nightlyRate: room ? (Number(room.nightlyRate) || 0) : 0
  };
  try {
    await updateDoc(doc(database, "reservations", reservation.id), update);
    await loadReservations();
    message(dashboardMessage, "Reservation updated. Verify date availability before confirming.");
  } catch (error) {
    console.error("Could not update reservation:", error);
    message(dashboardMessage, "Could not update the reservation. Check Firestore permissions and try again.", true);
  }
}

async function loadStaff() {
  const snapshot = await getDocs(collection(database, "users"));
  const staff = snapshot.docs.map((staffDoc) => ({ id: staffDoc.id, ...staffDoc.data() }));
  const list = byId("staff-list");
  list.replaceChildren();
  if (!staff.length) {
    list.append(element("p", "muted", "No staff accounts found."));
    return;
  }
  staff.forEach((member) => {
    const row = element("article", "record");
    const details = element("div");
    details.append(element("strong", "", member.email || member.id));
    details.append(element("p", "", `Role: ${member.role || "employee"}`));
    details.append(element("span", "record-status", member.isApproved ? "Approved" : "Awaiting approval"));
    const actions = element("div", "record-actions");
    if (!member.isApproved) {
      const approve = element("button", "button button-primary", "Approve");
      approve.type = "button";
      approve.addEventListener("click", () => updateStaff(member.id, { isApproved: true }));
      actions.append(approve);
    }
    const role = document.createElement("select");
    role.setAttribute("aria-label", `Role for ${member.email || member.id}`);
    [["employee", "Employee"], ["admin", "Administrator"]].forEach(([value, title]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = title;
      role.append(option);
    });
    role.value = member.role === "admin" ? "admin" : "employee";
    const saveRole = element("button", "button button-secondary", "Set role");
    saveRole.type = "button";
    saveRole.addEventListener("click", () => updateStaff(member.id, { role: role.value }));
    actions.append(role, saveRole);
    row.append(details, actions);
    list.append(row);
  });
}

async function updateStaff(uid, changes) {
  try {
    await updateDoc(doc(database, "users", uid), { ...changes, updatedAt: serverTimestamp() });
    await loadStaff();
    message(dashboardMessage, "Staff account updated.");
  } catch (error) {
    console.error("Could not update staff account:", error);
    message(dashboardMessage, "Could not update the account. Check administrator permissions and try again.", true);
  }
}

byId("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const email = String(values.get("email")).trim();
  const password = String(values.get("password"));
  const action = event.submitter?.value || "signin";
  const buttons = [...form.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  message(authMessage, action === "signup" ? "Creating your staff account…" : "Signing in…");
  try {
    if (action === "signup") {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await setDoc(doc(database, "users", credential.user.uid), {
        email,
        role: "employee",
        isApproved: false,
        createdAt: serverTimestamp()
      });
      await signOut(auth);
      message(authMessage, "Account created. An administrator must approve your staff profile before you can sign in.");
      form.reset();
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    console.error("Employee authentication failed:", error);
    message(authMessage, error.code === "auth/email-already-in-use"
      ? "An account already uses that email. Sign in instead."
      : "Could not complete the request. Check your details and Firebase setup, then try again.", true);
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
});

async function signOutEmployee() {
  try {
    await signOut(auth);
    currentUser = null;
    currentProfile = null;
    showView("auth");
  } catch (error) {
    console.error("Could not sign out:", error);
    message(dashboardMessage, "Could not sign out. Please try again.", true);
  }
}

byId("signout").addEventListener("click", signOutEmployee);
byId("pending-signout").addEventListener("click", signOutEmployee);

if (!configReady) {
  showView("auth");
  message(authMessage, "Set up your Firebase web app configuration in firebase-config.js before using staff sign-in.", true);
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  database = getFirestore(app);
  onAuthStateChanged(auth, (user) => {
    if (user) enterPortal(user);
    else {
      currentUser = null;
      currentProfile = null;
      showView("auth");
    }
  });
}
