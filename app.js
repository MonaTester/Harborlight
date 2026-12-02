import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js";
import {
  addDoc, collection, getDocs, getFirestore, query, serverTimestamp, where
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const roomList = document.querySelector("#room-list");
const roomCount = document.querySelector("#room-count");
const searchForm = document.querySelector("#search-form");
const searchMessage = document.querySelector("#search-message");
const reservationSection = document.querySelector("#reservation-section");
const reservationForm = document.querySelector("#reservation-form");
const reservationMessage = document.querySelector("#reservation-message");
const selectedRoomLabel = document.querySelector("#selected-room");
const configReady = ["apiKey", "authDomain", "projectId", "appId"]
  .every((key) => typeof firebaseConfig[key] === "string" && firebaseConfig[key].trim());

let database;
let allRooms = [];
let selectedRoom = null;
let selectedDates = { checkIn: "", checkOut: "", guests: "2" };

function setMessage(element, message, isError = false) {
  element.textContent = message;
  element.dataset.error = String(isError);
}

function money(value) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat(undefined, { style: "currency", currency: "PHP" }).format(amount)
    : "Ask for rate";
}

function roomCard(room) {
  const card = document.createElement("article");
  card.className = "room-card";

  const top = document.createElement("div");
  top.className = "room-card-top";
  const style = document.createElement("span");
  style.textContent = room.style || "A quiet retreat";
  const bed = document.createElement("span");
  bed.textContent = room.bedInfo || "Room";
  top.append(style, bed);

  const name = document.createElement("h3");
  name.textContent = room.name || "Guest room";
  const description = document.createElement("p");
  description.textContent = room.description || "A comfortable room for your stay.";
  const meta = document.createElement("p");
  meta.className = "room-meta";
  const capacity = Number(room.capacity);
  meta.textContent = `Up to ${Number.isFinite(capacity) ? capacity : "?"} guests`;

  const bottom = document.createElement("div");
  bottom.className = "room-bottom";
  const price = document.createElement("span");
  price.className = "room-price";
  price.textContent = money(room.nightlyRate);
  const perNight = document.createElement("small");
  perNight.textContent = " / night";
  price.append(perNight);
  const button = document.createElement("button");
  button.className = "button button-primary";
  button.type = "button";
  button.textContent = "Request this room";
  button.addEventListener("click", () => openReservation(room));
  bottom.append(price, button);
  card.append(top, name, description, meta, bottom);
  return card;
}

function renderRooms(rooms) {
  roomList.replaceChildren();
  roomCount.textContent = `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}`;
  if (!rooms.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No rooms match that guest count. Try a different search or contact the hotel.";
    roomList.append(empty);
    return;
  }
  rooms.forEach((room) => roomList.append(roomCard(room)));
}

async function loadRooms() {
  roomList.innerHTML = "";
  const loading = document.createElement("p");
  loading.className = "empty-state";
  loading.textContent = "Loading rooms…";
  roomList.append(loading);
  try {
    const roomsQuery = query(collection(database, "rooms"), where("active", "==", true));
    const snapshot = await getDocs(roomsQuery);
    allRooms = snapshot.docs.map((roomDoc) => ({ id: roomDoc.id, ...roomDoc.data() }));
    renderRooms(allRooms);
  } catch (error) {
    console.error("Could not load rooms:", error);
    setMessage(searchMessage, "Rooms could not be loaded. Please try again later.", true);
    roomList.replaceChildren();
  }
}

function validDates(checkIn, checkOut) {
  return Boolean(checkIn && checkOut && new Date(`${checkIn}T00:00:00`) < new Date(`${checkOut}T00:00:00`));
}

function openReservation(room) {
  selectedRoom = room;
  selectedRoomLabel.textContent = `${room.name || "Selected room"} · ${money(room.nightlyRate)} per night`;
  reservationForm.elements.checkIn.value = selectedDates.checkIn;
  reservationForm.elements.checkOut.value = selectedDates.checkOut;
  reservationForm.elements.guestCount.value = selectedDates.guests;
  reservationMessage.textContent = "";
  reservationSection.hidden = false;
  reservationSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(searchForm);
  selectedDates = {
    checkIn: String(formData.get("checkIn")),
    checkOut: String(formData.get("checkOut")),
    guests: String(formData.get("guests"))
  };
  if (!validDates(selectedDates.checkIn, selectedDates.checkOut)) {
    setMessage(searchMessage, "Check-out must be later than check-in.", true);
    return;
  }
  const guestCount = Number(selectedDates.guests);
  const matches = allRooms.filter((room) => Number(room.capacity) >= guestCount);
  renderRooms(matches);
  setMessage(searchMessage, "Room search filters by guest capacity. Staff will verify date availability before confirming.");
});

document.querySelector("#close-reservation").addEventListener("click", () => {
  reservationSection.hidden = true;
});

reservationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedRoom) {
    setMessage(reservationMessage, "Choose a room before sending a request.", true);
    return;
  }
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const values = Object.fromEntries(new FormData(form));
  const guests = Number(values.guestCount);
  if (!validDates(values.checkIn, values.checkOut)) {
    setMessage(reservationMessage, "Check-out must be later than check-in.", true);
    return;
  }
  const capacity = Number(selectedRoom.capacity);
  if (!Number.isInteger(guests) || guests < 1 || !Number.isFinite(capacity) || guests > capacity) {
    setMessage(reservationMessage, "The selected room does not fit that number of guests.", true);
    return;
  }

  submitButton.disabled = true;
  setMessage(reservationMessage, "Sending your request…");
  try {
    await addDoc(collection(database, "reservations"), {
      guestName: String(values.guestName).trim(),
      guestEmail: String(values.guestEmail).trim(),
      guestPhone: String(values.guestPhone).trim(),
      checkIn: values.checkIn,
      checkOut: values.checkOut,
      guestCount: guests,
      roomId: selectedRoom.id,
      roomName: selectedRoom.name || "Guest room",
      nightlyRate: Number(selectedRoom.nightlyRate) || 0,
      status: "pending",
      createdAt: serverTimestamp()
    });
    form.reset();
    selectedRoom = null;
    setMessage(reservationMessage, "Your request was sent. Hotel staff will contact you after checking availability.");
  } catch (error) {
    console.error("Could not submit reservation:", error);
    setMessage(reservationMessage, "Your request could not be sent. Please try again later.", true);
  } finally {
    submitButton.disabled = false;
  }
});

if (!configReady) {
  setMessage(searchMessage, "Set up your Firebase web app configuration in firebase-config.js to load rooms and accept requests.", true);
  roomList.innerHTML = '<p class="empty-state">Firebase setup is required to display rooms.</p>';
} else {
  const app = initializeApp(firebaseConfig);
  database = getFirestore(app);
  loadRooms();
}
