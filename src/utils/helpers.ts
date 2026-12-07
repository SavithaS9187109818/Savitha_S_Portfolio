import type { ContactField, Profile } from '../types';

const LABEL_PATTERN = /^(primary|alternate|additional)\s+(phone|email)$/i;

export function formatFieldLabel(label: string | undefined, index = 0): string {
  const trimmed = (label || '').trim();
  if (!trimmed) {
    return index === 0 ? 'Primary' : 'Alternate';
  }
  const match = trimmed.match(LABEL_PATTERN);
  if (match) {
    const word = match[1];
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
  return trimmed;
}

export function normalizeField(field: ContactField, index: number): ContactField {
  return {
    ...field,
    label: formatFieldLabel(field.label, index),
  };
}

export function promoteFieldToPrimary(list: ContactField[], index: number): ContactField[] {
  if (index <= 0 || index >= list.length) return list;
  const target = list[index];
  const targetLabel = /^(alternate|additional)(\s+(phone|email))?$/i.test(target.label.trim())
    ? 'Primary'
    : formatFieldLabel(target.label, 0);

  const rest = list
    .filter((_, idx) => idx !== index)
    .map((item, idx) =>
      idx === 0 && /^primary(\s+(phone|email))?$/i.test(item.label.trim())
        ? { ...item, label: 'Alternate' }
        : normalizeField(item, idx + 1)
    );

  return [{ ...target, label: targetLabel }, ...rest];
}

export function getProfilePhones(profile: Profile): ContactField[] {
  if (Array.isArray(profile.phones)) {
    return profile.phones.map((item, idx) => normalizeField(item, idx));
  }
  const list: ContactField[] = [];
  if (profile.phone && profile.phone.trim() !== '') {
    list.push({ id: 'phone-primary', label: 'Primary', value: profile.phone });
  }
  if (profile.alternatePhone && profile.alternatePhone.trim() !== '') {
    list.push({ id: 'phone-alternate', label: 'Alternate', value: profile.alternatePhone });
  }
  return list;
}

export function getProfileEmails(profile: Profile): ContactField[] {
  if (Array.isArray(profile.emails)) {
    return profile.emails.map((item, idx) => normalizeField(item, idx));
  }
  const list: ContactField[] = [];
  if (profile.email && profile.email.trim() !== '') {
    list.push({ id: 'email-primary', label: 'Primary', value: profile.email });
  }
  if (profile.alternateEmail && profile.alternateEmail.trim() !== '') {
    list.push({ id: 'email-alternate', label: 'Alternate', value: profile.alternateEmail });
  }
  return list;
}

export function getProfileCustomFields(profile: Profile): ContactField[] {
  return Array.isArray(profile.customFields) ? profile.customFields : [];
}

export function syncProfileFields(
  profile: Profile,
  phones: ContactField[],
  emails: ContactField[],
  customFields?: ContactField[]
): Profile {
  const validPhones = phones.filter((p) => p.value.trim() !== '');
  const validEmails = emails.filter((e) => e.value.trim() !== '');
  return {
    ...profile,
    phones,
    emails,
    customFields: customFields ?? profile.customFields ?? [],
    phone: validPhones[0]?.value.trim() || '',
    alternatePhone: validPhones[1]?.value.trim() || '',
    email: validEmails[0]?.value.trim() || '',
    alternateEmail: validEmails[1]?.value.trim() || '',
  };
}

export function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|gif|webp|avif|bmp|svg|heic|heif)$/i.test(file.name);
}

export function compressImageToDataUrl(
  file: File,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Unexpected file read result.'));
        return;
      }
      if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(result);
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(result);
            return;
          }
          if (w > maxWidth || h > maxHeight) {
            const ratio = Math.min(maxWidth / w, maxHeight / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const jpeg = canvas.toDataURL('image/jpeg', quality);
          resolve(jpeg && jpeg.length > 32 ? jpeg : result);
        } catch {
          resolve(result);
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode file.'));
      }
    };
    reader.readAsDataURL(file);
  });
}

export function triggerFileDownload(url: string, filename: string): void {
  if (url.startsWith('data:')) {
    try {
      const base64 = url.includes(';base64,') ? url.split(';base64,').pop() || '' : url;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const mimeMatch = url.match(/^data:([^;]+);/);
      const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      return;
    } catch {
      // fall through
    }
  }
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function sanitizeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : undefined;
}

export function buildWhatsAppUrl(phone: string | undefined, name?: string, customMessage?: string): string {
  const digits = (phone || '+91-9187109818').replace(/\D/g, '').replace(/^0+/, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits || '919187109818';
  const text = customMessage || `Hello ${name || 'Savitha'}, I viewed your portfolio and would like to connect with you.`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function buildTelHref(phone: string | undefined): string {
  const cleaned = (phone || '+91-9187109818').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned.startsWith('+') ? cleaned : `+${cleaned}`}` : 'tel:+919187109818';
}
