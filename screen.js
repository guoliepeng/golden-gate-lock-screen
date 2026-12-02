"use strict";

const scene = document.querySelector("#scene");
const clock = document.querySelector("#clock");
const account = document.querySelector("#account");
const accountName = document.querySelector("#account-name");
const accountPhoto = document.querySelector("#account-photo");
const profileDialog = document.querySelector("#profile-dialog");
const profileForm = document.querySelector("#profile-form");
const nickname = document.querySelector("#profile-nickname");
const photoFile = document.querySelector("#profile-file");
const photoPreview = document.querySelector("#profile-preview");
const removePhoto = document.querySelector("#remove-photo");
const saveProfile = document.querySelector("#save-profile");
const profileFeedback = document.querySelector("#profile-feedback");
const wallpaper = document.querySelector("#wallpaper");
const playWallpaper = document.querySelector("#play-wallpaper");
const wallpaperDialog = document.querySelector("#wallpaper-dialog");
const wallpaperChoices = Array.from(wallpaperDialog.querySelectorAll("[data-wallpaper]"));
const date = document.querySelector("#date");
const hour = document.querySelector("#hour");
const lock = document.querySelector("#toggle-lock");
const actionIcon = document.querySelector("#action-icon");
const actionLabel = document.querySelector("#action-label");
const unlockHint = document.querySelector("#unlock-hint");
const unlockFeedback = document.querySelector("#unlock-feedback");
const fullscreen = document.querySelector("#fullscreen");
const status = document.querySelector("#status");
const toast = document.querySelector("#toast");
const batterySymbol = document.querySelector("#battery-symbol");
const networkSymbol = document.querySelector("#network-symbol");

const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });
const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
let motionEnabled = false;
let clockTimer;
let toastTimer;

const profileKey = "golden-gate-lock-profile";
const wallpaperKey = "golden-gate-lock-wallpaper";
const embeddedWallpapers = new Map();
const defaultName = "Administrator";
const localPreview = location.protocol === "http:" && location.hostname === "127.0.0.1";
const unlockLabel = actionLabel.textContent;
let systemPhoto = null;
let nativeSession;
let profile = readProfile();
let draftPhoto = null;
let photoRequest = 0;

function readProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(profileKey));
    if (saved && typeof saved.name === "string") {
      const avatar = /^data:image\/(webp|png|jpeg);base64,/.test(saved.avatar) ? saved.avatar : null;
      const name = saved.name.trim();
      const previousDefault = (!saved.version && name === "访客" && !avatar)
        || (saved.version === 2 && name === "管理员");
      return { name: previousDefault || !name ? defaultName : name, avatar };
    }
  } catch {
    // The preview can still be edited for the current page session.
  }
  return { name: defaultName, avatar: null };
}

function showAvatar(image, source) {
  if (source) image.src = source;
  else image.removeAttribute("src");
  image.hidden = !source;
}

function renderProfile() {
  accountName.textContent = profile.name;
  account.setAttribute("aria-label", "Edit photo and name · " + profile.name);
  showAvatar(accountPhoto, profile.avatar || systemPhoto);
}

function setDraftPhoto(source) {
  draftPhoto = source;
  showAvatar(photoPreview, source || systemPhoto);
  removePhoto.hidden = !source;
}

async function squareAvatar(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 320;
    const context = canvas.getContext("2d");
    context.drawImage(
      image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
      side, side, 0, 0, canvas.width, canvas.height,
    );
    return canvas.toDataURL("image/webp", .9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openProfile() {
  nickname.value = profile.name;
  photoFile.value = "";
  profileFeedback.textContent = "";
  saveProfile.disabled = false;
  setDraftPhoto(profile.avatar);
  profileDialog.showModal();
  nickname.select();
}

async function loadNativeSession() {
  if (!localPreview) return null;
  try {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) return null;
    const session = await response.json();
    if (typeof session.token !== "string") return null;
    if (session.systemAvatar) {
      systemPhoto = "/api/system-avatar";
      renderProfile();
      if (profileDialog.open && !draftPhoto) setDraftPhoto(null);
    }
    return session;
  } catch {
    return null;
  }
}

function updateNetwork() {
  const online = navigator.onLine;
  const label = online ? "Network connected" : "Network disconnected";
  networkSymbol.classList.toggle("is-offline", !online);
  networkSymbol.setAttribute("aria-label", label);
  networkSymbol.title = label;
}

async function initializeBattery() {
  if (typeof navigator.getBattery !== "function") return;
  try {
    const battery = await navigator.getBattery();
    function updateBattery() {
      const percent = Math.round(100 * battery.level);
      const label = "Battery " + percent + "%" + (battery.charging ? ", charging" : "");
      batterySymbol.style.setProperty("--battery-fill", percent + "%");
      batterySymbol.setAttribute("aria-label", label);
      batterySymbol.title = label;
    }
    battery.addEventListener("levelchange", updateBattery);
    battery.addEventListener("chargingchange", updateBattery);
    updateBattery();
  } catch {
    // The status bar keeps its labeled demo battery when this browser cannot read power data.
  }
}

function updateClock() {
  clearTimeout(clockTimer);
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  date.textContent = dateFormat.format(now) + " " + weekdayFormat.format(now);
  date.dateTime = year + "-" + month + "-" + day;
  hour.textContent = timeFormat.format(now);
  hour.dateTime = hour.textContent;
  clockTimer = setTimeout(updateClock, 60000 - (now.getTime() % 60000) + 25);
}

function wallpaperSource(name) {
  const encoded = document.getElementById("wallpaper-video-" + name);
  if (!encoded) return "./golden-gate-" + name + "-4k.mp4";
  if (!embeddedWallpapers.has(name)) {
    const data = atob(encoded.textContent);
    const bytes = new Uint8Array(data.length);
    for (let index = 0; index < bytes.length; index++) bytes[index] = data.charCodeAt(index);
    embeddedWallpapers.set(name, URL.createObjectURL(new Blob([bytes], { type: "video/mp4" })));
  }
  return embeddedWallpapers.get(name);
}

function selectWallpaper(name) {
  const choice = wallpaperChoices.find((button) => button.dataset.wallpaper === name) || wallpaperChoices[0];
  const source = wallpaperSource(choice.dataset.wallpaper);
  wallpaper.poster = choice.querySelector("img").src;
  if (wallpaper.getAttribute("src") !== source) wallpaper.src = source;
  for (const button of wallpaperChoices) button.setAttribute("aria-pressed", String(button === choice));
  updateWallpaper();
}

function savedWallpaper() {
  try {
    return localStorage.getItem(wallpaperKey);
  } catch {
    return null;
  }
}

async function updateWallpaper() {
  const locked = scene.dataset.mode === "locked";
  const automaticMotion = motionEnabled || !motionPreference.matches;
  playWallpaper.hidden = true;
  if (!locked || !automaticMotion) {
    wallpaper.pause();
    playWallpaper.hidden = !locked;
    return;
  }
  const source = wallpaper.src;
  try {
    await wallpaper.play();
  } catch {
    if (wallpaper.src === source && scene.dataset.mode === "locked" && wallpaper.paused) playWallpaper.hidden = false;
  }
}

function showUnlockFeedback(message) {
  unlockFeedback.textContent = message;
  unlockFeedback.hidden = !message;
}

function setUnlockOpen(open) {
  lock.toggleAttribute("data-unlock-open", open);
  unlockHint.hidden = !open;
  actionLabel.textContent = open ? "输入密码" : unlockLabel;
  if (open) {
    lock.setAttribute("aria-describedby", "unlock-hint");
  } else {
    lock.removeAttribute("aria-describedby");
  }
}

function setMode(mode) {
  const unlocked = mode === "unlocked";
  scene.dataset.mode = mode;
  clock.setAttribute("aria-hidden", String(unlocked));
  actionIcon.className = unlocked ? "icon icon-lock" : "icon icon-unlock";
  account.hidden = unlocked;
  setUnlockOpen(false);
  if (unlocked) actionLabel.textContent = "Lock Screen";
  actionLabel.lang = unlocked ? "en" : "zh-CN";
  status.textContent = unlocked ? "Unlocked" : "Locked";
  updateWallpaper();
}

async function toggleLock() {
  if (scene.dataset.mode === "unlocked") {
    setMode("locked");
    return;
  }
  if (lock.disabled) return;
  if (!lock.hasAttribute("data-unlock-open")) {
    showUnlockFeedback("");
    setUnlockOpen(true);
    return;
  }
  if (!localPreview) {
    location.assign("http://127.0.0.1:8765/");
    return;
  }

  lock.disabled = true;
  lock.setAttribute("aria-busy", "true");
  let feedback = "";
  try {
    let session = await nativeSession;
    if (!session) {
      nativeSession = loadNativeSession();
      session = await nativeSession;
    }
    if (!session) {
      feedback = "无法连接 macOS 验证服务，请重试。";
      return;
    }
    const response = await fetch("/api/unlock", {
      method: "POST",
      headers: { "X-Lock-Screen-Token": session.token },
    });
    const { status: result } = await response.json();
    if (response.ok && result === "verified" && scene.dataset.mode === "locked") {
      setMode("unlocked");
    } else if (result === "busy") {
      feedback = "macOS 验证窗口已打开，请在该窗口继续。";
    } else if (result !== "denied") {
      feedback = "暂时无法使用 macOS 验证，请重试。";
    }
  } catch {
    feedback = "无法连接 macOS 验证服务，请重试。";
  } finally {
    lock.disabled = false;
    lock.removeAttribute("aria-busy");
    if (scene.dataset.mode === "locked") setUnlockOpen(false);
    showUnlockFeedback(feedback);
  }
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await scene.requestFullscreen();
    }
  } catch {
    showToast("Full screen is unavailable here. Use your browser’s full-screen control.");
  }
}

account.addEventListener("click", openProfile);
document.querySelector("#cancel-profile").addEventListener("click", () => profileDialog.close());
document.querySelector("#choose-photo").addEventListener("click", () => photoFile.click());
profileDialog.addEventListener("close", () => { photoRequest++; });
removePhoto.addEventListener("click", () => {
  photoRequest++;
  photoFile.value = "";
  saveProfile.disabled = false;
  profileFeedback.textContent = "";
  setDraftPhoto(null);
  document.querySelector("#choose-photo").focus();
});
photoFile.addEventListener("change", async () => {
  const file = photoFile.files[0];
  photoFile.value = "";
  if (!file) return;

  const request = ++photoRequest;
  saveProfile.disabled = true;
  profileFeedback.textContent = "";
  try {
    const image = await squareAvatar(file);
    if (request === photoRequest && profileDialog.open) setDraftPhoto(image);
  } catch {
    if (request === photoRequest && profileDialog.open) {
      profileFeedback.textContent = "This photo could not be opened. Choose a different image.";
    }
  } finally {
    if (request === photoRequest) saveProfile.disabled = false;
  }
});
profileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (saveProfile.disabled) return;
  profile = { name: nickname.value.trim() || defaultName, avatar: draftPhoto };
  renderProfile();
  profileDialog.close();
  status.textContent = "Lock-screen profile updated";
  try {
    localStorage.setItem(profileKey, JSON.stringify({ version: 3, ...profile }));
  } catch {
    showToast("Profile updated for this session. This browser cannot save your changes.");
  }
});

document.querySelector("#change-wallpaper").addEventListener("click", () => wallpaperDialog.showModal());
for (const choice of wallpaperChoices) {
  choice.addEventListener("click", () => {
    selectWallpaper(choice.dataset.wallpaper);
    wallpaperDialog.close();
    try {
      localStorage.setItem(wallpaperKey, choice.dataset.wallpaper);
    } catch {
      showToast("Wallpaper changed for this session.");
    }
  });
}

lock.addEventListener("click", toggleLock);
fullscreen.addEventListener("click", toggleFullscreen);
playWallpaper.addEventListener("click", () => {
  motionEnabled = true;
  updateWallpaper();
  lock.focus({ preventScroll: true });
});
motionPreference.addEventListener("change", updateWallpaper);

document.addEventListener("fullscreenchange", () => {
  fullscreen.hidden = Boolean(document.fullscreenElement);
});

document.addEventListener("keydown", (event) => {
  if (profileDialog.open || wallpaperDialog.open || event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
  if (["Shift", "Meta", "Alt", "Control"].includes(event.key)) return;
  if (event.key.toLowerCase() === "f") {
    event.preventDefault();
    toggleFullscreen();
  } else if (event.key === "Escape" && scene.dataset.mode === "unlocked") {
    setMode("locked");
  } else if (event.key === "Escape" && !lock.disabled && lock.hasAttribute("data-unlock-open")) {
    setUnlockOpen(false);
  } else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    toggleLock();
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateClock();
    updateWallpaper();
  }
});

window.addEventListener("online", updateNetwork);
window.addEventListener("offline", updateNetwork);
updateNetwork();
initializeBattery();
renderProfile();
nativeSession = loadNativeSession();
wallpaper.muted = true;
updateClock();
selectWallpaper(savedWallpaper());
