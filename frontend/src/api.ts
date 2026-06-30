import AsyncStorage from '@react-native-async-storage/async-storage';
import { API } from './theme';

export type UserProfile = {
  id: string;
  name: string;
  email?: string;
  company?: string;
  role?: string;
  credits: number;
  plan: string;
};

const USER_KEY = '@grid_user';

export async function getStoredUser(): Promise<UserProfile | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function saveUser(u: UserProfile) {
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(u));
}

export async function clearUser() {
  await AsyncStorage.removeItem(USER_KEY);
}

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${t}`);
  }
  return res.json();
}

export type ScanResult = {
  name: string; title: string; company: string; email: string;
  phones: string[]; address: string; website: string; linkedin: string;
  detected_language: string;
};

export const api = {
  base: API,
  createUser: (body: { name: string; email?: string; company?: string; role?: string }) =>
    req<UserProfile>('/user', { method: 'POST', body: JSON.stringify(body) }),
  scanCard: (image_base64: string) =>
    req<ScanResult>('/scan/business-card', { method: 'POST', body: JSON.stringify({ image_base64 }) }),
  createContact: (body: any) => req<any>('/contacts', { method: 'POST', body: JSON.stringify(body) }),
  listContacts: (q?: string) => req<any[]>(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getContact: (id: string) => req<any>(`/contacts/${id}`),
  updateContact: (id: string, body: any) =>
    req<any>(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteContact: (id: string) => req<any>(`/contacts/${id}`, { method: 'DELETE' }),
  addAttachment: (id: string, body: { kind: 'document' | 'selfie'; label?: string; image_b64: string }) =>
    req<any>(`/contacts/${id}/attachments`, { method: 'POST', body: JSON.stringify(body) }),
  removeAttachment: (cid: string, aid: string) =>
    req<any>(`/contacts/${cid}/attachments/${aid}`, { method: 'DELETE' }),
  translate: (contact_id: string, target_lang: string) =>
    req<any>('/translate', { method: 'POST', body: JSON.stringify({ contact_id, target_lang }) }),
  createFollowup: (contact_id: string, due_in_days: number, channel = 'whatsapp') =>
    req<any>('/followups', { method: 'POST', body: JSON.stringify({ contact_id, due_in_days, channel }) }),
  listFollowups: (status?: string) =>
    req<any[]>(`/followups${status ? `?status=${status}` : ''}`),
  markDone: (id: string) => req<any>(`/followups/${id}/done`, { method: 'PATCH' }),
  suggestMessage: (contact_id: string, tone = 'friendly') =>
    req<{ message: string }>('/followups/suggest-message', {
      method: 'POST',
      body: JSON.stringify({ contact_id, tone }),
    }),
  listCampaigns: () => req<any[]>('/campaigns'),
  createCampaign: (body: any) =>
    req<any>('/campaigns', { method: 'POST', body: JSON.stringify(body) }),
  listVoiceNotes: () => req<any[]>('/voice-notes'),
  createVoiceNote: (body: any) =>
    req<any>('/voice-notes', { method: 'POST', body: JSON.stringify(body) }),
  stats: () => req<{
    contacts: number; pending_followups: number;
    completed_followups: number; campaigns: number;
  }>('/stats'),

  // Multipart upload for audio transcription
  transcribeAudio: async (uri: string, mime = 'audio/m4a') => {
    const form = new FormData();
    // @ts-ignore RN FormData file shape
    form.append('file', { uri, name: `note.${mime.split('/')[1] || 'm4a'}`, type: mime });
    const res = await fetch(`${API}/transcribe`, { method: 'POST', body: form as any });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => '')}`);
    return res.json() as Promise<{ text: string }>;
  },

  contactsCsvUrl: () => `${API}/contacts/export.csv`,
  contactVcardUrl: (id: string) => `${API}/contacts/${id}/vcard`,
};
