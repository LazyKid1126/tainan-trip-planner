import { supabase } from "./supabase.js";

function assertClient() {
  if (!supabase) throw new Error("Supabase 尚未設定");
  return supabase;
}

function throwIfError(error) {
  if (error) throw error;
}

function dateRange(start, end) {
  const formatter = new Intl.DateTimeFormat("zh-TW", { weekday: "short", timeZone: "Asia/Taipei" });
  const labels = ["日", "一", "二", "三", "四", "五", "六"];
  const dates = [];
  const cursor = new Date(`${start}T12:00:00+08:00`);
  const last = new Date(`${end}T12:00:00+08:00`);
  while (cursor <= last) {
    const iso = cursor.toISOString().slice(0, 10);
    dates.push({ iso, day: labels[cursor.getUTCDay()], label: `${cursor.getUTCMonth() + 1}/${cursor.getUTCDate()}`, weekday: formatter.format(cursor) });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export async function ensureAnonymousSession() {
  const client = assertClient();
  const { data: existing, error: sessionError } = await client.auth.getSession();
  throwIfError(sessionError);
  if (existing.session) {
    const { data: currentUser, error: userError } = await client.auth.getUser();
    if (!userError && currentUser.user) return existing.session;
    if (userError && ![400, 401, 403].includes(userError.status)) throw userError;
    const { error: signOutError } = await client.auth.signOut({ scope: "local" });
    throwIfError(signOutError);
  }
  const { data, error } = await client.auth.signInAnonymously();
  throwIfError(error);
  return data.session;
}

export async function leaveAnonymousSession() {
  const client = assertClient();
  const { error } = await client.auth.signOut({ scope: "local" });
  throwIfError(error);
}

export async function joinTrip(inviteCode, displayName) {
  const client = assertClient();
  const { data, error } = await client.rpc("join_trip", { p_invite_code: inviteCode, p_display_name: displayName });
  throwIfError(error);
  if (!data) throw new Error("找不到這組邀請碼");
  return data;
}

export async function removeInactiveMember(tripId, userId) {
  const client = assertClient();
  const { data, error } = await client.rpc("remove_inactive_member", { p_trip_id: tripId, p_user_id: userId });
  throwIfError(error);
  return data;
}

export async function createTripAndSeed(trip, displayName, proposals) {
  const client = assertClient();
  const { data: tripId, error } = await client.rpc("create_trip", {
    p_name: trip.name,
    p_destination: trip.destination,
    p_start_date: trip.startDate,
    p_end_date: trip.endDate,
    p_budget_cap: trip.budgetCap,
    p_transport_per_person: trip.transportPerPerson,
    p_invite_code: trip.inviteCode,
    p_display_name: displayName,
  });
  throwIfError(error);
  const rows = proposals.map((proposal) => ({
    trip_id: tripId,
    client_key: proposal.id,
    category: proposal.category,
    title: proposal.title,
    description: proposal.description,
    location: proposal.location,
    source_label: proposal.sourceLabel,
    source_url: proposal.sourceUrl,
    source_references: proposal.references || [],
    price_twd: proposal.priceTwd,
    price_unit: proposal.priceUnit,
    capacity: proposal.capacity,
    replaces_meal: Boolean(proposal.replacesMeal),
    linked_proposal_keys: proposal.linkedProposalIds || [],
    link_mode: proposal.linkMode || null,
    linked_slot: proposal.linkedSlot || null,
    replaces_categories: proposal.replacesCategories || [],
    covers_admission: Boolean(proposal.coversAdmission),
    verified_at: proposal.verifiedAt,
  }));
  const { error: seedError } = await client.from("proposals").insert(rows);
  throwIfError(seedError);
  return tripId;
}

export async function loadTrip(tripId) {
  const client = assertClient();
  const [tripResult, membersResult, availabilityResult, durationResult, proposalsResult, votesResult] = await Promise.all([
    client.from("trips").select("*").eq("id", tripId).single(),
    client.from("trip_members").select("*").eq("trip_id", tripId).order("joined_at"),
    client.from("availability").select("*").eq("trip_id", tripId),
    client.from("duration_votes").select("*").eq("trip_id", tripId),
    client.from("proposals").select("*").eq("trip_id", tripId).order("created_at"),
    client.from("proposal_votes").select("*").eq("trip_id", tripId),
  ]);
  [tripResult, membersResult, availabilityResult, durationResult, proposalsResult, votesResult].forEach((result) => throwIfError(result.error));

  const trip = tripResult.data;
  const dates = dateRange(trip.start_date, trip.end_date);
  const availability = Object.fromEntries(membersResult.data.map((member) => [member.user_id, dates.map((date) => Number(availabilityResult.data.some((row) => row.user_id === member.user_id && row.date === date.iso && row.available)))]));
  const durationVotes = { single: [], overnight: [] };
  durationResult.data.forEach((row) => durationVotes[row.mode].push(row.user_id));
  const keyToId = Object.fromEntries(proposalsResult.data.map((proposal) => [proposal.client_key, proposal.id]));
  const proposals = proposalsResult.data.map((proposal) => ({
    id: proposal.id,
    category: proposal.category,
    title: proposal.title,
    description: proposal.description || "",
    location: proposal.location || "",
    sourceLabel: proposal.source_label,
    sourceUrl: proposal.source_url,
    references: proposal.source_references || [],
    priceTwd: proposal.price_twd,
    priceUnit: proposal.price_unit,
    capacity: proposal.capacity,
    replacesMeal: Boolean(proposal.replaces_meal),
    linkedProposalIds: (proposal.linked_proposal_keys || []).map((key) => keyToId[key]).filter(Boolean),
    linkMode: proposal.link_mode,
    linkedSlot: proposal.linked_slot,
    replacesCategories: proposal.replaces_categories || [],
    coversAdmission: Boolean(proposal.covers_admission),
    verifiedAt: proposal.verified_at,
  }));
  const proposalVotes = Object.fromEntries(proposals.map((proposal) => [proposal.id, []]));
  votesResult.data.forEach((row) => {
    const key = row.stance === "proposal" ? row.proposal_id : `preference:${row.category}:${row.stance}`;
    if (!proposalVotes[key]) proposalVotes[key] = [];
    proposalVotes[key].push(row.user_id);
  });

  return {
    trip: {
      id: trip.id,
      name: trip.name,
      destination: trip.destination,
      startDate: trip.start_date,
      endDate: trip.end_date,
      budgetCap: trip.budget_cap,
      transportPerPerson: trip.transport_per_person,
      createdBy: trip.created_by,
    },
    dates,
    members: membersResult.data.map((member, index) => ({ id: member.user_id, displayName: member.display_name, initial: member.display_name.slice(0, 1), color: ["red", "blue", "gold", "green", "ink"][index % 5] })),
    availability,
    durationVotes,
    proposals,
    proposalVotes,
  };
}

export async function saveAvailability(tripId, date, available) {
  const client = assertClient();
  const { error } = await client.from("availability").upsert({ trip_id: tripId, date, available }, { onConflict: "trip_id,user_id,date" });
  throwIfError(error);
}

export async function saveDurationVote(tripId, mode) {
  const client = assertClient();
  const { error } = await client.from("duration_votes").upsert({ trip_id: tripId, mode }, { onConflict: "trip_id,user_id" });
  throwIfError(error);
}

export async function saveProposalVote(tripId, category, proposalId, stance = "proposal") {
  const client = assertClient();
  const { error } = await client.from("proposal_votes").upsert({ trip_id: tripId, category, proposal_id: stance === "proposal" ? proposalId : null, stance }, { onConflict: "trip_id,user_id,category" });
  throwIfError(error);
}

export async function insertProposal(tripId, proposal) {
  const client = assertClient();
  const { data, error } = await client.from("proposals").insert({
    trip_id: tripId,
    client_key: proposal.id,
    category: proposal.category,
    title: proposal.title,
    description: proposal.description,
    location: proposal.location,
    source_label: proposal.sourceLabel,
    source_url: proposal.sourceUrl,
    source_references: proposal.references || [],
    price_twd: proposal.priceTwd,
    price_unit: proposal.priceUnit,
    capacity: proposal.capacity,
    replaces_meal: Boolean(proposal.replacesMeal),
    linked_proposal_keys: proposal.linkedProposalIds || [],
    link_mode: proposal.linkMode || null,
    linked_slot: proposal.linkedSlot || null,
    replaces_categories: proposal.replacesCategories || [],
    covers_admission: Boolean(proposal.coversAdmission),
    verified_at: proposal.verifiedAt,
  }).select("id").single();
  throwIfError(error);
  return data.id;
}

export function subscribeToTrip(tripId, onChange) {
  const client = assertClient();
  const tables = ["trip_members", "availability", "duration_votes", "proposals", "proposal_votes"];
  const channel = client.channel(`trip-${tripId}`);
  tables.forEach((table) => channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${tripId}` }, onChange));
  channel.subscribe();
  return () => client.removeChannel(channel);
}
