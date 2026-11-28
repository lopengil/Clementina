// Unified data + auth layer. Two backends, one interface:
//   cloud  — Supabase: login, a shared household, live sync across devices.
//   local  — localStorage on this device only (used until you connect/sign in).
// The rest of the app calls the same methods and listens to the same events.

import { getClient, isConfigured } from "./supabase.js";
import { rid, clone } from "./ui.js";

const LS = "clementina";

const state = {
  mode: "local",        // 'cloud' | 'local'
  status: "loading",    // loading | local | signedout | nohousehold | ready
  user: null,
  household: null,
  pantry: [],
  recipes: [],
  plan: null,
  settings: { notes: "", lang: "es" },
};

const listeners = new Map(); // type -> Set(cb)
function on(type, cb) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(cb);
  return () => listeners.get(type).delete(cb);
}
function emit(type) {
  (listeners.get(type) || []).forEach((cb) => { try { cb(state); } catch (e) {} });
  (listeners.get("*") || []).forEach((cb) => { try { cb(state, type); } catch (e) {} });
}

let sb = null;
let channel = null;

/* ----------------------------- local backend ----------------------------- */
function localLoad() {
  try {
    const d = JSON.parse(localStorage.getItem(LS) || "null");
    if (d) {
      state.pantry = Array.isArray(d.pantry) ? d.pantry : [];
      state.recipes = Array.isArray(d.recipes) ? d.recipes : [];
      state.plan = d.plan || null;
      state.settings = d.settings || { notes: "", lang: "es" };
    }
  } catch (e) {}
}
function localSave() {
  try { localStorage.setItem(LS, JSON.stringify({ pantry: state.pantry, recipes: state.recipes, plan: state.plan, settings: state.settings })); } catch (e) {}
}

/* ------------------------------- bootstrap -------------------------------- */
async function init() {
  sb = getClient();
  if (!isConfigured() || !sb) {
    state.mode = "local";
    state.status = "local";
    localLoad();
    emit("auth"); emit("pantry"); emit("recipes"); emit("plan"); emit("settings"); emit("status");
    return;
  }
  state.mode = "cloud";
  sb.auth.onAuthStateChange((_evt, session) => { handleSession(session); });
  const { data } = await sb.auth.getSession();
  await handleSession(data ? data.session : null);
}

async function handleSession(session) {
  const user = session ? session.user : null;
  const changed = (state.user && state.user.id) !== (user && user.id);
  state.user = user;
  if (!user) {
    state.household = null; teardownChannel();
    state.pantry = []; state.recipes = []; state.plan = null;
    state.status = "signedout";
    emit("auth"); emit("status"); emit("pantry"); emit("recipes"); emit("plan");
    return;
  }
  emit("auth");
  if (changed || !state.household) await loadHousehold();
}

async function loadHousehold() {
  try {
    const { data, error } = await sb
      .from("household_members")
      .select("household_id, households(id, name, invite_code)")
      .limit(1);
    if (error) throw error;
    const row = data && data[0];
    if (!row || !row.households) { state.household = null; state.status = "nohousehold"; emit("household"); emit("status"); return; }
    state.household = row.households;
    state.status = "ready";
    emit("household"); emit("status");
    await loadAll();
    subscribe();
  } catch (e) {
    state.status = "nohousehold"; emit("status");
  }
}

async function loadAll() {
  const hid = state.household.id;
  const [p, r, pl, s] = await Promise.all([
    sb.from("pantry_items").select("*").eq("household_id", hid),
    sb.from("recipes").select("*").eq("household_id", hid),
    sb.from("plans").select("data").eq("household_id", hid).maybeSingle(),
    sb.from("settings").select("notes, lang").eq("household_id", hid).maybeSingle(),
  ]);
  state.pantry = (p.data || []).map((x) => ({ id: x.id, name: x.name, category: x.category, qty: x.qty || "", status: x.status || "have", added_at: Number(x.added_at) || Date.now() }));
  state.recipes = (r.data || []).map((x) => ({ id: x.id, data: x.data, main: x.main, saved_at: Number(x.saved_at) || 0 }));
  state.plan = pl.data ? pl.data.data : null;
  state.settings = s.data ? { notes: s.data.notes || "", lang: s.data.lang || "es" } : { notes: "", lang: "es" };
  emit("pantry"); emit("recipes"); emit("plan"); emit("settings");
}

function teardownChannel() { if (channel && sb) { try { sb.removeChannel(channel); } catch (e) {} } channel = null; }
function subscribe() {
  teardownChannel();
  const hid = state.household.id;
  const f = "household_id=eq." + hid;
  channel = sb.channel("house-" + hid)
    .on("postgres_changes", { event: "*", schema: "public", table: "pantry_items", filter: f }, () => refetch("pantry"))
    .on("postgres_changes", { event: "*", schema: "public", table: "recipes", filter: f }, () => refetch("recipes"))
    .on("postgres_changes", { event: "*", schema: "public", table: "plans", filter: f }, () => refetch("plan"))
    .on("postgres_changes", { event: "*", schema: "public", table: "settings", filter: f }, () => refetch("settings"))
    .subscribe();
}
let refetchT = {};
function refetch(what) {
  clearTimeout(refetchT[what]);
  refetchT[what] = setTimeout(async () => {
    const hid = state.household && state.household.id;
    if (!hid) return;
    if (what === "pantry") { const { data } = await sb.from("pantry_items").select("*").eq("household_id", hid); state.pantry = (data || []).map((x) => ({ id: x.id, name: x.name, category: x.category, qty: x.qty || "", status: x.status || "have", added_at: Number(x.added_at) || Date.now() })); emit("pantry"); }
    else if (what === "recipes") { const { data } = await sb.from("recipes").select("*").eq("household_id", hid); state.recipes = (data || []).map((x) => ({ id: x.id, data: x.data, main: x.main, saved_at: Number(x.saved_at) || 0 })); emit("recipes"); }
    else if (what === "plan") { const { data } = await sb.from("plans").select("data").eq("household_id", hid).maybeSingle(); state.plan = data ? data.data : null; emit("plan"); }
    else if (what === "settings") { const { data } = await sb.from("settings").select("notes, lang").eq("household_id", hid).maybeSingle(); state.settings = data ? { notes: data.notes || "", lang: data.lang || "es" } : state.settings; emit("settings"); }
  }, 150);
}

/* --------------------------------- auth ----------------------------------- */
async function signIn(email) {
  if (!sb) throw new Error("not configured");
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
  if (error) throw error;
}
async function signOut() { if (sb) await sb.auth.signOut(); }
async function createHousehold(name) {
  const { data, error } = await sb.rpc("create_household", { p_name: name || "" });
  if (error) throw error;
  state.household = Array.isArray(data) ? data[0] : data;
  state.status = "ready"; emit("household"); emit("status");
  await loadAll(); subscribe();
}
async function joinHousehold(code) {
  const { data, error } = await sb.rpc("join_household", { p_code: code });
  if (error) throw error;
  state.household = Array.isArray(data) ? data[0] : data;
  state.status = "ready"; emit("household"); emit("status");
  await loadAll(); subscribe();
}
async function leaveHousehold() {
  if (!sb || !state.household || !state.user) return;
  await sb.from("household_members").delete().eq("household_id", state.household.id).eq("user_id", state.user.id);
  state.household = null; state.pantry = []; state.recipes = []; state.plan = null; teardownChannel();
  state.status = "nohousehold"; emit("household"); emit("status"); emit("pantry"); emit("recipes"); emit("plan");
}
async function accessToken() {
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data && data.session ? data.session.access_token : null;
}

/* ------------------------------ mutations --------------------------------- */
const cloud = () => state.mode === "cloud" && state.household;

async function pantryAdd(body) {
  if (cloud()) { const { error } = await sb.from("pantry_items").insert({ household_id: state.household.id, name: body.name, category: body.category, qty: body.qty || "", status: body.status || "have", added_at: body.added_at || Date.now() }); if (error) throw error; }
  else { state.pantry.push({ id: rid(), name: body.name, category: body.category, qty: body.qty || "", status: body.status || "have", added_at: body.added_at || Date.now() }); localSave(); emit("pantry"); }
}
async function pantryUpdate(id, patch) {
  if (cloud()) { const { error } = await sb.from("pantry_items").update(patch).eq("id", id); if (error) throw error; }
  else { const p = state.pantry.find((x) => x.id === id); if (p) Object.assign(p, patch); localSave(); emit("pantry"); }
}
async function pantryDelete(id) {
  if (cloud()) { const { error } = await sb.from("pantry_items").delete().eq("id", id); if (error) throw error; }
  else { state.pantry = state.pantry.filter((x) => x.id !== id); localSave(); emit("pantry"); }
}
async function recipeAdd(body) {
  if (cloud()) { const { error } = await sb.from("recipes").insert({ household_id: state.household.id, data: body.data, main: body.main || "", saved_at: body.saved_at || Date.now() }); if (error) throw error; }
  else { state.recipes.push({ id: rid(), data: body.data, main: body.main || "", saved_at: body.saved_at || Date.now() }); localSave(); emit("recipes"); }
}
async function recipeDelete(id) {
  if (cloud()) { const { error } = await sb.from("recipes").delete().eq("id", id); if (error) throw error; }
  else { state.recipes = state.recipes.filter((x) => x.id !== id); localSave(); emit("recipes"); }
}
async function planSet(plan) {
  state.plan = plan; // optimistic for both modes
  if (cloud()) { const { error } = await sb.from("plans").upsert({ household_id: state.household.id, data: plan, updated_at: new Date().toISOString() }); if (error) throw error; }
  else { localSave(); }
  emit("plan");
}
async function settingsSet(patch) {
  state.settings = { ...state.settings, ...patch };
  if (cloud()) { const { error } = await sb.from("settings").upsert({ household_id: state.household.id, ...state.settings, updated_at: new Date().toISOString() }); if (error) throw error; }
  else { localSave(); }
  emit("settings");
}

export const store = {
  state, on, init,
  signIn, signOut, createHousehold, joinHousehold, leaveHousehold, accessToken,
  pantryAdd, pantryUpdate, pantryDelete, recipeAdd, recipeDelete, planSet, settingsSet,
  get pantry() { return state.pantry; },
  get recipes() { return state.recipes; },
  get plan() { return state.plan; },
  get settings() { return state.settings; },
};
