import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API } from './theme';

const TOKEN_KEY = 'grid_token';
const USER_KEY = 'grid_user';

export type User = {
  id: string; name: string; email: string; role: 'manager' | 'member';
  workspace_id: string; created_at: string;
};
export type Workspace = { id: string; name: string; owner_user_id: string; webhook_url?: string };

// Web fallback for secure-store (uses localStorage)
async function setItem(k: string, v: string) {
  if (Platform.OS === 'web') { localStorage.setItem(k, v); return; }
  await SecureStore.setItemAsync(k, v);
}
async function getItem(k: string): Promise<string | null> {
  if (Platform.OS === 'web') return localStorage.getItem(k);
  return await SecureStore.getItemAsync(k);
}
async function delItem(k: string) {
  if (Platform.OS === 'web') { localStorage.removeItem(k); return; }
  await SecureStore.deleteItemAsync(k);
}

export async function saveSession(token: string, user: User, workspace: Workspace) {
  await setItem(TOKEN_KEY, token);
  await setItem(USER_KEY, JSON.stringify({ user, workspace }));
}
export async function getToken() { return await getItem(TOKEN_KEY); }
export async function getStoredSession(): Promise<{ user: User; workspace: Workspace } | null> {
  const raw = await getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}
export async function clearSession() {
  await delItem(TOKEN_KEY);
  await delItem(USER_KEY);
}

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: any = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${t}`);
  }
  return res.json();
}

export type ScanResult = {
  name: string; title: string; company: string; email: string;
  phones: string[]; address: string; website: string; linkedin: string;
  detected_language: string; lead_status_suggestion: 'hot' | 'warm' | 'cold';
};

export type MatchResult = {
  is_match: boolean; contact_id?: string | null; reason: string;
  candidates: { id: string; name: string; company?: string; email?: string; phones: string[] }[];
  changes: Record<string, any>;
};

export const api = {
  base: API,

  // auth
  signup: (body: { email: string; password: string; name: string; workspace_name?: string }) =>
    req<{ token: string; user: User; workspace: Workspace }>('/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    req<{ token: string; user: User; workspace: Workspace }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => req<{ user: User; workspace: Workspace }>('/auth/me'),
  invite: () => req<{ code: string; workspace_name: string }>('/auth/invite', { method: 'POST' }),
  redeem: (body: { code: string; email: string; password: string; name: string }) =>
    req<{ token: string; user: User; workspace: Workspace }>('/auth/redeem', { method: 'POST', body: JSON.stringify(body) }),
  team: () => req<{ workspace: Workspace; members: any[]; is_manager: boolean }>('/team'),
  setWebhook: (webhook_url: string | null) =>
    req<Workspace>('/workspace/webhook', { method: 'PATCH', body: JSON.stringify({ webhook_url }) }),

  // scan + dedup
  scanCard: (image_base64: string) =>
    req<ScanResult>('/scan/business-card', { method: 'POST', body: JSON.stringify({ image_base64 }) }),
  match: (body: { name?: string; email?: string; phones?: string[]; company?: string }) =>
    req<MatchResult>('/contacts/match', { method: 'POST', body: JSON.stringify(body) }),
  merge: (contact_id: string, new_data: any, accept_changes = true) =>
    req<any>('/contacts/merge', { method: 'POST', body: JSON.stringify({ contact_id, new_data, accept_changes }) }),

  // contacts
  createContact: (body: any) => req<any>('/contacts', { method: 'POST', body: JSON.stringify(body) }),
  listContacts: (params?: { q?: string; lead_status?: string; owner_user_id?: string }) => {
    const qp = new URLSearchParams();
    if (params?.q) qp.set('q', params.q);
    if (params?.lead_status) qp.set('lead_status', params.lead_status);
    if (params?.owner_user_id) qp.set('owner_user_id', params.owner_user_id);
    const s = qp.toString();
    return req<any[]>(`/contacts${s ? `?${s}` : ''}`);
  },
  getContact: (id: string) => req<any>(`/contacts/${id}`),
  updateContact: (id: string, body: any) =>
    req<any>(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteContact: (id: string) => req<any>(`/contacts/${id}`, { method: 'DELETE' }),
  addAttachment: (id: string, body: { kind: 'document' | 'selfie' | 'product' | 'video'; label?: string; image_b64?: string; video_url?: string }) =>
    req<any>(`/contacts/${id}/attachments`, { method: 'POST', body: JSON.stringify(body) }),
  removeAttachment: (cid: string, aid: string) =>
    req<any>(`/contacts/${cid}/attachments/${aid}`, { method: 'DELETE' }),
  translate: (contact_id: string, target_lang: string) =>
    req<any>('/translate', { method: 'POST', body: JSON.stringify({ contact_id, target_lang }) }),

  // followups
  createFollowup: (contact_id: string, due_in_days: number, channel = 'whatsapp') =>
    req<any>('/followups', { method: 'POST', body: JSON.stringify({ contact_id, due_in_days, channel }) }),
  listFollowups: (status?: string) =>
    req<any[]>(`/followups${status ? `?status=${status}` : ''}`),
  markDone: (id: string) => req<any>(`/followups/${id}/done`, { method: 'PATCH' }),
  suggestMessage: (contact_id: string, tone = 'friendly') =>
    req<{ message: string }>('/followups/suggest-message', {
      method: 'POST', body: JSON.stringify({ contact_id, tone }),
    }),

  // appointments
  listAppointments: () => req<any[]>('/appointments'),
  createAppointment: (body: any) => req<any>('/appointments', { method: 'POST', body: JSON.stringify(body) }),
  parseAppointment: (transcript: string, contact_id?: string) =>
    req<any>('/voice/parse-appointment', { method: 'POST', body: JSON.stringify({ transcript, contact_id }) }),

  // campaigns
  listCampaigns: () => req<any[]>('/campaigns'),
  createCampaign: (body: any) =>
    req<any>('/campaigns', { method: 'POST', body: JSON.stringify(body) }),

  // voice notes
  listVoiceNotes: () => req<any[]>('/voice-notes'),
  createVoiceNote: (body: any) =>
    req<any>('/voice-notes', { method: 'POST', body: JSON.stringify(body) }),

  // stats
  stats: () => req<any>('/stats'),

  // multipart
  transcribeAudio: async (uri: string, mime = 'audio/m4a') => {
    const token = await getToken();
    const form = new FormData();
    // @ts-ignore RN FormData file shape
    form.append('file', { uri, name: `note.${mime.split('/')[1] || 'm4a'}`, type: mime });
    const res = await fetch(`${API}/transcribe`, {
      method: 'POST', body: form as any,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => '')}`);
    return res.json() as Promise<{ text: string }>;
  },

  // push
  registerPush: (body: { platform: 'android' | 'ios'; device_token: string }) =>
    req<any>('/register-push', { method: 'POST', body: JSON.stringify(body) }),

  contactsCsvUrl: () => `${API}/contacts/export.csv`,
  contactVcardUrl: (id: string) => `${API}/contacts/${id}/vcard`,
  publicProfileUrl: (slug: string) => `${API}/public/contact/${slug}`,
};
